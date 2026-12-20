// c7-carteira-admin
// -----------------
// Página "Carteira C7" do admin (Financeiro), rodada 3 da Etapa 2. Só admin,
// menos o modo "conferir", que o cron diário chama (padrão autenticado da
// Lovable: LOVABLE_CRON_SECRET; ou service role).
//
// Body { acao }:
//  • resumo                 → interruptores, conferência ao vivo (GET /carteira × soma
//                              dos Saldos Velo), adiantado / sacado e pendências.
//  • saldos { busca, pagina }               → Saldo Velo por vendedor.
//  • livro { user_id?, tipo?, pagina }      → livro-caixa (c7_movimentos).
//  • reembolsos { filtro: abertos|todos, pagina }
//  • enviar_reembolso { id, valor? }        → aprova e manda o PIX (sendPixPayout).
//  • marcar_reembolso { id, enviado, ref? } → resolve um PIX de resultado incerto
//                                              depois de conferir na ValidaPay.
//  • recusar_reembolso { id, motivo }
//  • devolver_saldo { user_id, valor? }     → abre a devolução do Saldo Velo e manda o PIX.
//  • saques / registrar_saque { valor, data, observacao }
//  • interruptor { campo, valor }           → compra_api / reembolso_automatico / reembolso_teto_diario.
//  • conferir                               → conferência (cron diário): alerta se a carteira
//                                              da C7 ficar menor que a soma dos Saldos Velo.
//
// Rodada 5 (19/12/2026):
//  • reembolsos_venda { filtro, pagina }    → reembolsos de pedidos (venda cancelada/reembolsada
//                                              no ML), separados dos reembolsos do plano.
//  • aprovar_reembolso_venda { id }         → o valor volta ao Saldo Velo + aviso ao vendedor.
//  • recusar_reembolso_venda { id, motivo } → com motivo; o vendedor é avisado.
//  • teste_cotacao { produto_id? }          → cotação na C7 (não cobra) de 1 produto ligado.
//  • teste_recarga / teste_recarga_estado { id } → PIX de R$ 10 no Saldo Velo do próprio admin
//                                              (depois, "Devolver" na aba Saldos). Nunca POST /pedidos.
//  • desligar_bot                           → desliga o bot de compra (dropship_worker_settings).
//  • retirar_nao_ligados { simular }        → tira do catálogo os C7 não ligados e avisa quem anuncia.
//  • interruptor também aceita usar_preco_vip, criar_produtos_api e scraper_so_reserva.
//  • resumo traz o checklist da Rodada 4 e os reembolsos de pedidos abertos.
//
// Dinheiro só se move pelas funções do banco (c7_lancar e c7_reembolso_*: trava,
// chave única, livro). Um PIX com erro de rede fica "enviando" (não reenvia sozinho).
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { C7SemChave, cotarPedidoC7, lerCarteiraC7 } from "../_shared/c7Api.ts";
import { ligacaoDoItem } from "../_shared/c7Compra.ts";
import { abrirDevolucaoDeSaldo, avisarAdmins } from "../_shared/c7CompraBanco.ts";
import { atualizarRecarga, COLUNAS_RECARGA, criarRecargaAvulsa, type RecargaLinha, vistaRecarga } from "../_shared/c7CompraFluxo.ts";
import { FILTRO_NAO_LIGADO } from "../_shared/c7Sync.ts";
import { sendPixPayout, ValidaPayError } from "../_shared/validapay.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

const POR_PAGINA = 50;
const TIPOS_LIVRO = ["recarga", "estorno_recarga", "pedido", "pedido_volta", "devolucao_pix", "devolucao_volta", "ajuste", "reembolso_venda"];
const brl = (n: number) => `R$ ${n.toFixed(2).replace(".", ",")}`;
const r2 = (n: number) => Math.round(n * 100) / 100;

type Quem = { tipo: "admin"; id: string } | { tipo: "cron" };

async function quemChama(req: Request, supa: Supa): Promise<Quem | null> {
  try {
    if (Deno.env.get("LOVABLE_CRON_SECRET") && authenticateCronRequest(req) === null) return { tipo: "cron" };
  } catch { /* sem segredo de cron configurado */ }
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  if (token === Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")) return { tipo: "cron" };
  const { data } = await supa.auth.getUser(token);
  const id = data?.user?.id;
  if (!id) return null;
  const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: id });
  return isAdmin === true ? { tipo: "admin", id } : null;
}

type Perfil = { user_id: string; display_name: string | null; email: string | null; pix_key: string | null };

async function perfis(supa: Supa, ids: string[]): Promise<Map<string, Perfil>> {
  const m = new Map<string, Perfil>();
  const unicos = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unicos.length; i += 200) {
    const { data } = await supa.from("profiles").select("user_id,display_name,email,pix_key").in("user_id", unicos.slice(i, i + 200));
    for (const p of (data ?? []) as Perfil[]) m.set(p.user_id, p);
  }
  return m;
}

const vendedor = (p: Perfil | undefined, id: string) => ({
  user_id: id,
  nome: p?.display_name || p?.email?.split("@")[0] || "Sem nome",
  email: p?.email ?? null,
  tem_pix: !!p?.pix_key,
});

