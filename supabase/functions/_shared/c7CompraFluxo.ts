// Partes da carteira do vendedor (rodada 5) usadas por mais de uma função:
// recarga avulsa ("Colocar dinheiro" e o "Testar recarga" do admin), consulta
// de recarga de reserva e a cotação gravada da compra automática.
// O saldo só muda por public.c7_recarga_paga / c7_lancar (banco).
//
// Rodízio de chaves (21/12/2026): todo PIX de recarga sai por gerarPixComVaga, que
// escolhe uma chave com menos de 5 PIX abertos (c7Chaves.ts) e grava a vaga em
// c7_recargas.chave_n; a consulta usa a mesma chave. Um PIX aberto por vendedor:
// "Colocar dinheiro" reaproveita o que já está aberto e o "Pagar" de um pedido não gera
// outro enquanto houver PIX aberto de outro pedido ou de "Colocar dinheiro".
import { C7_RECARGA_MAX, C7_RECARGA_MIN, C7SemChave, type C7Recarga, consultarRecargaC7, cotarPedidoC7, criarRecargaC7 } from "./c7Api.ts";
import { ehLimiteDePendentes, ordemDasVagas, VALIDADE_PIX_MS, vagasDeRecarga } from "./c7Chaves.ts";
import { avisarAdmins, COLUNAS_COMPRA, type Compra } from "./c7CompraBanco.ts";
import { corpoDoPedido, type Envio } from "./c7Envio.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export const COLUNAS_RECARGA = "id,user_id,compra_id,c7_recarga_id,chave_n,valor,status,copia_e_cola,qr_code_url,expira_em,pago_em,valor_creditado,updated_at,created_at";

export type RecargaLinha = {
  id: string;
  user_id: string;
  compra_id: string | null;
  c7_recarga_id: string | null;
  /** Vaga da chave da API que gerou o PIX (1 = principal; ver c7Chaves.ts). */
  chave_n: number | null;
  valor: number;
  status: string;
  copia_e_cola: string | null;
  qr_code_url: string | null;
  expira_em: string | null;
  pago_em: string | null;
  valor_creditado: number;
  updated_at: string;
  created_at: string;
};

const brl = (v: number) => `R$ ${Number(v).toFixed(2).replace(".", ",")}`;
/** "14:35" no horário de São Paulo. */
const horaSp = (iso: string) => new Date(Date.parse(iso) - 3 * 3_600_000).toISOString().slice(11, 16);

/** PIX abertos (gerando ou pendentes, dentro da validade) por vaga de chave. */
export async function abertosPorVaga(supa: Supa, excetoId?: string): Promise<Record<number, number>> {
  let q = supa.from("c7_recargas").select("chave_n").in("status", ["criando", "pendente"])
    .gt("created_at", new Date(Date.now() - VALIDADE_PIX_MS).toISOString()).limit(2000);
  if (excetoId) q = q.neq("id", excetoId);
  const { data } = await q;
  const out: Record<number, number> = {};
  for (const r of (data ?? []) as Array<{ chave_n: number | null }>) {
    const n = Number(r.chave_n ?? 1);
    out[n] = (out[n] ?? 0) + 1;
  }
  return out;
}

export type PixGerado =
  | { ok: true; vaga: number; dados: C7Recarga }
  | { ok: false; cheio: boolean; erro: string; mensagem: string };

export const MENSAGEM_CHAVES_CHEIAS = "Muitos PIX abertos agora na Velo. Tente de novo em alguns minutos.";

/**
 * Gera o PIX de recarga numa chave com vaga. Grava a vaga na linha antes de cada
 * tentativa (se cair no meio, a reserva do cron tenta de novo na mesma chave, com a
 * mesma idempotency key). Só passa para a próxima chave quando a C7 diz que esta já
 * tem 5 PIX abertos; qualquer outro erro para aqui.
 */
export async function gerarPixComVaga(supa: Supa, recId: string, valor: number, idempotencyKey: string): Promise<PixGerado> {
  const vagas = vagasDeRecarga();
  if (vagas.length === 0) throw new C7SemChave();
  const ordem = ordemDasVagas(vagas, await abertosPorVaga(supa, recId));
  let ultimo = "";
  for (const vaga of ordem) {
    await supa.from("c7_recargas").update({ chave_n: vaga }).eq("id", recId);
    const g = await criarRecargaC7(valor, idempotencyKey, vaga);
    if (g.ok) return { ok: true, vaga, dados: g.dados };
    ultimo = `${g.erro.codigo}: ${g.erro.mensagem}`;
    if (!ehLimiteDePendentes(g.status, g.erro)) return { ok: false, cheio: false, erro: ultimo, mensagem: g.erro.mensagem };
  }
  await avisarAdmins(supa, "c7-chaves-recarga-cheias", 6, "Chaves de recarga cheias",
    `Todas as ${vagas.length} chaves da C7 estão com 5 PIX de recarga abertos. Vendedores não conseguem gerar PIX até algum vencer (1 h). Cadastre mais chaves (C7_API_KEY_<n>, com o segredo C7_WEBHOOK_SECRET_<n>).`);
  return { ok: false, cheio: true, erro: ultimo || "todas as chaves com 5 PIX abertos", mensagem: MENSAGEM_CHAVES_CHEIAS };
}

