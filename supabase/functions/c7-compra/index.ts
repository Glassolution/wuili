// c7-compra
// ---------
// Botão "Pagar" do pedido (Etapa 2): o vendedor logado paga o pedido da C7
// dentro da Velo. Só para o público escolhido na Carteira C7 (grupos admin/base/pro/business
// e vendedores escolhidos; c7Publico.ts, 0108).
//
// Body { acao }:
//  • "lista"   { ml_order_ids }  → para cada venda: se dá para pagar pela API (envio
//                todo ligado e venda ativa), a compra que já existe e o Saldo Velo.
//  • "cotar"   { ml_order_id, escolhas?, refazer_escolha? } → sem certeza da variação,
//                devolve as opções da C7 (motivo escolher_variacao); com `escolhas`
//                ({ chave: id da opção }), guarda na compra e segue. A ligação do
//                catálogo não muda. Senão, cotação na C7 (não cobra) do envio inteiro
//                (carrinho = uma compra), grava/atualiza c7_compras e devolve total,
//                Saldo Velo e quanto falta.
//  • "pagar"   { compra_id, total_visto, ciente_fora? } → confere a venda no ML, cota de novo
//                (se o total mudou, devolve o novo para o vendedor ver) e:
//                saldo cobre → vai para a fila; não cobre → PIX de recarga da
//                carteira C7 no valor que falta (mínimo R$ 10; sobra = troco).
//  • "estado"  { compra_id }     → estado da compra e do PIX (a janela consulta a
//                cada poucos segundos); de reserva, consulta a recarga na C7 se o
//                webhook não chegou.
// C7 fora do ar (31/12/2026): o total é estimado com o custo que a Velo conhece, o Saldo Velo é
// reservado e a compra espera na fila; a c7-compras-cron cota de novo antes de comprar. PIX não
// sai nessa hora (quem gera é a C7).
//
// Antes do lançamento (21/12/2026): saque SEMANAL (pedido até quinta é pago na sexta;
// "acesso" devolve saque.previsto_em e a devolução em andamento com previsto_em),
// "reservado" no acesso, PIX de recarga em rodízio de chaves e um PIX aberto por vendedor.
//
//  • "devolver_saldo"            → pede a devolução do Saldo Velo por PIX (chave
//                Pix do perfil). Fica pendente para o admin enquanto
//                reembolso_automatico = false.
//  • "acesso"                    → se a compra pela API está liberada para quem chama
//                (as telas escondem os restos do fluxo antigo só nesse caso) e, se
//                estiver, o Saldo Velo e a devolução em andamento.
//  • "livro"   { pagina }        → histórico do Saldo Velo do próprio vendedor.
//
// Carteira do vendedor (rodada 5, 19/12/2026):
//  • "recarregar" { valor }      → "Colocar dinheiro": PIX de recarga sem compra
//                (mínimo R$ 10); entra no Saldo Velo pelo webhook recarga.paga.
//  • "recarga_estado" { id }     → estado do PIX (consulta a C7 se o webhook atrasar).
//  • "preferencias" { pagar_automatico? } → lê ou muda o "Pagar automaticamente".
//  • "vendas" { pagina }         → todas as vendas do ML do vendedor, com a situação
//                no ML, o pagamento pela Velo e o reembolso de cada uma.
//  • "verificar_reembolso" { ml_order_id } → confere na hora (venda paga pela Velo,
//                cancelada/reembolsada no ML, uma por venda, até 48 h, valor ≤ o
//                pago) e, se passar, abre o pedido para o admin (c7_reembolsos_venda).
//
// Lote e saldo a entrar (20/12/2026):
//  • Pagar (com o saldo ou depois do PIX) RESERVA o total no Saldo Velo na hora e a
//    compra espera o próximo lote (FLEX 11h, normal 12h, dia útil; ver _shared/c7Lote.ts).
//    A tela mostra "O pedido vai para a C7 hoje às 12h". Prazo de despacho do ML antes
//    do lote → sai na hora.
//  • Saldo Velo = disponível (c7_saldos) + a entrar (c7_creditos 'a_entrar': reembolso
//    aprovado ou C7 cancelou, esperando a C7 creditar). Saque só do disponível.
//  • O número do pedido na C7 para o vendedor é o código da etiqueta (ETQ-…).
//
// Na C7 só cota e gera PIX de recarga. Quem cria o pedido é a c7-compras-cron.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { C7SemChave, consultarRecargaC7, cotarPedidoC7, valorDaRecarga } from "../_shared/c7Api.ts";
import { quantoFalta } from "../_shared/c7Compra.ts";
import { c7ForaDoAr, cotacaoEstimada, type EscolhaC7, escolhaDaOpcao, opcoesDoProduto } from "../_shared/c7Escolha.ts";
import { carregarEnvios, conferirNoMl, corpoDoPedido, type Envio, filtroDono, sellersDoUsuario } from "../_shared/c7Envio.ts";
import {
  atualizarRecarga,
  COLUNAS_RECARGA,
  criarRecargaAvulsa,
  gerarPixComVaga,
  gravarPixGerado,
  mensagemPixAberto,
  pixAbertoDoVendedor,
  type RecargaLinha,
  vistaRecarga,
} from "../_shared/c7CompraFluxo.ts";
import { diaDoSaque, textoDoDia } from "../_shared/c7Lote.ts";
import { paraValidaPay } from "../_shared/chavePix.ts";
import { jaDevolvidoAoSaldo, situacaoGuardada } from "../_shared/c7Reembolso.ts";
import { abrirReembolsoVenda } from "../_shared/c7ReembolsoVenda.ts";
import { liberadoPara } from "../_shared/c7Publico.ts";
import {
  abrirDevolucaoDeSaldo,
  chamarFila,
  COLUNAS_COMPRA,
  type Compra,
  entrarNoLote,
  etqDaCompra,
  lerModoCompra,
  lerSaldo,
  lerSaqueLiberado,
} from "../_shared/c7CompraBanco.ts";


