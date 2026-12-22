// Abrir o pedido de reembolso de uma venda (0108). Usado pelo botão "Pedir reembolso" da
// carteira (c7-compra) e pelo acompanhamento (c7-compras-cron), que abre sozinho quando vê
// que a venda foi cancelada/reembolsada no ML e a C7 ainda não enviou. Mesmas conferências
// nos dois casos (verificarReembolso); dinheiro só pelas funções do banco
// (c7_reembolso_venda_aprovar_auto → c7_credito_abrir: "a entrar" até a C7 creditar).
import { avisarAdmins, etqDaCompra } from "./c7CompraBanco.ts";
import { carregarEnvios, situacoesNoMl } from "./c7Envio.ts";
import { foraDoNormal, verificarReembolso } from "./c7Reembolso.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

export type ResultadoAbrir = {
  ok: boolean;
  motivo?: string;
  mensagem: string;
  ja_devolvido?: boolean;
  reembolso?: Record<string, unknown> & { estado: "pendente" | "aprovado" };
};

/** Alerta na hora quando foge do normal (mesmo vendedor 3+ no dia, total do dia > 2× a média de 14 dias). */
export async function alertarSeForaDoNormal(supa: Supa, userId: string) {
  const { data: n } = await supa.rpc("c7_reembolsos_venda_numeros", { p_user: userId });
  if (!n) return;
  const f = foraDoNormal(n);
  if (f.vendedor) {
    await avisarAdmins(supa, `c7-reembolso-vendedor-${userId}`, 20, "Reembolsos fora do normal",
      `Um mesmo vendedor já tem ${n.do_vendedor_hoje} reembolsos de venda hoje. Confira em Carteira C7 › Pendências (vendedor ${userId.slice(0, 8)}).`);
  }
  if (f.total) {
    await avisarAdmins(supa, "c7-reembolso-total-dia", 20, "Reembolsos fora do normal",
      `Os reembolsos de venda de hoje somam ${brl(Number(n.total_hoje))}, mais do que o dobro da média dos últimos 14 dias (${brl(Number(n.media_14d))} por dia). Confira em Carteira C7 › Pendências.`);
  }
}