/** Grava na linha o PIX que a C7 devolveu. */
export async function gravarPixGerado(supa: Supa, recId: string, d: C7Recarga): Promise<RecargaLinha> {
  const { data } = await supa.from("c7_recargas").update({
    c7_recarga_id: d.id,
    status: d.status === "pago" ? "pendente" : d.status,
    copia_e_cola: d.pix?.copia_e_cola ?? null,
    qr_code_url: d.pix?.qr_code_url ?? null,
    expira_em: d.pix?.expira_em ?? null,
    updated_at: new Date().toISOString(),
  }).eq("id", recId).select(COLUNAS_RECARGA).single();
  return data as RecargaLinha;
}

/** PIX do vendedor ainda aberto (mais de 5 min de validade). `excetoCompra`: ignora o PIX desta compra. */
export async function pixAbertoDoVendedor(supa: Supa, userId: string, excetoCompra?: string, destino: "vendedor" | "colchao" = "vendedor"): Promise<RecargaLinha | null> {
  const { data } = await supa.from("c7_recargas").select(COLUNAS_RECARGA)
    .eq("user_id", userId).eq("status", "pendente").eq("destino", destino)
    .gt("expira_em", new Date(Date.now() + 5 * 60_000).toISOString())
    .order("created_at", { ascending: false }).limit(5);
  const linhas = ((data ?? []) as RecargaLinha[]).filter((r) => !excetoCompra || r.compra_id !== excetoCompra);
  return linhas[0] ?? null;
}

/** Texto para quem tenta pagar um pedido com outro PIX ainda aberto. */
export function mensagemPixAberto(r: RecargaLinha): string {
  const ate = r.expira_em ? ` (vence às ${horaSp(r.expira_em)})` : "";
  return r.compra_id
    ? `Você já tem um PIX de ${brl(r.valor)} aberto para outro pedido${ate}. Pague esse PIX ou espere ele vencer para gerar outro.`
    : `Você já tem um PIX de ${brl(r.valor)} aberto para colocar dinheiro${ate}. Pague esse PIX: o valor entra no seu Saldo Velo e aí você paga este pedido com o saldo.`;
}

export const vistaRecarga = (r: RecargaLinha) => ({
  id: r.id,
  valor: Number(r.valor),
  status: r.status,
  copia_e_cola: r.status === "pendente" ? r.copia_e_cola : null,
  qr_code_url: r.status === "pendente" ? r.qr_code_url : null,
  expira_em: r.expira_em,
  pago_em: r.pago_em,
  valor_creditado: Number(r.valor_creditado ?? 0),
});

export const valorDeRecargaValido = (v: number) => Number.isFinite(v) && v >= C7_RECARGA_MIN && v <= C7_RECARGA_MAX;

/**
 * PIX de recarga sem compra: o valor entra no Saldo Velo de quem pediu quando a C7
 * confirmar (webhook recarga.paga ou consulta de reserva). PIX igual ainda válido
 * (mais de 5 min) é reaproveitado.
 */
export async function criarRecargaAvulsa(
  supa: Supa,
  userId: string,
  valorBruto: number,
  origem: "carteira" | "teste" | "colchao",
): Promise<{ ok: true; recarga: ReturnType<typeof vistaRecarga>; reaproveitado?: boolean; mensagem?: string } | { ok: false; motivo: string; mensagem: string }> {
  const valor = Math.round(Number(valorBruto) * 100) / 100;
  if (!valorDeRecargaValido(valor)) {
    return { ok: false, motivo: "valor_invalido", mensagem: "Escolha um valor entre R$ 10,00 e R$ 10.000,00." };
  }
  // Um PIX aberto por vendedor (a C7 aceita só 5 pendentes por chave): reaproveita.
  // "colchao" (0110): aporte da Velo; o banco credita o colchão, nunca o Saldo Velo do admin.
  const destino = origem === "colchao" ? "colchao" : "vendedor";
  const aberta = await pixAbertoDoVendedor(supa, userId, undefined, destino);
  if (aberta && !aberta.compra_id) {
    return {
      ok: true,
      recarga: vistaRecarga(aberta),
      reaproveitado: true,
      mensagem: Number(aberta.valor) === valor ? undefined : `Você já tem um PIX de ${brl(aberta.valor)} aberto. Pague esse; quando ele cair, dá para gerar outro.`,
    };
  }
  if (aberta) {
    return { ok: false, motivo: "pix_aberto", mensagem: `Você já tem um PIX de ${brl(aberta.valor)} aberto para pagar um pedido${aberta.expira_em ? ` (vence às ${horaSp(aberta.expira_em)})` : ""}. Pague esse PIX ou espere ele vencer para gerar outro.` };
  }

  const chave = `velo-rec-${origem}-${userId}-${Date.now().toString(36)}`;
  const { data: nova, error } = await supa.from("c7_recargas")
    .insert({ user_id: userId, compra_id: null, idempotency_key: chave, valor, status: "criando", destino }).select("id").single();
  if (error || !nova) return { ok: false, motivo: "repetido", mensagem: "Não deu para gerar o PIX agora. Tente de novo." };

  const g = await gerarPixComVaga(supa, nova.id, valor, chave);
  if (!g.ok) {
    await supa.from("c7_recargas").update({ status: "erro", erro: g.erro, updated_at: new Date().toISOString() }).eq("id", nova.id);
    return {
      ok: false,
      motivo: "pix_falhou",
      mensagem: g.cheio ? g.mensagem : "Não deu para gerar o PIX agora. Tente de novo em alguns minutos.",
    };
  }
  return { ok: true, recarga: vistaRecarga(await gravarPixGerado(supa, nova.id, g.dados)) };
}