const brlTexto = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;
const dataSp = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const dataHoraSp = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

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
  chave_n?: number | null;
  valor: number;
  status: string;
  copia_e_cola: string | null;
  qr_code_url: string | null;
  expira_em: string | null;
  updated_at: string;
};

const ESTADOS_ATIVOS = new Set(["aguardando_pix", "na_fila", "enviando", "feita", "ja_paga_fora"]);
const MOTIVOS: Record<string, string> = {
  item_nao_ligado: "Um produto deste envio ainda não está ligado à C7. A Velo vai conferir.",
  ligacao_em_conferencia: "O preço deste produto mudou muito na C7 e a Velo está conferindo antes de liberar o pagamento.",
  escolher_variacao: "Escolha qual variação da C7 vai para o comprador.",
  pack_incompleto: "Outra venda deste mesmo pacote ainda está chegando do Mercado Livre. Tente de novo em um minuto para pagar tudo junto.",
  itens_de_fora: "Este pacote tem produto que não é da Velo. Confirme que você vai enviar esse produto por conta própria.",
  c7_fora_sem_custo: "A C7 está fora do ar e a Velo não tem o preço deste produto. Tente de novo mais tarde.",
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
    etq: etqDaCompra(c),
    // Total com o custo que a Velo conhece: a C7 estava fora do ar.
    estimada: cot.estimada === true,
    lote_em: c.estado === "na_fila" ? c.lote_em ?? null : null,
    guardado_ate: c.guardado_ate ?? null,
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
    .select("id,c7_recarga_id,chave_n,valor,status,copia_e_cola,qr_code_url,expira_em,updated_at")
    .eq("compra_id", compraId).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as Recarga | null) ?? null;
}

/** Saque em andamento, com o dia previsto do pagamento (saque semanal: ver diaDoSaque). */
async function devolucaoPendente(supa: Supa, userId: string) {
  const { data } = await supa.from("c7_reembolsos").select("id,valor,status,created_at")
    .eq("user_id", userId).eq("tipo", "saldo").in("status", ["pendente", "enviando", "falhou"])
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (!data) return null;
  const previsto = diaDoSaque(new Date(data.created_at));
  return { ...data, valor: Number(data.valor), previsto_em: previsto, previsto_texto: textoDoDia(previsto) };
}

/** Quando um saque pedido agora seria pago. */
function saqueSePedirAgora() {
  const dia = diaDoSaque(new Date());
  return { previsto_em: dia, previsto_texto: textoDoDia(dia) };
}

/** Reservado: pedidos pagos que esperam o lote (o valor já saiu do disponível). */
async function reservado(supa: Supa, userId: string): Promise<{ valor: number; quantidade: number }> {
  const { data } = await supa.from("c7_compras").select("valor_reservado").eq("user_id", userId).in("estado", ["na_fila", "enviando"]).limit(200);
  const vs = ((data ?? []) as Array<{ valor_reservado: number | null }>).map((c) => Number(c.valor_reservado ?? 0)).filter((v) => v > 0);
  return { valor: Math.round(vs.reduce((a, b) => a + b, 0) * 100) / 100, quantidade: vs.length };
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
      // Ligação em conferência: só uma compra já paga (ou com PIX aberto) continua aparecendo.
      // Variação a escolher também: a escolha é feita na janela de pagar.
      pela_api: e.motivo === null || e.motivo === "escolher_variacao" || (c !== null && (e.motivo === "ligacao_em_conferencia" ? ESTADOS_ATIVOS.has(c.estado) : c.estado !== "cotada")),
      pode_pagar: (e.motivo === null || e.motivo === "escolher_variacao") && !!e.etiquetaUrl && (!c || !ESTADOS_ATIVOS.has(c.estado)),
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
  if (r.ok) return { ok: true as const, corpo, dados: r.dados, estimada: false };
  if (!c7ForaDoAr(r)) return { ok: false as const, motivo: "cotacao_falhou", mensagem: `A C7 não cotou este pedido: ${r.erro.mensagem}`, codigo: r.erro.codigo };
  // C7 fora do ar: segue com o custo que a Velo conhece; a fila cota de novo antes de comprar.
  const dados = cotacaoEstimada(e.itens, flex);
  return dados
    ? { ok: true as const, corpo, dados, estimada: true }
    : { ok: false as const, motivo: "c7_fora_sem_custo", mensagem: MOTIVOS.c7_fora_sem_custo, codigo: r.erro.codigo };
}

