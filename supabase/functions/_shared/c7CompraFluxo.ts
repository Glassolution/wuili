// Partes da carteira do vendedor (rodada 5) usadas por mais de uma função:
// recarga avulsa ("Colocar dinheiro" e o "Testar recarga" do admin), consulta
// de recarga de reserva e a cotação gravada da compra automática.
// O saldo só muda por public.c7_recarga_paga / c7_lancar (banco).
import { C7_RECARGA_MAX, C7_RECARGA_MIN, consultarRecargaC7, cotarPedidoC7, criarRecargaC7 } from "./c7Api.ts";
import { COLUNAS_COMPRA, type Compra } from "./c7CompraBanco.ts";
import { corpoDoPedido, type Envio } from "./c7Envio.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

export const COLUNAS_RECARGA = "id,user_id,compra_id,c7_recarga_id,valor,status,copia_e_cola,qr_code_url,expira_em,pago_em,valor_creditado,updated_at,created_at";

export type RecargaLinha = {
  id: string;
  user_id: string;
  compra_id: string | null;
  c7_recarga_id: string | null;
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
  origem: "carteira" | "teste",
): Promise<{ ok: true; recarga: ReturnType<typeof vistaRecarga> } | { ok: false; motivo: string; mensagem: string }> {
  const valor = Math.round(Number(valorBruto) * 100) / 100;
  if (!valorDeRecargaValido(valor)) {
    return { ok: false, motivo: "valor_invalido", mensagem: "Escolha um valor entre R$ 10,00 e R$ 10.000,00." };
  }
  const { data: aberta } = await supa.from("c7_recargas").select(COLUNAS_RECARGA)
    .eq("user_id", userId).is("compra_id", null).eq("status", "pendente").eq("valor", valor)
    .gt("expira_em", new Date(Date.now() + 5 * 60_000).toISOString())
    .order("created_at", { ascending: false }).limit(1).maybeSingle();
  if (aberta) return { ok: true, recarga: vistaRecarga(aberta as RecargaLinha) };

  const chave = `velo-rec-${origem}-${userId}-${Date.now().toString(36)}`;
  const { data: nova, error } = await supa.from("c7_recargas")
    .insert({ user_id: userId, compra_id: null, idempotency_key: chave, valor, status: "criando" }).select("id").single();
  if (error || !nova) return { ok: false, motivo: "repetido", mensagem: "Não deu para gerar o PIX agora. Tente de novo." };

  const g = await criarRecargaC7(valor, chave);
  if (!g.ok) {
    await supa.from("c7_recargas").update({ status: "erro", erro: `${g.erro.codigo}: ${g.erro.mensagem}`, updated_at: new Date().toISOString() }).eq("id", nova.id);
    const muitos = g.status === 429 || /pendente/i.test(g.erro.mensagem);
    return {
      ok: false,
      motivo: "pix_falhou",
      mensagem: muitos ? "Muitos PIX abertos agora. Tente de novo em alguns minutos." : "Não deu para gerar o PIX agora. Tente de novo em alguns minutos.",
    };
  }
  const { data: rec } = await supa.from("c7_recargas").update({
    c7_recarga_id: g.dados.id,
    status: g.dados.status === "pago" ? "pendente" : g.dados.status,
    copia_e_cola: g.dados.pix?.copia_e_cola ?? null,
    qr_code_url: g.dados.pix?.qr_code_url ?? null,
    expira_em: g.dados.pix?.expira_em ?? null,
    updated_at: new Date().toISOString(),
  }).eq("id", nova.id).select(COLUNAS_RECARGA).single();
  return { ok: true, recarga: vistaRecarga(rec as RecargaLinha) };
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
  const r = await consultarRecargaC7(rec.c7_recarga_id);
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
  const { data: existente } = await supa.from("c7_compras").select(`${COLUNAS_COMPRA},automatica`).eq("chave_envio", envio.chave).maybeSingle();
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