/**
 * Reserva do webhook: consulta na C7 uma recarga pendente parada há mais de 15 s.
 * Paga → credita (c7_recarga_paga, idempotente). Devolve a linha atualizada e se
 * acabou de ser paga.
 */
export async function atualizarRecarga(supa: Supa, rec: RecargaLinha): Promise<{ recarga: RecargaLinha; pagaAgora: boolean }> {
  if (rec.status !== "pendente" || !rec.c7_recarga_id || Date.now() - Date.parse(rec.updated_at) < 15_000) {
    return { recarga: rec, pagaAgora: false };
  }
  await supa.from("c7_recargas").update({ updated_at: new Date().toISOString() }).eq("id", rec.id);
  const r = await consultarRecargaC7(rec.c7_recarga_id, rec.chave_n ?? 1);
  let pagaAgora = false;
  if (r.ok && r.dados.status === "pago") {
    const { data: pago } = await supa.rpc("c7_recarga_paga", { p_c7_recarga_id: rec.c7_recarga_id, p_valor: Number(r.dados.valor), p_pago_em: r.dados.pago_em });
    pagaAgora = pago?.ok === true && pago?.repetido !== true;
  } else if (r.ok && ["expirado", "cancelado"].includes(r.dados.status)) {
    await supa.from("c7_recargas").update({ status: r.dados.status, copia_e_cola: null, qr_code_url: null }).eq("id", rec.id);
  }
  const { data } = await supa.from("c7_recargas").select(COLUNAS_RECARGA).eq("id", rec.id).single();
  return { recarga: (data as RecargaLinha) ?? rec, pagaAgora };
}

/**
 * Cota o envio na C7 (não cobra) e grava/atualiza a compra como 'cotada'.
 * Usada pela compra automática da fila. Compra de outro vendedor ou já andando
 * não é tocada (devolve null).
 */
export async function gravarCotacao(supa: Supa, userId: string, envio: Envio, flex: boolean, automatica: boolean):
  Promise<{ ok: true; compra: Compra } | { ok: false; erro: string }> {
  const { data: existente } = await supa.from("c7_compras").select(COLUNAS_COMPRA).eq("chave_envio", envio.chave).maybeSingle();
  const atual = existente as (Compra & { automatica: boolean }) | null;
  if (atual && atual.user_id !== userId) return { ok: false, erro: "outro_usuario" };
  if (atual && !["cotada", "recusada", "cancelada"].includes(atual.estado)) return { ok: false, erro: `estado_${atual.estado}` };

  const corpo = corpoDoPedido({ ...envio, flex });
  const r = await cotarPedidoC7(corpo);
  if (!r.ok) return { ok: false, erro: `cotacao: ${r.erro.codigo}` };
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
    automatica,
    erro: null,
    updated_at: new Date().toISOString(),
  };
  if (!atual) {
    const { data, error } = await supa.from("c7_compras").insert({ ...linha, idempotency_key: envio.idempotencyKey }).select(COLUNAS_COMPRA).single();
    if (error) return { ok: false, erro: error.message };
    return { ok: true, compra: data as Compra };
  }
  const chave = atual.estado === "recusada" ? `${envio.idempotencyKey}-${Date.now().toString(36)}` : atual.idempotency_key;
  const { data } = await supa.from("c7_compras").update({ ...linha, idempotency_key: chave })
    .eq("id", atual.id).in("estado", ["cotada", "recusada", "cancelada"]).select(COLUNAS_COMPRA).maybeSingle();
  return data ? { ok: true, compra: data as Compra } : { ok: false, erro: "mudou_no_meio" };
}