/** Itens do envio cuja variação o vendedor escolhe (ou quer escolher de novo), com o que a C7 tem para cada um. */
async function itensParaEscolher(e: Envio, refazer: boolean) {
  const itens = e.itens.filter((i) => i.escolher || (refazer && i.escolhido));
  return await Promise.all(itens.map(async (i) => {
    const produto = i.produto ? e.produtos.get(i.produto) : undefined;
    return { item: i, opcoes: produto ? await opcoesDoProduto(produto) : [] };
  }));
}
type ItensParaEscolher = Awaited<ReturnType<typeof itensParaEscolher>>;

const pedirEscolha = (itens: ItensParaEscolher, mensagem = MOTIVOS.escolher_variacao) => json({
  ok: false, motivo: "escolher_variacao", mensagem,
  itens: itens.map(({ item, opcoes }) => ({ chave: item.chave, titulo: item.titulo, vendida: item.vendida ?? null, quantidade: item.quantidade, opcoes })),
});

/** Só vale escolha de uma opção que a C7 tem para aquele item agora; qualquer outra volta para a lista. */
function lerEscolhas(itens: ItensParaEscolher, pedidas: Record<string, unknown> | null): Record<string, EscolhaC7> {
  const out: Record<string, EscolhaC7> = {};
  if (!pedidas) return out;
  for (const { item, opcoes } of itens) {
    const id = pedidas[item.chave ?? ""];
    const opcao = opcoes.find((o) => o.id === id && o.disponivel);
    if (item.chave && opcao) out[item.chave] = escolhaDaOpcao(opcao);
  }
  return out;
}

async function cotar(supa: Supa, userId: string, mlOrderId: string, pedidas: unknown, refazer: boolean) {
  let envio = (await carregarEnvios(supa, userId, [mlOrderId])).get(mlOrderId);
  if (!envio) return json({ ok: false, motivo: "nao_encontrado", mensagem: "Pedido não encontrado." }, 404);

  const { data: existente } = await supa.from("c7_compras").select(COLUNAS_COMPRA).eq("chave_envio", envio.chave).maybeSingle();
  const atual = existente as Compra | null;
  if (atual && atual.user_id !== userId) return json({ ok: false, motivo: "outro_usuario", mensagem: "Este envio já está sendo pago por outra conta." }, 409);
  if (atual && ESTADOS_ATIVOS.has(atual.estado)) {
    return json({ ok: true, compra: vistaDaCompra(atual, await ultimaRecarga(supa, atual.id)), saldo: await lerSaldo(supa, userId) });
  }
  if (envio.motivo === "escolher_variacao" || (refazer && !envio.motivo)) {
    const itens = await itensParaEscolher(envio, refazer);
    const marcadas = pedidas && typeof pedidas === "object" ? pedidas as Record<string, unknown> : null;
    const novas = lerEscolhas(itens, marcadas);
    // Item já escolhido antes e que não veio marcado agora fica como estava.
    const falta = itens.some(({ item }) => {
      const chave = item.chave ?? "";
      return !novas[chave] && (item.escolher || !marcadas || chave in marcadas);
    });
    if (falta) return pedirEscolha(itens);
    envio = (await carregarEnvios(supa, userId, [mlOrderId], novas)).get(mlOrderId)!;
  }
  if (envio.motivo) return json({ ok: false, motivo: envio.motivo, mensagem: MOTIVOS[envio.motivo] ?? envio.motivo, titulos: envio.titulosSemLigacao });

  const ml = await conferirNoMl(supa, envio);
  if (ml.conferido && !ml.ativa) return json({ ok: false, motivo: "venda_encerrada", mensagem: MOTIVOS.venda_encerrada });
  if (ml.faltam?.length) return json({ ok: false, motivo: "pack_incompleto", mensagem: MOTIVOS.pack_incompleto });
  const flex = ml.conferido ? ml.flex : envio.flex;
  const q = await cotarEnvio(envio, flex);
  if (!q.ok) return json(q);
  const linha = {
    user_id: userId,
    chave_envio: envio.chave,
    ml_order_ids: envio.mlOrderIds,
    ml_pack_id: envio.packId,
    ml_shipment_id: envio.envioId,
    dropship_order_ids: envio.dropshipIds,
    itens: envio.itens,
    escolhas: envio.escolhas,
    flex,
    cotacao: q.dados,
    total: q.dados.total,
    corpo_pedido: q.corpo,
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
    tem_escolha: Object.keys(envio.escolhas).length > 0,
    itens_fora: ml.fora ?? envio.itensDeFora,
  });
}