/** Esconde o meio da chave Pix na tela (o admin vê o bastante para conferir). */
function mascararChave(chave: string | null): string | null {
  if (!chave) return null;
  const c = chave.trim();
  if (c.length <= 6) return c;
  return `${c.slice(0, 3)}•••${c.slice(-3)}`;
}

async function somar(supa: Supa, tabela: string, coluna: string, filtros: (q: Supa) => Supa): Promise<number> {
  let total = 0;
  for (let de = 0; ; de += 1000) {
    const { data } = await filtros(supa.from(tabela).select(coluna)).range(de, de + 999);
    for (const l of data ?? []) total += Number((l as Record<string, unknown>)[coluna] ?? 0);
    if ((data?.length ?? 0) < 1000) break;
  }
  return r2(total);
}

// ── conferência ─────────────────────────────────────────────────────────────
async function conferencia(supa: Supa) {
  const [cart, somaRpc, adiantado, sacado, emPedidos] = await Promise.all([
    lerCarteiraC7(),
    supa.rpc("c7_soma_saldos"),
    somar(supa, "c7_reembolsos", "valor", (q) => q.eq("tipo", "pedido").eq("status", "enviado")),
    somar(supa, "c7_saques", "valor", (q) => q),
    somar(supa, "c7_compras", "valor_reservado", (q) => q.eq("estado", "enviando")),
  ]);
  const somaSaldos = Number(somaRpc?.data ?? 0);
  const carteira = cart.ok ? Number(cart.dados.saldo) : null;
  const pendenteC7 = r2(adiantado - sacado);
  return {
    ok: cart.ok,
    erro: cart.ok ? null : cart.erro.mensagem,
    carteira_c7: carteira,
    limite_diario: cart.ok ? cart.dados.limite_diario ?? null : null,
    gasto_hoje: cart.ok ? cart.dados.gasto_hoje ?? null : null,
    disponivel_hoje: cart.ok ? cart.dados.disponivel_hoje ?? null : null,
    soma_saldos: somaSaldos,
    diferenca: carteira === null ? null : r2(carteira - somaSaldos),
    em_pedidos: emPedidos,
    adiantado,
    sacado,
    pendente_c7: pendenteC7,
    menor: carteira !== null && carteira + 0.009 < somaSaldos,
    em: new Date().toISOString(),
  };
}

async function conferir(supa: Supa) {
  const c = await conferencia(supa);
  await supa.from("c7_sync_state").update({ conferencia_em: c.em, conferencia: c }).eq("id", 1);
  if (!c.ok) {
    await avisarAdmins(supa, "c7-conferencia-falhou", 20, "Conferência da carteira C7 falhou",
      `Não deu para ler a carteira da C7 (${c.erro}). Confira na página Carteira C7.`);
  } else if (c.menor) {
    await avisarAdmins(supa, "c7-conferencia-menor", 20, "Carteira C7 menor que os Saldos Velo",
      `A carteira da C7 tem ${brl(c.carteira_c7 ?? 0)} e a soma dos Saldos Velo é ${brl(c.soma_saldos)} (faltam ${brl(-(c.diferenca ?? 0))}). Veja a página Carteira C7.`);
  }
  return c;
}

// ── resumo ──────────────────────────────────────────────────────────────────
async function resumo(supa: Supa) {
  const [{ data: estado }, conf, { count: abertos }, { count: incertos }, { count: vendaAbertos }] = await Promise.all([
    supa.from("c7_sync_state").select("compra_api,reembolso_automatico,reembolso_teto_diario,conferencia_em,conferencia,reserva_ativa,usar_preco_vip,criar_produtos_api,scraper_so_reserva,retirada_nao_ligados_em").eq("id", 1).maybeSingle(),
    conferencia(supa),
    supa.from("c7_reembolsos").select("id", { count: "exact", head: true }).in("status", ["pendente", "falhou"]),
    supa.from("c7_reembolsos").select("id", { count: "exact", head: true }).eq("status", "enviando"),
    supa.from("c7_reembolsos_venda").select("id", { count: "exact", head: true }).eq("status", "pendente"),
  ]);
  return {
    ok: true,
    interruptores: {
      compra_api: estado?.compra_api ?? "desligada",
      reembolso_automatico: estado?.reembolso_automatico === true,
      reembolso_teto_diario: Number(estado?.reembolso_teto_diario ?? 0),
      api_fora: estado?.reserva_ativa === true,
      usar_preco_vip: estado?.usar_preco_vip === true,
      criar_produtos_api: estado?.criar_produtos_api === true,
      scraper_so_reserva: estado?.scraper_so_reserva === true,
    },
    checklist: await checklist(supa, estado ?? null),
    reembolsos_venda_abertos: vendaAbertos ?? 0,
    conferencia: conf,
    ultima_conferencia: estado?.conferencia_em ? { em: estado.conferencia_em, menor: estado.conferencia?.menor === true } : null,
    reembolsos_abertos: abertos ?? 0,
    reembolsos_incertos: incertos ?? 0,
  };
}

