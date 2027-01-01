/**
 * Com o que o Painel antigo compara o período escolhido.
 *
 * A regra é uma só: voltar o relógio. "Hoje até as 15h" compara com "ontem até as
 * 15h", nunca com o dia inteiro, senão todo dia pela metade pareceria queda. O
 * `ate` também serve de corte para os avisos de pagamento: um reembolso que só
 * aconteceu depois dele não pode apagar a venda do período anterior, porque as
 * vendas do período atual ainda não tiveram esse mesmo tempo para serem reembolsadas.
 */
export type PeriodoAnterior = {
  /** Datas de Belém (AAAA-MM-DD), inclusive. */
  de: string;
  a: string;
  ate: Date;
  /** Completa a frase "Comparado com …". */
  rotulo: string;
};

const DIA_MS = 86_400_000;
/** Belém fica em UTC-3 o ano todo, sem horário de verão. */
const FUSO_MS = 3 * 3_600_000;

const chave = (data: Date) => new Date(data.getTime() - FUSO_MS).toISOString().slice(0, 10);
const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
const somarDias = (dia: string, dias: number) =>
  new Date(Date.parse(`${dia}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);

export const periodoAnterior = (
  periodo: "day" | "week" | "month" | { from: string; to: string },
  agora: Date,
): PeriodoAnterior => {
  const hoje = chave(agora);

  if (periodo === "month") {
    const local = new Date(agora.getTime() - FUSO_MS);
    const ano = local.getUTCFullYear();
    const mes = local.getUTCMonth();
    // Dia 31 num mês que vem depois de um de 30: para no último dia que existe.
    const ultimoDia = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
    const dia = Math.min(local.getUTCDate(), ultimoDia);
    const horario = local.getTime() - Date.UTC(ano, mes, local.getUTCDate());
    const ate = new Date(Date.UTC(ano, mes - 1, dia) + horario + FUSO_MS);
    const a = chave(ate);
    return { de: `${a.slice(0, 7)}-01`, a, ate, rotulo: `${diaMes(`${a.slice(0, 7)}-01`)} a ${diaMes(a)}, até esta hora` };
  }

  const { from, to } =
    periodo === "day" ? { from: hoje, to: hoje }
    : periodo === "week" ? { from: somarDias(hoje, -6), to: hoje }
    : periodo;
  const dias = Math.round((Date.parse(to) - Date.parse(from)) / DIA_MS) + 1;
  const de = somarDias(from, -dias);
  const a = somarDias(to, -dias);
  const intervalo = de === a ? diaMes(de) : `${diaMes(de)} a ${diaMes(a)}`;
  return {
    de,
    a,
    ate: new Date(agora.getTime() - dias * DIA_MS),
    rotulo: periodo === "day" ? "ontem até esta hora" : to >= hoje ? `${intervalo}, até esta hora` : intervalo,
  };
};

export const estaNoPeriodoAnterior = (valor: string, anterior: PeriodoAnterior) => {
  const data = new Date(valor);
  if (!Number.isFinite(data.getTime()) || data > anterior.ate) return false;
  const dia = chave(data);
  return dia >= anterior.de && dia <= anterior.a;
};
