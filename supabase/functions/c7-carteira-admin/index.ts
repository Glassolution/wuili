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
//  • enviar_reembolso { id, valor? }        → PIX automático pela ValidaPay: DESLIGADO desde 22/12/2026 (a ValidaPay
//                                             só paga a própria conta da Velo). O código fica para um serviço futuro
//                                             de PIX para terceiros (secret C7_PIX_TERCEIROS = "ligado").
//  • marcar_pago { id, e2e, confirmar_alto? } → saque/reembolso pago à mão: exige o ID E2E do comprovante (único),
//                                             valor travado, acima de R$ 500 pede confirmar_alto (c7_saque_marcar_pago).
//  • marcar_nao_pago { id, motivo }         → saque não pago: volta ao disponível e avisa (c7_saque_marcar_nao_pago).
//  • validapay_retirar { dia }              → saca da ValidaPay para a conta da Velo (mesma titularidade) o total
//                                             marcado como pago naquela semana; uma vez por semana; precisa do
//                                             secret VALIDAPAY_SAQUE_CHAVE_PIX (chave Pix da conta da Velo).
//  • marcar_reembolso { id, enviado, ref? } → resolve um PIX de resultado incerto
//                                              depois de conferir na ValidaPay.
//  • recusar_reembolso { id, motivo }
//  • devolver_saldo { user_id, valor? }     → abre o saque do Saldo Velo (em saque); o admin paga e marca como pago.
//  • saques / registrar_saque { valor, data, observacao }
//  • interruptor { campo, valor }           → reembolso_automatico / credito_automatico (o teto diário saiu na 0108).
//  • publico { grupos, usuarios }           → quem vê a compra pela API (0108): grupos admin/base/pro/business +
//                                             vendedores escolhidos; nenhum = desligada; os três planos = todos.
//  • buscar_vendedor { busca }              → vendedores pelo e-mail (até 10), para a lista do público.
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
//  • saques_semana                         → saques abertos agrupados pelo dia de pagamento (sexta; pedido
//                até quinta entra na semana), com o total.
//  • pagar_saques_semana { dia }            → desligado (saque manual): responde com o aviso.
//  • retirar_nao_ligados { simular }        → tira do catálogo os C7 não ligados, pausa os anúncios
//                deles no ML (motivo velo_fora_do_catalogo, não volta sozinho) e avisa cada anúncio.
//  • interruptor também aceita usar_preco_vip, criar_produtos_api e scraper_so_reserva.
//  • resumo traz o checklist da Rodada 4 e os reembolsos de pedidos abertos.
//  • desfazer_retirada { simular }          → volta ao catálogo os produtos da última retirada e devolve
//                                             os anúncios pausados por velo_fora_do_catalogo ao motivo
//                                             velo_out_of_stock (o ml-sync-stock reativa os que têm estoque).
//
// Saldo a entrar e lote (20/12/2026):
//  • creditos { filtro: a_entrar|todos, pagina } → créditos que a C7 deve (reembolso de venda
//                                              aprovado, C7 cancelou, produto errado/indisponível).
//  • credito_creditado { id }               → "C7 creditou": passa do "a entrar" para o disponível.
//  • credito_cancelar { id, motivo }        → a C7 não vai creditar; o vendedor é avisado.
//  • buscar_compra { busca }                → acha a compra pelo ETQ ou pela venda do ML.
//  • abrir_credito { compra_id, origem, valor, observacao } → produto errado ou indisponível.
//  • registrar_guardado { compra_id, observacao } → devolução sem defeito: produto guardado na
//                                              C7 por 60 dias (não gera dinheiro).
//
// Colchão da Velo (24/12/2026, 0110): dinheiro da Velo na carteira da C7 que paga o reembolso de
// venda na hora; a C7 devolve depois (sozinha ou pela lista mensal).
//  • aprovar_reembolso_venda { id }         → consulta o pedido na C7 na hora (não despachado) e aprova:
//                                              o colchão paga; se não cobre, fica "a entrar".
//  Colchão (0112, 28/12/2026): é o Saldo Velo disponível da conta em c7_sync_state.colchao_user_id.
//  Recarga normal dela é o aporte; o valor já está em soma_saldos e não é somado de novo.
//  • pagar_com_colchao { id }               → crédito de reembolso de venda que esperava → pago pelo colchão.
//  • adiantados { filtro }                  → lista (este_mes | mes_passado | abertos | encerrados) com o
//                                              texto para copiar e mandar à C7 uma vez por mês.
//  • adiantado_creditado { id }             → "C7 creditou": o valor volta ao colchão.
//  • adiantado_perdido { id, motivo }       → prejuízo da Velo.
//  A Lista para o Caio (diária) saiu; os créditos a entrar têm o próprio texto para copiar.
//
// Dinheiro só se move pelas funções do banco (c7_lancar e c7_reembolso_*: trava,
// chave única, livro). Um PIX com erro de rede fica "enviando" (não reenvia sozinho).
import { vendedoresComPlano } from "../_shared/planoDoVendedor.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { authenticateCronRequest } from "../_shared/cron-auth.ts";
import { C7SemChave, cotarPedidoC7, lerCarteiraC7 } from "../_shared/c7Api.ts";
import { ligacaoDoItem } from "../_shared/c7Compra.ts";
import { abrirDevolucaoDeSaldo, avisarAdmins, etqDaCompra } from "../_shared/c7CompraBanco.ts";
import { abertosPorVaga, atualizarRecarga, COLUNAS_RECARGA, criarRecargaAvulsa, type RecargaLinha, vistaRecarga } from "../_shared/c7CompraFluxo.ts";
import { MAX_PENDENTES_POR_CHAVE, nomeDaChave, nomeDoSegredo, vagasDeRecarga, vagasSemSegredo } from "../_shared/c7Chaves.ts";
import { diaDoSaque, textoDoDia } from "../_shared/c7Lote.ts";
import { conferirPedidoNaC7, pedidoDespachado } from "../_shared/c7PedidoAgora.ts";
import { avisarAprovado } from "../_shared/c7ReembolsoVenda.ts";
import { FILTRO_NAO_LIGADO } from "../_shared/c7Sync.ts";
import { normalizarE2e } from "../_shared/c7E2e.ts";
import { GRUPOS_PUBLICO, lerPublico, modoDoPublico, normalizarPublico, publicoTodos, textoDoPublico } from "../_shared/c7Publico.ts";
import { mlFetch } from "../_shared/mlClient.ts";
import { getSellerAccessToken } from "../_shared/mlSellerToken.ts";
import { codigoDoErro, consultarSaquePix, sacarPix, ValidaPayError } from "../_shared/validapay.ts";
import { chaveParaTela, deduzirTipo, paraValidaPay, TIPOS_CHAVE_PIX, tipoDoPerfil } from "../_shared/chavePix.ts";

// PIX para terceiros pela ValidaPay: não existe hoje (22/12/2026). Fica desligado até um serviço
// futuro; ligar só com o secret C7_PIX_TERCEIROS = "ligado" e depois de revisar o enviarPix.
const pixTerceirosLigado = () => Deno.env.get("C7_PIX_TERCEIROS") === "ligado";
const MSG_SAQUE_MANUAL = "Os saques e reembolsos agora são pagos à mão: faça o PIX no banco e use Marcar como pago com o ID da transação (E2E).";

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
const TIPOS_LIVRO = ["recarga", "estorno_recarga", "pedido", "pedido_volta", "devolucao_pix", "devolucao_volta", "ajuste", "reembolso_venda", "colchao_adiantamento", "colchao_recuperacao"];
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
  const [cart, somaRpc, adiantado, sacado, reservadaRpc, aEntrarRpc, emSaqueRpc, livroRpc, totaisRpc, estadoRpc, colchaoRpc] = await Promise.all([
    lerCarteiraC7(),
    supa.rpc("c7_soma_saldos"),
    // Adiantado: PIX que a Velo já pagou pela ValidaPay com dinheiro que está na carteira da C7
    // (reembolso de pedido e, desde 22/12, saque do Saldo Velo).
    somar(supa, "c7_reembolsos", "valor", (q) => q.in("tipo", ["pedido", "saldo"]).eq("status", "enviado")),
    somar(supa, "c7_saques", "valor", (q) => q),
    supa.rpc("c7_soma_reservada"),
    supa.rpc("c7_soma_a_entrar"),
    supa.rpc("c7_soma_em_saque"),
    supa.rpc("c7_conferir_livro"),
    supa.rpc("c7_totais_carteira"),
    supa.from("c7_sync_state").select("credito_automatico,carteira_base").eq("id", 1).maybeSingle(),
    supa.rpc("c7_colchao_resumo"),
  ]);
  const col = (colchaoRpc?.data ?? {}) as Record<string, number> & { conta_user_id?: string | null };
  const contaColchao = col.conta_user_id ?? null;
  const colchao = {
    conta: contaColchao ? vendedor((await perfis(supa, [contaColchao])).get(contaColchao), contaColchao) : null,
    disponivel: Number(col.disponivel ?? 0), minimo: Number(col.minimo ?? 100), c7_deve: Number(col.c7_deve ?? 0),
    abertos: Number(col.abertos ?? 0), antigos: Number(col.antigos ?? 0), perdido: Number(col.perdido ?? 0),
  };
  // Livro-caixa por vendedor (0107): disponível = soma do livro; saque aberto com débito e sem volta.
  const lv = (livroRpc?.data ?? {}) as { ok?: boolean; colchao?: { ok: boolean; saldo: number; livro: number }; vendedores?: number; divergentes?: Array<{ user_id: string; saldo: number; livro: number; diferenca: number }>; saques_inconsistentes?: Array<{ id: string; user_id: string; valor: number; problema: string }> };
  const psLivro = await perfis(supa, [...(lv.divergentes ?? []).map((d) => d.user_id), ...(lv.saques_inconsistentes ?? []).map((s) => s.user_id)]);
  const livroCaixa = {
    ok: livroRpc?.error ? null : lv.ok === true,
    vendedores: Number(lv.vendedores ?? 0),
    colchao_ok: lv.colchao ? lv.colchao.ok === true : null,
    divergentes: (lv.divergentes ?? []).slice(0, 30).map((d) => ({ ...d, saldo: Number(d.saldo), livro: Number(d.livro), diferenca: Number(d.diferenca), nome: vendedor(psLivro.get(d.user_id), d.user_id).nome })),
    saques_inconsistentes: (lv.saques_inconsistentes ?? []).slice(0, 30).map((s) => ({ ...s, valor: Number(s.valor), nome: vendedor(psLivro.get(s.user_id), s.user_id).nome })),
  };
  // "C7 creditou" automático: o que a carteira tem acima do que a Velo explica (ver c7-compras-cron).
  const tt = (totaisRpc?.data ?? {}) as Record<string, number>;
  const baseCarteira = estadoRpc?.data?.carteira_base === null || estadoRpc?.data?.carteira_base === undefined ? null : Number(estadoRpc.data.carteira_base);
  const residuo = cart.ok ? r2(Number(cart.dados.saldo) - Number(tt.recargas ?? 0) + Number(tt.compras ?? 0) - Number(tt.creditados ?? 0) + Number(tt.retiradas ?? 0)) : null;
  const somaSaldos = Number(somaRpc?.data ?? 0);
  // Reservado para os lotes (na fila ou enviando): ainda está na carteira da C7 e já tem dono.
  const emPedidos = r2(Number(reservadaRpc?.data ?? 0));
  // Em saque: saque pedido, PIX ainda não confirmado (saiu do disponível, continua na carteira da C7).
  const emSaque = r2(Number(emSaqueRpc?.data ?? 0));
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
    em_saque: emSaque,
    // O que a C7 ainda vai creditar (não entra na conta: só vira disponível quando o admin marca).
    a_entrar: r2(Number(aEntrarRpc?.data ?? 0)),
    adiantado,
    sacado,
    pendente_c7: pendenteC7,
    // Saldo Velo da conta do colchão (0112): já está dentro de soma_saldos.
    colchao,
    // Trava = disponível + reservado (lotes e saques em andamento). O "a entrar" nunca conta.
    menor: carteira !== null && carteira + 0.009 < r2(somaSaldos + emPedidos + emSaque),
    livro: livroCaixa,
    credito_auto: {
      ligado: estadoRpc?.data?.credito_automatico === true,
      sem_par: residuo !== null && baseCarteira !== null ? r2(residuo - baseCarteira) : null,
    },
    em: new Date().toISOString(),
  };
}

