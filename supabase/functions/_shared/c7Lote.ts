// Compras da C7 em lote (20/12/2026). Regras puras, sem rede e sem banco:
// testadas em c7Lote.test.ts (vitest).
//
// A C7 só despacha em dia útil (seg–sex; atendimento 8h–17h). Cortes dela:
// 11h Amazon/Magalu, 13h FLEX, 14h ML agência/Shopee/Correios. A Velo junta os
// pedidos pagos e manda em lote: FLEX às 11h, envio normal às 12h, sempre em dia
// útil. Pagou depois do lote do dia (ou em fim de semana/feriado) → próximo dia útil.
// Exceção: se o prazo de despacho do Mercado Livre vence antes do próximo lote, a
// compra sai na hora (melhor a C7 receber cedo do que a venda atrasar).
//
// Horário de São Paulo = UTC−3 (o Brasil não tem horário de verão desde 2019).

const FUSO_MS = 3 * 3_600_000;
export const HORA_LOTE_NORMAL = 12;
export const HORA_LOTE_FLEX = 11;

/** Domingo de Páscoa (algoritmo de Meeus/Jones/Butcher), mês 1–12. */
function pascoa(ano: number): { mes: number; dia: number } {
  const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  return { mes, dia: ((h + l - 7 * m + 114) % 31) + 1 };
}

const chaveDia = (ano: number, mes: number, dia: number) => `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;

/** Feriados nacionais (fixos + Sexta-feira Santa). Carnaval e Corpus Christi são ponto facultativo: não entram. */
export function feriadosNacionais(ano: number): Set<string> {
  const fixos = ["01-01", "04-21", "05-01", "09-07", "10-12", "11-02", "11-15", "11-20", "12-25"].map((d) => `${ano}-${d}`);
  const p = pascoa(ano);
  const sexta = new Date(Date.UTC(ano, p.mes - 1, p.dia - 2));
  return new Set([...fixos, chaveDia(sexta.getUTCFullYear(), sexta.getUTCMonth() + 1, sexta.getUTCDate())]);
}

/** Data de São Paulo do instante (ano, mês 1–12, dia, dia da semana 0=dom). */
function diaSp(t: number) {
  const d = new Date(t - FUSO_MS);
  return { ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1, dia: d.getUTCDate(), semana: d.getUTCDay() };
}

export function ehDiaUtil(t: number): boolean {
  const d = diaSp(t);
  if (d.semana === 0 || d.semana === 6) return false;
  return !feriadosNacionais(d.ano).has(chaveDia(d.ano, d.mes, d.dia));
}

/** Instante (UTC) de hh:00 em São Paulo no dia de São Paulo de `t`. */
function naHora(t: number, hora: number): number {
  const d = diaSp(t);
  return Date.UTC(d.ano, d.mes - 1, d.dia, hora) + FUSO_MS;
}

/** Próximo lote para quem pagou em `agora`: hoje, se ainda não passou e é dia útil; senão o próximo dia útil. */
export function proximoLote(agora: Date, flex: boolean): Date {
  const hora = flex ? HORA_LOTE_FLEX : HORA_LOTE_NORMAL;
  let t = naHora(agora.getTime(), hora);
  if (t <= agora.getTime() || !ehDiaUtil(t)) {
    do t = naHora(t + 24 * 3_600_000, hora); while (!ehDiaUtil(t));
  }
  return new Date(t);
}

/**
 * Quando a compra vai para a C7. `prazoDespacho` = data-limite de despacho do ML
 * (shipment.shipping_option.estimated_handling_limit). Vence antes do lote → na hora.
 */
export function quandoComprar(agora: Date, flex: boolean, prazoDespacho: string | null | undefined): { lote_em: Date; na_hora: boolean } {
  const lote = proximoLote(agora, flex);
  const prazo = prazoDespacho ? Date.parse(prazoDespacho) : NaN;
  if (Number.isFinite(prazo) && prazo < lote.getTime()) return { lote_em: agora, na_hora: true };
  return { lote_em: lote, na_hora: false };
}

/** Prazo de despacho do envio do ML (os nomes mudam conforme a versão da API). */
export function prazoDoEnvio(envio: unknown): string | null {
  // deno-lint-ignore no-explicit-any -- envio cru do Mercado Livre
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
  const s = envio as any;
  const v = s?.shipping_option?.estimated_handling_limit?.date ?? s?.lead_time?.estimated_handling_limit?.date ?? s?.estimated_handling_limit?.date ?? null;
  return typeof v === "string" && Number.isFinite(Date.parse(v)) ? v : null;
}

/**
 * Saque semanal (21/12/2026): pedido de saque até quinta (dia de São Paulo) é pago na
 * sexta da mesma semana; de sexta a domingo, na sexta seguinte. Sexta feriado → próximo
 * dia útil. Devolve o dia de São Paulo (AAAA-MM-DD).
 */
export function diaDoSaque(pedidoEm: Date): string {
  const d = diaSp(pedidoEm.getTime());
  const ate = d.semana >= 1 && d.semana <= 4 ? 5 - d.semana : d.semana === 5 ? 7 : d.semana === 6 ? 6 : 5;
  let t = Date.UTC(d.ano, d.mes - 1, d.dia + ate, 12) + FUSO_MS;
  while (!ehDiaUtil(t)) t += 24 * 3_600_000;
  const s = diaSp(t);
  return chaveDia(s.ano, s.mes, s.dia);
}

/** "sexta, 26/12" (ou "segunda, 29/12" se a sexta for feriado). */
export function textoDoDia(dia: string): string {
  const [ano, mes, d] = dia.split("-").map(Number);
  const nomes = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  return `${nomes[new Date(Date.UTC(ano, mes - 1, d)).getUTCDay()]}, ${String(d).padStart(2, "0")}/${String(mes).padStart(2, "0")}`;
}

/** "hoje às 12h", "amanhã às 11h", "segunda (22/12) às 12h" — o mesmo texto da tela. */
export function textoDoLote(loteEm: Date, agora: Date): string {
  const l = diaSp(loteEm.getTime()), a = diaSp(agora.getTime());
  const hora = `${new Date(loteEm.getTime() - FUSO_MS).getUTCHours()}h`;
  const dias = Math.round((Date.UTC(l.ano, l.mes - 1, l.dia) - Date.UTC(a.ano, a.mes - 1, a.dia)) / 86_400_000);
  if (dias <= 0) return `hoje às ${hora}`;
  if (dias === 1) return `amanhã às ${hora}`;
  const nomes = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
  return `${nomes[l.semana]} (${String(l.dia).padStart(2, "0")}/${String(l.mes).padStart(2, "0")}) às ${hora}`;
}