// ── pagar ───────────────────────────────────────────────────────────────────
async function pagar(supa: Supa, userId: string, compraId: string, totalVisto: number, cienteFora: boolean) {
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
  if (ml.faltam?.length) return json({ ok: false, motivo: "pack_incompleto", mensagem: MOTIVOS.pack_incompleto });
  if (Number(ml.fora ?? 0) > 0 && !cienteFora) return json({ ok: false, motivo: "itens_de_fora", mensagem: MOTIVOS.itens_de_fora, itens_fora: ml.fora });

  // Cota de novo: preço e FLEX do momento. O corpo cotado é o que vai no POST /pedidos.
  const q = await cotarEnvio(envio, ml.flex);
  if (!q.ok) return json(q);
  const total = Number(q.dados.total);
  const { data: atualizada } = await supa.from("c7_compras").update({
    cotacao: q.dados, total, corpo_pedido: q.corpo, flex: ml.flex, itens: envio.itens,
    dropship_order_ids: envio.dropshipIds, prazo_despacho: ml.prazo, updated_at: new Date().toISOString(),
  }).eq("id", compra.id).in("estado", ["cotada", "aguardando_pix"]).select(COLUNAS_COMPRA).maybeSingle();
  const c = (atualizada as Compra | null) ?? compra;
  if (Math.abs(total - Number(totalVisto)) >= 0.01) {
    return json({ ok: false, motivo: "total_mudou", mensagem: "O total da C7 mudou. Confira o novo valor.", compra: vistaDaCompra(c, null) });
  }

  const saldo = await lerSaldo(supa, userId);
  const falta = quantoFalta(total, saldo);
  if (falta === 0) {
    // Reserva o total no Saldo Velo agora; o pedido vai para a C7 no próximo lote.
    const lote = await entrarNoLote(supa, { id: c.id, flex: ml.flex }, ml.prazo, false);
    if (!lote.ok) {
      return json({ ok: false, motivo: lote.erro, mensagem: lote.erro === "saldo_insuficiente" ? "Seu Saldo Velo mudou e não cobre mais o total. Abra o pedido de novo." : "Não deu para pagar agora. Tente de novo." });
    }
    const depois = (await lerCompra(supa, c.id, userId)) ?? c;
    return json({ ok: true, compra: vistaDaCompra(depois, null), saldo: await lerSaldo(supa, userId) });
  }

  if (q.estimada) {
    return json({ ok: false, motivo: "c7_fora_sem_saldo", mensagem: `A C7 está fora do ar e não gera PIX agora. Faltam ${brlTexto(falta)} no seu Saldo Velo para deixar este pedido pago.`, compra: vistaDaCompra(c, null) });
  }

  // Um PIX aberto por vendedor: outro PIX ainda válido (de outro pedido ou de
  // "Colocar dinheiro") segura este. Cada chave da C7 aceita só 5 PIX pendentes.
  const outroPix = await pixAbertoDoVendedor(supa, userId, c.id);
  if (outroPix) return json({ ok: false, motivo: "pix_aberto", mensagem: mensagemPixAberto(outroPix) });

  // PIX de recarga da carteira C7 no valor que falta (chave em rodízio).
  const valor = valorDaRecarga(falta);
  const { count } = await supa.from("c7_recargas").select("id", { count: "exact", head: true }).eq("compra_id", c.id);
  const chave = `velo-rec-${c.id}-${(count ?? 0) + 1}`;
  const { data: nova, error: insErr } = await supa.from("c7_recargas")
    .insert({ user_id: userId, compra_id: c.id, idempotency_key: chave, valor, status: "criando" }).select("id").single();
  if (insErr) {
    // Clique duplo: a outra chamada já está gerando o PIX.
    return json({ ok: false, motivo: "repetido", mensagem: "O PIX já está sendo gerado. Aguarde um instante." }, 409);
  }
  const g = await gerarPixComVaga(supa, nova.id, valor, chave);
  if (!g.ok) {
    await supa.from("c7_recargas").update({ status: "erro", erro: g.erro, updated_at: new Date().toISOString() }).eq("id", nova.id);
    return json({ ok: false, motivo: "pix_falhou", mensagem: g.cheio ? g.mensagem : `Não deu para gerar o PIX: ${g.mensagem}` });
  }
  const rec2 = await gravarPixGerado(supa, nova.id, g.dados);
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
    const r = await consultarRecargaC7(rec.c7_recarga_id, rec.chave_n ?? 1);
    if (r.ok && r.dados.status === "pago") {
      const { data: pago } = await supa.rpc("c7_recarga_paga", { p_c7_recarga_id: rec.c7_recarga_id, p_valor: Number(r.dados.valor), p_pago_em: r.dados.pago_em });
      if (pago?.ok) await entrarNoLote(supa, { id: compra.id, flex: compra.flex }, compra.prazo_despacho, compra.automatica);
    } else if (r.ok && ["expirado", "cancelado"].includes(r.dados.status)) {
      await supa.from("c7_recargas").update({ status: r.dados.status, copia_e_cola: null, qr_code_url: null }).eq("id", rec.id);
      await supa.from("c7_compras").update({ estado: "cotada", updated_at: new Date().toISOString() }).eq("id", compra.id).eq("estado", "aguardando_pix");
    }
    compra = (await lerCompra(supa, compraId, userId)) ?? compra;
    rec = await ultimaRecarga(supa, compra.id);
  }
  // O webhook já creditou, mas a compra ainda espera o PIX: manda para a fila.
  if (compra.estado === "aguardando_pix" && rec?.status === "pago") {
    await entrarNoLote(supa, { id: compra.id, flex: compra.flex }, compra.prazo_despacho, compra.automatica);
    compra = (await lerCompra(supa, compraId, userId)) ?? compra;
  } else if (compra.estado === "na_fila" && (!compra.lote_em || Date.parse(compra.lote_em) <= Date.now()) && Date.now() - Date.parse(compra.updated_at) > 90_000) {
    chamarFila();
  }
  return json({ ok: true, compra: vistaDaCompra(compra, rec), saldo: await lerSaldo(supa, userId) });
}

