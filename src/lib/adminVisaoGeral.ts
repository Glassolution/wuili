import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/adminWalletFetch";

/*
 * Números da Visão geral do admin que não vêm da carteira: clientes
 * recorrentes, canal de origem, sessões e funil de conversão. As contas são
 * funções puras (testadas em adminVisaoGeral.test.ts); as consultas ficam
 * embaixo.
 */

/** Uma venda aprovada, venha do webhook da ValidaPay ou da tabela de assinaturas. */
export type Venda = {
  at: string;
  amount: number;
  userId: string | null;
  /** Quem comprou: o id da conta ou, sem conta ligada, o e-mail do pagador. */
  cliente: string | null;
  plano: string;
  anual: boolean;
};

export type VendaMarcada = Venda & { nova: boolean };

const UM_DIA = 86_400_000;

/**
 * Marca cada venda como primeira compra ou renovação. Só é renovação quando o
 * mesmo cliente já tinha comprado mais de 24 horas antes: a ValidaPay às vezes
 * manda dois avisos do mesmo pagamento, e isso não é um cliente que voltou.
 */
export const marcarRenovacoes = (vendas: Venda[]): VendaMarcada[] => {
  const primeira = new Map<string, number>();
  for (const venda of vendas) {
    if (!venda.cliente) continue;
    const at = Date.parse(venda.at);
    const antes = primeira.get(venda.cliente);
    if (antes === undefined || at < antes) primeira.set(venda.cliente, at);
  }
  return vendas.map((venda) => ({
    ...venda,
    nova: !venda.cliente || Date.parse(venda.at) - (primeira.get(venda.cliente) ?? 0) <= UM_DIA,
  }));
};

/** Clientes do período que já tinham comprado antes ÷ todos os clientes do período. */
export const taxaDeRecorrentes = (vendas: VendaMarcada[]): number => {
  const clientes = new Map<string, boolean>();
  for (const venda of vendas) {
    if (!venda.cliente) continue;
    clientes.set(venda.cliente, (clientes.get(venda.cliente) ?? false) || !venda.nova);
  }
  if (clientes.size === 0) return 0;
  return [...clientes.values()].filter(Boolean).length / clientes.size;
};

/** Variação relativa; sem base de comparação não existe porcentagem. */
export const variacao = (atual: number, anterior: number): number | null =>
  anterior > 0 ? (atual - anterior) / anterior : null;

export type OrigemPerfil = {
  user_id: string;
  utm_source: string | null;
  signup_source: string | null;
  ttclid: string | null;
  meta_fbclid: string | null;
};

/** Nome do canal por onde a pessoa chegou antes de criar a conta. */
export const canalDeOrigem = (perfil: OrigemPerfil | undefined): string => {
  if (!perfil) return "Não identificado";
  const fonte = `${perfil.utm_source?.trim() || perfil.signup_source?.trim() || ""}`.toLowerCase();
  if (/tiktok|^tt$/.test(fonte)) return "TikTok";
  if (/instagram|facebook|meta|^(ig|fb)$/.test(fonte)) return "Instagram e Facebook";
  if (/google|youtube/.test(fonte)) return "Google";
  if (perfil.ttclid) return "TikTok";
  if (perfil.meta_fbclid) return "Instagram e Facebook";
  if (!fonte || /diret|direct/.test(fonte)) return "Direto";
  return "Outros";
};

/** Soma por rótulo, do maior para o menor. */
export const somarPor = <T,>(itens: T[], rotulo: (item: T) => string, valor: (item: T) => number) => {
  const totais = new Map<string, number>();
  for (const item of itens) totais.set(rotulo(item), (totais.get(rotulo(item)) ?? 0) + valor(item));
  return [...totais.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
};

/** Degrau redondo do eixo para `passos` divisões cobrirem o maior valor. */
export const degrauDoEixo = (maior: number, passos: number): number => {
  if (!(maior > 0)) return 1;
  const bruto = maior / passos;
  const base = 10 ** Math.floor(Math.log10(bruto));
  const fracao = bruto / base;
  const redondo = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].find((opcao) => fracao <= opcao + 1e-9) ?? 10;
  return redondo * base;
};

/* ------------------------------------------------------------------------ */
/* Consultas                                                                */
/* ------------------------------------------------------------------------ */

const LOTE_DE_IDS = 150;

export const fetchOrigens = async (userIds: string[]): Promise<OrigemPerfil[]> => {
  const lotes: string[][] = [];
  for (let i = 0; i < userIds.length; i += LOTE_DE_IDS) lotes.push(userIds.slice(i, i + LOTE_DE_IDS));
  const respostas = await Promise.all(
    lotes.map((ids) =>
      supabase.from("profiles").select("user_id,utm_source,signup_source,ttclid,meta_fbclid").in("user_id", ids),
    ),
  );
  return respostas.flatMap(({ data, error }) => {
    if (error) throw error;
    return data ?? [];
  });
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs do rastreio ainda não estão nos tipos gerados
const rpc = (name: string, args: Record<string, unknown>) => (supabase as any).rpc(name, args);

/** Sessões no painel do lojista por dia ("YYYY-MM-DD"), contadas no banco. */
export const fetchSessoesPorDia = async (dias: number): Promise<Array<{ dia: string; sessoes: number }>> => {
  const { data, error } = await rpc("rpc_admin_traffic_daily", { p_days: dias });
  if (error) throw error;
  return ((data ?? []) as Array<{ dia: string; sessoes: number }>).map((linha) => ({
    dia: String(linha.dia).slice(0, 10),
    sessoes: Number(linha.sessoes),
  }));
};

/** Início de cada sessão num intervalo curto (para o gráfico por hora). */
export const fetchInicioDasSessoes = async (deIso: string, ateIso: string): Promise<string[]> => {
  const linhas = await fetchAllPages<{ started_at: string }>((a, b) =>
    supabase
      .from("user_sessions")
      .select("started_at")
      .gte("started_at", deIso)
      .lt("started_at", ateIso)
      .order("started_at")
      .order("id")
      .range(a, b),
  );
  return linhas.map((linha) => linha.started_at);
};

export type EtapaDoFunil = { label: string; pessoas: number };

/** Etapas do funil por coorte (a mesma conta da aba Funil do Rastreio). */
const ETAPAS: Array<{ ordem: number; label: string }> = [
  { ordem: 1, label: "Visitantes" },
  { ordem: 3, label: "Cadastros" },
  { ordem: 12, label: "Checkout" },
  { ordem: 13, label: "Compras" },
];

export const montarFunil = (linhas: Array<{ ordem: number; pessoas: number }>): EtapaDoFunil[] => {
  const porOrdem = new Map(linhas.map((linha) => [Number(linha.ordem), Number(linha.pessoas)]));
  return ETAPAS.map(({ ordem, label }) => ({ label, pessoas: porOrdem.get(ordem) ?? 0 }));
};

export const fetchFunil = async (dias: number, diasAtras: number): Promise<EtapaDoFunil[]> => {
  const { data, error } = await rpc("rpc_admin_cohort_funnel", {
    p_days: dias,
    p_offset_days: diasAtras,
    p_origem: null,
    p_device: null,
    p_browser: null,
  });
  if (error) throw error;
  return montarFunil(data ?? []);
};
