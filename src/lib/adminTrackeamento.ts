import { fetchAllPages } from "@/lib/adminWalletFetch";
import { supabase } from "@/integrations/supabase/client";

/*
 * Trackeamento do admin: de onde vieram as contas novas (UTM e clique no
 * anúncio, gravados no perfil no cadastro) e se os eventos que o nosso servidor
 * manda para a Meta e o TikTok chegaram. Só leitura; nada aqui dispara evento.
 */

export type ContaNova = {
  user_id: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  ttclid: string | null;
  meta_fbclid: string | null;
};
export type Assinatura = { user_id: string; amount: number | string | null };

export type EventoMeta = {
  event_id: string;
  status: string;
  response_status: number | null;
  response_body: string | null;
  created_at: string;
  sent_at: string | null;
};
export type EventoTikTok = {
  event_name: string;
  status: string;
  last_error: string | null;
  test_mode: boolean;
  created_at: string;
  sent_at: string | null;
};

const PAGAS = ["active", "paid"]; // a mesma regra do funil do Rastreio

export const buscarOrigens = async (from: number, to: number) => {
  const de = new Date(from).toISOString();
  const ate = new Date(to).toISOString();
  const [contas, assinaturas] = await Promise.all([
    fetchAllPages<ContaNova>((a, b) =>
      supabase
        .from("profiles")
        .select("user_id,utm_source,utm_medium,utm_campaign,ttclid,meta_fbclid")
        .gte("created_at", de)
        .lt("created_at", ate)
        .order("created_at")
        .order("user_id")
        .range(a, b),
    ),
    // quem criou a conta no período só pode ter assinado depois do início dele
    fetchAllPages<Assinatura>((a, b) =>
      supabase
        .from("subscriptions")
        .select("user_id,amount")
        .in("status", PAGAS)
        .gte("created_at", de)
        .order("created_at")
        .order("id")
        .range(a, b),
    ),
  ]);
  return { contas, assinaturas };
};

