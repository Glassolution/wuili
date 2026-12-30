import { supabase } from "@/integrations/supabase/client";
import { fetchVisitas, type VisitRow } from "@/lib/adminRastreioAcessos";
import { fetchAllPages } from "@/lib/adminWalletFetch";
import type { Aparelho } from "@/lib/lousa/fluxo";

/*
 * Quantas pessoas passam por cada tela da lousa, da página inicial ao pagamento.
 *
 * Acompanha as mesmas pessoas do começo ao fim: quem abriu a página inicial no
 * período (gente de verdade, sem robô nem teste da equipe) e até onde cada uma
 * foi, mesmo que tenha continuado depois. Quem já era cliente fica de fora: abre
 * a página para entrar na conta, não para comprar.
 *
 * Chegar a uma tela conta também as anteriores (o cadastro com Google pula
 * "Criar conta"). Assim, quem saiu é sempre a diferença para a tela seguinte.
 */

type Cadastro = { visitor_id: string | null; event: string; created_at: string };
type Conta = { user_id: string | null; visitor_id: string | null; created_at: string };

export type DadosDoFluxo = {
  visitas: VisitRow[];
  cadastros: Cadastro[];
  contas: Conta[];
  /** Contas que abriram a tela de planos. */
  contasNosPlanos: string[];
  /** A assinatura nasce pendente quando a pessoa escolhe o plano e abre o pagamento. */
  assinaturas: Array<{ user_id: string; status: string }>;
};

const ENTROU = ["login_submit", "login_success"];
const COMECOU_A_CONTA = ["signup_start", "signup_submit", "signup_success"];
const PAGAS = ["active", "paid"]; // a mesma regra do funil do Rastreio

export const buscarFluxo = async (from: number, to: number): Promise<DadosDoFluxo> => {
  const de = new Date(from).toISOString();
  const [visitas, cadastros, contas, planos, assinaturas] = await Promise.all([
    fetchVisitas(de, new Date(to).toISOString()),
    fetchAllPages<Cadastro>((a, b) =>
      supabase
        .from("landing_events")
        .select("visitor_id,event,created_at")
        .in("event", ["signup_view", ...COMECOU_A_CONTA, ...ENTROU])
        .gte("created_at", de)
        .order("created_at")
        .order("id")
        .range(a, b),
    ),
    fetchAllPages<Conta>((a, b) =>
      supabase
        .from("profiles")
        .select("user_id,visitor_id,created_at")
        .not("visitor_id", "is", null)
        .gte("created_at", de)
        .order("created_at")
        .order("user_id")
        .range(a, b),
    ),
    fetchAllPages<{ user_id: string }>((a, b) =>
      supabase
        .from("user_page_views")
        .select("user_id")
        .in("path", ["/planos", "/dashboard/planos"])
        .gte("viewed_at", de)
        .order("viewed_at")
        .order("id")
        .range(a, b),
    ),
    fetchAllPages<{ user_id: string; status: string }>((a, b) =>
      supabase
        .from("subscriptions")
        .select("user_id,status")
        .gte("created_at", de)
        .order("created_at")
        .order("id")
        .range(a, b),
    ),
  ]);
  return { visitas, cadastros, contas, contasNosPlanos: planos.map((linha) => linha.user_id), assinaturas };
};

/** Navegadores de quem já tinha conta antes do período. */
export const buscarClientesAntigos = async (antesDe: number): Promise<string[]> => {
  const linhas = await fetchAllPages<{ visitor_id: string | null }>((a, b) =>
    supabase
      .from("profiles")
      .select("visitor_id")
      .not("visitor_id", "is", null)
      .lt("created_at", new Date(antesDe).toISOString())
      .order("created_at")
      .order("user_id")
      .range(a, b),
  );
  return linhas.flatMap((linha) => linha.visitor_id || []);
};

type Pessoa = { eventos: Set<string>; temConta: boolean; viuPlanos: boolean; abriuPagamento: boolean; pagou: boolean };

/**
 * O que prova que a pessoa chegou a cada tela, pelo id de fluxo.ts. A ordem vem
 * de lá. Tela nova antes do pagamento precisa de uma linha aqui (o teste acusa).
 */
