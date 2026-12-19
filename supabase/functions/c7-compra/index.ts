// c7-compra
// ---------
// Botão "Pagar" do pedido (Etapa 2): o vendedor logado paga o pedido da C7
// dentro da Velo. Só funciona com c7_sync_state.compra_api = 'todos', ou
// 'admin' para admin (fase de teste). Compra só pelo clique.
//
// Body { acao }:
//  • "lista"   { ml_order_ids }  → para cada venda: se dá para pagar pela API (envio
//                todo ligado e venda ativa), a compra que já existe e o Saldo Velo.
//  • "cotar"   { ml_order_id }   → cotação na C7 (não cobra) do envio inteiro
//                (carrinho = uma compra), grava/atualiza c7_compras e devolve total,
//                Saldo Velo e quanto falta.
//  • "pagar"   { compra_id, total_visto } → confere a venda no ML, cota de novo
//                (se o total mudou, devolve o novo para o vendedor ver) e:
//                saldo cobre → vai para a fila; não cobre → PIX de recarga da
//                carteira C7 no valor que falta (mínimo R$ 10; sobra = troco).
//  • "estado"  { compra_id }     → estado da compra e do PIX (a janela consulta a
//                cada poucos segundos); de reserva, consulta a recarga na C7 se o
//                webhook não chegou.
//  • "devolver_saldo"            → pede a devolução do Saldo Velo por PIX (chave
//                Pix do perfil). Fica pendente para o admin enquanto
//                reembolso_automatico = false.
//  • "acesso"                    → se a compra pela API está liberada para quem chama
//                (as telas escondem os restos do fluxo antigo só nesse caso) e, se
//                estiver, o Saldo Velo e a devolução em andamento.
//  • "livro"   { pagina }        → histórico do Saldo Velo do próprio vendedor.
//
// Na C7 só cota e gera PIX de recarga. Quem cria o pedido é a c7-compras-cron.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { C7SemChave, consultarRecargaC7, cotarPedidoC7, criarRecargaC7, valorDaRecarga } from "../_shared/c7Api.ts";
import { depoisDoCorteFlex, quantoFalta } from "../_shared/c7Compra.ts";
import { carregarEnvios, conferirNoMl, corpoDoPedido, type Envio } from "../_shared/c7Envio.ts";
import {
  abrirDevolucaoDeSaldo,
  chamarFila,
  COLUNAS_COMPRA,
  type Compra,
  lerModoCompra,
  lerSaldo,
} from "../_shared/c7CompraBanco.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

type Recarga = {
  id: string;
  c7_recarga_id: string | null;
  valor: number;
  status: string;
  copia_e_cola: string | null;
  qr_code_url: string | null;
  expira_em: string | null;
  updated_at: string;
};

const ESTADOS_ATIVOS = new Set(["aguardando_pix", "na_fila", "enviando", "feita", "ja_paga_fora"]);
const MOTIVOS: Record<string, string> = {
  item_nao_ligado: "Um item deste envio não está ligado à C7. Compre no fornecedor.",
  sem_itens: "Este pedido não tem itens.",
  quantidade_invalida: "Quantidade fora do que a C7 aceita (1 a 100 por item).",
  itens_demais: "Mais de 20 produtos diferentes no mesmo envio.",
  venda_encerrada: "A venda não está mais ativa no Mercado Livre (cancelada ou já despachada).",
  etiqueta_pendente: "A etiqueta do Mercado Livre ainda não saiu. Assim que sair, o pagamento libera.",
};

async function usuario(req: Request, supa: Supa): Promise<{ id: string; admin: boolean } | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data } = await supa.auth.getUser(token);
  const id = data?.user?.id;
  if (!id) return null;
  const { data: admin } = await supa.rpc("is_admin", { _user_id: id });
  return { id, admin: admin === true };
}