// ── saldos e livro ──────────────────────────────────────────────────────────
async function idsDaBusca(supa: Supa, busca: string): Promise<string[] | null> {
  const b = busca.trim().replace(/[%,()]/g, " ").trim();
  if (!b) return null;
  const { data } = await supa.from("profiles").select("user_id").or(`display_name.ilike.%${b}%,email.ilike.%${b}%`).limit(200);
  return (data ?? []).map((p: { user_id: string }) => p.user_id);
}

async function saldos(supa: Supa, busca: string, pagina: number) {
  const ids = await idsDaBusca(supa, busca);
  if (ids && ids.length === 0) return { ok: true, linhas: [], total: 0 };
  let q = supa.from("c7_saldos").select("user_id,saldo,updated_at", { count: "exact" }).order("saldo", { ascending: false });
  if (ids) q = q.in("user_id", ids);
  const { data, count } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  const linhas = (data ?? []) as Array<{ user_id: string; saldo: number; updated_at: string }>;
  const ps = await perfis(supa, linhas.map((l) => l.user_id));
  return {
    ok: true,
    total: count ?? 0,
    linhas: linhas.map((l) => ({ ...vendedor(ps.get(l.user_id), l.user_id), saldo: Number(l.saldo), atualizado_em: l.updated_at })),
  };
}

async function livro(supa: Supa, userId: string | null, tipo: string | null, busca: string, pagina: number) {
  const ids: string[] | null = userId ? [userId] : await idsDaBusca(supa, busca);
  if (ids && ids.length === 0) return { ok: true, linhas: [], total: 0 };
  let q = supa.from("c7_movimentos")
    .select("id,user_id,tipo,valor,saldo_depois,ref,compra_id,reembolso_id,observacao,created_at", { count: "exact" })
    .order("id", { ascending: false });
  if (ids) q = q.in("user_id", ids);
  if (tipo && TIPOS_LIVRO.includes(tipo)) q = q.eq("tipo", tipo);
  const { data, count } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  const linhas = (data ?? []) as Array<{ user_id: string } & Record<string, unknown>>;
  const ps = await perfis(supa, linhas.map((l) => l.user_id));
  return {
    ok: true,
    total: count ?? 0,
    linhas: linhas.map((l) => ({ ...l, valor: Number(l.valor), saldo_depois: Number(l.saldo_depois), vendedor: vendedor(ps.get(l.user_id), l.user_id) })),
  };
}

// ── reembolsos ──────────────────────────────────────────────────────────────
async function reembolsos(supa: Supa, filtro: string, pagina: number) {
  let q = supa.from("c7_reembolsos")
    .select("id,user_id,compra_id,tipo,valor,motivo,pedido_pelo_vendedor,status,pix_chave,automatico,erro,validapay_ref,aprovado_em,enviado_em,created_at,updated_at", { count: "exact" })
    .order("created_at", { ascending: filtro === "abertos" });
  if (filtro === "abertos") q = q.in("status", ["pendente", "falhou", "enviando"]);
  const { data, count } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  const linhas = (data ?? []) as Array<Record<string, unknown> & { user_id: string; compra_id: string | null; pix_chave: string | null }>;
  const ps = await perfis(supa, linhas.map((l) => l.user_id));
  const compraIds = linhas.map((l) => l.compra_id).filter((x): x is string => !!x);
  const compras = new Map<string, Record<string, unknown>>();
  if (compraIds.length) {
    const { data: cs } = await supa.from("c7_compras").select("id,c7_pedido_id,c7_status,valor_pago,ml_order_ids,estado").in("id", compraIds);
    for (const c of cs ?? []) compras.set(c.id, c);
  }
  return {
    ok: true,
    total: count ?? 0,
    linhas: linhas.map((l) => {
      const p = ps.get(l.user_id);
      const c = l.compra_id ? compras.get(l.compra_id) : undefined;
      return {
        ...l,
        valor: Number(l.valor),
        pix_chave: mascararChave(l.pix_chave),
        pix_atual: mascararChave(p?.pix_key ?? null),
        vendedor: vendedor(p, l.user_id),
        compra: c ? { c7_pedido_id: c.c7_pedido_id, c7_status: c.c7_status, valor_pago: c.valor_pago === null ? null : Number(c.valor_pago), ml_order_ids: c.ml_order_ids, estado: c.estado } : null,
      };
    }),
  };
}

const MENSAGENS: Record<string, string> = {
  nao_encontrado: "Reembolso não encontrado.",
  sem_chave_pix: "O vendedor não tem chave Pix. Ele foi avisado para cadastrar; o reembolso continua pendente.",
  valor_invalido: "Valor inválido.",
  valor_fixo: "O valor da devolução de saldo não muda (já saiu do Saldo Velo).",
  acima_do_pago: "O valor passa do que o vendedor pagou na C7.",
  status_enviando: "Este PIX já está sendo enviado.",
  status_enviado: "Este reembolso já foi enviado.",
  status_recusado: "Este reembolso foi recusado.",
};