export const buscarEventos = async (from: number, to: number) => {
  const de = new Date(from).toISOString();
  const ate = new Date(to).toISOString();
  const [meta, tiktok] = await Promise.all([
    fetchAllPages<EventoMeta>((a, b) =>
      supabase
        .from("meta_capi_events")
        .select("event_id,status,response_status,response_body,created_at,sent_at")
        .gte("created_at", de)
        .lt("created_at", ate)
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
    fetchAllPages<EventoTikTok>((a, b) =>
      supabase
        .from("tiktok_events")
        .select("event_name,status,last_error,test_mode,created_at,sent_at")
        .gte("created_at", de)
        .lt("created_at", ate)
        .order("created_at", { ascending: false })
        .order("id")
        .range(a, b),
    ),
  ]);
  return { meta, tiktok };
};

/* ── Origem das contas ─────────────────────────────────────────────── */

export const SEM_ORIGEM = "Sem origem";

/** Canal da conta. A UTM vale mais que o código do clique, que pode ser antigo. */
export const canalDaConta = (conta: ContaNova): string => {
  const fonte = conta.utm_source?.trim() ?? "";
  if (/^(fb|ig|an|msg)$|facebook|instagram|meta/i.test(fonte)) return "Meta";
  if (/^tt$|tiktok/i.test(fonte)) return "TikTok";
  if (/google|adwords|youtube/i.test(fonte)) return "Google";
  if (fonte) return fonte.toLowerCase();
  if (conta.ttclid) return "TikTok";
  if (conta.meta_fbclid) return "Meta";
  return SEM_ORIGEM;
};

/** A Meta manda "Nome da campanha|123456"; o número não diz nada a quem lê. */
export const nomeDaCampanha = (utm: string | null) => utm?.trim().replace(/\|\d+$/, "").trim() || null;

export type LinhaDeOrigem = {
  key: string;
  nome: string;
  canal: string;
  contas: number;
  assinantes: number;
  valor: number;
};

const agrupar = (
  contas: ContaNova[],
  valorPorUsuario: Map<string, number>,
  chave: (conta: ContaNova, canal: string) => { key: string; nome: string } | null,
) => {
  const linhas = new Map<string, LinhaDeOrigem>();
  for (const conta of contas) {
    if (!conta.user_id) continue;
    const canal = canalDaConta(conta);
    const grupo = chave(conta, canal);
    if (!grupo) continue;
    const linha = linhas.get(grupo.key) ?? { ...grupo, canal, contas: 0, assinantes: 0, valor: 0 };
    linha.contas += 1;
    const valor = valorPorUsuario.get(conta.user_id);
    if (valor !== undefined) {
      linha.assinantes += 1;
      linha.valor += valor;
    }
    linhas.set(grupo.key, linha);
  }
  return [...linhas.values()].sort(
    (a, b) =>
      Number(a.key === SEM_ORIGEM) - Number(b.key === SEM_ORIGEM) || // sempre por último: não é um canal
      b.assinantes - a.assinantes ||
      b.contas - a.contas ||
      a.nome.localeCompare(b.nome),
  );
};

export const resumirOrigens = ({ contas, assinaturas }: { contas: ContaNova[]; assinaturas: Assinatura[] }) => {
  // uma assinatura por pessoa: a mais recente (a busca vem da mais antiga para a mais nova)
  const valorPorUsuario = new Map(assinaturas.map((s) => [s.user_id, Number(s.amount) || 0]));
  const canais = agrupar(contas, valorPorUsuario, (_, canal) => ({ key: canal, nome: canal }));
  const campanhas = agrupar(contas, valorPorUsuario, (conta, canal) => {
    const nome = nomeDaCampanha(conta.utm_campaign);
    return nome ? { key: `${canal}:${conta.utm_campaign!.trim()}`, nome } : null;
  });
  const soma = (campo: "contas" | "assinantes" | "valor") => canais.reduce((total, linha) => total + linha[campo], 0);
  const total = soma("contas");
  return {
    canais,
    campanhas,
    contas: total,
    comOrigem: total - (canais.find((linha) => linha.key === SEM_ORIGEM)?.contas ?? 0),
    assinantes: soma("assinantes"),
    valor: soma("valor"),
  };
};

/* ── Envios para a Meta e o TikTok ─────────────────────────────────── */

export type SituacaoDoEnvio = "ok" | "falhas" | "desligado" | "vazio";

export type EnvioDePixel = {
  id: string;
  nome: string;
  oQueManda: string;
  enviados: number;
  falhas: number;
  /** Gravados sem sair daqui: envio desligado ou ainda na fila. */
  parados: number;
  ultimo: string | null;
  erros: Array<{ texto: string; vezes: number }>;
  situacao: SituacaoDoEnvio;
};

/** Tira do retorno da Meta/TikTok só a frase do erro. */
export const textoDoErro = (bruto: string | null, codigo?: number | null) => {
  const texto = bruto?.trim() ?? "";
  if (/missing_token|TOKEN não configurado/i.test(texto)) return "Falta o token de acesso no servidor";
  const http = codigo ?? Number(/^\[(\d{3})\]/.exec(texto)?.[1] ?? 0);
  let frase = texto.replace(/^\[\d{3}\]\s*/, "");
  try {
    const json = JSON.parse(frase);
    frase = json?.error?.error_user_msg || json?.error?.message || json?.message || frase;
  } catch {
    // resposta cortada ou em texto puro: mostra como veio
  }
  frase = String(frase).slice(0, 160).trim();
  if (!frase) return http ? `Recusado (código ${http})` : "Falhou sem explicação";
  return http ? `${frase} (código ${http})` : frase;
};

const resumirEnvio = (
  base: Pick<EnvioDePixel, "id" | "nome" | "oQueManda">,
  eventos: Array<{ status: string; sent_at: string | null; erro: string }>,
): EnvioDePixel => {
  const enviados = eventos.filter((e) => e.status === "sent");
  const falhas = eventos.filter((e) => e.status === "failed");
  const parados = eventos.length - enviados.length - falhas.length;
  const erros = new Map<string, number>();
  for (const falha of falhas) erros.set(falha.erro, (erros.get(falha.erro) ?? 0) + 1);
  const ultimo = enviados.reduce<string | null>((maior, e) => {
    if (!e.sent_at) return maior;
    return !maior || Date.parse(e.sent_at) > Date.parse(maior) ? e.sent_at : maior;
  }, null);
  return {
    ...base,
    enviados: enviados.length,
    falhas: falhas.length,
    parados,
    ultimo,
    erros: [...erros].map(([texto, vezes]) => ({ texto, vezes })).sort((a, b) => b.vezes - a.vezes),
    situacao: falhas.length ? "falhas" : enviados.length ? "ok" : parados ? "desligado" : "vazio",
  };
};

/** Eventos de teste ficam de fora. Na tabela da Meta, o segundo pixel termina em ":bm2". */
export const resumirEnvios = ({ meta, tiktok }: { meta: EventoMeta[]; tiktok: EventoTikTok[] }): EnvioDePixel[] => {
  const daMeta = meta
    .filter((e) => e.status !== "test")
    .map((e) => ({ ...e, erro: textoDoErro(e.response_body, e.response_status) }));
  const doTikTok = tiktok.filter((e) => !e.test_mode).map((e) => ({ ...e, erro: textoDoErro(e.last_error) }));
  return [
    resumirEnvio(
      { id: "meta-1", nome: "Meta · PX Velo 2", oQueManda: "Compras" },
      daMeta.filter((e) => !e.event_id.endsWith(":bm2")),
    ),
    resumirEnvio(
      { id: "meta-2", nome: "Meta · PX Velo BM 2", oQueManda: "Compras" },
      daMeta.filter((e) => e.event_id.endsWith(":bm2")),
    ),
    resumirEnvio({ id: "tiktok", nome: "TikTok", oQueManda: "Cadastros e compras" }, doTikTok),
  ];
};