// ── acesso e livro ──────────────────────────────────────────────────────────
async function acesso(supa: Supa, userId: string, liberadoNoModo: boolean, apiFora: boolean) {
  if (!liberadoNoModo) return { ok: true, ativo: false, liberado: false };
  const { data: perfil } = await supa.from("profiles").select("pix_key,pix_key_type").eq("user_id", userId).maybeSingle();
  const saldo = await lerSaldo(supa, userId);
  return {
    ok: true,
    // Com a C7 fora do ar o pagamento segue pela Velo (31/12/2026), então liberado = ativo.
    ativo: true,
    liberado: true,
    api_fora: apiFora,
    saldo,
    a_entrar: await aEntrar(supa, userId),
    reservado: await reservado(supa, userId),
    devolucao: await devolucaoPendente(supa, userId),
    saque: saqueSePedirAgora(),
    // Quanto pode sacar agora: recarga e reembolso do colchão (0110) só 7 dias depois, chave trocada há < 24 h bloqueia (0107).
    saque_liberado: await lerSaqueLiberado(supa, userId),
    // Chave no formato que a ValidaPay aceita (chavePix.ts); inválida = pede para cadastrar de novo.
    tem_chave_pix: !!paraValidaPay(perfil?.pix_key, perfil?.pix_key_type),
    pagar_automatico: await lerPagarAutomatico(supa, userId),
    espera: await esperaDeSaldo(supa, userId, Number(saldo)),
    reembolsos_abertos: await reembolsosAbertos(supa, userId),
  };
}

/** Pedidos do "Pagar automaticamente" parados por falta de saldo, e quanto falta para todos. */
async function esperaDeSaldo(supa: Supa, userId: string, saldo: number) {
  const { data } = await supa.from("c7_compras").select("total").eq("user_id", userId).eq("estado", "cotada")
    .eq("automatica", true).not("espera_saldo_desde", "is", null).limit(50);
  const totais = ((data ?? []) as Array<{ total: number | null }>).map((c) => Number(c.total ?? 0));
  if (totais.length === 0) return null;
  const soma = totais.reduce((a, b) => a + b, 0);
  return { quantidade: totais.length, falta: Math.max(0, Math.round((soma - saldo) * 100) / 100) };
}

/** Saldo "a entrar": créditos que a C7 ainda vai fazer (não dá para usar nem sacar até lá). */
async function aEntrar(supa: Supa, userId: string): Promise<{ valor: number; quantidade: number }> {
  const { data } = await supa.from("c7_creditos").select("valor").eq("user_id", userId).eq("status", "a_entrar").limit(500);
  const vs = ((data ?? []) as Array<{ valor: number }>).map((k) => Number(k.valor));
  return { valor: Math.round(vs.reduce((a, b) => a + b, 0) * 100) / 100, quantidade: vs.length };
}

async function reembolsosAbertos(supa: Supa, userId: string): Promise<number> {
  const { count } = await supa.from("c7_reembolsos_venda").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "pendente");
  return count ?? 0;
}

async function lerPagarAutomatico(supa: Supa, userId: string): Promise<boolean> {
  const { data } = await supa.from("c7_preferencias").select("pagar_automatico").eq("user_id", userId).maybeSingle();
  return data?.pagar_automatico === true;
}

// ── carteira: colocar dinheiro ──────────────────────────────────────────────
async function recarregar(supa: Supa, userId: string, valor: unknown) {
  const r = await criarRecargaAvulsa(supa, userId, Number(valor), "carteira");
  return json(r.ok ? { ...r, saldo: await lerSaldo(supa, userId) } : r);
}

async function recargaEstado(supa: Supa, userId: string, id: string) {
  const { data } = await supa.from("c7_recargas").select(COLUNAS_RECARGA).eq("id", id).eq("user_id", userId).maybeSingle();
  if (!data) return json({ ok: false, mensagem: "PIX não encontrado." }, 404);
  const { recarga, pagaAgora } = await atualizarRecarga(supa, data as RecargaLinha);
  // Dinheiro novo no saldo: pedidos do "Pagar automaticamente" que esperavam saldo seguem.
  if (pagaAgora) chamarFila();
  return json({ ok: true, recarga: vistaRecarga(recarga), saldo: await lerSaldo(supa, userId) });
}