async function avisarSemChave(supa: Supa, userId: string, valor: number, reembolsoId: string) {
  // Um aviso por reembolso a cada 24 h.
  const { data: ultimo } = await supa.from("notifications").select("created_at")
    .eq("user_id", userId).contains("metadata", { reembolso_id: reembolsoId })
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (ultimo?.created_at && Date.now() - Date.parse(ultimo.created_at) < 24 * 3600_000) return;
  await supa.from("notifications").insert({
    user_id: userId,
    title: "Cadastre sua chave Pix",
    message: `Você tem ${brl(valor)} para receber da Velo (compra na C7). Cadastre sua chave Pix na Velo para receber.`,
    type: "warning",
    metadata: { origem: "c7-carteira", reembolso_id: reembolsoId },
  });
}

/** Aprova e manda o PIX. Erro de rede/5xx: o resultado fica incerto ("enviando") para conferir. */
async function enviarReembolso(supa: Supa, adminId: string, id: string, valor: number | null) {
  const { data: r } = await supa.from("c7_reembolsos").select("id,user_id,tipo,valor,motivo").eq("id", id).maybeSingle();
  if (!r) return json({ ok: false, mensagem: MENSAGENS.nao_encontrado }, 404);
  const { data: perfil } = await supa.from("profiles").select("pix_key").eq("user_id", r.user_id).maybeSingle();
  const chave = String(perfil?.pix_key ?? "").trim();
  if (!chave) {
    await avisarSemChave(supa, r.user_id, Number(r.valor), r.id);
    await supa.from("c7_reembolsos").update({ erro: "sem chave Pix; vendedor avisado", updated_at: new Date().toISOString() })
      .eq("id", id).in("status", ["pendente", "falhou"]);
    return json({ ok: false, motivo: "sem_chave_pix", mensagem: MENSAGENS.sem_chave_pix });
  }
  const { data: ini, error } = await supa.rpc("c7_reembolso_iniciar", { p_id: id, p_admin: adminId, p_valor: valor, p_pix_chave: chave, p_automatico: false });
  if (error) throw new Error(`c7_reembolso_iniciar: ${error.message}`);
  if (!ini?.ok) return json({ ok: false, motivo: ini?.erro, mensagem: MENSAGENS[ini?.erro] ?? `Não deu: ${ini?.erro}` });

  const valorPix = Number(ini.valor);
  try {
    const resp = await sendPixPayout({
      pixKey: chave,
      amount: valorPix,
      description: r.tipo === "pedido" ? "Velo - reembolso de pedido C7" : "Velo - devolucao do Saldo Velo",
      externalReference: `c7reemb_${id}`,
    });
    const node = (resp?.data ?? resp) as Record<string, unknown>;
    const ref = String(node?.id ?? node?.transferId ?? node?.endToEndId ?? node?.e2eId ?? "") || null;
    await supa.rpc("c7_reembolso_concluir", { p_id: id, p_enviado: true, p_ref: ref, p_resposta: resp, p_erro: null, p_admin: adminId });
    return json({ ok: true, status: "enviado", valor: valorPix });
  } catch (e) {
    const status = e instanceof ValidaPayError ? e.status : 0;
    const msg = e instanceof Error ? e.message : String(e);
    const recusadoDeVez = status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429; // 409: pode ser o mesmo PIX repetido
    if (recusadoDeVez) {
      await supa.rpc("c7_reembolso_concluir", { p_id: id, p_enviado: false, p_ref: null, p_resposta: null, p_erro: `ValidaPay ${status}: ${msg}`, p_admin: adminId });
      return json({ ok: false, motivo: "falhou", mensagem: `A ValidaPay recusou o PIX: ${msg}. Nada foi enviado; dá para tentar de novo ou recusar.` });
    }
    await supa.from("c7_reembolsos").update({ erro: `resultado incerto (${status || "rede"}): ${msg}`.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("id", id).eq("status", "enviando");
    await avisarAdmins(supa, `c7-reembolso-incerto-${id}`, 24, "PIX de reembolso sem confirmação",
      `O PIX de ${brl(valorPix)} (reembolso ${id}) não teve resposta da ValidaPay. Confira lá e marque como enviado ou como falhou na Carteira C7.`);
    return json({ ok: false, motivo: "incerto", mensagem: "A ValidaPay não respondeu. Confira na ValidaPay se o PIX saiu e marque como enviado ou como falhou. Não reenvie antes disso." });
  }
}

async function marcarReembolso(supa: Supa, adminId: string, id: string, enviado: boolean, ref: string | null) {
  const { data, error } = await supa.rpc("c7_reembolso_concluir", {
    p_id: id, p_enviado: enviado, p_ref: ref, p_resposta: { marcado_pelo_admin: true },
    p_erro: enviado ? null : "marcado como não enviado pelo admin", p_admin: adminId,
  });
  if (error) throw new Error(`c7_reembolso_concluir: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({ ok: true, status: data.status });
}

async function recusarReembolso(supa: Supa, adminId: string, id: string, motivo: string) {
  const { data, error } = await supa.rpc("c7_reembolso_recusar", { p_id: id, p_admin: adminId, p_motivo: motivo });
  if (error) throw new Error(`c7_reembolso_recusar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({ ok: true, status: "recusado", saldo_devolvido: data.saldo_devolvido === true });
}

async function devolverSaldo(supa: Supa, adminId: string, userId: string, valor: number | null) {
  const { data: perfil } = await supa.from("profiles").select("pix_key").eq("user_id", userId).maybeSingle();
  if (!String(perfil?.pix_key ?? "").trim()) {
    return json({ ok: false, motivo: "sem_chave_pix", mensagem: "Este vendedor não tem chave Pix cadastrada." });
  }
  const { data: s } = await supa.from("c7_saldos").select("saldo").eq("user_id", userId).maybeSingle();
  const saldo = Number(s?.saldo ?? 0);
  const v = r2(valor ?? saldo);
  if (!(v > 0) || v > saldo) return json({ ok: false, mensagem: `Valor inválido. Saldo Velo do vendedor: ${brl(saldo)}.` });
  const aberto = await abrirDevolucaoDeSaldo(supa, { userId, valor: v, motivo: "Devolução do Saldo Velo pelo admin", pedidoPeloVendedor: false });
  if (!aberto.ok) return json({ ok: false, mensagem: `Não deu para abrir a devolução: ${aberto.erro}` });
  return await enviarReembolso(supa, adminId, aberto.id, null);
}

// ── saques ──────────────────────────────────────────────────────────────────
async function saques(supa: Supa) {
  const { data } = await supa.from("c7_saques").select("id,valor,sacado_em,observacao,registrado_por,created_at")
    .order("sacado_em", { ascending: false }).limit(200);
  const [adiantado, sacado] = await Promise.all([
    somar(supa, "c7_reembolsos", "valor", (q) => q.eq("tipo", "pedido").eq("status", "enviado")),
    somar(supa, "c7_saques", "valor", (q) => q),
  ]);
  return { ok: true, linhas: (data ?? []).map((l: Record<string, unknown>) => ({ ...l, valor: Number(l.valor) })), adiantado, sacado, pendente: r2(adiantado - sacado) };
}

async function registrarSaque(supa: Supa, adminId: string, valor: number, data: string, observacao: string) {
  const v = r2(Number(valor));
  if (!(v > 0)) return json({ ok: false, mensagem: "Informe um valor maior que zero." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(Date.parse(data))) return json({ ok: false, mensagem: "Data inválida." });
  const { error } = await supa.from("c7_saques").insert({ valor: v, sacado_em: data, observacao: observacao.trim().slice(0, 500) || null, registrado_por: adminId });
  if (error) throw new Error(`c7_saques: ${error.message}`);
  return json({ ok: true });
}

// ── reembolsos de pedidos (venda cancelada/reembolsada no ML, rodada 5) ─────
// Separado dos reembolsos do plano (página Reembolsos das assinaturas). Aprovar →
// o valor volta ao Saldo Velo (c7_reembolso_venda_aprovar); recusar exige motivo.
async function reembolsosVenda(supa: Supa, filtro: string, pagina: number) {
  let q = supa.from("c7_reembolsos_venda")
    .select("id,user_id,compra_id,ml_order_id,ml_order_ids,valor,ml_situacao,ml_mudou_em,verificacao,status,motivo_recusa,decidido_em,created_at", { count: "exact" })
    .order("created_at", { ascending: filtro === "abertos" });
  if (filtro === "abertos") q = q.eq("status", "pendente");
  const { data, count } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  const linhas = (data ?? []) as Array<Record<string, unknown> & { user_id: string; compra_id: string }>;
  const ps = await perfis(supa, linhas.map((l) => l.user_id));
  const compras = new Map<string, Record<string, unknown>>();
  if (linhas.length) {
    const { data: cs } = await supa.from("c7_compras").select("id,c7_pedido_id,c7_status,valor_pago,total,flex,estado,cotacao,devolvida_ao_saldo_em,feita_em")
      .in("id", linhas.map((l) => l.compra_id));
    for (const c of cs ?? []) compras.set(c.id, c);
  }
  return {
    ok: true,
    total: count ?? 0,
    linhas: linhas.map((l) => {
      const c = compras.get(l.compra_id);
      const itens = Array.isArray((c?.cotacao as Record<string, unknown> | undefined)?.itens)
        ? ((c!.cotacao as { itens: Array<Record<string, unknown>> }).itens).map((i) => `${i.quantidade ?? 1}× ${i.nome ?? "Produto"}`)
        : [];
      return {
        ...l,
        valor: Number(l.valor),
        vendedor: vendedor(ps.get(l.user_id), l.user_id),
        compra: c ? {
          c7_pedido_id: c.c7_pedido_id, c7_status: c.c7_status, estado: c.estado, flex: c.flex === true,
          valor_pago: c.valor_pago === null ? null : Number(c.valor_pago),
          taxa_flex: Number((c.cotacao as Record<string, unknown> | null)?.taxa_flex ?? 0),
          itens, feita_em: c.feita_em, devolvida: !!c.devolvida_ao_saldo_em,
        } : null,
      };
    }),
  };
}

const MENSAGENS_VENDA: Record<string, string> = {
  nao_encontrado: "Pedido de reembolso não encontrado.",
  status_aprovado: "Este reembolso já foi aprovado.",
  status_recusado: "Este reembolso já foi recusado.",
  ja_devolvido: "O valor desta venda já voltou ao Saldo Velo do vendedor (C7 cancelou ou outro reembolso).",
  reembolso_pix_aberto: "Esta venda já tem um reembolso por PIX do fluxo antigo.",
  acima_do_pago: "O valor passa do que o vendedor pagou na C7.",
  compra_invalida: "A compra desta venda não confere.",
  sem_motivo: "Escreva o motivo da recusa: o vendedor vai ler.",
};

async function aprovarReembolsoVenda(supa: Supa, adminId: string, id: string) {
  const { data, error } = await supa.rpc("c7_reembolso_venda_aprovar", { p_id: id, p_admin: adminId });
  if (error) throw new Error(`c7_reembolso_venda_aprovar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_VENDA[data?.erro] ?? `Não deu: ${data?.erro}` });
  await supa.from("notifications").insert({
    user_id: data.user_id,
    title: "Reembolso aprovado",
    message: `${brl(Number(data.valor))} voltaram para o seu Saldo Velo. Você pode sacar por PIX quando quiser (Pedidos › Saldo Velo).`,
    type: "success",
    metadata: { origem: "c7-carteira", reembolso_venda_id: id },
  });
  return json({ ok: true, status: "aprovado", mensagem: `Aprovado: ${brl(Number(data.valor))} no Saldo Velo do vendedor.` });
}

async function recusarReembolsoVenda(supa: Supa, adminId: string, id: string, motivo: string) {
  const { data, error } = await supa.rpc("c7_reembolso_venda_recusar", { p_id: id, p_admin: adminId, p_motivo: motivo });
  if (error) throw new Error(`c7_reembolso_venda_recusar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_VENDA[data?.erro] ?? `Não deu: ${data?.erro}` });
  await supa.from("notifications").insert({
    user_id: data.user_id,
    title: "Reembolso não aprovado",
    message: `O reembolso que você pediu não foi aprovado. Motivo: ${motivo.trim().slice(0, 300)}`,
    type: "warning",
    metadata: { origem: "c7-carteira", reembolso_venda_id: id },
  });
  return json({ ok: true, status: "recusado" });
}

// ── modo de teste (só admin; nunca POST /pedidos) ───────────────────────────
async function testeCotacao(supa: Supa, catalogId: string | null) {
  let q = supa.from("catalog_products").select("id,title,c7_link_status,c7_product_id,variants,stock_quantity")
    .eq("c7_link_status", "ligado").eq("is_active", true).gt("stock_quantity", 0).not("c7_product_id", "is", null);
  if (catalogId) q = q.eq("id", catalogId);
  const { data } = await q.order("updated_at", { ascending: false }).limit(25);
  for (const p of (data ?? []) as Array<{ id: string; title: string; c7_link_status: string; c7_product_id: string; variants: unknown }>) {
    const lig = ligacaoDoItem(p as never, null);
    if (!lig) continue;
    const corpo = {
      marketplace: "mercadolivre" as const,
      pedido_externo: `teste-velo-${Date.now().toString(36)}`,
      flex: false,
      itens: [{ produto_id: lig.c7_product_id, ...(lig.c7_variation_id ? { variacao_id: lig.c7_variation_id } : {}), quantidade: 1 }],
    };
    const r = await cotarPedidoC7(corpo);
    if (!r.ok) return json({ ok: false, mensagem: `A C7 não cotou (${r.erro.codigo}): ${r.erro.mensagem}`, produto: p.title });
    return json({ ok: true, produto: p.title, cotacao: r.dados, mensagem: "Cotação feita na C7. Nada foi cobrado." });
  }
  return json({ ok: false, mensagem: "Nenhum produto ligado com estoque para cotar." });
}

async function testeRecarga(supa: Supa, adminId: string) {
  const r = await criarRecargaAvulsa(supa, adminId, 10, "teste");
  return json(r);
}

async function testeRecargaEstado(supa: Supa, adminId: string, id: string) {
  const { data } = await supa.from("c7_recargas").select(COLUNAS_RECARGA).eq("id", id).eq("user_id", adminId).maybeSingle();
  if (!data) return json({ ok: false, mensagem: "PIX não encontrado." }, 404);
  const { recarga } = await atualizarRecarga(supa, data as RecargaLinha);
  const { data: s } = await supa.from("c7_saldos").select("saldo").eq("user_id", adminId).maybeSingle();
  return json({ ok: true, recarga: vistaRecarga(recarga), saldo: Number(s?.saldo ?? 0) });
}

// ── Rodada 4: checklist e retirada dos não ligados ──────────────────────────
type ItemChecklist = { id: string; titulo: string; ok: boolean | null; detalhe: string };

async function checklist(supa: Supa, estado: Record<string, unknown> | null): Promise<ItemChecklist[]> {
  const [{ data: bot }, { data: faq }] = await Promise.all([
    supa.from("dropship_worker_settings").select("enabled").eq("id", true).maybeSingle(),
    supa.from("help_articles").select("content").eq("slug", "pos-venda-fluxo").maybeSingle(),
  ]);
  const botLigado = bot?.enabled !== false; // sem linha = ligado (como o dropship-worker lê)
  const faqNovo = /Pagar automaticamente/i.test(String(faq?.content ?? ""));
  return [
    { id: "bot", titulo: "Bot de compra desligado", ok: !botLigado, detalhe: botLigado ? "O bot ainda está ligado. Desligue antes de liberar para todos." : "Desligado." },
    { id: "faq", titulo: "FAQ do fluxo novo na Central", ok: faqNovo, detalhe: faqNovo ? "Artigos de pós-venda já falam do Saldo Velo." : "Peça à Lovable para aplicar a migration do FAQ (drizzle/rodada4)." },
    { id: "atlas", titulo: "atlas-chat publicado com os testes rodando", ok: null, detalhe: "Confira no relatório da Lovable (pacote @lovable.dev/ai-gateway)." },
    { id: "vip", titulo: "Preço VIP da API (usar_preco_vip)", ok: estado?.usar_preco_vip === true, detalhe: estado?.usar_preco_vip === true ? "Ligado." : "Desligado: o custo ainda é o DROPSHIPPING do scraper." },
    { id: "criar", titulo: "Produtos novos criados pela API (c7-<id>)", ok: estado?.criar_produtos_api === true, detalhe: estado?.criar_produtos_api === true ? "Ligado." : "Desligado. Simule antes de ligar." },
    { id: "scraper", titulo: "Scraper só de reserva", ok: estado?.scraper_so_reserva === true, detalhe: estado?.scraper_so_reserva === true ? "O scraper só roda com a API fora." : "O scraper ainda atualiza os produtos não ligados." },
    { id: "retirar", titulo: "Não ligados fora do catálogo (com aviso)", ok: !!estado?.retirada_nao_ligados_em, detalhe: estado?.retirada_nao_ligados_em ? `Feito em ${new Date(String(estado.retirada_nao_ligados_em)).toLocaleDateString("pt-BR")}.` : "Simule para ver quantos produtos e vendedores." },
    { id: "todos", titulo: "Compra pela API para todos", ok: estado?.compra_api === "todos", detalhe: `Agora: ${estado?.compra_api ?? "desligada"}.` },
    { id: "auto", titulo: "Reembolso automático continua desligado", ok: estado?.reembolso_automatico !== true, detalhe: estado?.reembolso_automatico === true ? "Está ligado: desligue." : "Desligado." },
  ];
}

async function desligarBot(supa: Supa) {
  const { error } = await supa.from("dropship_worker_settings").upsert({ id: true, enabled: false }, { onConflict: "id" });
  if (error) throw new Error(`dropship_worker_settings: ${error.message}`);
  console.log("[c7-carteira-admin] bot de compra desligado");
  return json({ ok: true, mensagem: "Bot de compra desligado." });
}

/**
 * Tira do catálogo (is_active = false, nunca mexe em is_blocked) os produtos C7
 * ativos que não estão ligados à API, e avisa quem anuncia algum deles.
 * simular: só conta. Os anúncios no Mercado Livre não são pausados por aqui.
 */
async function retirarNaoLigados(supa: Supa, simular: boolean) {
  const produtos = await lerTodos<{ id: string; external_id: string; title: string }>((de, ate) =>
    supa.from("catalog_products").select("id,external_id,title").eq("source", "c7drop").eq("is_active", true).or(FILTRO_NAO_LIGADO).range(de, ate));
  const chaves = [...new Set(produtos.flatMap((p) => [p.id, p.external_id]).filter(Boolean))];
  const pubs: Array<{ user_id: string; catalog_product_id: string }> = [];
  for (let i = 0; i < chaves.length; i += 200) {
    const { data } = await supa.from("user_publications").select("user_id,catalog_product_id").in("catalog_product_id", chaves.slice(i, i + 200));
    pubs.push(...((data ?? []) as typeof pubs));
  }
  const porUsuario = new Map<string, number>();
  for (const p of pubs) porUsuario.set(p.user_id, (porUsuario.get(p.user_id) ?? 0) + 1);
  const resumoRetirada = {
    produtos: produtos.length,
    anuncios: pubs.length,
    vendedores: porUsuario.size,
    exemplos: produtos.slice(0, 8).map((p) => p.title),
  };
  if (simular) return json({ ok: true, simulado: true, ...resumoRetirada });
  if (produtos.length === 0) return json({ ok: true, ...resumoRetirada, mensagem: "Nenhum produto para retirar." });

  const ids = produtos.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supa.from("catalog_products").update({ is_active: false, updated_at: new Date().toISOString() }).in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`catalog_products: ${error.message}`);
  }
  const avisos = [...porUsuario.entries()].map(([userId, n]) => ({
    user_id: userId,
    title: "Produtos saíram do catálogo Velo",
    message: `${n === 1 ? "Um produto que você anuncia saiu" : `${n} produtos que você anuncia saíram`} do catálogo Velo: a C7 não vende mais pela integração. Seus anúncios continuam no Mercado Livre; se vender, compre pelo botão "Comprar no fornecedor" do pedido. Se preferir, pause o anúncio em Publicações.`,
    type: "warning",
    metadata: { origem: "c7-retirada-nao-ligados" },
  }));
  for (let i = 0; i < avisos.length; i += 500) await supa.from("notifications").insert(avisos.slice(i, i + 500));
  await supa.from("c7_sync_state").update({ retirada_nao_ligados_em: new Date().toISOString() }).eq("id", 1);
  console.log("[c7-carteira-admin] retirada dos não ligados", JSON.stringify({ produtos: produtos.length, vendedores: porUsuario.size }));
  return json({ ok: true, ...resumoRetirada, mensagem: `${produtos.length} produtos saíram do catálogo; ${porUsuario.size} vendedores avisados.` });
}

async function lerTodos<T>(montar: (de: number, ate: number) => Promise<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar(de, de + 999);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if ((data?.length ?? 0) < 1000) break;
  }
  return out;
}