export const CHEGOU: Record<string, (pessoa: Pessoa) => boolean> = {
  landing: () => true,
  email: (p) => p.eventos.size > 0,
  conta: (p) => p.temConta || COMECOU_A_CONTA.some((evento) => p.eventos.has(evento)),
  planos: (p) => p.viuPlanos,
  pagamento: (p) => p.abriuPagamento,
};

export type NumerosDaTela = {
  chegaram: number;
  /** Foram para a próxima tela; no pagamento, pagaram. */
  passaram: number;
  sairam: number;
  /** A tela em que mais gente saiu. */
  maiorSaida: boolean;
};

export const contarFluxo = (
  dados: DadosDoFluxo,
  /** Ids das telas na ordem, da página inicial ao pagamento. */
  telas: string[],
  aparelho: Aparelho,
  clientesAntigos: string[] = [],
): Record<string, NumerosDaTela> => {
  // Primeira visita de cada pessoa; o aparelho é o desse momento.
  const visitantes = new Map<string, { quando: number; device: string | null }>();
  for (const visita of dados.visitas) {
    if (!visita.visitor_id || visita.visitor_id === "anon" || visita.tipo !== "real") continue;
    const quando = Date.parse(visita.created_at);
    const primeira = visitantes.get(visita.visitor_id);
    if (!primeira || quando < primeira.quando) visitantes.set(visita.visitor_id, { quando, device: visita.device });
  }

  const eventos = new Map<string, Set<string>>();
  for (const { visitor_id, event, created_at } of dados.cadastros) {
    const visitante = visitor_id ? visitantes.get(visitor_id) : undefined;
    if (!visitor_id || !visitante || Date.parse(created_at) < visitante.quando) continue;
    eventos.set(visitor_id, (eventos.get(visitor_id) ?? new Set()).add(event));
  }

  const antigos = new Set(clientesAntigos);
  const contas = new Map<string, string>();
  for (const { user_id, visitor_id, created_at } of dados.contas) {
    const visitante = visitor_id ? visitantes.get(visitor_id) : undefined;
    if (!user_id || !visitor_id || !visitante) continue;
    if (Date.parse(created_at) < visitante.quando) antigos.add(visitor_id);
    else contas.set(visitor_id, user_id);
  }

  const planos = new Set(dados.contasNosPlanos);
  const pagamentos = new Set(dados.assinaturas.map((linha) => linha.user_id));
  const pagos = new Set(dados.assinaturas.filter((linha) => PAGAS.includes(linha.status)).map((linha) => linha.user_id));

  /** Quantas pessoas pararam em cada tela; a última posição é quem pagou. */
  const pararam = new Array<number>(telas.length + 1).fill(0);
  for (const [id, { device }] of visitantes) {
    if ((device === "desktop") !== (aparelho === "computador") || antigos.has(id)) continue;
    const conta = contas.get(id);
    const feitos = eventos.get(id) ?? new Set<string>();
    if (!conta && ENTROU.some((evento) => feitos.has(evento))) continue;
    const pessoa: Pessoa = {
      eventos: feitos,
      temConta: Boolean(conta),
      viuPlanos: Boolean(conta && planos.has(conta)),
      abriuPagamento: Boolean(conta && pagamentos.has(conta)),
      pagou: Boolean(conta && pagos.has(conta)),
    };
    let ultima = telas.length;
    if (!pessoa.pagou) {
      ultima -= 1;
      while (ultima > 0 && !CHEGOU[telas[ultima]]?.(pessoa)) ultima -= 1;
    }
    pararam[ultima] += 1;
  }

  const maior = Math.max(...pararam.slice(0, telas.length));
  let chegaram = pararam.reduce((soma, n) => soma + n, 0);
  return Object.fromEntries(
    telas.map((tela, i) => {
      const sairam = pararam[i];
      const linha = { chegaram, sairam, passaram: chegaram - sairam, maiorSaida: sairam > 0 && sairam === maior };
      chegaram -= sairam;
      return [tela, linha];
    }),
  );
};