function vistaDaCompra(c: Compra, recarga: Recarga | null) {
  const cot = c.cotacao ?? {};
  return {
    id: c.id,
    estado: c.estado,
    total: c.total,
    subtotal: cot.subtotal ?? null,
    taxa_flex: cot.taxa_flex ?? 0,
    flex: c.flex,
    itens: Array.isArray(cot.itens)
      ? cot.itens.map((i: Record<string, unknown>) => ({ nome: i.nome, quantidade: i.quantidade, preco_total: i.preco_total }))
      : [],
    ml_order_ids: c.ml_order_ids,
    c7_pedido_id: c.c7_pedido_id,
    c7_status: c.c7_status,
    etiqueta_status: c.c7_etiqueta?.status ?? null,
    rastreio: c.rastreio,
    rastreio_url: c.rastreio_url,
    valor_pago: c.valor_pago,
    feita_em: c.feita_em,
    erro: c.erro?.mensagem ?? null,
    recarga: recarga && recarga.status === "pendente"
      ? { valor: recarga.valor, copia_e_cola: recarga.copia_e_cola, qr_code_url: recarga.qr_code_url, expira_em: recarga.expira_em }
      : null,
  };
}

async function ultimaRecarga(supa: Supa, compraId: string): Promise<Recarga | null> {
  const { data } = await supa.from("c7_recargas")
    .select("id,c7_recarga_id,valor,status,copia_e_cola,qr_code_url,expira_em,updated_at")
    .eq("compra_id", compraId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as Recarga | null) ?? null;
}