// ── pagar automaticamente ───────────────────────────────────────────────────
async function preferencias(supa: Supa, userId: string, valor: unknown) {
  if (typeof valor === "boolean") {
    const { error } = await supa.from("c7_preferencias")
      .upsert({ user_id: userId, pagar_automatico: valor, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) return json({ ok: false, mensagem: "Não deu para salvar agora. Tente de novo." }, 500);
    if (valor) chamarFila();
  }
  return json({ ok: true, pagar_automatico: await lerPagarAutomatico(supa, userId) });
}

// ── vendas e reembolso ──────────────────────────────────────────────────────
const POR_PAGINA_VENDAS = 20;
type CompraDaVenda = { id: string; user_id: string; estado: string; valor_pago: number | null; c7_status: string | null; devolvida_ao_saldo_em: string | null; ml_order_ids: string[]; total: number | null; c7_etiqueta: { codigo?: string; status?: string | null } | null; guardado_ate?: string | null };
type CreditoDaVenda = { compra_id: string; status: string; valor: number; origem: string; created_at: string; creditado_em: string | null; cancelado_motivo: string | null };
type ReembolsoVenda = { id: string; compra_id: string; status: string; valor: number; motivo_recusa: string | null; created_at: string; decidido_em: string | null };

/**
 * Foto de cada venda (janela "Pedir reembolso"). orders.product_image quase sempre vem vazio
 * nas vendas do ML (22/12/2026): usa a miniatura do anúncio (user_publications pelo id do
 * item no JSON da venda) ou a 1ª foto do produto do catálogo. http → https.
 */
async function fotosDasVendas(supa: Supa, userId: string, linhas: Array<Record<string, unknown>>): Promise<Map<string, string>> {
  const fotos = new Map<string, string>();
  const https = (u: unknown) => (typeof u === "string" && u.trim() ? u.trim().replace(/^http:\/\//i, "https://") : null);
  const itemDa = (raw: unknown): string | null => {
    const itens = (raw as { order_items?: Array<{ item?: { id?: string } }> } | null)?.order_items;
    const id = Array.isArray(itens) ? itens[0]?.item?.id : null;
    return typeof id === "string" && id ? id : null;
  };
  const faltam = linhas.filter((l) => {
    const f = https(l.product_image);
    if (f) fotos.set(String(l.ml_order_id), f);
    return !f;
  });
  if (faltam.length === 0) return fotos;
  const itens = [...new Set(faltam.map((l) => itemDa(l.raw)).filter((x): x is string => !!x))];
  const pubs = new Map<string, { thumbnail: string | null; catalog_product_id: string | null }>();
  if (itens.length) {
    const { data } = await supa.from("user_publications").select("ml_item_id,thumbnail,catalog_product_id")
      .eq("user_id", userId).in("ml_item_id", itens).limit(200);
    for (const p of (data ?? []) as Array<{ ml_item_id: string; thumbnail: string | null; catalog_product_id: string | null }>) pubs.set(p.ml_item_id, p);
  }
  const catalogo = [...new Set(faltam.map((l) => (l.catalog_product_id as string | null) ?? pubs.get(itemDa(l.raw) ?? "")?.catalog_product_id ?? null)
    .filter((x): x is string => !!x))];
  const imagens = new Map<string, string>();
  if (catalogo.length) {
    const { data } = await supa.from("catalog_products").select("id,images").in("id", catalogo);
    for (const c of (data ?? []) as Array<{ id: string; images: unknown }>) {
      const primeira = Array.isArray(c.images) ? https(c.images.find((i) => typeof i === "string" && i.trim())) : null;
      if (primeira) imagens.set(c.id, primeira);
    }
  }
  for (const l of faltam) {
    const pub = pubs.get(itemDa(l.raw) ?? "");
    const cat = (l.catalog_product_id as string | null) ?? pub?.catalog_product_id ?? null;
    const f = https(pub?.thumbnail) ?? (cat ? imagens.get(cat) ?? null : null);
    if (f) fotos.set(String(l.ml_order_id), f);
  }
  return fotos;
}

async function vendas(supa: Supa, userId: string, pagina: unknown) {
  const p = Math.max(0, Math.min(500, Math.floor(Number(pagina) || 0)));
  const sellers = await sellersDoUsuario(supa, userId);
  const { data, count } = await supa.from("orders")
    .select("id,ml_order_id,status,product_title,product_image,catalog_product_id,quantity,sale_price,total_amount,ordered_at,created_at,raw", { count: "exact" })
    .eq("platform", "mercadolivre").not("da_velo", "is", false).or(filtroDono(userId, sellers)).not("ml_order_id", "is", null)
    .order("ordered_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false })
    .range(p * POR_PAGINA_VENDAS, p * POR_PAGINA_VENDAS + POR_PAGINA_VENDAS - 1);
  const linhas = (data ?? []) as Array<Record<string, unknown> & { ml_order_id: string; raw: unknown; status: string }>;
  const ids = linhas.map((l) => String(l.ml_order_id));
  const compras: CompraDaVenda[] = [];
  if (ids.length > 0) {
    const { data: cs } = await supa.from("c7_compras").select("id,user_id,estado,valor_pago,c7_status,devolvida_ao_saldo_em,ml_order_ids,total,c7_etiqueta,guardado_ate")
      .eq("user_id", userId).overlaps("ml_order_ids", ids);
    compras.push(...((cs ?? []) as CompraDaVenda[]));
  }
  const reembolsos = new Map<string, ReembolsoVenda>();
  if (compras.length > 0) {
    const { data: rs } = await supa.from("c7_reembolsos_venda").select("id,compra_id,status,valor,motivo_recusa,created_at,decidido_em")
      .in("compra_id", compras.map((c) => c.id)).order("created_at", { ascending: true });
    for (const rv of (rs ?? []) as ReembolsoVenda[]) reembolsos.set(rv.compra_id, rv); // fica o mais recente
  }
  const creditos = new Map<string, CreditoDaVenda>();
  if (compras.length > 0) {
    const { data: ks } = await supa.from("c7_creditos").select("compra_id,status,valor,origem,created_at,creditado_em,cancelado_motivo")
      .in("compra_id", compras.map((c) => c.id)).order("created_at", { ascending: true });
    for (const k of (ks ?? []) as CreditoDaVenda[]) creditos.set(k.compra_id, k); // fica o mais recente
  }
  const fotos = await fotosDasVendas(supa, userId, linhas);
  const lista = linhas.map((l) => {
    const id = String(l.ml_order_id);
    const c = compras.find((x) => x.ml_order_ids.includes(id)) ?? null;
    const rv = c ? reembolsos.get(c.id) ?? null : null;
    const situacao = situacaoGuardada(l.status, l.raw);
    const pagaPelaVelo = c?.estado === "feita";
    const devolvido = jaDevolvidoAoSaldo(c);
    const k = c ? creditos.get(c.id) ?? null : null;
    // Crédito vivo manda: "a entrar" (esperando a C7) ou já creditado no disponível.
    const reembolso = k && k.status === "a_entrar"
      ? { estado: "a_entrar" as const, valor: Number(k.valor), origem: k.origem, em: k.created_at }
      : k && k.status === "creditado"
        ? { estado: "creditado" as const, valor: Number(k.valor), origem: k.origem, em: k.creditado_em ?? k.created_at }
        : devolvido && rv?.status !== "aprovado"
          ? { estado: "ja_devolvido" as const }
          : rv ? { estado: rv.status, valor: Number(rv.valor), motivo_recusa: rv.motivo_recusa, em: rv.decidido_em ?? rv.created_at } : null;
    return {
      ml_order_id: id,
      titulo: l.product_title,
      imagem: fotos.get(String(l.ml_order_id)) ?? null,
      quantidade: l.quantity,
      valor_venda: Number(l.total_amount ?? l.sale_price ?? 0),
      data: l.ordered_at ?? l.created_at,
      situacao,
      paga_pela_velo: pagaPelaVelo,
      valor_pago_c7: pagaPelaVelo ? Number(c?.valor_pago ?? 0) : null,
      compra_estado: c?.estado ?? null,
      etq: c ? etqDaCompra(c) : null,
      reembolso,
      pode_verificar: situacao !== "vendida" && pagaPelaVelo && !devolvido && !(rv && ["pendente", "aprovado"].includes(rv.status)),
    };
  });
  return { ok: true, vendas: lista, total: count ?? 0, pagina: p, por_pagina: POR_PAGINA_VENDAS };
}

// Pedir reembolso: as conferências e o registro ficam em _shared/c7ReembolsoVenda.ts (o
// acompanhamento da fila usa o mesmo caminho para abrir sozinho).
async function verificarReembolsoVenda(supa: Supa, userId: string, mlOrderId: string) {
  return json(await abrirReembolsoVenda(supa, userId, mlOrderId));
}

const POR_PAGINA_LIVRO = 30;
async function livro(supa: Supa, userId: string, pagina: unknown) {
  const p = Math.max(0, Math.min(200, Math.floor(Number(pagina) || 0)));
  const { data, count } = await supa.from("c7_movimentos")
    .select("id,tipo,valor,saldo_depois,created_at", { count: "exact" })
    .eq("user_id", userId).order("id", { ascending: false })
    .range(p * POR_PAGINA_LIVRO, p * POR_PAGINA_LIVRO + POR_PAGINA_LIVRO - 1);
  // Na 1ª página, também o que está "a entrar" (créditos que a C7 ainda vai fazer).
  const creditos = p === 0
    ? ((await supa.from("c7_creditos").select("id,valor,origem,status,created_at,creditado_em,cancelado_motivo")
      .eq("user_id", userId).in("status", ["a_entrar", "cancelado"]).order("created_at", { ascending: false }).limit(30)).data ?? [])
    : [];
  return { ok: true, movimentos: data ?? [], creditos, total: count ?? 0, pagina: p, por_pagina: POR_PAGINA_LIVRO };
}

// ── devolver saldo ──────────────────────────────────────────────────────────
async function devolverSaldo(supa: Supa, userId: string) {
  const pendente = await devolucaoPendente(supa, userId);
  if (pendente) return json({ ok: true, devolucao: pendente, mensagem: `Você já tem um saque pedido. Pagamento previsto: ${pendente.previsto_texto}.` });
  const { data: perfil } = await supa.from("profiles").select("pix_key,pix_key_type").eq("user_id", userId).maybeSingle();
  if (!perfil?.pix_key) return json({ ok: false, motivo: "sem_chave_pix", mensagem: "Cadastre sua chave Pix para receber o saque." });
  if (!paraValidaPay(perfil.pix_key, perfil.pix_key_type)) {
    return json({ ok: false, motivo: "sem_chave_pix", mensagem: "Sua chave Pix está incompleta ou inválida. Cadastre de novo para receber o saque." });
  }
  // Saca tudo o que está liberado (depósito e reembolso só 7 dias depois; mínimo R$ 20).
  const lib = await lerSaqueLiberado(supa, userId);
  if (lib.chave_bloqueada_ate) {
    return json({ ok: false, motivo: "chave_bloqueada", mensagem: `Sua chave Pix foi alterada há pouco. Por segurança, novos saques ficam liberados a partir de ${dataHoraSp(lib.chave_bloqueada_ate)}.` });
  }
  if (lib.liberado < lib.minimo) {
    const prox = lib.liberacoes[0];
    return json({
      ok: false,
      motivo: "abaixo_do_minimo",
      mensagem: `O saque mínimo é de ${brlTexto(lib.minimo)}. Depósitos e reembolsos liberam para saque em 7 dias. Liberado para saque agora: ${brlTexto(lib.liberado)}.${prox ? ` Mais ${brlTexto(prox.valor)} liberam em ${dataSp(prox.em)}.` : ""}`,
    });
  }
  const r = await abrirDevolucaoDeSaldo(supa, { userId, valor: lib.liberado, motivo: "Saque do Saldo Velo pedido pelo vendedor", pedidoPeloVendedor: true });
  if (!r.ok) {
    const textos: Record<string, string> = {
      chave_bloqueada: "Sua chave Pix foi alterada há pouco. Por segurança, espere 24 horas para pedir o saque.",
      abaixo_do_minimo: `O saque mínimo é de ${brlTexto(lib.minimo)}.`,
      acima_do_liberado: "O valor liberado mudou. Abra o Sacar de novo.",
      saque_aberto: "Você já tem um saque pedido.",
      sem_chave_pix: "Cadastre sua chave Pix para receber o saque.",
    };
    return json({ ok: false, motivo: r.erro, mensagem: textos[r.erro] ?? "Não deu para pedir o saque agora. Tente de novo." }, r.erro in textos ? 200 : 409);
  }
  const dev = await devolucaoPendente(supa, userId);
  return json({
    ok: true,
    devolucao: dev,
    saldo: await lerSaldo(supa, userId),
    mensagem: dev ? `Saque pedido. Pagamento previsto: ${dev.previsto_texto}, na sua chave Pix.` : "Saque pedido.",
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const quem = await usuario(req, supa);
  if (!quem) return json({ error: "Não autenticado" }, 401);
  const { publico, apiFora } = await lerModoCompra(supa);
  // Público escolhido na Carteira C7 (grupos + vendedores, 0108). API da C7 fora: o vendedor
  // paga mesmo assim, com o Saldo Velo, e a compra espera na fila.
  const liberado = await liberadoPara(supa, quem.id, publico, quem.admin);
  const body = (await req.json().catch(() => ({}))) as {
    acao?: string;
    ml_order_ids?: unknown;
    ml_order_id?: string;
    compra_id?: string;
    total_visto?: number;
    pagina?: number;
    valor?: number;
    id?: string;
    pagar_automatico?: boolean;
    escolhas?: unknown;
    refazer_escolha?: boolean;
    ciente_fora?: boolean;
  };
  try {
    if (body.acao === "acesso") return json(await acesso(supa, quem.id, liberado, apiFora));
    if (body.acao === "livro") {
      if (!liberado) return json({ ok: false, motivo: "desligado", mensagem: "O Saldo Velo ainda não está liberado." }, 403);
      return json(await livro(supa, quem.id, body.pagina));
    }
    // Desligado: a tela segue com o "Comprar no fornecedor" de sempre.
    if (body.acao === "lista" && !liberado) return json({ ok: true, ativo: false, vendas: {} });
    if (!liberado) return json({ ok: false, motivo: "desligado", mensagem: "O pagamento pela Velo ainda não está liberado." }, 403);
    if (body.acao === "recarga_estado" && body.id) return await recargaEstado(supa, quem.id, String(body.id));
    if (body.acao === "preferencias") return await preferencias(supa, quem.id, body.pagar_automatico);
    if (body.acao === "vendas") return json(await vendas(supa, quem.id, body.pagina));
    if (body.acao === "lista") return json(await lista(supa, quem.id, body.ml_order_ids));
    if (body.acao === "cotar") {
      if (!body.ml_order_id) return json({ ok: false, mensagem: "Informe o pedido." }, 400);
      return await cotar(supa, quem.id, String(body.ml_order_id), body.escolhas, body.refazer_escolha === true);
    }
    if (body.acao === "pagar") {
      if (!body.compra_id) return json({ ok: false, mensagem: "Informe a compra." }, 400);
      return await pagar(supa, quem.id, body.compra_id, Number(body.total_visto), body.ciente_fora === true);
    }
    if (body.acao === "estado") {
      if (!body.compra_id) return json({ ok: false, mensagem: "Informe a compra." }, 400);
      return await estado(supa, quem.id, body.compra_id);
    }
    if (body.acao === "devolver_saldo") return await devolverSaldo(supa, quem.id);
    if (body.acao === "recarregar") return await recarregar(supa, quem.id, body.valor);
    if (body.acao === "verificar_reembolso") {
      if (!body.ml_order_id) return json({ ok: false, mensagem: "Escolha a venda." }, 400);
      return await verificarReembolsoVenda(supa, quem.id, String(body.ml_order_id));
    }
    return json({ ok: false, mensagem: "Ação desconhecida" }, 400);
  } catch (e) {
    const msg = e instanceof C7SemChave ? "C7_API_KEY não configurada" : e instanceof Error ? e.message : String(e);
    console.error("[c7-compra] erro:", msg);
    return json({ ok: false, mensagem: "Não deu para concluir agora. Tente de novo." }, 500);
  }
});
