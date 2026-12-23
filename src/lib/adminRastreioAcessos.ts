import type { DateRange } from "@/components/admin/AdminDateRangePicker";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/adminWalletFetch";
import type { TipoDeTrafego } from "@/lib/tipoDeTrafego";

/*
 * Acessos e cadastros (aba Rastreio do admin novo): quantas pessoas abriram o
 * site, entraram na conta e criaram conta num período. Sempre pessoas
 * diferentes, nunca cliques. Fuso de Belém (UTC−3, sem horário de verão).
 * Visitante = só gente de verdade: acessos automáticos e testes internos vêm
 * classificados do banco (admin_rastreio_visitas) e ficam fora da conta.
 * O admin antigo tem a própria cópia em AdminAccessPanelOld.
 */

export type Preset =
  | "last24h"
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "this_week"
  | "this_month"
  | "last_month"
  | "last3m";

export const PRESETS: Array<{ value: Preset; label: string }> = [
  { value: "today", label: "Hoje" },
  { value: "last24h", label: "Últimas 24 horas" },
  { value: "yesterday", label: "Ontem" },
  { value: "last7", label: "Últimos 7 dias" },
  { value: "last30", label: "Últimos 30 dias" },
  { value: "this_week", label: "Esta semana" },
  { value: "this_month", label: "Este mês" },
  { value: "last_month", label: "Mês passado" },
  { value: "last3m", label: "Últimos 3 meses" },
];

export const HOUR = 3_600_000;
const DAY = 86_400_000;

export const belemKey = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Belem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};
const midnight = (key: string) => new Date(`${key}T00:00:00-03:00`).getTime();
const shiftKey = (key: string, days: number) => belemKey(new Date(midnight(key) + days * DAY + 12 * HOUR));
const daysBetween = (startKey: string, endKey: string) => Math.round((midnight(endKey) - midnight(startKey)) / DAY) + 1;

export type Grouping = "hour" | "day";
export type AccessWindow = {
  from: number;
  /** Fim exclusivo, nunca depois de agora. */
  to: number;
  /** Duração cheia do período, usada para achar a janela anterior. */
  span: number;
  grouping: Grouping;
  buckets: number[];
  /** "ontem até esta hora", "nos 7 dias anteriores"… */
  comparedTo: string;
  range: DateRange;
};

export const buildWindow = (preset: Preset | "custom", custom: DateRange | null, now: number): AccessWindow => {
  const todayKey = belemKey(new Date(now));
  const weekdayFromMonday = (new Date(midnight(todayKey) + 12 * HOUR).getUTCDay() + 6) % 7;

  if (preset === "last24h") {
    const to = now;
    const from = now - DAY;
    const first = Math.floor(from / HOUR) * HOUR;
    const buckets = Array.from({ length: Math.ceil((to - first) / HOUR) }, (_, i) => first + i * HOUR);
    return {
      from,
      to,
      span: DAY,
      grouping: "hour",
      buckets,
      comparedTo: "nas 24 horas anteriores",
      range: { startKey: belemKey(new Date(from)), endKey: todayKey },
    };
  }

  let range: DateRange;
  switch (preset) {
    case "today":
      range = { startKey: todayKey, endKey: todayKey };
      break;
    case "yesterday":
      range = { startKey: shiftKey(todayKey, -1), endKey: shiftKey(todayKey, -1) };
      break;
    case "last7":
      range = { startKey: shiftKey(todayKey, -6), endKey: todayKey };
      break;
    case "last30":
      range = { startKey: shiftKey(todayKey, -29), endKey: todayKey };
      break;
    case "this_week":
      range = { startKey: shiftKey(todayKey, -weekdayFromMonday), endKey: todayKey };
      break;
    case "this_month":
      range = { startKey: `${todayKey.slice(0, 7)}-01`, endKey: todayKey };
      break;
    case "last_month": {
      const lastOfPrev = shiftKey(`${todayKey.slice(0, 7)}-01`, -1);
      range = { startKey: `${lastOfPrev.slice(0, 7)}-01`, endKey: lastOfPrev };
      break;
    }
    case "last3m":
      range = { startKey: shiftKey(todayKey, -89), endKey: todayKey };
      break;
    default:
      range = custom ?? { startKey: todayKey, endKey: todayKey };
  }

  const days = daysBetween(range.startKey, range.endKey);
  const from = midnight(range.startKey);
  const fullEnd = midnight(shiftKey(range.endKey, 1));
  const to = Math.min(fullEnd, now);
  const grouping: Grouping = days <= 2 ? "hour" : "day";
  const step = grouping === "hour" ? HOUR : DAY;
  const buckets = Array.from({ length: Math.max(1, Math.ceil((to - from) / step)) }, (_, i) => from + i * step);
  const endsToday = range.endKey === todayKey;

  const comparedTo =
    days === 1
      ? range.startKey === todayKey
        ? "ontem até esta hora"
        : "no dia anterior"
      : endsToday
        ? `nos ${days} dias anteriores (até esta hora)`
        : `nos ${days} dias anteriores`;

  return { from, to, span: fullEnd - from, grouping, buckets, comparedTo, range };
};

export type VisitRow = { visitor_id: string | null; device: string | null; created_at: string; tipo: TipoDeTrafego };
type SessionRow = { user_id: string; started_at: string; last_seen_at: string };
type SignupRow = { user_id: string | null; created_at: string };

export type Totals = {
  /** Só visitantes reais. */
  visitantes: number;
  entraram: number;
  contas: number;
  celularPct: number | null;
  /** Visitantes fora da conta: robôs/varreduras e testes da equipe. */
  automaticos: number;
  internos: number;
};
export type Point = { start: number; visitantes: number; entraram: number; contas: number };