async function devolucaoPendente(supa: Supa, userId: string) {
  const { data } = await supa.from("c7_reembolsos").select("id,valor,status,created_at")
    .eq("user_id", userId).eq("tipo", "saldo").in("status", ["pendente", "enviando"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  return data ?? null;
}

async function lerCompra(supa: Supa, id: string, userId: string): Promise<Compra | null> {
  const { data } = await supa.from("c7_compras").select(COLUNAS_COMPRA).eq("id", id).eq("user_id", userId).maybeSingle();
  return (data as Compra | null) ?? null;
}

// ── lista ───────────────────────────────────────────────────────────────────
async function lista(supa: Supa, userId: string, ids: unknown) {
  const mlIds = Array.isArray(ids) ? ids.map(String).filter(Boolean).slice(0, 300) : [];
  const envios = await carregarEnvios(supa, userId, mlIds);
  const chaves = [...new Set([...envios.values()].map((e) => e.chave))];
  const compras = new Map<string, Compra>();
  if (chaves.length > 0) {
    const { data } = await supa.from("c7_compras").select(COLUNAS_COMPRA).in("chave_envio", chaves);
    for (const c of (data ?? []) as Compra[]) compras.set(c.chave_envio, c);
  }
  const vendas: Record<string, unknown> = {};
  for (const id of mlIds) {
    const e = envios.get(id);
    if (!e) continue;
    const c = compras.get(e.chave) ?? null;
    vendas[id] = {
      // Envio todo ligado à API: aparece "Pagar" (ou o estado da compra), não o "Comprar no fornecedor".
      pela_api: e.motivo === null || (c !== null && c.estado !== "cotada"),
      pode_pagar: e.motivo === null && !!e.etiquetaUrl && (!c || !ESTADOS_ATIVOS.has(c.estado)),
      motivo: e.motivo ?? (!e.etiquetaUrl ? "etiqueta_pendente" : null),
      envio_com: e.mlOrderIds.length,
      compra: c && c.user_id === userId ? vistaDaCompra(c, null) : c ? { id: c.id, estado: c.estado } : null,
    };
  }
  return { ok: true, ativo: true, saldo: await lerSaldo(supa, userId), devolucao: await devolucaoPendente(supa, userId), vendas };
}

// ── cotar ───────────────────────────────────────────────────────────────────
async function cotarEnvio(e: Envio, flex: boolean) {
  const corpo = corpoDoPedido({ ...e, flex });
  const r = await cotarPedidoC7(corpo);
  return { corpo, r };
}

async function cotar(supa: Supa, userId: string, mlOrderId: string) {
  const envio = (await carregarEnvios(supa, userId, [mlOrderId])).get(mlOrderId);
  if (!envio) return json({ ok: false, motivo: "nao_encontrado", mensagem: "Pedido não encontrado." }, 404);
  if (envio.motivo) return json({ ok: false, motivo: envio.motivo, mensagem: MOTIVOS[envio.motivo] ?? envio.motivo, titulos: envio.titulosSemLigacao });

  const { data: existente } = await supa.from("c7_compras").select(COLUNAS_COMPRA).eq("chave_envio", envio.chave).maybeSingle();
  const atual = existente as Compra | null;
  if (atual && atual.user_id !== userId) return json({ ok: false, motivo: "outro_usuario", mensagem: "Este envio já está sendo pago por outra conta." }, 409);
  if (atual && ESTADOS_ATIVOS.has(atual.estado)) {
    return json({ ok: true, compra: vistaDaCompra(atual, await ultimaRecarga(supa, atual.id)), saldo: await lerSaldo(supa, userId) });
  }

  const ml = await conferirNoMl(supa, envio);
  if (ml.conferido && !ml.ativa) return json({ ok: false, motivo: "venda_encerrada", mensagem: MOTIVOS.venda_encerrada });
  const flex = ml.conferido ? ml.flex : envio.flex;
  const { corpo, r } = await cotarEnvio(envio, flex);
  if (!r.ok) {
    return json({ ok: false, motivo: "cotacao_falhou", mensagem: `A C7 não cotou este pedido: ${r.erro.mensagem}`, codigo: r.erro.codigo });
  }
  const linha = {
    user_id: userId,
    chave_envio: envio.chave,
    ml_order_ids: envio.mlOrderIds,
    ml_pack_id: envio.packId,
    ml_shipment_id: envio.envioId,
    dropship_order_ids: envio.dropshipIds,
    itens: envio.itens,
    flex,
    cotacao: r.dados,
    total: r.dados.total,
    corpo_pedido: corpo,
    estado: "cotada",
    erro: null,
    updated_at: new Date().toISOString(),
  };
  let compra: Compra | null;
  if (!atual) {
    const { data, error } = await supa.from("c7_compras").insert({ ...linha, idempotency_key: envio.idempotencyKey }).select(COLUNAS_COMPRA).single();
    if (error) return json({ ok: false, motivo: "erro", mensagem: /duplicate|unique/i.test(error.message) ? "Tente de novo." : error.message }, 409);
    compra = data as Compra;
  } else {
    // Compra recusada pela C7 (nenhum pedido foi criado): nova tentativa com chave nova.
    const chave = atual.estado === "recusada" ? `${envio.idempotencyKey}-${Date.now().toString(36)}` : atual.idempotency_key;
    const { data } = await supa.from("c7_compras").update({ ...linha, idempotency_key: chave })
      .eq("id", atual.id).in("estado", ["cotada", "recusada", "cancelada"]).select(COLUNAS_COMPRA).maybeSingle();
    compra = (data as Compra | null) ?? atual;
  }
  const saldo = await lerSaldo(supa, userId);
  const falta = quantoFalta(Number(compra.total ?? 0), saldo);
  return json({
    ok: true,
    compra: vistaDaCompra(compra, null),
    saldo,
    falta,
    recarga_valor: falta > 0 ? valorDaRecarga(falta) : 0,
    etiqueta_pronta: !!envio.etiquetaUrl,
    depois_do_corte_flex: flex && depoisDoCorteFlex(new Date()),
  });
}

// ── pagar ───────────────────────────────────────────────────────────────────
async function pagar(supa: Supa, userId: string, compraId: string, totalVisto: number) {
  const compra = await lerCompra(supa, compraId, userId);
  if (!compra) return json({ ok: false, mensagem: "Compra não encontrada." }, 404);
  if (!["cotada", "aguardando_pix"].includes(compra.estado)) {
    return json({ ok: true, compra: vistaDaCompra(compra, await ultimaRecarga(supa, compra.id)), saldo: await lerSaldo(supa, userId) });
  }

  // PIX ainda válido desta compra: mostra o mesmo, não gera outro.
  const rec = await ultimaRecarga(supa, compra.id);
  if (compra.estado === "aguardando_pix" && rec?.status === "pendente" && rec.expira_em && Date.parse(rec.expira_em) > Date.now() + 5 * 60_000) {
    return json({ ok: true, compra: vistaDaCompra(compra, rec), saldo: await lerSaldo(supa, userId) });
  }

  const envio = (await carregarEnvios(supa, userId, compra.ml_order_ids)).get(compra.ml_order_ids[0]);
  if (!envio || envio.chave !== compra.chave_envio) return json({ ok: false, mensagem: "O envio mudou. Abra o pedido de novo." }, 409);
  if (envio.motivo) return json({ ok: false, motivo: envio.motivo, mensagem: MOTIVOS[envio.motivo] ?? envio.motivo });
  if (!envio.etiquetaUrl) return json({ ok: false, motivo: "etiqueta_pendente", mensagem: MOTIVOS.etiqueta_pendente });
  const ml = await conferirNoMl(supa, envio);
  if (!ml.conferido) return json({ ok: false, motivo: "ml_fora", mensagem: "Não deu para conferir a venda no Mercado Livre agora. Tente de novo em alguns minutos." });
  if (!ml.ativa) return json({ ok: false, motivo: "venda_encerrada", mensagem: MOTIVOS.venda_encerrada });

  // Cota de novo: preço e FLEX do momento. O corpo cotado é o que vai no POST /pedidos.
  const { corpo, r } = await cotarEnvio(envio, ml.flex);
  if (!r.ok) return json({ ok: false, motivo: "cotacao_falhou", mensagem: `A C7 não cotou este pedido: ${r.erro.mensagem}` });
  const total = Number(r.dados.total);
  const { data: atualizada } = await supa.from("c7_compras").update({
    cotacao: r.dados, total, corpo_pedido: corpo, flex: ml.flex, itens: envio.itens,
    dropship_order_ids: envio.dropshipIds, updated_at: new Date().toISOString(),
  }).eq("id", compra.id).in("estado", ["cotada", "aguardando_pix"]).select(COLUNAS_COMPRA).maybeSingle();
  const c = (atualizada as Compra | null) ?? compra;
  if (Math.abs(total - Number(totalVisto)) >= 0.01) {
    return json({ ok: false, motivo: "total_mudou", mensagem: "O total da C7 mudou. Confira o novo valor.", compra: vistaDaCompra(c, null) });
  }

  const saldo = await lerSaldo(supa, userId);
  const falta = quantoFalta(total, saldo);
  if (falta === 0) {
    await supa.from("c7_compras").update({ estado: "na_fila", erro: null, updated_at: new Date().toISOString() })
      .eq("id", c.id).in("estado", ["cotada", "aguardando_pix"]);
    chamarFila();
    return json({ ok: true, compra: vistaDaCompra({ ...c, estado: "na_fila" }, null), saldo });
  }

  // PIX de recarga da carteira C7 no valor que falta.
  const valor = valorDaRecarga(falta);
  const { count } = await supa.from("c7_recargas").select("id", { count: "exact", head: true }).eq("compra_id", c.id);
  const chave = `velo-rec-${c.id}-${(count ?? 0) + 1}`;
  const { data: nova, error: insErr } = await supa.from("c7_recargas")
    .insert({ user_id: userId, compra_id: c.id, idempotency_key: chave, valor, status: "criando" }).select("id").single();
  if (insErr) {
    // Clique duplo: a outra chamada já está gerando o PIX.
    return json({ ok: false, motivo: "repetido", mensagem: "O PIX já está sendo gerado. Aguarde um instante." }, 409);
  }
  const g = await criarRecargaC7(valor, chave);
  if (!g.ok) {
    await supa.from("c7_recargas").update({ status: "erro", erro: `${g.erro.codigo}: ${g.erro.mensagem}`, updated_at: new Date().toISOString() }).eq("id", nova.id);
    const muitos = g.status === 429 || /pendente/i.test(g.erro.mensagem);
    return json({
      ok: false,
      motivo: "pix_falhou",
      mensagem: muitos ? "Muitos PIX abertos agora. Tente de novo em alguns minutos." : `Não deu para gerar o PIX: ${g.erro.mensagem}`,
    });
  }
  const { data: rec2 } = await supa.from("c7_recargas").update({
    c7_recarga_id: g.dados.id,
    status: g.dados.status === "pago" ? "pendente" : g.dados.status,
    copia_e_cola: g.dados.pix?.copia_e_cola ?? null,
    qr_code_url: g.dados.pix?.qr_code_url ?? null,
    expira_em: g.dados.pix?.expira_em ?? null,
    updated_at: new Date().toISOString(),
  }).eq("id", nova.id).select("id,c7_recarga_id,valor,status,copia_e_cola,qr_code_url,expira_em,updated_at").single();
  await supa.from("c7_compras").update({ estado: "aguardando_pix", erro: null, updated_at: new Date().toISOString() })
    .eq("id", c.id).in("estado", ["cotada", "aguardando_pix"]);
  return json({ ok: true, compra: vistaDaCompra({ ...c, estado: "aguardando_pix" }, rec2 as Recarga), saldo, falta, recarga_valor: valor });
}

// ── estado ──────────────────────────────────────────────────────────────────
async function estado(supa: Supa, userId: string, compraId: string) {
  let compra = await lerCompra(supa, compraId, userId);
  if (!compra) return json({ ok: false, mensagem: "Compra não encontrada." }, 404);
  let rec = await ultimaRecarga(supa, compra.id);

  // Reserva do webhook: consulta a recarga na C7 (no máximo a cada 15 s).
  if (rec?.status === "pendente" && rec.c7_recarga_id && Date.now() - Date.parse(rec.updated_at) > 15_000) {
    await supa.from("c7_recargas").update({ updated_at: new Date().toISOString() }).eq("id", rec.id);
    const r = await consultarRecargaC7(rec.c7_recarga_id);
    if (r.ok && r.dados.status === "pago") {
      const { data: pago } = await supa.rpc("c7_recarga_paga", { p_c7_recarga_id: rec.c7_recarga_id, p_valor: Number(r.dados.valor), p_pago_em: r.dados.pago_em });
      if (pago?.ok) {
        await supa.from("c7_compras").update({ estado: "na_fila", updated_at: new Date().toISOString() }).eq("id", compra.id).eq("estado", "aguardando_pix");
        chamarFila();
      }
    } else if (r.ok && ["expirado", "cancelado"].includes(r.dados.status)) {
      await supa.from("c7_recargas").update({ status: r.dados.status, copia_e_cola: null, qr_code_url: null }).eq("id", rec.id);
      await supa.from("c7_compras").update({ estado: "cotada", updated_at: new Date().toISOString() }).eq("id", compra.id).eq("estado", "aguardando_pix");
    }
    compra = (await lerCompra(supa, compraId, userId)) ?? compra;
    rec = await ultimaRecarga(supa, compra.id);
  }
  // O webhook já creditou, mas a compra ainda espera o PIX: manda para a fila.
  if (compra.estado === "aguardando_pix" && rec?.status === "pago") {
    await supa.from("c7_compras").update({ estado: "na_fila", updated_at: new Date().toISOString() }).eq("id", compra.id).eq("estado", "aguardando_pix");
    compra = { ...compra, estado: "na_fila" };
    chamarFila();
  } else if (compra.estado === "na_fila" && Date.now() - Date.parse(compra.updated_at) > 90_000) {
    chamarFila();
  }
  return json({ ok: true, compra: vistaDaCompra(compra, rec), saldo: await lerSaldo(supa, userId) });
}

// ── acesso e livro ──────────────────────────────────────────────────────────
async function acesso(supa: Supa, userId: string, liberadoNoModo: boolean, liberado: boolean) {
  if (!liberadoNoModo) return { ok: true, ativo: false, liberado: false };
  const { data: perfil } = await supa.from("profiles").select("pix_key").eq("user_id", userId).maybeSingle();
  return {
    ok: true,
    // ativo: o vendedor está no fluxo novo (Saldo Velo visível). liberado: e a API está no ar
    // (com ela fora, "Comprar no fornecedor" volta e as telas mostram o link de novo).
    ativo: true,
    liberado,
    saldo: await lerSaldo(supa, userId),
    devolucao: await devolucaoPendente(supa, userId),
    tem_chave_pix: !!perfil?.pix_key,
  };
}

const POR_PAGINA_LIVRO = 30;
async function livro(supa: Supa, userId: string, pagina: unknown) {
  const p = Math.max(0, Math.min(200, Math.floor(Number(pagina) || 0)));
  const { data, count } = await supa.from("c7_movimentos")
    .select("id,tipo,valor,saldo_depois,created_at", { count: "exact" })
    .eq("user_id", userId).order("id", { ascending: false })
    .range(p * POR_PAGINA_LIVRO, p * POR_PAGINA_LIVRO + POR_PAGINA_LIVRO - 1);
  return { ok: true, movimentos: data ?? [], total: count ?? 0, pagina: p, por_pagina: POR_PAGINA_LIVRO };
}

// ── devolver saldo ──────────────────────────────────────────────────────────
async function devolverSaldo(supa: Supa, userId: string) {
  const pendente = await devolucaoPendente(supa, userId);
  if (pendente) return json({ ok: true, devolucao: pendente, mensagem: "Você já tem uma devolução em andamento." });
  const { data: perfil } = await supa.from("profiles").select("pix_key").eq("user_id", userId).maybeSingle();
  if (!perfil?.pix_key) return json({ ok: false, motivo: "sem_chave_pix", mensagem: "Cadastre sua chave Pix para receber a devolução." });
  const saldo = await lerSaldo(supa, userId);
  if (saldo < 1) return json({ ok: false, motivo: "sem_saldo", mensagem: "Você não tem Saldo Velo para devolver." });
  const r = await abrirDevolucaoDeSaldo(supa, { userId, valor: saldo, motivo: "Devolução do Saldo Velo pedida pelo vendedor", pedidoPeloVendedor: true });
  if (!r.ok) return json({ ok: false, mensagem: "Não deu para pedir a devolução agora. Tente de novo." }, 409);
  return json({ ok: true, devolucao: await devolucaoPendente(supa, userId), saldo: await lerSaldo(supa, userId) });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const quem = await usuario(req, supa);
  if (!quem) return json({ error: "Não autenticado" }, 401);
  const { modo, apiFora } = await lerModoCompra(supa);
  // API da C7 fora (sync com 3 falhas seguidas): volta o "Comprar no fornecedor".
  const liberadoNoModo = modo === "todos" || (modo === "admin" && quem.admin);
  const liberado = liberadoNoModo && !apiFora;
  const body = (await req.json().catch(() => ({}))) as {
    acao?: string;
    ml_order_ids?: unknown;
    ml_order_id?: string;
    compra_id?: string;
    total_visto?: number;
    pagina?: number;
  };
  try {
    if (body.acao === "acesso") return json(await acesso(supa, quem.id, liberadoNoModo, liberado));
    if (body.acao === "livro") {
      if (!liberadoNoModo) return json({ ok: false, motivo: "desligado", mensagem: "O Saldo Velo ainda não está liberado." }, 403);
      return json(await livro(supa, quem.id, body.pagina));
    }
    // Desligado: a tela segue com o "Comprar no fornecedor" de sempre.
    if (body.acao === "lista" && !liberado) return json({ ok: true, ativo: false, vendas: {} });
    // Compra já começada continua visível mesmo com a API fora (PIX, fila, rastreio).
    if (liberadoNoModo && body.acao === "estado" && body.compra_id) return await estado(supa, quem.id, body.compra_id);
    if (liberadoNoModo && body.acao === "devolver_saldo") return await devolverSaldo(supa, quem.id);
    if (!liberado) {
      return json({ ok: false, motivo: apiFora ? "api_fora" : "desligado", mensagem: apiFora ? "A C7 está fora agora. Compre no fornecedor." : "O pagamento pela Velo ainda não está liberado." }, 403);
    }
    if (body.acao === "lista") return json(await lista(supa, quem.id, body.ml_order_ids));
    if (body.acao === "cotar") {
      if (!body.ml_order_id) return json({ ok: false, mensagem: "Informe o pedido." }, 400);
      return await cotar(supa, quem.id, String(body.ml_order_id));
    }
    if (body.acao === "pagar") {
      if (!body.compra_id) return json({ ok: false, mensagem: "Informe a compra." }, 400);
      return await pagar(supa, quem.id, body.compra_id, Number(body.total_visto));
    }
    if (body.acao === "estado") {
      if (!body.compra_id) return json({ ok: false, mensagem: "Informe a compra." }, 400);
      return await estado(supa, quem.id, body.compra_id);
    }
    if (body.acao === "devolver_saldo") return await devolverSaldo(supa, quem.id);
    return json({ ok: false, mensagem: "Ação desconhecida" }, 400);
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-compra] erro:", msg);
    return json({ ok: false, mensagem: "Não deu para concluir agora. Tente de novo." }, 500);
  }
});