// ── interruptores ───────────────────────────────────────────────────────────
async function interruptor(supa: Supa, campo: string, valor: unknown) {
  let mudanca: Record<string, unknown>;
  if (campo === "compra_api" && ["desligada", "admin", "todos"].includes(String(valor))) mudanca = { compra_api: String(valor) };
  else if (campo === "reembolso_automatico" && typeof valor === "boolean") mudanca = { reembolso_automatico: valor };
  else if (campo === "reembolso_teto_diario" && Number(valor) >= 0 && Number(valor) <= 100000) mudanca = { reembolso_teto_diario: r2(Number(valor)) };
  else if (["usar_preco_vip", "criar_produtos_api", "scraper_so_reserva"].includes(campo) && typeof valor === "boolean") mudanca = { [campo]: valor };
  else return json({ ok: false, mensagem: "Valor inválido." }, 400);
  const { error } = await supa.from("c7_sync_state").update(mudanca).eq("id", 1);
  if (error) throw new Error(`c7_sync_state: ${error.message}`);
  console.log("[c7-carteira-admin] interruptor", campo, JSON.stringify(mudanca));
  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const quem = await quemChama(req, supa);
  if (!quem) return json({ ok: false, mensagem: "Acesso restrito" }, 403);
  // deno-lint-ignore no-explicit-any -- corpo livre por ação
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  const b = (await req.json().catch(() => ({}))) as Record<string, any>;
  const acao = String(b.acao ?? (quem.tipo === "cron" ? "conferir" : ""));
  const pagina = Math.max(0, Math.min(1000, Number(b.pagina ?? 0) || 0));
  try {
    if (acao === "conferir") return json({ ok: true, conferencia: await conferir(supa) });
    if (quem.tipo !== "admin") return json({ ok: false, mensagem: "Só admin" }, 403);
    const adminId = quem.id;
    switch (acao) {
      case "resumo": return json(await resumo(supa));
      case "saldos": return json(await saldos(supa, String(b.busca ?? ""), pagina));
      case "livro": return json(await livro(supa, b.user_id ? String(b.user_id) : null, b.tipo ? String(b.tipo) : null, String(b.busca ?? ""), pagina));
      case "reembolsos": return json(await reembolsos(supa, b.filtro === "todos" ? "todos" : "abertos", pagina));
      case "enviar_reembolso": return await enviarReembolso(supa, adminId, String(b.id), b.valor === undefined || b.valor === null ? null : Number(b.valor));
      case "marcar_reembolso": return await marcarReembolso(supa, adminId, String(b.id), b.enviado === true, b.ref ? String(b.ref) : null);
      case "recusar_reembolso": return await recusarReembolso(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "devolver_saldo": return await devolverSaldo(supa, adminId, String(b.user_id), b.valor === undefined || b.valor === null ? null : Number(b.valor));
      case "saques": return json(await saques(supa));
      case "registrar_saque": return await registrarSaque(supa, adminId, Number(b.valor), String(b.data ?? ""), String(b.observacao ?? ""));
      case "interruptor": return await interruptor(supa, String(b.campo), b.valor);
      case "reembolsos_venda": return json(await reembolsosVenda(supa, b.filtro === "todos" ? "todos" : "abertos", pagina));
      case "aprovar_reembolso_venda": return await aprovarReembolsoVenda(supa, adminId, String(b.id));
      case "recusar_reembolso_venda": return await recusarReembolsoVenda(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "teste_cotacao": return await testeCotacao(supa, b.produto_id ? String(b.produto_id) : null);
      case "teste_recarga": return await testeRecarga(supa, adminId);
      case "teste_recarga_estado": return await testeRecargaEstado(supa, adminId, String(b.id));
      case "desligar_bot": return await desligarBot(supa);
      case "retirar_nao_ligados": return await retirarNaoLigados(supa, b.simular !== false);
      default: return json({ ok: false, mensagem: "Ação desconhecida" }, 400);
    }
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-carteira-admin] erro:", msg);
    return json({ ok: false, mensagem: msg }, 500);
  }
});