async function conferir(supa: Supa) {
  // Fecha os PIX que ficaram em processamento na ValidaPay antes de conferir.
  await conferirSaquesValidaPay(supa, null).catch(() => null);
  const c = await conferencia(supa);
  await supa.from("c7_sync_state").update({ conferencia_em: c.em, conferencia: c }).eq("id", 1);
  if (!c.ok) {
    await avisarAdmins(supa, "c7-conferencia-falhou", 20, "Conferência da carteira C7 falhou",
      `Não deu para ler a carteira da C7 (${c.erro}). Confira na página Carteira C7.`);
  } else if (c.menor) {
    await avisarAdmins(supa, "c7-conferencia-menor", 20, "Carteira C7 menor que os Saldos Velo",
      `A carteira da C7 tem ${brl(c.carteira_c7 ?? 0)}; os Saldos Velo disponíveis somam ${brl(c.soma_saldos)}, o reservado para os lotes ${brl(c.em_pedidos)} e os saques em andamento ${brl(c.em_saque)}. Veja a página Carteira C7.`);
  }
  if (c.livro.ok === false) {
    await avisarAdmins(supa, "c7-livro-diverge", 20, "Saldo Velo fora do livro-caixa",
      `${c.livro.divergentes.length} vendedor(es) com saldo diferente da soma do livro e ${c.livro.saques_inconsistentes.length} saque(s) sem o lançamento certo.${c.livro.colchao_ok === false ? " Os adiantamentos do colchão também não batem com os lançamentos." : ""} Veja a Conferência na Carteira C7 antes de pagar saques.`);
  }
  const antigos = await creditosAntigos(supa);
  if (antigos.quantidade > 0) {
    await avisarAdmins(supa, "c7-creditos-antigos", 20, "Créditos da C7 parados há mais de 15 dias",
      `${antigos.quantidade} crédito(s) somando ${brl(antigos.valor)} esperam a C7 creditar há mais de 15 dias. Decida em Carteira C7 › Pendências.`);
  }
  return c;
}

