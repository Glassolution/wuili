// Abrir o pedido de reembolso de uma venda (0108). Usado pelo botão "Pedir reembolso" da
// carteira (c7-compra) e pelo acompanhamento (c7-compras-cron), que abre sozinho quando vê
// que a venda foi cancelada/reembolsada no ML e a C7 ainda não enviou. Mesmas conferências
// nos dois casos (verificarReembolso); dinheiro só pelas funções do banco
// (c7_reembolso_venda_aprovar_auto). Desde a 0110 (24/12/2026): antes de aprovar, consulta o
// pedido na C7 na hora; aprovado, o colchão da Velo paga e o valor cai no disponível na hora.
// Desde a 0112 (28/12/2026) o colchão é o Saldo Velo disponível da conta configurada em
// c7_sync_state.colchao_user_id. Não cobre → "a entrar" até a C7 creditar, e o admin é avisado.
import { avisarAdmins, etqDaCompra } from "./c7CompraBanco.ts";
import { carregarEnvios, situacoesNoMl } from "./c7Envio.ts";
import { conferirPedidoNaC7 } from "./c7PedidoAgora.ts";
import { foraDoNormal, MSG_JA_ENVIADO, verificarReembolso } from "./c7Reembolso.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

const brl = (v: number) => `R$ ${v.toFixed(2).replace(".", ",")}`;

/** Avisa os admins (uma vez por dia) quando a conta do colchão fica abaixo do mínimo (R$ 100). */
export async function avisarColchaoBaixo(supa: Supa) {
  const { data: k } = await supa.rpc("c7_colchao_resumo");
  if (!k?.conta_user_id || k.disponivel === undefined) return;
  const disponivel = Number(k.disponivel), minimo = Number(k.minimo ?? 100);
  if (disponivel >= minimo) return;
  await avisarAdmins(supa, "c7-colchao-baixo", 24, "Colchão da Velo abaixo do mínimo",
    `A conta do colchão tem ${brl(disponivel)} disponíveis (mínimo ${brl(minimo)}). Coloque dinheiro no Saldo Velo dela para os reembolsos de venda continuarem saindo na hora.`);
}

export type ResultadoAbrir = {
  ok: boolean;
  motivo?: string;
  mensagem: string;
  ja_devolvido?: boolean;
  reembolso?: Record<string, unknown> & { estado: "pendente" | "aprovado" };
};

/**
 * Aviso do reembolso aprovado ao vendedor. Pago pelo colchão: já está no disponível (saque em
 * 7 dias). Colchão não cobriu: "a entrar" até a C7 creditar, e o admin é avisado.
 */
export async function avisarAprovado(
  supa: Supa,
  p: { userId: string; valor: number; pagoPeloColchao: boolean; colchaoErro?: string | null; reembolsoId: string; prefixo?: string; metadata?: Record<string, unknown> },
) {
  const v = brl(p.valor);
  await supa.from("notifications").insert({
    user_id: p.userId,
    title: p.pagoPeloColchao ? `Reembolso aprovado: ${v} no seu Saldo Velo` : "Reembolso aprovado",
    message: p.pagoPeloColchao
      ? `${p.prefixo ?? ""}O valor já está disponível para pagar pedidos. Para sacar por PIX, libera em 7 dias.`
      : `${p.prefixo ?? ""}${v} estão "a entrar" no seu Saldo Velo e ficam disponíveis assim que forem confirmados. Você recebe um aviso.`,
    type: "success",
    metadata: { origem: "c7-carteira", reembolso_venda_id: p.reembolsoId, ...(p.metadata ?? {}) },
  });
  // Venda da própria conta do colchão não é adiantada: espera a C7, sem alerta.
  if (!p.pagoPeloColchao && p.colchaoErro !== "propria_conta") {
    await avisarAdmins(supa, "c7-colchao-nao-cobre", 6, "Colchão da Velo não pagou um reembolso",
      p.colchaoErro === "sem_conta_colchao"
        ? `O reembolso de ${v} foi aprovado, mas nenhuma conta está configurada como colchão: ficou "a entrar".`
        : `O reembolso de ${v} foi aprovado, mas o saldo da conta do colchão não cobre: ficou "a entrar". Coloque dinheiro no Saldo Velo dessa conta e depois use "Pagar com o colchão" em Carteira C7 › Pendências.`);
  }
  await avisarColchaoBaixo(supa).catch(() => undefined);
}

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

  // A C7 na hora: despachado = devolução, não reembolso. Sem resposta: registra e o admin decide
  // (a aprovação consulta de novo).
  const naC7 = await conferirPedidoNaC7(supa, compra!);
  if (naC7.situacao === "despachado") return { ok: false, motivo: "ja_enviado", mensagem: MSG_JA_ENVIADO };

  const verificacao = {
    em: new Date().toISOString(),
    compra: { id: compra!.id, estado: compra!.estado, valor_pago: compra!.valor_pago, c7_status: naC7.c7_status ?? compra!.c7_status, c7_consulta: naC7.situacao, c7_pedido_id: compra!.c7_pedido_id, etq: etqDaCompra(compra) },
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
  // (o colchão paga na hora; sem saldo nele, "a entrar"). Desligado, parcial ou C7 sem
  // resposta → fica para o admin.
  const { data: auto } = resultado.parcial || naC7.situacao !== "pode" ? { data: null } : await supa.rpc("c7_reembolso_venda_aprovar_auto", { p_id: novo.id });
  await alertarSeForaDoNormal(supa, userId).catch(() => undefined);
  if (auto?.ok) {
    const pago = auto.pago_pelo_colchao === true;
    await avisarAprovado(supa, {
      userId, valor: Number(auto.valor), pagoPeloColchao: pago, colchaoErro: auto.colchao_erro ?? null, reembolsoId: novo.id, prefixo,
      metadata: { automatico: true, aberto_pela_velo: opts.pelaVelo === true },
    });
    return {
      ok: true,
      reembolso: { ...novo, status: "aprovado", estado: "aprovado" },
      mensagem: pago
        ? `Reembolso aprovado: ${brl(Number(auto.valor))} no seu Saldo Velo. Já dá para pagar pedidos; para sacar, libera em 7 dias.`
        : `Reembolso aprovado: ${brl(Number(auto.valor))} "a entrar" no seu Saldo Velo. Você recebe um aviso quando ficar disponível.`,
    };
  }
  await avisarAdmins(supa, `c7-reembolso-venda-${novo.id}`, 24, "Reembolso de venda para analisar",
    `Venda ${mlOrderId} ${resultado.situacao} no Mercado Livre: reembolso de ${brl(resultado.valor)} passou na verificação${resultado.parcial ? " (atenção: reembolso parcial no ML)" : ""}${naC7.situacao === "sem_resposta" ? " (a C7 não respondeu à consulta do pedido)" : ""}${opts.pelaVelo ? ", aberto pela Velo" : ""}. Veja em Carteira C7 › Pendências.`);
  if (opts.pelaVelo) {
    await supa.from("notifications").insert({
      user_id: userId,
      title: "Reembolso pedido para você",
      message: `${prefixo}Ele está em análise. Aprovado, o valor cai no seu Saldo Velo.`,
      type: "info",
      metadata: { origem: "c7-compra", reembolso_venda_id: novo.id, aberto_pela_velo: true },
    });
  }
  return {
    ok: true,
    reembolso: { ...novo, estado: "pendente" },
    mensagem: "Reembolso verificado e enviado para a Velo analisar. Aprovado, o valor cai no seu Saldo Velo.",
  };
}
