import type { CrescimentoDasVendas } from "@/hooks/useNumerosDoFunil";

/*
  Retratos REAIS das vendas para o funil /vender, usados enquanto a Edge Function
  `funil-numeros` não está no ar. Quando ela responde, os números dela valem e
  estes ficam de lado sozinhos. Nunca preencher com estimativa: só número tirado
  do banco (pedidos do Mercado Livre, sem contas de admin e sem o histórico de
  antes do cadastro na Velo).
*/

/*
  Mês fechado, conferido no banco pelo dono (01/12/2026). Bruto: R$ 489.071,14 em
  30 dias (~R$ 16.302/dia, o que o cartão mostra). Pago, sem os reembolsos (56,88%
  do valor): R$ 210.885,47 (~R$ 7.030/dia, o que o título usa). Atualizar todo mês.
*/
export const RETRATO_DAS_VENDAS = { brutoNoPeriodo: 489_071, pagoNoPeriodo: 210_885, dias: 30, periodo: "01/11 a 30/11" };

/*
  Crescimento mês a mês (etapa "crescimento"). Vendas BRUTAS de cada mês fechado
  e total bruto desde o início, da consulta SQL que o dono rodou no banco em
  01/12/2026 às 17:20 (mesmo critério da funil-numeros; consulta na nota
  "Landing e cadastro"). O total inclui dezembro até aquela hora (R$ 8.000,07).
  Atualizar todo mês: acrescentar o mês fechado e trocar o total.
*/
export const RETRATO_DO_CRESCIMENTO: CrescimentoDasVendas | null = {
  meses: [
    { mes: "2026-06", bruto: 2_356 },
    { mes: "2026-07", bruto: 33_946 },
    { mes: "2026-08", bruto: 94_697 },
    { mes: "2026-09", bruto: 157_797 },
    { mes: "2026-10", bruto: 287_093 },
    { mes: "2026-11", bruto: 489_071 },
  ],
  brutoTotal: 1_072_962,
  lojistasQueJaVenderam: null,
};