// ── resumo ──────────────────────────────────────────────────────────────────
async function resumo(supa: Supa) {
  const [{ data: estado }, conf, { count: abertos }, { count: incertos }, { count: vendaAbertos }] = await Promise.all([
    supa.from("c7_sync_state").select("compra_api,reembolso_automatico,credito_automatico,conferencia_em,conferencia,reserva_ativa,usar_preco_vip,criar_produtos_api,scraper_so_reserva,retirada_nao_ligados_em").eq("id", 1).maybeSingle(),
    conferencia(supa),
    supa.from("c7_reembolsos").select("id", { count: "exact", head: true }).in("status", ["pendente", "falhou"]),
    supa.from("c7_reembolsos").select("id", { count: "exact", head: true }).eq("status", "enviando"),
    supa.from("c7_reembolsos_venda").select("id", { count: "exact", head: true }).eq("status", "pendente"),
  ]);
  const pub = await lerPublico(supa);
  const ps = await perfis(supa, pub.usuarios);
  return {
    ok: true,
    interruptores: {
      compra_api: modoDoPublico(pub),
      publico: {
        grupos: pub.grupos,
        usuarios: pub.usuarios.map((id) => vendedor(ps.get(id), id)),
        texto: textoDoPublico(pub),
        todos: publicoTodos(pub),
      },
      reembolso_automatico: estado?.reembolso_automatico === true,
      credito_automatico: estado?.credito_automatico === true,
      api_fora: estado?.reserva_ativa === true,
      usar_preco_vip: estado?.usar_preco_vip === true,
      criar_produtos_api: estado?.criar_produtos_api === true,
      scraper_so_reserva: estado?.scraper_so_reserva === true,
      retirada_nao_ligados_em: estado?.retirada_nao_ligados_em ?? null,
    },
    checklist: await checklist(supa, estado ?? null, pub),
    reembolsos_venda_abertos: vendaAbertos ?? 0,
    creditos: await resumoCreditos(supa),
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

/** Texto amigável para a recusa da ValidaPay (o detalhe técnico vai junto, curto). */
function mensagemDaValidaPay(status: number, msg: string): string {
  if (msg === "OWNERSHIP_MISMATCH") return "A ValidaPay só permite saque para chave Pix do mesmo CPF/CNPJ da conta da Velo (OWNERSHIP_MISMATCH).";
  if (msg === "INSUFFICIENT_BALANCE") return "Sem saldo disponível na conta ValidaPay da Velo.";
  if (msg === "DAILY_LIMIT_EXCEEDED") return "Passou do limite diário de saque da ValidaPay.";
  if (msg === "INVALID_PIX_KEY" || msg === "PIX_KEY_NOT_FOUND") return "A chave Pix do vendedor não foi aceita (inválida ou não encontrada).";
  if (status === 403) return "A ValidaPay não autorizou o envio. Confira a permissão de PIX de saída da conta.";
  if (status === 401) return "A ValidaPay recusou a chave de acesso (401). Confira a VALIDAPAY_API_KEY.";
  if (status === 400 || status === 422) return `A ValidaPay recusou os dados do PIX (chave Pix ou valor): ${msg.slice(0, 160)}`;
  return `A ValidaPay recusou o PIX (${status}): ${msg.slice(0, 160)}`;
}

/** Aprova e manda o PIX. Erro de rede/5xx: o resultado fica incerto ("enviando") para conferir. */
type ResultadoPix = { ok: boolean; http?: number; status?: string; motivo?: string; mensagem?: string; valor?: number };

/** Manda um PIX de reembolso/saque (uma linha de c7_reembolsos). Sem resposta da ValidaPay = incerto: nunca reenvia. */
async function enviarPix(supa: Supa, adminId: string, id: string, valor: number | null): Promise<ResultadoPix> {
  if (!pixTerceirosLigado()) return { ok: false, motivo: "manual", mensagem: MSG_SAQUE_MANUAL };
  const { data: r } = await supa.from("c7_reembolsos").select("id,user_id,tipo,valor,motivo").eq("id", id).maybeSingle();
  if (!r) return { ok: false, http: 404, mensagem: MENSAGENS.nao_encontrado };
  const { data: perfil } = await supa.from("profiles").select("pix_key,pix_key_type").eq("user_id", r.user_id).maybeSingle();
  const chave = String(perfil?.pix_key ?? "").trim();
  // Formato da ValidaPay (CPF/CNPJ só dígitos, telefone +55…, tipo da chave): ver chavePix.ts.
  const destino = paraValidaPay(chave, perfil?.pix_key_type ?? null);
  if (!chave || !destino) {
    await avisarSemChave(supa, r.user_id, Number(r.valor), r.id);
    await supa.from("c7_reembolsos").update({ erro: chave ? "chave Pix inválida; vendedor avisado" : "sem chave Pix; vendedor avisado", updated_at: new Date().toISOString() })
      .eq("id", id).in("status", ["pendente", "falhou"]);
    return { ok: false, motivo: "sem_chave_pix", mensagem: MENSAGENS.sem_chave_pix };
  }
  const { data: ini, error } = await supa.rpc("c7_reembolso_iniciar", { p_id: id, p_admin: adminId, p_valor: valor, p_pix_chave: chave, p_automatico: false });
  if (error) throw new Error(`c7_reembolso_iniciar: ${error.message}`);
  if (!ini?.ok) return { ok: false, motivo: ini?.erro, mensagem: MENSAGENS[ini?.erro] ?? `Não deu: ${ini?.erro}` };

  const valorPix = Number(ini.valor);
  try {
    const saque = await sacarPix({ amount: valorPix, pixKey: destino.pixKey, pixKeyType: destino.pixKeyType });
    if (saque.status === "CONFIRMED") {
      await supa.rpc("c7_reembolso_concluir", { p_id: id, p_enviado: true, p_ref: saque.withdrawalId || null, p_resposta: saque, p_erro: null, p_admin: adminId });
      return { ok: true, status: "enviado", valor: valorPix };
    }
    if (saque.status === "ERROR") {
      await supa.rpc("c7_reembolso_concluir", { p_id: id, p_enviado: false, p_ref: null, p_resposta: saque, p_erro: "ValidaPay: saque com ERROR", p_admin: adminId });
      return { ok: false, motivo: "falhou", mensagem: "A ValidaPay não concluiu o PIX. Nada foi enviado." };
    }
    // PROCESSING: a ValidaPay ainda está processando. Fica "enviando" (em saque) com o id;
    // conferirSaquesValidaPay confirma depois (Pagar todos, conferência diária).
    await supa.from("c7_reembolsos").update({
      validapay_ref: saque.withdrawalId || null, validapay_resposta: saque,
      erro: "processando na ValidaPay", updated_at: new Date().toISOString(),
    }).eq("id", id).eq("status", "enviando");
    return { ok: true, status: "processando", valor: valorPix, mensagem: "PIX em processamento na ValidaPay. A Velo confere e confirma sozinha." };
  } catch (e) {
    const status = e instanceof ValidaPayError ? e.status : 0;
    const codigo = codigoDoErro(e);
    const msg = codigo || (e instanceof Error ? e.message : String(e));
    // 409, 408, 429 e DUPLICATE_OUTBOUND_TRANSACTION: pode ser o mesmo PIX repetido → incerto.
    const recusadoDeVez = status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429 &&
      codigo !== "DUPLICATE_OUTBOUND_TRANSACTION";
    if (recusadoDeVez) {
      // Falha definitiva: nada saiu. Saque do Saldo Velo volta sozinho ao disponível (com aviso);
      // reembolso de pedido fica "falhou" para tentar de novo.
      const motivoErro = mensagemDaValidaPay(status, msg);
      const { data: fim } = await supa.rpc("c7_reembolso_concluir", { p_id: id, p_enviado: false, p_ref: null, p_resposta: null, p_erro: `ValidaPay ${status}: ${motivoErro}`, p_admin: adminId });
      if (status === 403) {
        await avisarAdmins(supa, "validapay-pix-saida-403", 6, "ValidaPay não autorizou o PIX de saída",
          "A ValidaPay respondeu 403 ao enviar um PIX. Confira a permissão de PIX de saída (transferências) da conta na ValidaPay.");
      }
      const voltou = fim?.saldo_devolvido === true;
      return {
        ok: false,
        motivo: status === 403 ? "nao_autorizado" : "falhou",
        mensagem: `${motivoErro} Nada foi enviado.${voltou ? " O valor voltou para o saldo disponível do vendedor, que foi avisado." : " Dá para tentar de novo ou recusar."}`,
      };
    }
    await supa.from("c7_reembolsos").update({ erro: `resultado incerto (${status || "rede"}): ${msg}`.slice(0, 500), updated_at: new Date().toISOString() })
      .eq("id", id).eq("status", "enviando");
    await avisarAdmins(supa, `c7-reembolso-incerto-${id}`, 24, "PIX de reembolso sem confirmação",
      `O PIX de ${brl(valorPix)} (reembolso ${id}) não teve resposta da ValidaPay. Confira lá e marque como enviado ou como falhou na Carteira C7.`);
    return { ok: false, motivo: "incerto", mensagem: "A ValidaPay não respondeu. Confira na ValidaPay se o PIX saiu e marque como enviado ou como falhou. Não reenvie antes disso." };
  }
}

async function enviarReembolso(supa: Supa, adminId: string, id: string, valor: number | null) {
  const { http, ...r } = await enviarPix(supa, adminId, id, valor);
  return json(r, http ?? 200);
}

// ── saque semanal (21/12/2026) ──────────────────────────────────────────────
// Pedido de saque até quinta é pago na sexta (diaDoSaque). A aba agrupa os saques
// abertos pelo dia de pagamento, com o total, e "Pagar todos" manda os PIX do grupo.
type SaqueAberto = {
  id: string; user_id: string; valor: number; status: string; erro: string | null; created_at: string;
  pix_chave: string | null; pix_chave_tipo: string | null; e2e_id: string | null; pago_em: string | null; pago_por: string | null;
};

/** Chave do momento do pedido, com máscara para conferir e no formato para colar no banco. */
function chaveDoSaque(chave: string | null, tipo: string | null) {
  if (!chave) return { tela: null, copiar: null, tipo: null };
  const t = tipoDoPerfil(tipo, chave);
  return {
    tela: chaveParaTela(t, chave),
    copiar: paraValidaPay(chave, tipo)?.pixKey ?? chave.trim(),
    tipo: TIPOS_CHAVE_PIX.find((x) => x.valor === t)?.rotulo ?? null,
  };
}

async function saquesSemana(supa: Supa) {
  // Abertos (em saque) e os pagos/não pagos das últimas 5 semanas (total pago para comparar com o extrato).
  const desde = new Date(Date.now() - 35 * 86_400_000).toISOString();
  const { data } = await supa.from("c7_reembolsos").select("id,user_id,valor,status,erro,created_at,pix_chave,pix_chave_tipo,e2e_id,pago_em,pago_por")
    .eq("tipo", "saldo").or(`status.in.(pendente,falhou,enviando),and(status.in.(enviado,recusado),created_at.gte.${desde})`)
    .order("created_at").limit(1000);
  const linhas = (data ?? []) as SaqueAberto[];
  const ps = await perfis(supa, [...linhas.map((l) => l.user_id), ...linhas.map((l) => l.pago_por ?? "")]);
  const { data: rets } = await supa.from("c7_validapay_retiradas").select("semana,valor,status,erro,created_at").gte("semana", desde.slice(0, 10));
  const retiradas = new Map<string, Record<string, unknown>>();
  for (const r of rets ?? []) retiradas.set(String(r.semana), r);
  const grupos = new Map<string, SaqueAberto[]>();
  for (const l of linhas) {
    const dia = diaDoSaque(new Date(l.created_at));
    grupos.set(dia, [...(grupos.get(dia) ?? []), l]);
  }
  const hojeSp = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);
  const soma = (ls: SaqueAberto[]) => r2(ls.reduce((a, l) => a + Number(l.valor), 0));
  const abertos = (l: SaqueAberto) => ["pendente", "enviando", "falhou"].includes(l.status);
  return {
    ok: true,
    validapay_saque_configurado: !!Deno.env.get("VALIDAPAY_SAQUE_CHAVE_PIX"),
    grupos: [...grupos.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([dia, ls]) => ({
      dia,
      dia_texto: textoDoDia(dia),
      vencido: dia < hojeSp && ls.some(abertos),
      hoje: dia === hojeSp,
      total_a_pagar: soma(ls.filter(abertos)),
      a_pagar: ls.filter(abertos).length,
      total_pago: soma(ls.filter((l) => l.status === "enviado")),
      pagos: ls.filter((l) => l.status === "enviado").length,
      retirada_validapay: retiradas.get(dia) ?? null,
      linhas: ls.map((l) => ({
        id: l.id,
        valor: Number(l.valor),
        status: l.status,
        erro: l.erro,
        pedido_em: l.created_at,
        chave: chaveDoSaque(l.pix_chave, l.pix_chave_tipo),
        e2e_id: l.e2e_id,
        pago_em: l.pago_em,
        pago_por: l.pago_por ? vendedor(ps.get(l.pago_por), l.pago_por).nome : null,
        vendedor: vendedor(ps.get(l.user_id), l.user_id),
      })),
    })),
  };
}

/**
 * PIX que ficaram PROCESSING na ValidaPay: consulta o saque e fecha (CONFIRMED → enviado;
 * ERROR → falha definitiva, saque volta ao disponível). Sem resposta: continua em saque.
 */
async function conferirSaquesValidaPay(supa: Supa, adminId: string | null) {
  const { data } = await supa.from("c7_reembolsos").select("id,validapay_ref")
    .eq("status", "enviando").not("validapay_ref", "is", null).limit(50);
  const r = { confirmados: 0, com_erro: 0, processando: 0 };
  for (const l of (data ?? []) as Array<{ id: string; validapay_ref: string }>) {
    try {
      const s = await consultarSaquePix(l.validapay_ref);
      if (s.status === "CONFIRMED") {
        await supa.rpc("c7_reembolso_concluir", { p_id: l.id, p_enviado: true, p_ref: l.validapay_ref, p_resposta: s, p_erro: null, p_admin: adminId });
        r.confirmados++;
      } else if (s.status === "ERROR") {
        await supa.rpc("c7_reembolso_concluir", { p_id: l.id, p_enviado: false, p_ref: null, p_resposta: s, p_erro: "ValidaPay: saque com ERROR", p_admin: adminId });
        r.com_erro++;
      } else r.processando++;
    } catch {
      r.processando++;
    }
  }
  return r;
}

/** Paga os saques de um dia (e os atrasados de antes), um PIX por vez, até 90 s por chamada. */
async function pagarSaquesSemana(supa: Supa, adminId: string, dia: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return json({ ok: false, mensagem: "Dia inválido." }, 400);
  await conferirSaquesValidaPay(supa, adminId);
  const { data } = await supa.from("c7_reembolsos").select("id,valor,created_at")
    .eq("tipo", "saldo").in("status", ["pendente", "falhou"]).order("created_at").limit(500);
  const doDia = ((data ?? []) as Array<{ id: string; valor: number; created_at: string }>).filter((l) => diaDoSaque(new Date(l.created_at)) <= dia);
  const inicio = Date.now();
  const r = { enviados: 0, valor_enviado: 0, processando: 0, sem_chave: 0, falharam: 0, incertos: 0, restantes: 0 };
  for (const l of doDia) {
    if (Date.now() - inicio > 90_000) {
      r.restantes++;
      continue;
    }
    const x = await enviarPix(supa, adminId, l.id, null);
    if (x.motivo === "nao_autorizado") {
      // Problema da conta ValidaPay, não do vendedor: para aqui para não devolver todos os saques à toa.
      r.falharam++;
      r.restantes = doDia.length - (r.enviados + r.processando + r.sem_chave + r.falharam + r.incertos);
      return json({ ok: false, ...r, mensagem: `${x.mensagem} Os outros saques continuam esperando.` });
    }
    if (x.ok && x.status === "processando") r.processando++;
    else if (x.ok) {
      r.enviados++;
      r.valor_enviado = Math.round((r.valor_enviado + Number(x.valor ?? l.valor)) * 100) / 100;
    } else if (x.motivo === "sem_chave_pix") r.sem_chave++;
    else if (x.motivo === "incerto") r.incertos++;
    else r.falharam++;
  }
  const partes = [`${r.enviados} PIX enviados (${brl(r.valor_enviado)})`];
  if (r.processando) partes.push(`${r.processando} em processamento na ValidaPay (a Velo confirma depois)`);
  if (r.sem_chave) partes.push(`${r.sem_chave} sem chave Pix válida (vendedor avisado)`);
  if (r.falharam) partes.push(`${r.falharam} recusados pela ValidaPay (o valor voltou ao saldo do vendedor)`);
  if (r.incertos) partes.push(`${r.incertos} sem confirmação: confira na ValidaPay antes de marcar`);
  if (r.restantes) partes.push(`${r.restantes} ficaram para a próxima rodada: clique de novo`);
  return json({ ok: true, ...r, mensagem: partes.join(" · ") + "." });
}

const MENSAGENS_PAGO: Record<string, string> = {
  e2e_invalido: "Esse não parece um ID de transação PIX (E2E). Ele tem 32 caracteres e começa com E, ex.: E12345678202612221500ABCDEFGHIJK.",
  e2e_repetido: "Este ID de transação já foi usado em outro saque. Confira o comprovante.",
  confirmar_valor_alto: "Saque acima de R$ 500: marque a confirmação extra.",
  status_enviado: "Este saque já foi marcado como pago.",
  status_recusado: "Este saque já foi marcado como não pago (o valor voltou ao vendedor).",
  status_falhou: "Este saque precisa ser conferido antes.",
  nao_encontrado: "Saque não encontrado.",
  so_saque: "Isto não é um saque do Saldo Velo: use Recusar.",
  sem_admin: "Entre como admin.",
};

/** PIX feito à mão no banco: grava o E2E (único), quem marcou e quando. O valor não muda. */
async function marcarPago(supa: Supa, adminId: string, id: string, e2e: string, confirmarAlto: boolean) {
  // Aceita colado com espaços, hífens ou em minúsculas (0108).
  const { data, error } = await supa.rpc("c7_saque_marcar_pago", { p_id: id, p_e2e: normalizarE2e(e2e), p_admin: adminId, p_confirmar_alto: confirmarAlto });
  if (error) throw new Error(`c7_saque_marcar_pago: ${error.message}`);
  if (!data?.ok) return json({ ok: false, motivo: data?.erro, mensagem: MENSAGENS_PAGO[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({ ok: true, status: "enviado", mensagem: `Marcado como pago (${brl(Number(data.valor))}). O vendedor foi avisado.` });
}

async function marcarNaoPago(supa: Supa, adminId: string, id: string, motivo: string) {
  const { data, error } = await supa.rpc("c7_saque_marcar_nao_pago", { p_id: id, p_admin: adminId, p_motivo: motivo });
  if (error) throw new Error(`c7_saque_marcar_nao_pago: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_PAGO[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({ ok: true, status: "recusado", mensagem: "Marcado como não pago. O valor voltou para o saldo disponível do vendedor, que foi avisado." });
}

/**
 * Sexta: tira da ValidaPay para a conta bancária da Velo (mesma titularidade, POST
 * /v1/wallet/withdraw) o total marcado como pago na semana. Uma vez por semana (tabela
 * c7_validapay_retiradas, semana única); falha definitiva libera tentar de novo.
 */
async function retirarValidaPay(supa: Supa, adminId: string, dia: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) return json({ ok: false, mensagem: "Semana inválida." }, 400);
  const chave = String(Deno.env.get("VALIDAPAY_SAQUE_CHAVE_PIX") ?? "").trim();
  const destino = chave ? paraValidaPay(chave, deduzirTipo(chave)) : null;
  if (!destino) return json({ ok: false, mensagem: "Cadastre o secret VALIDAPAY_SAQUE_CHAVE_PIX com a chave Pix da conta bancária da Velo (mesmo CNPJ da ValidaPay)." });
  const { data: ls } = await supa.from("c7_reembolsos").select("valor,created_at").eq("tipo", "saldo").eq("status", "enviado")
    .gte("created_at", new Date(Date.parse(`${dia}T00:00:00-03:00`) - 21 * 86_400_000).toISOString()).limit(2000);
  const valor = r2(((ls ?? []) as Array<{ valor: number; created_at: string }>).filter((l) => diaDoSaque(new Date(l.created_at)) === dia).reduce((a, l) => a + Number(l.valor), 0));
  if (!(valor > 0)) return json({ ok: false, mensagem: "Nenhum saque marcado como pago nesta semana." });
  const { data: antes } = await supa.from("c7_validapay_retiradas").select("id,status").eq("semana", dia).maybeSingle();
  if (antes && antes.status !== "falhou") return json({ ok: false, mensagem: "A retirada desta semana já foi feita (ou está sem confirmação: confira na ValidaPay)." });
  const linha = { semana: dia, valor, status: "enviando", erro: null, criado_por: adminId, updated_at: new Date().toISOString() };
  const { error } = antes
    ? await supa.from("c7_validapay_retiradas").update(linha).eq("id", antes.id).eq("status", "falhou")
    : await supa.from("c7_validapay_retiradas").insert(linha);
  if (error) return json({ ok: false, mensagem: "Outra retirada desta semana já começou." });
  try {
    const s = await sacarPix({ amount: valor, pixKey: destino.pixKey, pixKeyType: destino.pixKeyType });
    const status = s.status === "CONFIRMED" ? "enviado" : s.status === "ERROR" ? "falhou" : "processando";
    await supa.from("c7_validapay_retiradas").update({ status, withdrawal_id: s.withdrawalId || null, resposta: s, updated_at: new Date().toISOString() }).eq("semana", dia);
    if (status === "falhou") return json({ ok: false, mensagem: "A ValidaPay não concluiu a retirada. Dá para tentar de novo." });
    return json({ ok: true, mensagem: status === "enviado" ? `${brl(valor)} saíram da ValidaPay para a conta da Velo.` : `Retirada de ${brl(valor)} em processamento na ValidaPay.` });
  } catch (e) {
    const http = e instanceof ValidaPayError ? e.status : 0;
    const msg = codigoDoErro(e) || (e instanceof Error ? e.message : String(e));
    const deVez = http >= 400 && http < 500 && ![408, 409, 429].includes(http) && msg !== "DUPLICATE_OUTBOUND_TRANSACTION";
    await supa.from("c7_validapay_retiradas").update({
      status: deVez ? "falhou" : "enviando", erro: `${http || "rede"}: ${msg}`.slice(0, 500), updated_at: new Date().toISOString(),
    }).eq("semana", dia);
    return json({ ok: false, mensagem: deVez ? `${mensagemDaValidaPay(http, msg)} Nada saiu.` : "A ValidaPay não respondeu. Confira no painel dela antes de tentar de novo." });
  }
}

async function marcarReembolso(supa: Supa, adminId: string, id: string, enviado: boolean, ref: string | null) {
  // Desde 22/12/2026: "saiu" exige o E2E (marcar_pago) e "não saiu" de saque devolve ao disponível.
  if (enviado) return await marcarPago(supa, adminId, id, String(ref ?? ""), false);
  const { data: r } = await supa.from("c7_reembolsos").select("tipo").eq("id", id).maybeSingle();
  if (r?.tipo === "saldo") return await marcarNaoPago(supa, adminId, id, "marcado como não pago pelo admin");
  const { data, error } = await supa.rpc("c7_reembolso_concluir", {
    p_id: id, p_enviado: enviado, p_ref: ref, p_resposta: { marcado_pelo_admin: true },
    p_erro: enviado ? null : "marcado como não enviado pelo admin", p_admin: adminId,
  });
  if (error) throw new Error(`c7_reembolso_concluir: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({
    ok: true,
    status: data.status,
    mensagem: data.saldo_devolvido ? "Marcado como não enviado. O valor voltou para o saldo disponível do vendedor." : undefined,
  });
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
  if (!aberto.ok) {
    const textos: Record<string, string> = {
      chave_bloqueada: "A chave Pix deste vendedor foi trocada há menos de 24 horas. Espere para abrir o saque.",
      acima_do_liberado: `Parte do saldo é depósito ou reembolso de menos de 7 dias e ainda não pode ser sacada. Liberado agora: ${brl(Number(aberto.detalhe?.liberado ?? 0))}.`,
      saque_aberto: "Este vendedor já tem um saque aberto.",
      sem_chave_pix: "Este vendedor não tem chave Pix cadastrada.",
    };
    return json({ ok: false, mensagem: textos[aberto.erro] ?? `Não deu para abrir o saque: ${aberto.erro}` });
  }
  void adminId;
  return json({ ok: true, mensagem: `Saque de ${brl(v)} aberto. Faça o PIX e marque como pago em Pendências › Saques da semana.` });
}

// ── saques ──────────────────────────────────────────────────────────────────
async function saques(supa: Supa) {
  const { data } = await supa.from("c7_saques").select("id,valor,sacado_em,observacao,registrado_por,created_at")
    .order("sacado_em", { ascending: false }).limit(200);
  const [adiantado, sacado] = await Promise.all([
    somar(supa, "c7_reembolsos", "valor", (q) => q.in("tipo", ["pedido", "saldo"]).eq("status", "enviado")),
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
    .select("id,user_id,compra_id,ml_order_id,ml_order_ids,valor,ml_situacao,ml_mudou_em,verificacao,status,motivo_recusa,decidido_em,created_at,parcial,aberto_pela_velo,automatico", { count: "exact" })
    .order("created_at", { ascending: filtro === "abertos" });
  if (filtro === "abertos") q = q.eq("status", "pendente");
  const { data, count } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  const linhas = (data ?? []) as Array<Record<string, unknown> & { user_id: string; compra_id: string }>;
  const ps = await perfis(supa, linhas.map((l) => l.user_id));
  const compras = new Map<string, Record<string, unknown>>();
  if (linhas.length) {
    const { data: cs } = await supa.from("c7_compras").select("id,c7_pedido_id,c7_status,c7_etiqueta,valor_pago,total,flex,estado,cotacao,devolvida_ao_saldo_em,feita_em")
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
          c7_pedido_id: c.c7_pedido_id, etq: etqDaCompra(c as { c7_etiqueta?: { codigo?: string } | null }), c7_status: c.c7_status, estado: c.estado, flex: c.flex === true,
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
  ja_devolvido: "Esta venda já tem crédito aberto (a entrar ou creditado): C7 cancelou ou outro reembolso.",
  ja_enviado: "O produto já foi enviado pela C7 (ou voltou guardado): é devolução, não reembolso em dinheiro. Recuse com esse motivo.",
  produto_guardado: "Esta compra tem produto guardado na C7: não abre crédito em dinheiro.",
  nao_paga_na_c7: "Esta compra não foi paga na C7.",
  valor_invalido: "Valor inválido.",
  reembolso_pix_aberto: "Esta venda já tem um reembolso por PIX do fluxo antigo.",
  acima_do_pago: "O valor passa do que o vendedor pagou na C7.",
  compra_invalida: "A compra desta venda não confere.",
  sem_motivo: "Escreva o motivo da recusa: o vendedor vai ler.",
};

const MSG_C7_SEM_RESPOSTA = "A C7 não respondeu à consulta do pedido agora. Nada foi pago: tente de novo em alguns minutos.";

/** Consulta o pedido na C7 na hora. null = pode seguir; senão, a resposta com o motivo. */
async function barrarSeDespachado(supa: Supa, compraId: string | null | undefined) {
  const { data: c } = await supa.from("c7_compras").select("id,c7_pedido_id,c7_etiqueta").eq("id", compraId ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
  if (!c) return json({ ok: false, mensagem: MENSAGENS_VENDA.compra_invalida });
  const agora = await conferirPedidoNaC7(supa, c);
  if (agora.situacao === "sem_resposta") return json({ ok: false, motivo: "c7_sem_resposta", mensagem: MSG_C7_SEM_RESPOSTA });
  if (agora.situacao === "despachado") return json({ ok: false, motivo: "ja_enviado", mensagem: MENSAGENS_VENDA.ja_enviado });
  return null;
}

async function aprovarReembolsoVenda(supa: Supa, adminId: string, id: string) {
  const { data: rv } = await supa.from("c7_reembolsos_venda").select("compra_id,status").eq("id", id).maybeSingle();
  if (!rv) return json({ ok: false, mensagem: MENSAGENS_VENDA.nao_encontrado });
  if (rv.status === "pendente") {
    const barrado = await barrarSeDespachado(supa, rv.compra_id);
    if (barrado) return barrado;
  }
  const { data, error } = await supa.rpc("c7_reembolso_venda_aprovar", { p_id: id, p_admin: adminId });
  if (error) throw new Error(`c7_reembolso_venda_aprovar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_VENDA[data?.erro] ?? `Não deu: ${data?.erro}` });
  const pago = data.pago_pelo_colchao === true;
  const daPropriaConta = data.colchao_erro === "propria_conta";
  await avisarAprovado(supa, { userId: data.user_id, valor: Number(data.valor), pagoPeloColchao: pago, colchaoErro: data.colchao_erro ?? null, reembolsoId: id });
  return json({
    ok: true,
    status: "aprovado",
    pago_pelo_colchao: pago,
    mensagem: pago
      ? `Aprovado: o colchão pagou ${brl(Number(data.valor))} e o vendedor já pode usar.`
      : daPropriaConta
        ? `Aprovado: a venda é da própria conta do colchão, então ${brl(Number(data.valor))} ficam "a entrar" até a C7 creditar.`
        : `Aprovado, mas o colchão não cobre ${brl(Number(data.valor))}: ficou "a entrar" para o vendedor. Coloque dinheiro no Saldo Velo da conta do colchão e use Pagar com o colchão em Créditos da C7.`,
  });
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

// ── créditos da C7 (saldo "a entrar") ───────────────────────────────────────
const DIAS_DESTAQUE = 15;
const ORIGENS: Record<string, string> = {
  reembolso_venda: "Venda cancelada/reembolsada no ML",
  c7_cancelou: "C7 cancelou o pedido",
  produto_errado: "Produto errado",
  indisponivel: "Produto indisponível",
};
const dataSp = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "sem data";
const hojeSp = () => new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10);

type Credito = {
  id: string; user_id: string; compra_id: string; origem: string; valor: number; status: string; observacao: string | null;
  // deno-lint-ignore no-explicit-any -- prova guardada como jsonb (ML ou C7)
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  prova: any; created_at: string; creditado_em: string | null; cancelado_motivo: string | null;
};
const COLUNAS_CREDITO = "id,user_id,compra_id,origem,valor,status,observacao,prova,created_at,creditado_em,cancelado_motivo";

async function creditosAntigos(supa: Supa) {
  const corte = new Date(Date.now() - DIAS_DESTAQUE * 86_400_000).toISOString();
  const { data } = await supa.from("c7_creditos").select("valor").eq("status", "a_entrar").lt("created_at", corte).limit(1000);
  const vs = ((data ?? []) as Array<{ valor: number }>).map((k) => Number(k.valor));
  return { quantidade: vs.length, valor: r2(vs.reduce((a, b) => a + b, 0)) };
}

async function resumoCreditos(supa: Supa) {
  const { data } = await supa.from("c7_creditos").select("valor,created_at").eq("status", "a_entrar").limit(2000);
  const linhas = (data ?? []) as Array<{ valor: number; created_at: string }>;
  const hoje = hojeSp();
  const corte = Date.now() - DIAS_DESTAQUE * 86_400_000;
  return {
    a_entrar: r2(linhas.reduce((a, k) => a + Number(k.valor), 0)),
    quantidade: linhas.length,
    hoje: linhas.filter((k) => new Date(Date.parse(k.created_at) - 3 * 3_600_000).toISOString().slice(0, 10) === hoje).length,
    antigos: linhas.filter((k) => Date.parse(k.created_at) < corte).length,
  };
}

/** Prova do cancelamento em uma linha: situação e data vindas do ML (ou o status da C7). */
function provaEmTexto(k: Credito): string {
  const p = k.prova ?? {};
  if (k.origem === "reembolso_venda") {
    const quais = Array.isArray(p.ml) ? p.ml.map((v: Record<string, unknown>) => `${v.ml_order_id ?? ""} ${v.status ?? v.situacao ?? ""}`.trim()).join(", ") : "";
    return `Mercado Livre: venda ${p.ml_situacao ?? "cancelada"} em ${dataSp(p.ml_mudou_em)}${quais ? ` (${quais})` : ""}`;
  }
  if (k.origem === "c7_cancelou") return `C7: pedido ${String(p.c7_status ?? "cancelado").toLowerCase()} (${dataSp(p.em ?? k.created_at)})`;
  return `${ORIGENS[k.origem] ?? k.origem}${k.observacao ? `: ${k.observacao}` : ""}`;
}

async function compraDosCreditos(supa: Supa, ids: string[]) {
  const m = new Map<string, { id: string; ml_order_ids: string[]; c7_pedido_id: string | null; c7_etiqueta: { codigo?: string } | null; valor_pago: number | null; c7_status: string | null }>();
  if (ids.length === 0) return m;
  const { data } = await supa.from("c7_compras").select("id,ml_order_ids,c7_pedido_id,c7_etiqueta,valor_pago,c7_status").in("id", [...new Set(ids)]);
  for (const c of data ?? []) m.set(c.id, c);
  return m;
}

async function vistaCreditos(supa: Supa, ks: Credito[]) {
  const [ps, cs, ads] = await Promise.all([
    perfis(supa, ks.map((k) => k.user_id)),
    compraDosCreditos(supa, ks.map((k) => k.compra_id)),
    ks.length ? supa.from("c7_adiantamentos").select("credito_id").in("credito_id", ks.map((k) => k.id)) : { data: [] },
  ]);
  const pagos = new Set(((ads.data ?? []) as Array<{ credito_id: string }>).map((a) => a.credito_id));
  return ks.map((k) => {
    const c = cs.get(k.compra_id);
    const dias = Math.floor((Date.now() - Date.parse(k.created_at)) / 86_400_000);
    return {
      ...k,
      valor: Number(k.valor),
      origem_texto: ORIGENS[k.origem] ?? k.origem,
      pago_pelo_colchao: pagos.has(k.id),
      prova_texto: provaEmTexto(k),
      dias,
      destaque: k.status === "a_entrar" && dias >= DIAS_DESTAQUE,
      vendedor: vendedor(ps.get(k.user_id), k.user_id),
      compra: c ? { etq: etqDaCompra(c), c7_pedido_id: c.c7_pedido_id, ml_order_ids: c.ml_order_ids, valor_pago: c.valor_pago === null ? null : Number(c.valor_pago), c7_status: c.c7_status } : null,
    };
  });
}

async function creditos(supa: Supa, filtro: string, pagina: number) {
  let q = supa.from("c7_creditos").select(COLUNAS_CREDITO, { count: "exact" }).order("created_at", { ascending: filtro === "a_entrar" });
  if (filtro === "a_entrar") q = q.eq("status", "a_entrar");
  const { data, count } = await q.range(pagina * POR_PAGINA, pagina * POR_PAGINA + POR_PAGINA - 1);
  const linhas = await vistaCreditos(supa, (data ?? []) as Credito[]);
  return { ok: true, total: count ?? 0, linhas, texto: filtro === "a_entrar" ? textoDosCreditos(linhas) : "" };
}

/** Texto para mandar à C7 com os créditos que ela ainda deve aos vendedores. */
function textoDosCreditos(linhas: Awaited<ReturnType<typeof vistaCreditos>>): string {
  if (linhas.length === 0) return "";
  return [
    "Créditos pendentes para a carteira da Velo",
    "",
    ...linhas.map((l, i) => `${i + 1}) Pedido ${l.compra?.etq ?? l.compra?.c7_pedido_id ?? "sem ETQ"} · Venda ML ${l.compra?.ml_order_ids?.join(", ") ?? "-"} · ${brl(l.valor)}\n   ${l.prova_texto}`),
    "",
    `Total: ${brl(r2(linhas.reduce((a, l) => a + l.valor, 0)))}`,
  ].join("\n");
}

async function pagarComColchao(supa: Supa, adminId: string, id: string) {
  const { data: k } = await supa.from("c7_creditos").select("compra_id,status,reembolso_venda_id").eq("id", id).maybeSingle();
  if (!k) return json({ ok: false, mensagem: MENSAGENS_CREDITO.nao_encontrado });
  if (k.status === "a_entrar") {
    const barrado = await barrarSeDespachado(supa, k.compra_id);
    if (barrado) return barrado;
  }
  const { data, error } = await supa.rpc("c7_credito_adiantar", { p_credito: id, p_admin: adminId });
  if (error) throw new Error(`c7_credito_adiantar: ${error.message}`);
  if (!data?.ok) {
    if (data?.erro === "colchao_insuficiente") return json({ ok: false, motivo: data.erro, mensagem: `O colchão tem ${brl(Number(data.saldo ?? 0))} e não cobre este reembolso. Coloque dinheiro no Saldo Velo da conta do colchão.` });
    return json({ ok: false, mensagem: MENSAGENS_CREDITO[data?.erro] ?? `Não deu: ${data?.erro}` });
  }
  await avisarAprovado(supa, { userId: data.user_id, valor: Number(data.valor), pagoPeloColchao: true, reembolsoId: k.reembolso_venda_id ?? id });
  return json({ ok: true, mensagem: `O colchão pagou ${brl(Number(data.valor))}. O vendedor já pode usar.` });
}

// ── adiantados da Velo (0110) ───────────────────────────────────────────────
const DIAS_ADIANTADO_ANTIGO = 30;
type Adiantado = {
  id: string; compra_id: string; credito_id: string; user_id: string; valor: number; status: "aberto" | "recuperado" | "perdido";
  recuperado_em: string | null; recuperado_automatico: boolean; perdido_em: string | null; perdido_motivo: string | null; created_at: string;
};
const soData = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Início do mês (fuso de São Paulo), `atras` meses antes do atual. */
function inicioDoMes(atras: number): Date {
  const [a, m] = hojeSp().split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 - atras, 1, 3));
}

async function adiantados(supa: Supa, filtro: string) {
  let q = supa.from("c7_adiantamentos")
    .select("id,compra_id,credito_id,user_id,valor,status,recuperado_em,recuperado_automatico,perdido_em,perdido_motivo,created_at");
  if (filtro === "encerrados") q = q.neq("status", "aberto").order("updated_at", { ascending: false }).limit(100);
  else {
    q = q.eq("status", "aberto").order("created_at", { ascending: true }).limit(500);
    if (filtro === "este_mes") q = q.gte("created_at", inicioDoMes(0).toISOString());
    if (filtro === "mes_passado") q = q.gte("created_at", inicioDoMes(1).toISOString()).lt("created_at", inicioDoMes(0).toISOString());
  }
  const { data, error } = await q;
  if (error) throw new Error(`c7_adiantamentos: ${error.message}`);
  const as = (data ?? []) as Adiantado[];
  const [ps, cs, { data: resumoCol }] = await Promise.all([
    perfis(supa, as.map((a) => a.user_id)), compraDosCreditos(supa, as.map((a) => a.compra_id)), supa.rpc("c7_colchao_resumo"),
  ]);
  const linhas = as.map((a) => {
    const c = cs.get(a.compra_id);
    const dias = Math.floor((Date.now() - Date.parse(a.created_at)) / 86_400_000);
    return {
      id: a.id, valor: Number(a.valor), status: a.status, created_at: a.created_at, dias,
      destaque: a.status === "aberto" && dias > DIAS_ADIANTADO_ANTIGO,
      encerrado_em: a.recuperado_em ?? a.perdido_em, recuperado_automatico: a.recuperado_automatico, perdido_motivo: a.perdido_motivo,
      etq: (c ? etqDaCompra(c) : null) ?? c?.c7_pedido_id ?? null,
      ml_order_ids: c?.ml_order_ids ?? [],
      c7_status: c?.c7_status ?? null,
      despachado: pedidoDespachado(c?.c7_status, (c?.c7_etiqueta as { status?: string } | null | undefined)?.status),
      vendedor: vendedor(ps.get(a.user_id), a.user_id),
    };
  });
  const total = r2(linhas.reduce((s, l) => s + l.valor, 0));
  // Só o que a C7 precisa para achar o pedido: sem nome nem dado de vendedor ou comprador.
  const texto = filtro === "encerrados" || linhas.length === 0 ? "" : [
    "Olá! Estes pedidos foram cancelados ou reembolsados no Mercado Livre antes do despacho e o valor ainda não voltou para a carteira da Velo:",
    "",
    ...linhas.map((l, i) => `${i + 1}) ${l.etq ?? "sem ETQ"} · Venda ML ${l.ml_order_ids.join(", ") || "-"} · ${brl(l.valor)} · ${soData(l.created_at)}`),
    "",
    `Total: ${brl(total)} (${linhas.length} ${linhas.length === 1 ? "pedido" : "pedidos"})`,
  ].join("\n");
  return { ok: true, linhas, texto, total, colchao: resumoCol ?? null };
}

const MENSAGENS_ADIANTADO: Record<string, string> = {
  nao_encontrado: "Adiantamento não encontrado.",
  status_recuperado: "Este valor já voltou para o colchão.",
  status_perdido: "Este valor já foi baixado como perdido.",
  sem_motivo: "Escreva o motivo.",
  sem_conta_colchao: "Nenhuma conta está configurada como colchão.",
};

async function adiantadoCreditado(supa: Supa, adminId: string, id: string) {
  const { data, error } = await supa.rpc("c7_adiantamento_recuperar", { p_id: id, p_admin: adminId, p_automatico: false });
  if (error) throw new Error(`c7_adiantamento_recuperar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_ADIANTADO[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({ ok: true, mensagem: `${brl(Number(data.valor))} voltaram para o Saldo Velo da conta do colchão.` });
}

async function adiantadoPerdido(supa: Supa, adminId: string, id: string, motivo: string) {
  const { data, error } = await supa.rpc("c7_adiantamento_perder", { p_id: id, p_admin: adminId, p_motivo: motivo });
  if (error) throw new Error(`c7_adiantamento_perder: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_ADIANTADO[data?.erro] ?? `Não deu: ${data?.erro}` });
  return json({ ok: true, mensagem: `${brl(Number(data.valor))} baixados como prejuízo da Velo.` });
}

async function avisar(supa: Supa, userId: string, titulo: string, mensagem: string, tipo: "success" | "warning", metadata: Record<string, unknown>) {
  await supa.from("notifications").insert({ user_id: userId, title: titulo, message: mensagem, type: tipo, metadata: { origem: "c7-carteira", ...metadata } });
}

const MENSAGENS_CREDITO: Record<string, string> = {
  nao_encontrado: "Crédito não encontrado.",
  status_creditado: "Este crédito já foi marcado como creditado.",
  status_cancelado: "Este crédito foi cancelado.",
  sem_motivo: "Escreva o motivo: o vendedor vai ler.",
  nao_encontrada: "Compra não encontrada.",
  nao_paga_na_c7: "Esta compra não foi paga na C7.",
  produto_guardado: "Esta compra tem produto guardado na C7: crédito em dinheiro e produto guardado não convivem.",
  reembolso_pix_aberto: "Esta compra tem reembolso por PIX do fluxo antigo.",
  so_reembolso_venda: "O colchão só paga reembolso de venda aprovado.",
  ja_adiantado: "Esta compra já foi paga pelo colchão.",
  propria_conta: "Esta venda é da própria conta do colchão: o valor entra quando a C7 creditar.",
  sem_conta_colchao: "Nenhuma conta está configurada como colchão.",
  ja_enviado: "A C7 já despachou este pedido: o colchão não paga.",
  sem_consulta_c7: MSG_C7_SEM_RESPOSTA,
  valor_invalido: "Valor inválido.",
  acima_do_pago: "O valor passa do que foi pago na C7.",
};

async function creditoCreditado(supa: Supa, adminId: string, id: string) {
  const { data, error } = await supa.rpc("c7_credito_creditar", { p_id: id, p_admin: adminId });
  if (error) throw new Error(`c7_credito_creditar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_CREDITO[data?.erro] ?? `Não deu: ${data?.erro}` });
  await avisar(supa, data.user_id, "Valor disponível no Saldo Velo",
    `A C7 creditou ${brl(Number(data.valor))}. O valor está disponível no seu Saldo Velo: pode usar nos pedidos ou sacar por PIX quando quiser.`, "success", { credito_id: id });
  return json({ ok: true, mensagem: `${brl(Number(data.valor))} passaram para o disponível do vendedor.` });
}

async function creditoCancelar(supa: Supa, adminId: string, id: string, motivo: string) {
  const { data, error } = await supa.rpc("c7_credito_cancelar", { p_id: id, p_admin: adminId, p_motivo: motivo });
  if (error) throw new Error(`c7_credito_cancelar: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_CREDITO[data?.erro] ?? `Não deu: ${data?.erro}` });
  await avisar(supa, data.user_id, "Crédito não confirmado pela C7",
    `Os ${brl(Number(data.valor))} que estavam "a entrar" no seu Saldo Velo não foram creditados. Motivo: ${motivo.trim().slice(0, 300)}`, "warning", { credito_id: id });
  return json({ ok: true, mensagem: "Crédito cancelado e vendedor avisado." });
}

const COLUNAS_BUSCA = "id,user_id,estado,ml_order_ids,c7_pedido_id,c7_etiqueta,c7_status,valor_pago,total,flex,feita_em,guardado_ate,guardado_obs,devolvida_ao_saldo_em";
async function buscarCompra(supa: Supa, busca: string) {
  const b = busca.trim().replace(/[%,()"'\\]/g, "").slice(0, 60);
  if (b.length < 4) return { ok: false, mensagem: "Digite o ETQ ou o número da venda." };
  const achadas = new Map<string, Record<string, unknown>>();
  const { data: porEtq } = await supa.from("c7_compras").select(COLUNAS_BUSCA).ilike("c7_etiqueta->>codigo", `%${b}%`).limit(10);
  for (const c of porEtq ?? []) achadas.set(c.id, c);
  if (/^\d{6,}$/.test(b)) {
    const { data: porVenda } = await supa.from("c7_compras").select(COLUNAS_BUSCA).contains("ml_order_ids", [b]).limit(10);
    for (const c of porVenda ?? []) achadas.set(c.id, c);
  }
  const lista = [...achadas.values()];
  const ps = await perfis(supa, lista.map((c) => String(c.user_id)));
  const ks = new Map<string, Credito>();
  if (lista.length) {
    const { data } = await supa.from("c7_creditos").select(COLUNAS_CREDITO).in("compra_id", lista.map((c) => String(c.id))).in("status", ["a_entrar", "creditado"]);
    for (const k of (data ?? []) as Credito[]) ks.set(k.compra_id, k);
  }
  return {
    ok: true,
    compras: lista.map((c) => ({
      ...c,
      etq: etqDaCompra(c as { c7_etiqueta?: { codigo?: string } | null }),
      valor_pago: c.valor_pago === null ? null : Number(c.valor_pago),
      vendedor: vendedor(ps.get(String(c.user_id)), String(c.user_id)),
      credito: ks.get(String(c.id)) ? { status: ks.get(String(c.id))!.status, valor: Number(ks.get(String(c.id))!.valor), origem: ks.get(String(c.id))!.origem } : null,
    })),
  };
}

async function abrirCredito(supa: Supa, adminId: string, compraId: string, origem: string, valor: number, observacao: string) {
  if (!["produto_errado", "indisponivel"].includes(origem)) return json({ ok: false, mensagem: "Escolha: produto errado ou indisponível." });
  if (!(valor > 0)) return json({ ok: false, mensagem: "Informe o valor." });
  const { data, error } = await supa.rpc("c7_credito_abrir", {
    p_compra: compraId, p_valor: valor, p_origem: origem, p_observacao: observacao, p_prova: { registrado_em: new Date().toISOString() }, p_admin: adminId, p_reembolso_venda: null,
  });
  if (error) throw new Error(`c7_credito_abrir: ${error.message}`);
  if (!data?.ok) return json({ ok: false, mensagem: MENSAGENS_CREDITO[data?.erro] ?? `Não deu: ${data?.erro}` });
  if (data.repetido) return json({ ok: false, mensagem: "Esta compra já tem crédito aberto ou creditado." });
  await avisar(supa, data.user_id, "Valor a entrar no Saldo Velo",
    `${ORIGENS[origem]}: ${brl(Number(data.valor))} estão "a entrar" no seu Saldo Velo. Ficam disponíveis assim que a C7 creditar.`, "success", { credito_id: data.credito_id, compra_id: compraId });
  return json({ ok: true, mensagem: `Crédito de ${brl(Number(data.valor))} aberto em Créditos da C7.` });
}

const DIAS_GUARDADO = 60;
async function registrarGuardado(supa: Supa, compraId: string, observacao: string) {
  const ate = new Date(Date.now() - 3 * 3_600_000 + DIAS_GUARDADO * 86_400_000).toISOString().slice(0, 10);
  const { data, error } = await supa.from("c7_compras").update({
    guardado_ate: ate, guardado_em: new Date().toISOString(), guardado_obs: observacao.trim().slice(0, 300) || null, updated_at: new Date().toISOString(),
  }).eq("id", compraId).eq("estado", "feita").select("id,user_id,ml_order_ids").maybeSingle();
  // Trigger da 0108: crédito a entrar (ou creditado) e produto guardado não convivem.
  if (error && /c7_guardado_com_credito/.test(error.message)) {
    return json({ ok: false, mensagem: "Esta venda já tem crédito a entrar ou creditado. Cancele o crédito antes de registrar o produto guardado." });
  }
  if (error) throw new Error(error.message);
  if (!data) return json({ ok: false, mensagem: "Compra não encontrada ou não paga na C7." });
  const br = ate.split("-").reverse().join("/");
  await avisar(supa, data.user_id, "Produto guardado na C7",
    `A devolução da venda ${data.ml_order_ids.join(", ")} chegou sem defeito: o produto fica guardado na C7 até ${br}. Devolução sem defeito não gera dinheiro.`, "success", { compra_id: compraId });
  return json({ ok: true, guardado_ate: ate, mensagem: `Registrado: guardado na C7 até ${br}.` });
}

// ── modo de teste (só admin; nunca POST /pedidos) ───────────────────────────
async function testeCotacao(supa: Supa, catalogId: string | null) {
  let q = supa.from("catalog_products").select("id,title,c7_link_status,c7_product_id,variants,stock_quantity,c7_preco_revisao,c7_variacoes_ok")
    .eq("c7_link_status", "ligado").eq("is_active", true).gt("stock_quantity", 0).not("c7_product_id", "is", null);
  if (catalogId) q = q.eq("id", catalogId);
  const { data } = await q.order("updated_at", { ascending: false }).limit(25);
  for (const p of (data ?? []) as Array<{ id: string; title: string; c7_link_status: string; c7_product_id: string; variants: unknown; c7_preco_revisao: unknown; c7_variacoes_ok: unknown }>) {
    const lig = ligacaoDoItem(p, null);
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

async function checklist(supa: Supa, estado: Record<string, unknown> | null, pub: Awaited<ReturnType<typeof lerPublico>>): Promise<ItemChecklist[]> {
  // Bot de compra (dropship-worker) removido em 22/12/2026: não é mais item do checklist.
  const { data: faq } = await supa.from("help_articles").select("content").eq("slug", "pos-venda-fluxo").maybeSingle();
  // FAQ da Rodada 4 (com as regras do saque manual de 22/12): mínimo e prazo de 7 dias.
  const faqNovo = /valor mínimo de saque/i.test(String(faq?.content ?? "")) && /7 dias/.test(String(faq?.content ?? ""))
    // Colchão da Velo (0110): o reembolso aprovado cai na hora.
    && /cai \*\*na hora\*\*/i.test(String(faq?.content ?? ""));
  // Rodízio de chaves de recarga: até 5 PIX abertos por chave (c7Chaves.ts).
  const vagas = vagasDeRecarga();
  const extras = vagas.filter((n) => n !== 1).length;
  const semSegredo = vagasSemSegredo();
  const abertos = Object.values(await abertosPorVaga(supa)).reduce((a, b) => a + b, 0);
  const detalheChaves = extras === 0
    ? "Só a chave principal: 5 PIX abertos travam os depósitos de todos por até 1 h. Cadastre C7_API_KEY_2 (e o segredo do webhook dela, C7_WEBHOOK_SECRET_2) em diante."
    : semSegredo.length
      ? `Falta o segredo do webhook de: ${semSegredo.map(nomeDoSegredo).join(", ")}. Sem ele o PIX só cai pela consulta (mais lento).`
      : `${extras} ${extras === 1 ? "chave extra" : "chaves extras"} (${vagas.filter((n) => n !== 1).map(nomeDaChave).join(", ")}) + a principal: até ${vagas.length * MAX_PENDENTES_POR_CHAVE} PIX abertos ao mesmo tempo. Agora: ${abertos}.`;
  return [
    { id: "faq", titulo: "FAQ do fluxo novo na Central", ok: faqNovo, detalhe: faqNovo ? "Artigos de pós-venda já falam do lote, do reembolso na hora e do saque (sexta, mínimo R$ 20, 7 dias)." : "Peça à Lovable para aplicar a migration do FAQ (drizzle/rodada4)." },
    { id: "chaves", titulo: "Chaves extras para os PIX de recarga", ok: extras >= 1 && semSegredo.length === 0, detalhe: detalheChaves },
    { id: "atlas", titulo: "atlas-chat publicado com os testes rodando", ok: null, detalhe: "Confira no relatório da Lovable (pacote @lovable.dev/ai-gateway)." },
    { id: "vip", titulo: "Preço VIP da API (usar_preco_vip)", ok: estado?.usar_preco_vip === true, detalhe: estado?.usar_preco_vip === true ? "Ligado." : "Desligado: o custo ainda é o DROPSHIPPING do scraper." },
    { id: "criar", titulo: "Produtos novos criados pela API (c7-<id>)", ok: estado?.criar_produtos_api === true, detalhe: estado?.criar_produtos_api === true ? "Ligado." : "Desligado. Simule antes de ligar." },
    { id: "scraper", titulo: "Scraper só de reserva", ok: estado?.scraper_so_reserva === true, detalhe: estado?.scraper_so_reserva === true ? "O scraper só roda com a API fora." : "O scraper ainda atualiza os produtos não ligados." },
    { id: "retirar", titulo: "Não ligados fora do catálogo (anúncios pausados)", ok: !!estado?.retirada_nao_ligados_em, detalhe: estado?.retirada_nao_ligados_em ? `Feito em ${new Date(String(estado.retirada_nao_ligados_em)).toLocaleDateString("pt-BR")}.` : "Simule para ver quantos produtos e vendedores." },
    { id: "todos", titulo: "Compra pela API para todos os planos", ok: publicoTodos(pub), detalhe: `Agora: ${textoDoPublico(pub)}. Marque Base, Pro e Business em Resumo › Quem vê a compra pela API.` },
    { id: "auto", titulo: "Reembolso automático continua desligado", ok: estado?.reembolso_automatico !== true, detalhe: estado?.reembolso_automatico === true ? "Está ligado: desligue." : "Desligado." },
  ];
}

/** Motivo de pausa dos anúncios de produto que saiu do catálogo: não volta sozinho com o estoque. */
const PAUSA_FORA = "velo_fora_do_catalogo";
const PAUSAS_DA_VELO = ["velo_out_of_stock", "velo_price_sync_failed"];
const ORCAMENTO_PAUSA_MS = 90_000;

const avisoForaDoCatalogo = (userId: string, nome: string, pubId: string) => ({
  user_id: userId,
  title: "Produto saiu do catálogo",
  message: `O produto "${nome}" saiu do catálogo da Velo e não está mais disponível para venda. Por isso, o seu anúncio no Mercado Livre foi pausado. Você pode escolher outro produto no Catálogo para anunciar.`,
  type: "warning",
  metadata: { origem: "c7-retirada-nao-ligados", publicacao: pubId },
});

type PubRetirada = { id: string; user_id: string; ml_item_id: string | null; status: string; paused_reason: string | null; catalog_product_id: string };

/**
 * Tira do catálogo (is_active = false e c7_retirado_em; nunca mexe em is_blocked) os
 * produtos C7 ativos que não estão ligados à API e PAUSA os anúncios deles no Mercado
 * Livre com paused_reason 'velo_fora_do_catalogo' (o ml-sync-stock não reativa esse
 * motivo). Um aviso por anúncio pausado. Anúncio que já estava pausado pela Velo (sem
 * estoque/preço) só troca o motivo. O que não der para pausar agora (sem token, ML fora,
 * tempo) o ml-sync-stock pausa na próxima rodada, com o mesmo motivo e o mesmo aviso
 * (ele reconhece o produto por c7_retirado_em). Pausado pelo vendedor: fica como está.
 * simular: só conta.
 */
/** A lista de "não ligados" só é confiável com a sync da API em dia (sem reserva e completo < 26 h). */
async function syncEmDia(supa: Supa): Promise<string | null> {
  const { data } = await supa.from("c7_sync_state").select("reserva_ativa,ultimo_completo_em").eq("id", 1).maybeSingle();
  if (data?.reserva_ativa === true) return "A sync da API da C7 está de reserva (falhas seguidas). Espere ela voltar antes de retirar.";
  const ult = data?.ultimo_completo_em ? Date.parse(String(data.ultimo_completo_em)) : 0;
  if (!ult || Date.now() - ult > 26 * 3_600_000) return "A leitura completa da API da C7 não roda há mais de 26 horas. Rode a sync antes de retirar.";
  return null;
}

async function retirarNaoLigados(supa: Supa, simular: boolean) {
  const travaSync = await syncEmDia(supa);
  if (travaSync && !simular) return json({ ok: false, mensagem: travaSync });
  const produtos = await lerTodos<{ id: string; external_id: string; title: string }>((de, ate) =>
    supa.from("catalog_products").select("id,external_id,title").eq("source", "c7drop").eq("is_active", true).or(FILTRO_NAO_LIGADO).range(de, ate));
  const nomePorChave = new Map<string, string>();
  for (const p of produtos) {
    nomePorChave.set(p.id, p.title);
    if (p.external_id) nomePorChave.set(p.external_id, p.title);
  }
  const chaves = [...nomePorChave.keys()];
  const pubs: PubRetirada[] = [];
  for (let i = 0; i < chaves.length; i += 200) {
    const { data } = await supa.from("user_publications").select("id,user_id,ml_item_id,status,paused_reason,catalog_product_id")
      .in("catalog_product_id", chaves.slice(i, i + 200)).in("status", ["active", "published", "paused"]);
    pubs.push(...((data ?? []) as PubRetirada[]));
  }
  // Pausa só anúncio de vendedor com plano.
  const comPlano = await vendedoresComPlano(supa);
  const aPausar = pubs.filter((p) => p.status !== "paused" && p.ml_item_id && comPlano.has(p.user_id));
  const trocarMotivo = pubs.filter((p) => p.status === "paused" && PAUSAS_DA_VELO.includes(p.paused_reason ?? ""));
  const vendedores = new Set(pubs.map((p) => p.user_id));
  const resumoRetirada = {
    produtos: produtos.length,
    anuncios: pubs.length,
    a_pausar: aPausar.length,
    ja_pausados: pubs.filter((p) => p.status === "paused").length,
    vendedores: vendedores.size,
    exemplos: produtos.slice(0, 8).map((p) => p.title),
  };
  if (simular) return json({ ok: true, simulado: true, ...resumoRetirada, aviso: travaSync });
  if (produtos.length === 0) return json({ ok: true, ...resumoRetirada, pausados: 0, para_depois: 0, mensagem: "Nenhum produto para retirar." });

  const agora = new Date().toISOString();
  const ids = produtos.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supa.from("catalog_products").update({ is_active: false, c7_retirado_em: agora, updated_at: agora }).in("id", ids.slice(i, i + 200));
    if (error) throw new Error(`catalog_products: ${error.message}`);
  }
  await supa.from("c7_sync_state").update({ retirada_nao_ligados_em: agora }).eq("id", 1);

  const avisos: ReturnType<typeof avisoForaDoCatalogo>[] = [];
  const nome = (p: PubRetirada) => nomePorChave.get(p.catalog_product_id) ?? "do seu anúncio";

  // Já pausados pela Velo: só o motivo muda (assim não voltam sozinhos com o estoque).
  for (let i = 0; i < trocarMotivo.length; i += 200) {
    const lote = trocarMotivo.slice(i, i + 200);
    await supa.from("user_publications").update({ paused_reason: PAUSA_FORA, updated_at: agora }).in("id", lote.map((p) => p.id)).eq("status", "paused");
    for (const p of lote) avisos.push(avisoForaDoCatalogo(p.user_id, nome(p), p.id));
  }

  // Ativos: pausa no Mercado Livre agora, dentro do tempo; o resto fica para o ml-sync-stock.
  const inicio = Date.now();
  const tokens = new Map<string, string | null>();
  let pausados = 0;
  let mlFora = false;
  for (const p of aPausar) {
    if (mlFora || Date.now() - inicio > ORCAMENTO_PAUSA_MS) break;
    let token = tokens.get(p.user_id);
    if (token === undefined) {
      const t = await getSellerAccessToken(supa, p.user_id).catch(() => null);
      token = t?.ok ? t.accessToken : null;
      tokens.set(p.user_id, token);
    }
    if (!token) continue;
    let ok = false;
    try {
      const res = await mlFetch(`https://api.mercadolibre.com/items/${p.ml_item_id}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ status: "paused" }),
      });
      await res.text().catch(() => "");
      ok = res.ok;
    } catch {
      mlFora = true; // disjuntor do ML aberto ou rede: o ml-sync-stock continua depois
    }
    if (!ok) continue;
    await supa.from("user_publications").update({ status: "paused", paused_reason: PAUSA_FORA, updated_at: new Date().toISOString() }).eq("id", p.id);
    avisos.push(avisoForaDoCatalogo(p.user_id, nome(p), p.id));
    pausados++;
  }
  for (let i = 0; i < avisos.length; i += 500) await supa.from("notifications").insert(avisos.slice(i, i + 500));

  const paraDepois = aPausar.length - pausados;
  console.log("[c7-carteira-admin] retirada dos não ligados", JSON.stringify({ produtos: produtos.length, pausados, para_depois: paraDepois, motivo_trocado: trocarMotivo.length }));
  return json({
    ok: true,
    ...resumoRetirada,
    pausados,
    para_depois: paraDepois,
    mensagem: `${produtos.length} produtos saíram do catálogo. ${pausados} anúncios pausados agora${paraDepois > 0 ? `; ${paraDepois} serão pausados pela sincronização de estoque nos próximos minutos` : ""}. ${avisos.length} avisos enviados.`,
  });
}

/**
 * Desfaz a última retirada: os produtos marcados com aquele c7_retirado_em voltam a
 * ativos; os anúncios deles pausados por velo_fora_do_catalogo passam a velo_out_of_stock
 * e o ml-sync-stock (chamado aqui, em segundo plano) reativa os que têm estoque; os sem
 * estoque voltam sozinhos quando o estoque voltar. Nunca mexe em is_blocked nem em
 * anúncio pausado pelo vendedor.
 */
async function desfazerRetirada(supa: Supa, simular: boolean) {
  const { data: est } = await supa.from("c7_sync_state").select("retirada_nao_ligados_em").eq("id", 1).maybeSingle();
  const quando = est?.retirada_nao_ligados_em ? String(est.retirada_nao_ligados_em) : null;
  if (!quando) return json({ ok: false, mensagem: "Nenhuma retirada registrada." });
  const produtos = await lerTodos<{ id: string; external_id: string; title: string }>((de, ate) =>
    supa.from("catalog_products").select("id,external_id,title").eq("source", "c7drop").eq("c7_retirado_em", quando).range(de, ate));
  const nomePorChave = new Map<string, string>();
  for (const p of produtos) {
    nomePorChave.set(p.id, p.title);
    if (p.external_id) nomePorChave.set(p.external_id, p.title);
  }
  const chaves = [...nomePorChave.keys()];
  const pubs: PubRetirada[] = [];
  for (let i = 0; i < chaves.length; i += 200) {
    const { data } = await supa.from("user_publications").select("id,user_id,ml_item_id,status,paused_reason,catalog_product_id")
      .in("catalog_product_id", chaves.slice(i, i + 200)).eq("status", "paused").eq("paused_reason", PAUSA_FORA);
    pubs.push(...((data ?? []) as PubRetirada[]));
  }
  const vendedores = new Set(pubs.map((p) => p.user_id)).size;
  if (simular) return json({ ok: true, simulado: true, produtos: produtos.length, anuncios: pubs.length, vendedores, retirada_em: quando });
  if (produtos.length === 0) return json({ ok: true, produtos: 0, anuncios: 0, mensagem: "Nada para desfazer." });

  const agora = new Date().toISOString();
  const ids = produtos.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 200) {
    const { error } = await supa.from("catalog_products").update({ is_active: true, c7_retirado_em: null, updated_at: agora }).in("id", ids.slice(i, i + 200)).eq("c7_retirado_em", quando);
    if (error) throw new Error(`catalog_products: ${error.message}`);
  }
  for (let i = 0; i < pubs.length; i += 200) {
    await supa.from("user_publications").update({ paused_reason: "velo_out_of_stock", updated_at: agora })
      .in("id", pubs.slice(i, i + 200).map((p) => p.id)).eq("paused_reason", PAUSA_FORA);
  }
  await supa.from("c7_sync_state").update({ retirada_nao_ligados_em: null }).eq("id", 1);
  const avisos = pubs.map((p) => ({
    user_id: p.user_id,
    title: "Produto voltou ao catálogo",
    message: `O produto "${nomePorChave.get(p.catalog_product_id) ?? "do seu anúncio"}" voltou ao catálogo da Velo. O anúncio volta ao ar sozinho no Mercado Livre assim que houver estoque.`,
    type: "info",
    metadata: { origem: "c7-desfazer-retirada", publicacao: p.id },
  }));
  for (let i = 0; i < avisos.length; i += 500) await supa.from("notifications").insert(avisos.slice(i, i + 500));
  // Reativa agora os que têm estoque (mesmo caminho da c7-sync-catalogo).
  const externos = [...new Set(produtos.map((p) => p.external_id).filter(Boolean))];
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/ml-sync-stock`;
  const tarefa = (async () => {
    for (let i = 0; i < externos.length; i += 500) {
      await fetch(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ externalIds: externos.slice(i, i + 500) }),
      }).then((r) => r.text()).catch(() => "");
    }
  })();
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (runtime?.waitUntil) runtime.waitUntil(tarefa);
  console.log("[c7-carteira-admin] retirada desfeita", JSON.stringify({ produtos: produtos.length, anuncios: pubs.length }));
  return json({
    ok: true,
    produtos: produtos.length,
    anuncios: pubs.length,
    mensagem: `${produtos.length} produtos voltaram ao catálogo. ${pubs.length} anúncios voltam ao ar sozinhos nos próximos minutos (os que têm estoque). ${avisos.length} avisos enviados.`,
  });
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
  if (campo === "reembolso_automatico" && typeof valor === "boolean") mudanca = { reembolso_automatico: valor };
  else if (["usar_preco_vip", "criar_produtos_api", "scraper_so_reserva"].includes(campo) && typeof valor === "boolean") mudanca = { [campo]: valor };
  // "C7 creditou" automático: ao ligar ou desligar, a base da carteira recomeça na próxima leitura.
  else if (campo === "credito_automatico" && typeof valor === "boolean") mudanca = { credito_automatico: valor, carteira_base: null, carteira_sobra_anterior: null };
  else return json({ ok: false, mensagem: "Valor inválido." }, 400);
  const { error } = await supa.from("c7_sync_state").update(mudanca).eq("id", 1);
  if (error) throw new Error(`c7_sync_state: ${error.message}`);
  console.log("[c7-carteira-admin] interruptor", campo, JSON.stringify(mudanca));
  return json({ ok: true });
}

// ── público da compra pela API (0108) ───────────────────────────────────────
// grupos (admin/base/pro/business) + vendedores escolhidos. compra_api segue em sincronia
// (desligada/admin/todos) para quem ainda o lê.
async function salvarPublico(supa: Supa, grupos: unknown, usuarios: unknown) {
  if (!Array.isArray(grupos) || !grupos.every((g) => (GRUPOS_PUBLICO as string[]).includes(String(g)))) return json({ ok: false, mensagem: "Grupo inválido." }, 400);
  const pub = normalizarPublico(grupos, usuarios);
  if (Array.isArray(usuarios) && usuarios.length !== pub.usuarios.length) return json({ ok: false, mensagem: "Vendedor inválido na lista." }, 400);
  if (pub.usuarios.length) {
    const { data } = await supa.from("profiles").select("user_id").in("user_id", pub.usuarios);
    if ((data ?? []).length !== pub.usuarios.length) return json({ ok: false, mensagem: "Algum vendedor da lista não existe mais. Tire e tente de novo." });
  }
  const { error } = await supa.from("c7_sync_state")
    .update({ compra_api_grupos: pub.grupos, compra_api_usuarios: pub.usuarios, compra_api: modoDoPublico(pub) }).eq("id", 1);
  if (error) throw new Error(`c7_sync_state: ${error.message}`);
  console.log("[c7-carteira-admin] público", JSON.stringify({ grupos: pub.grupos, usuarios: pub.usuarios.length }));
  return json({ ok: true, mensagem: `Compra pela API: ${textoDoPublico(pub)}.` });
}

/** Busca por e-mail para a lista de vendedores escolhidos. */
async function buscarVendedor(supa: Supa, busca: string) {
  const b = busca.trim().toLowerCase().replace(/[%,()*]/g, "");
  if (b.length < 3) return { ok: true, linhas: [] };
  const { data } = await supa.from("profiles").select("user_id,display_name,email").ilike("email", `%${b}%`).order("email").limit(10);
  return { ok: true, linhas: ((data ?? []) as Array<{ user_id: string; display_name: string | null; email: string | null }>).map((p) => ({ user_id: p.user_id, nome: p.display_name || p.email?.split("@")[0] || "Vendedor", email: p.email ?? null })) };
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
      case "saques_semana": return json(await saquesSemana(supa));
      case "pagar_saques_semana":
        return pixTerceirosLigado() ? await pagarSaquesSemana(supa, adminId, String(b.dia ?? "")) : json({ ok: false, mensagem: MSG_SAQUE_MANUAL });
      case "marcar_pago": return await marcarPago(supa, adminId, String(b.id), String(b.e2e ?? ""), b.confirmar_alto === true);
      case "marcar_nao_pago": return await marcarNaoPago(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "validapay_retirar": return await retirarValidaPay(supa, adminId, String(b.dia ?? ""));
      case "enviar_reembolso": return await enviarReembolso(supa, adminId, String(b.id), b.valor === undefined || b.valor === null ? null : Number(b.valor));
      case "marcar_reembolso": return await marcarReembolso(supa, adminId, String(b.id), b.enviado === true, b.ref ? String(b.ref) : null);
      case "recusar_reembolso": return await recusarReembolso(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "devolver_saldo": return await devolverSaldo(supa, adminId, String(b.user_id), b.valor === undefined || b.valor === null ? null : Number(b.valor));
      case "saques": return json(await saques(supa));
      case "registrar_saque": return await registrarSaque(supa, adminId, Number(b.valor), String(b.data ?? ""), String(b.observacao ?? ""));
      case "interruptor": return await interruptor(supa, String(b.campo), b.valor);
      case "publico": return await salvarPublico(supa, b.grupos, b.usuarios ?? []);
      case "buscar_vendedor": return json(await buscarVendedor(supa, String(b.busca ?? "")));
      case "reembolsos_venda": return json(await reembolsosVenda(supa, b.filtro === "todos" ? "todos" : "abertos", pagina));
      case "aprovar_reembolso_venda": return await aprovarReembolsoVenda(supa, adminId, String(b.id));
      case "recusar_reembolso_venda": return await recusarReembolsoVenda(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "teste_cotacao": return await testeCotacao(supa, b.produto_id ? String(b.produto_id) : null);
      case "teste_recarga": return await testeRecarga(supa, adminId);
      case "teste_recarga_estado": return await testeRecargaEstado(supa, adminId, String(b.id));
      case "creditos": return json(await creditos(supa, b.filtro === "todos" ? "todos" : "a_entrar", pagina));
      case "pagar_com_colchao": return await pagarComColchao(supa, adminId, String(b.id));
      case "adiantados": return json(await adiantados(supa, String(b.filtro ?? "este_mes")));
      case "adiantado_creditado": return await adiantadoCreditado(supa, adminId, String(b.id));
      case "adiantado_perdido": return await adiantadoPerdido(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "credito_creditado": return await creditoCreditado(supa, adminId, String(b.id));
      case "credito_cancelar": return await creditoCancelar(supa, adminId, String(b.id), String(b.motivo ?? ""));
      case "buscar_compra": return json(await buscarCompra(supa, String(b.busca ?? "")));
      case "abrir_credito": return await abrirCredito(supa, adminId, String(b.compra_id), String(b.origem ?? ""), Number(b.valor), String(b.observacao ?? ""));
      case "registrar_guardado": return await registrarGuardado(supa, String(b.compra_id), String(b.observacao ?? ""));
      case "retirar_nao_ligados": return await retirarNaoLigados(supa, b.simular !== false);
      case "desfazer_retirada": return await desfazerRetirada(supa, b.simular !== false);
      default: return json({ ok: false, mensagem: "Ação desconhecida" }, 400);
    }
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-carteira-admin] erro:", msg);
    return json({ ok: false, mensagem: msg }, 500);
  }
});