export async function abrirReembolsoVenda(supa: Supa, userId: string, mlOrderId: string, opts: { pelaVelo?: boolean } = {}): Promise<ResultadoAbrir> {
  const envio = (await carregarEnvios(supa, userId, [mlOrderId])).get(mlOrderId);
  if (!envio) return { ok: false, motivo: "nao_encontrada", mensagem: "Venda não encontrada na sua conta." };
  const { data: c } = await supa.from("c7_compras")
    .select("id,user_id,estado,valor_pago,c7_status,devolvida_ao_saldo_em,ml_order_ids,c7_pedido_id,c7_etiqueta,guardado_ate")
    .eq("chave_envio", envio.chave).maybeSingle();
  const compra = c && c.user_id === userId ? c : null;
  let pedidoExistente: "pendente" | "aprovado" | null = null;
  let reembolsoPixAntigo = false;
  if (compra) {
    const { data: rv } = await supa.from("c7_reembolsos_venda").select("status").eq("compra_id", compra.id).in("status", ["pendente", "aprovado"]).limit(1).maybeSingle();
    pedidoExistente = (rv?.status as "pendente" | "aprovado" | undefined) ?? null;
    const { count } = await supa.from("c7_reembolsos").select("id", { count: "exact", head: true }).eq("compra_id", compra.id).eq("tipo", "pedido").neq("status", "recusado");
    reembolsoPixAntigo = (count ?? 0) > 0;
  }
  // Consulta ao ML na hora só quando o resto já passou (sem gastar chamada à toa).
  const preliminar = verificarReembolso({ compra, pedidoExistente, reembolsoPixAntigo, ml: [], agora: new Date() });
  const precisaMl = preliminar.ok || preliminar.motivo === "venda_ativa";
  const ml = precisaMl ? await situacoesNoMl(supa, envio) : [];
  const resultado = verificarReembolso({ compra, pedidoExistente, reembolsoPixAntigo, ml, agora: new Date() });
  if (!resultado.ok) return { ok: false, motivo: resultado.motivo, mensagem: resultado.mensagem, ja_devolvido: resultado.ja_devolvido === true };

  const verificacao = {
    em: new Date().toISOString(),
    compra: { id: compra!.id, estado: compra!.estado, valor_pago: compra!.valor_pago, c7_status: compra!.c7_status, c7_pedido_id: compra!.c7_pedido_id, etq: etqDaCompra(compra) },
    ml,
    horas_desde: resultado.horas,
    parcial: resultado.parcial,
    aberto_pela_velo: opts.pelaVelo === true,
    conferencias: ["venda paga pela Velo", "produto ainda não enviado", "cancelada ou reembolsada no Mercado Livre", "um pedido por venda", "até 48 horas", "valor até o pago na C7"],
  };
  const { data: novo, error } = await supa.from("c7_reembolsos_venda").insert({
    user_id: userId, compra_id: compra!.id, ml_order_id: mlOrderId, ml_order_ids: envio.mlOrderIds, valor: resultado.valor,
    ml_situacao: resultado.situacao, ml_mudou_em: resultado.mudou_em, verificacao,
    parcial: resultado.parcial, aberto_pela_velo: opts.pelaVelo === true,
  }).select("id,status,valor,created_at").single();
  if (error) {
    return { ok: false, motivo: "pedido_aberto", mensagem: /duplicate|unique/i.test(error.message) ? "Você já pediu o reembolso desta venda. Ele está em análise." : "Não deu para registrar agora. Tente de novo." };
  }
  const prefixo = opts.pelaVelo ? `A venda ${mlOrderId} foi ${resultado.situacao} no Mercado Livre e a Velo pediu o reembolso por você. ` : "";
  // Reembolso automático (0108): passou nas conferências e não é parcial → aprovado sozinho
  // (vai para "a entrar"). Desligado ou parcial → fica para o admin.
  const { data: auto } = resultado.parcial ? { data: null } : await supa.rpc("c7_reembolso_venda_aprovar_auto", { p_id: novo.id });
  await alertarSeForaDoNormal(supa, userId).catch(() => undefined);
  if (auto?.ok) {
    await supa.from("notifications").insert({
      user_id: userId,
      title: "Reembolso aprovado",
      message: `${prefixo}${brl(Number(auto.valor))} estão "a entrar" no seu Saldo Velo. Assim que a C7 creditar, o valor fica disponível para usar ou sacar.`,
      type: "success",
      metadata: { origem: "c7-compra", reembolso_venda_id: novo.id, automatico: true, aberto_pela_velo: opts.pelaVelo === true },
    });
    return {
      ok: true,
      reembolso: { ...novo, status: "aprovado", estado: "aprovado" },
      mensagem: "Reembolso aprovado. O valor fica \"a entrar\" no seu Saldo Velo até a C7 creditar; aí fica disponível para usar ou sacar.",
    };
  }
  await avisarAdmins(supa, `c7-reembolso-venda-${novo.id}`, 24, "Reembolso de venda para analisar",
    `Venda ${mlOrderId} ${resultado.situacao} no Mercado Livre: reembolso de ${brl(resultado.valor)} passou na verificação${resultado.parcial ? " (atenção: reembolso parcial no ML)" : ""}${opts.pelaVelo ? ", aberto pela Velo" : ""}. Veja em Carteira C7 › Pendências.`);
  if (opts.pelaVelo) {
    await supa.from("notifications").insert({
      user_id: userId,
      title: "Reembolso pedido para você",
      message: `${prefixo}Ele está em análise. Aprovado, o valor fica "a entrar" no seu Saldo Velo até a C7 creditar.`,
      type: "info",
      metadata: { origem: "c7-compra", reembolso_venda_id: novo.id, aberto_pela_velo: true },
    });
  }
  return {
    ok: true,
    reembolso: { ...novo, estado: "pendente" },
    mensagem: "Reembolso verificado e enviado para a Velo analisar. Aprovado, o valor fica \"a entrar\" no seu Saldo Velo até a C7 creditar; aí fica disponível para usar ou sacar.",
  };
}