/** Visitas à página inicial já classificadas pelo banco (real, automático, interno). */
export const fetchVisitas = async (fromIso: string, toIso: string): Promise<VisitRow[]> => {
  const { data, error } = await supabase.rpc("admin_rastreio_visitas", { p_from: fromIso, p_to: toIso });
  if (error) throw error;
  const linhas = (Array.isArray(data) ? data : []) as Array<[string | null, string | null, string, string]>;
  return linhas.map(([visitor_id, device, created_at, tipo]) => ({
    visitor_id,
    device,
    created_at,
    tipo: tipo === "automatico" || tipo === "interno" ? tipo : "real",
  }));
};

export const fetchAccessData = async (from: number, to: number) => {
  const fromIso = new Date(from).toISOString();
  const toIso = new Date(to).toISOString();
  const [visits, sessions, signups] = await Promise.all([
    fetchVisitas(fromIso, toIso),
    // quem estava usando a Velo na janela: sessão começou antes do fim e ainda
    // estava ativa depois do início
    fetchAllPages<SessionRow>((a, b) =>
      supabase
        .from("user_sessions")
        .select("user_id,started_at,last_seen_at")
        .gte("last_seen_at", fromIso)
        .lt("started_at", toIso)
        .order("started_at")
        .order("id")
        .range(a, b),
    ),
    fetchAllPages<SignupRow>((a, b) =>
      supabase
        .from("profiles")
        .select("user_id,created_at")
        .gte("created_at", fromIso)
        .lt("created_at", toIso)
        .order("created_at")
        .order("user_id")
        .range(a, b),
    ),
  ]);
  return { visits, sessions, signups };
};

export type AccessData = Awaited<ReturnType<typeof fetchAccessData>>;

export const summarize = (data: AccessData, from: number, to: number): Totals => {
  const inside = (iso: string) => {
    const t = Date.parse(iso);
    return t >= from && t < to;
  };
  const visitors = new Map<string, string | null>();
  const automaticos = new Set<string>();
  const internos = new Set<string>();
  for (const v of data.visits) {
    if (!v.visitor_id || !inside(v.created_at)) continue;
    if (v.tipo === "automatico") automaticos.add(v.visitor_id);
    else if (v.tipo === "interno") internos.add(v.visitor_id);
    else if (!visitors.has(v.visitor_id)) visitors.set(v.visitor_id, v.device);
  }
  const users = new Set<string>();
  for (const s of data.sessions) {
    if (Date.parse(s.last_seen_at) >= from && Date.parse(s.started_at) < to) users.add(s.user_id);
  }
  const contas = data.signups.filter((p) => p.user_id && inside(p.created_at)).length;
  const comDevice = [...visitors.values()].filter(Boolean);
  const celular = comDevice.filter((d) => d === "mobile" || d === "tablet").length;
  return {
    visitantes: visitors.size,
    entraram: users.size,
    contas,
    celularPct: comDevice.length >= 10 ? Math.round((celular / comDevice.length) * 100) : null,
    automaticos: automaticos.size,
    internos: internos.size,
  };
};

export const toSeries = (data: AccessData, win: AccessWindow): Point[] => {
  const step = win.grouping === "hour" ? HOUR : DAY;
  const first = win.buckets[0];
  const indexOf = (t: number) => Math.min(Math.max(Math.floor((t - first) / step), 0), win.buckets.length - 1);
  const visitantes = win.buckets.map(() => new Set<string>());
  const entraram = win.buckets.map(() => new Set<string>());
  const contas = win.buckets.map(() => 0);

  for (const v of data.visits) {
    const t = Date.parse(v.created_at);
    if (!v.visitor_id || v.tipo !== "real" || t < win.from || t >= win.to) continue;
    visitantes[indexOf(t)].add(v.visitor_id);
  }
  for (const s of data.sessions) {
    const start = Date.parse(s.started_at);
    const end = Date.parse(s.last_seen_at);
    if (end < win.from || start >= win.to) continue;
    // a sessão conta em todos os baldes em que a pessoa estava ativa
    const a = indexOf(Math.max(start, win.from));
    const b = indexOf(Math.min(end, win.to - 1));
    for (let i = a; i <= b; i += 1) entraram[i].add(s.user_id);
  }
  for (const p of data.signups) {
    const t = Date.parse(p.created_at);
    if (!p.user_id || t < win.from || t >= win.to) continue;
    contas[indexOf(t)] += 1;
  }
  return win.buckets.map((start, i) => ({
    start,
    visitantes: visitantes[i].size,
    entraram: entraram[i].size,
    contas: contas[i],
  }));
};

export const int = (n: number) => Math.round(n).toLocaleString("pt-BR");

export const hourLabel = (t: number) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", hour: "2-digit" }).format(new Date(t)) + "h";
export const dayLabel = (t: number) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", day: "2-digit", month: "2-digit" }).format(new Date(t));
const weekdayLabel = (t: number) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", weekday: "short" }).format(new Date(t)).replace(".", "");

export const bucketTitle = (t: number, grouping: Grouping) =>
  grouping === "hour"
    ? `${dayLabel(t)}, das ${hourLabel(t)} às ${hourLabel(t + HOUR)}`
    : `${weekdayLabel(t)}, ${dayLabel(t)}`;


/** Mensagem do Postgres quando a consulta passa do tempo limite. */
export const isTimeout = (error: unknown) =>
  /statement timeout|canceling statement/i.test(String((error as { message?: string } | null)?.message ?? error ?? ""));
