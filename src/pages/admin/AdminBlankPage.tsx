import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { animate, motion, useReducedMotion } from "framer-motion";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
  type LucideIcon,
} from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { useAdminPolling } from "@/components/admin/adminLayoutContext";
import { AdminDateRangePicker, formatDateRange } from "@/components/admin/AdminDateRangePicker";
import { MagnifyingGlassIcon } from "@heroicons/react/20/solid";
import { AdminMobileHome } from "@/components/admin/AdminMobileHome";
import { AtAvatar, AtSegmented } from "@/components/admin/AdminAtelier";
import {
  VgAtualizar,
  VgBarras,
  VgCalendario,
  VgComposicao,
  VgFunil,
  VgGrafico,
  VgLinha,
  VgMenu,
  VgResumo,
  VgRosca,
  VgTelaCheia,
} from "@/components/admin/AdminVisaoGeral";
import {
  canalDeOrigem,
  fetchFunil,
  fetchInicioDasSessoes,
  fetchOrigens,
  fetchSessoesPorDia,
  marcarRenovacoes,
  somarPor,
  taxaDeRecorrentes,
  type VendaMarcada,
} from "@/lib/adminVisaoGeral";
import { ArrowDownToLine } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchUserIdentities, type AdminUserIdentity } from "@/lib/adminWalletFetch";
import type { Database } from "@/integrations/supabase/types";

type SubscriptionRow = Pick<
  Database["public"]["Tables"]["subscriptions"]["Row"],
  | "id"
  | "user_id"
  | "plan"
  | "amount"
  | "status"
  | "payment_method"
  | "mp_payment_id"
  | "provider"
  | "validapay_charge_id"
  | "validapay_subscription_id"
  | "charge_attempts"
  | "last_charge_attempt_at"
  | "current_period_start"
  | "current_period_end"
  | "next_charge_at"
  | "created_at"
  | "updated_at"
>;

type RefundRow = {
  payment_id: string | null;
  refund_amount: number | string | null;
  processed_at: string | null;
  status: string | null;
};

type ValidaPayEventRow = Pick<
  Database["public"]["Tables"]["validapay_webhook_events"]["Row"],
  "id" | "event" | "charge_id" | "subscription_id" | "payment_id" | "status" | "amount" | "payload" | "created_at"
>;

type FinanceActivity = {
  id: string;
  user_id: string | null;
  payer_name: string | null;
  payer_email: string | null;
  amount: number;
  status: string;
  payment_method: string | null;
  plan: string | null;
  interval: "Mensal" | "Anual";
  created_at: string;
  source: "validapay" | "database";
};

type WalletData = {
  subscriptions: SubscriptionRow[];
  refunds: RefundRow[];
  validapayEvents: ValidaPayEventRow[];
  validapayAvailable: boolean;
};

type ValidaPayBalance = {
  available: number;
  blocked: number | null;
  receivable: number | null;
};

type FinanceData = {
  provider: "validapay";
  source: "providers" | "database";
  activity_source?: "validapay_webhooks" | "database";
  balance?: ValidaPayBalance | null;
  metrics: {
    approved_sales: number;
    gross_revenue: number;
    refunds: number;
    fees: number;
    costs: number;
    withdrawals: number;
    net_revenue: number;
  };
  series: {
    revenue: Array<{ key: string; value: number }>;
    costs: Array<{ key: string; value: number }>;
  };
  activities?: FinanceActivity[];
};

const EMPTY_DATA: WalletData = {
  subscriptions: [],
  refunds: [],
  validapayEvents: [],
  validapayAvailable: false,
};

type Period =
  | "today"
  | "yesterday"
  | "last7"
  | "last30"
  | "this_week"
  | "last_week"
  | "this_month"
  | "last_month"
  | "last3m"
  | "last365"
  | "year"
  /** Intervalo escolhido no calendário (de um dia até outro). */
  | "custom";

/** Agrupamento dos pontos do gráfico. */
type Grouping = "hour" | "day" | "week" | "month";

const PERIOD_STORAGE_KEY = "velo:admin-wallet-period";
const RANGE_STORAGE_KEY = "velo:admin-wallet-range";
const ACTIVITY_PAGE_SIZE = 10;
const PAID_STATUSES = new Set(["active", "paid", "approved", "trialing"]);
const CHURN_STATUSES = new Set([
  "cancelled",
  "canceled",
  "rejected",
  "failed",
  "past_due",
]);
const BILLING_ACTIVITY_STATUSES = new Set([
  "active",
  "paid",
  "approved",
  "trialing",
  "pending",
  "in_process",
  "authorized",
  "cancelled",
  "canceled",
  "rejected",
  "failed",
  "past_due",
  "suspended_payment_pending",
  "refunded",
]);
const REFUND_STATUSES = new Set(["approved", "processed", "completed", "refunded"]);
type ActivityStatusFilter = "all" | "approved" | "pending" | "issue";

const matchesActivityStatusFilter = (status: string, filter: ActivityStatusFilter) => {
  if (filter === "all") return true;
  const normalizedStatus = status.toLowerCase();
  if (filter === "approved") {
    return ["active", "paid", "approved", "trialing", "completed"].includes(normalizedStatus);
  }
  if (filter === "pending") {
    return ["pending", "in_process", "authorized", "suspended_payment_pending"].includes(normalizedStatus);
  }
  return ["refunded", "cancelled", "canceled", "rejected", "failed", "past_due"].includes(normalizedStatus);
};

const formatBRL = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);

const formatPercent = (value: number) =>
  new Intl.NumberFormat("pt-BR", {
    style: "percent",
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Number.isFinite(value) ? value : 0);

const formatDate = (value: string | null) => {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "America/Belem",
  })
    .format(new Date(value))
    .replace(" de ", " ")
    .replace(" de ", " ");
};

const formatTime = (value: string | null) => {
  if (!value) return "—";
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "America/Belem",
  }).format(new Date(value));
};

const formatChargeDay = (value: string | null) => {
  if (!value) return "—";
  const day = new Intl.DateTimeFormat("pt-BR", {
    day: "numeric",
    timeZone: "America/Belem",
  }).format(new Date(value));
  return `Dia ${day}`;
};

const getPlanLabel = (plan: string) => {
  const normalized = plan.trim().toLowerCase();
  if (!normalized) return "Não informado";
  if (normalized === "base") return "Velo Base";
  if (normalized === "pro" || normalized === "plus") return "Velo Pro";
  if (normalized === "business") return "Velo Business";
  return `Velo ${plan}`;
};

const getPaymentMethodLabel = (method: string | null) => {
  const normalized = String(method ?? "").trim().toLowerCase();
  // o provedor manda "credit_card" e "creditcard" — compara sem separadores
  const compact = normalized.replace(/[^a-z]/g, "");
  if (compact === "pix") return "Pix";
  if (["creditcard", "card", "credito", "cartaodecredito"].includes(compact)) return "Cartão de crédito";
  if (["debitcard", "debito", "cartaodedebito"].includes(compact)) return "Cartão de débito";
  if (normalized.includes("manual")) return "Pagamento manual";
  if (normalized === "trial") return "Período de teste";
  return method?.trim() || "Não informado";
};

const getBillingInterval = (subscription: SubscriptionRow) => {
  const method = String(subscription.payment_method ?? "").toLowerCase();
  if (method.includes("annual") || method.includes("anual")) return "Anual";

  if (subscription.current_period_start && subscription.current_period_end) {
    const start = new Date(subscription.current_period_start).getTime();
    const end = new Date(subscription.current_period_end).getTime();
    if (Number.isFinite(start) && Number.isFinite(end) && end - start >= 300 * 24 * 60 * 60 * 1000) {
      return "Anual";
    }
  }

  // Os planos anuais existentes têm valor muito superior às mensalidades (R$ 49,90/R$ 89,90).
  if (Number(subscription.amount ?? 0) >= 300) return "Anual";
  return "Mensal";
};

// Na contingência do banco cada linha representa a tentativa criada no checkout.
// `updated_at` muda depois em cancelamentos e reembolsos e não pode ser usado
// como a data original da transação.
const subscriptionEventAt = (subscription: SubscriptionRow) =>
  subscription.created_at ||
  subscription.current_period_start ||
  subscription.last_charge_attempt_at ||
  subscription.updated_at;

const hasPaymentReference = (subscription: SubscriptionRow) =>
  [
    subscription.validapay_charge_id,
    subscription.validapay_subscription_id,
    subscription.mp_payment_id,
  ].some((value) => String(value ?? "").trim().length > 0);

const isValidaPaySubscription = (subscription: SubscriptionRow) => {
  const provider = String(subscription.provider ?? "").trim().toLowerCase();
  const legacyPaymentId = String(subscription.mp_payment_id ?? "").trim();
  return provider === "validapay" ||
    !!subscription.validapay_charge_id ||
    !!subscription.validapay_subscription_id ||
    (!!legacyPaymentId && !/^\d+$/.test(legacyPaymentId));
};

const PERIOD_OPTIONS: Array<{ value: Exclude<Period, "custom">; label: string }> = [
  { value: "today", label: "Hoje" },
  { value: "yesterday", label: "Ontem" },
  { value: "last7", label: "Últimos 7 dias" },
  { value: "last30", label: "Últimos 30 dias" },
  { value: "this_week", label: "Esta semana" },
  { value: "last_week", label: "Semana passada" },
  { value: "this_month", label: "Este mês" },
  { value: "last_month", label: "Mês passado" },
  { value: "last3m", label: "Últimos 3 meses" },
  { value: "last365", label: "Últimos 365 dias" },
  { value: "year", label: "Este ano" },
];

/** Cartões da Visão geral que o botão Personalizar mostra ou esconde. */
const CARTOES = [
  { id: "vendas_brutas", label: "Vendas brutas" },
  { id: "recorrentes", label: "Taxa de clientes recorrentes" },
  { id: "aprovadas", label: "Vendas aprovadas" },
  { id: "cobrancas", label: "Cobranças geradas" },
  { id: "vendas_tempo", label: "Vendas ao longo do tempo" },
  { id: "composicao", label: "Composição das vendas" },
  { id: "canais", label: "Vendas por canal de origem" },
  { id: "ticket", label: "Ticket médio ao longo do tempo" },
  { id: "planos", label: "Vendas por plano" },
  { id: "sessoes", label: "Sessões ao longo do tempo" },
  { id: "conversao", label: "Taxa de conversão ao longo do tempo" },
  { id: "funil", label: "Detalhamento da conversão" },
  { id: "transacoes", label: "Transações recentes" },
] as const;
type Cartao = (typeof CARTOES)[number]["id"];
const CARTOES_STORAGE_KEY = "velo:admin-visao-escondidos";

const getStoredHiddenCards = (): Set<Cartao> => {
  try {
    const saved = JSON.parse(readStorage(CARTOES_STORAGE_KEY) ?? "[]") as unknown;
    return new Set(CARTOES.map((card) => card.id).filter((id) => Array.isArray(saved) && saved.includes(id)));
  } catch {
    return new Set();
  }
};

const MOBILE_GROUPING_OPTIONS: Array<{ value: Grouping | "auto"; label: string }> = [
  { value: "auto", label: "Automático" },
  { value: "hour", label: "Por hora" },
  { value: "day", label: "Diário" },
  { value: "week", label: "Semanal" },
  { value: "month", label: "Mensal" },
];

const MONTH_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Rótulo do tooltip do gráfico ("14h · 09/10", "12 out, 2026", "Semana de 06 out", "Out, 2026"). */
const formatBucketLabel = (key: string, grouping: Grouping) => {
  if (grouping === "hour") return `${key.slice(11, 13)}h · ${key.slice(8, 10)}/${key.slice(5, 7)}`;
  const month = MONTH_SHORT[Number(key.slice(5, 7)) - 1] ?? "";
  if (grouping === "month") return `${capitalize(month)}, ${key.slice(0, 4)}`;
  if (grouping === "week") return `Semana de ${key.slice(8, 10)} ${month}`;
  return `${key.slice(8, 10)} ${month}, ${key.slice(0, 4)}`;
};

/** Rótulo curto do eixo X ("14h", "12 out", "Out"). */
const formatAxisLabel = (key: string, grouping: Grouping) => {
  if (grouping === "hour") return `${key.slice(11, 13)}h`;
  const month = MONTH_SHORT[Number(key.slice(5, 7)) - 1] ?? "";
  if (grouping === "month") return capitalize(month);
  return `${key.slice(8, 10)} ${month}`;
};

/** Com o que cada período é comparado, para a frase "… a menos que ontem". */
const shortDayLabel = (key: string) =>
  `${key.slice(8, 10)} ${MONTH_SHORT[Number(key.slice(5, 7)) - 1] ?? ""}`;

/** Período escrito para frases ("hoje", "nos últimos 7 dias", "de 03 out a 09 out"). */
const getBelemDateKey = (value: string | Date) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Belem",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(typeof value === "string" ? new Date(value) : value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
};

const readStorage = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};

const writeStorage = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // armazenamento bloqueado: só não lembra a escolha
  }
};

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

const getStoredRange = (): PeriodRange | null => {
  try {
    const parsed = JSON.parse(readStorage(RANGE_STORAGE_KEY) ?? "null") as Partial<PeriodRange> | null;
    if (!parsed || !DATE_KEY.test(String(parsed.startKey)) || !DATE_KEY.test(String(parsed.endKey))) return null;
    if (String(parsed.startKey) > String(parsed.endKey)) return null;
    return { startKey: String(parsed.startKey), endKey: String(parsed.endKey) };
  } catch {
    return null;
  }
};

const getStoredPeriod = (): Period => {
  if (typeof window === "undefined") return "last30";
  const stored = readStorage(PERIOD_STORAGE_KEY);
  if (stored === "custom") return getStoredRange() ? "custom" : "last30";
  return PERIOD_OPTIONS.some((option) => option.value === stored) ? (stored as Period) : "last30";
};

/** Datas são ancoradas ao meio-dia UTC para o deslocamento de dias não escorregar. */
const keyToDate = (key: string) => new Date(`${key}T12:00:00Z`);
const dateToKey = (date: Date) => date.toISOString().slice(0, 10);
const shiftDays = (date: Date, days: number) => {
  const shifted = new Date(date);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted;
};
const daysBetween = (startKey: string, endKey: string) =>
  Math.round((keyToDate(endKey).getTime() - keyToDate(startKey).getTime()) / 86_400_000) + 1;

type PeriodRange = { startKey: string; endKey: string };

/** Intervalo fechado do período, em chaves YYYY-MM-DD no fuso de Belém. */
const getPeriodRange = (period: Period): PeriodRange => {
  const todayKey = getBelemDateKey(new Date());
  const today = keyToDate(todayKey);
  // 0 = domingo no getUTCDay; a semana da Velo começa na segunda
  const weekdayFromMonday = (today.getUTCDay() + 6) % 7;
  const startOfWeek = shiftDays(today, -weekdayFromMonday);
  const firstOfMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1, 12));
  const firstOfLastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1, 12));
  const lastOfLastMonth = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0, 12));

  switch (period) {
    case "today":
      return { startKey: todayKey, endKey: todayKey };
    case "yesterday": {
      const key = dateToKey(shiftDays(today, -1));
      return { startKey: key, endKey: key };
    }
    case "last7":
      return { startKey: dateToKey(shiftDays(today, -6)), endKey: todayKey };
    case "last30":
      return { startKey: dateToKey(shiftDays(today, -29)), endKey: todayKey };
    case "this_week":
      return { startKey: dateToKey(startOfWeek), endKey: todayKey };
    case "last_week":
      return { startKey: dateToKey(shiftDays(startOfWeek, -7)), endKey: dateToKey(shiftDays(startOfWeek, -1)) };
    case "this_month":
      return { startKey: dateToKey(firstOfMonth), endKey: todayKey };
    case "last_month":
      return { startKey: dateToKey(firstOfLastMonth), endKey: dateToKey(lastOfLastMonth) };
    case "last3m":
      return { startKey: dateToKey(shiftDays(today, -89)), endKey: todayKey };
    case "last365":
      return { startKey: dateToKey(shiftDays(today, -364)), endKey: todayKey };
    default:
      return { startKey: `${todayKey.slice(0, 4)}-01-01`, endKey: todayKey };
  }
};

/** Mesmo tamanho de janela, imediatamente antes do período escolhido. */
const getPreviousRange = (range: PeriodRange): PeriodRange => {
  const length = daysBetween(range.startKey, range.endKey);
  const end = shiftDays(keyToDate(range.startKey), -1);
  return { startKey: dateToKey(shiftDays(end, -(length - 1))), endKey: dateToKey(end) };
};

/** "YYYY-MM-DDTHH" no fuso de Belém, usado quando o recorte é de um dia só. */
const getBelemHourKey = (value: string | Date) => {
  const date = typeof value === "string" ? new Date(value) : value;
  const hour = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Belem",
    hour: "2-digit",
    hour12: false,
  }).format(date);
  return `${getBelemDateKey(date)}T${hour.padStart(2, "0")}`;
};

const isInRange = (value: string | null, range: PeriodRange) => {
  if (!value) return false;
  const key = getBelemDateKey(value);
  return key >= range.startKey && key <= range.endKey;
};


/** Agrupamento padrão: dia até um mês, semana até quatro meses, mês acima disso. */
const getAutoGrouping = (range: PeriodRange): Grouping => {
  const days = daysBetween(range.startKey, range.endKey);
  if (days <= 1) return "hour";
  if (days <= 31) return "day";
  if (days <= 120) return "week";
  return "month";
};

/** Chave do balde a que o instante pertence, normalizada para o início do balde. */
const getBucketKey = (value: string, grouping: Grouping) => {
  if (grouping === "hour") return getBelemHourKey(value);
  const dateKey = getBelemDateKey(value);
  if (grouping === "day") return dateKey;
  if (grouping === "month") return `${dateKey.slice(0, 7)}-01`;
  const date = keyToDate(dateKey);
  return dateToKey(shiftDays(date, -((date.getUTCDay() + 6) % 7)));
};

/** Balde de um dia já no formato "YYYY-MM-DD" (sem conversão de fuso). */
const bucketKeyFromDayKey = (dayKey: string, grouping: Exclude<Grouping, "hour">) => {
  if (grouping === "day") return dayKey;
  if (grouping === "month") return `${dayKey.slice(0, 7)}-01`;
  const date = keyToDate(dayKey);
  return dateToKey(shiftDays(date, -((date.getUTCDay() + 6) % 7)));
};

/** Lista ordenada de baldes que cobre o intervalo inteiro, inclusive os vazios. */
const buildBuckets = (range: PeriodRange, grouping: Grouping) => {
  if (grouping === "hour") {
    // um dia inteiro em horas; no dia corrente para na hora atual
    const todayKey = getBelemDateKey(new Date());
    const lastHour = range.endKey === todayKey ? Number(getBelemHourKey(new Date()).slice(-2)) : 23;
    const days = daysBetween(range.startKey, range.endKey);
    const dayKeys = Array.from({ length: Math.min(days, 3) }, (_, index) =>
      dateToKey(shiftDays(keyToDate(range.startKey), index)),
    );
    return dayKeys.flatMap((dayKey, dayIndex) => {
      const limit = dayIndex === dayKeys.length - 1 ? lastHour : 23;
      return Array.from({ length: limit + 1 }, (_, hour) => `${dayKey}T${String(hour).padStart(2, "0")}`);
    });
  }

  const buckets: string[] = [];
  // range.startKey já é um dia de Belém ("YYYY-MM-DD"); passar por getBucketKey
  // o leria como meia-noite UTC e voltaria um dia no fuso de Belém.
  let cursor = bucketKeyFromDayKey(range.startKey, grouping);
  const guard = 400;
  while (cursor <= range.endKey && buckets.length < guard) {
    buckets.push(cursor);
    const date = keyToDate(cursor);
    if (grouping === "day") cursor = dateToKey(shiftDays(date, 1));
    else if (grouping === "week") cursor = dateToKey(shiftDays(date, 7));
    else cursor = dateToKey(new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1, 12)));
  }
  return buckets;
};

const fetchAllSubscriptions = () =>
  fetchAllPages<SubscriptionRow>((from, to) =>
    supabase
      .from("subscriptions")
      .select("id,user_id,plan,amount,status,payment_method,mp_payment_id,provider,validapay_charge_id,validapay_subscription_id,charge_attempts,last_charge_attempt_at,current_period_start,current_period_end,next_charge_at,created_at,updated_at")
      .order("updated_at", { ascending: false })
      .order("id")
      .range(from, to),
  );

const fetchAllValidaPayEvents = async () => {
  try {
    const rows = await fetchAllPages<ValidaPayEventRow>((from, to) =>
      supabase
        .from("validapay_webhook_events")
        .select("id,event,charge_id,subscription_id,payment_id,status,amount,payload,created_at")
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to),
    );
    return { rows, available: true };
  } catch (error) {
    // Só "tabela inexistente" significa que a ValidaPay não está ligada; queda de
    // rede ou de sessão precisa aparecer como erro, não como carteira vazia.
    const code = String((error as { code?: unknown } | null)?.code ?? "");
    if (code === "42P01" || code === "PGRST205") return { rows: [] as ValidaPayEventRow[], available: false };
    throw error;
  }
};

const withTimeout = async <T,>(promise: Promise<T>, ms: number, fallback: T): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } catch {
    return fallback;
  } finally {
    if (timer) clearTimeout(timer);
  }
};

/** Como withTimeout, mas sem fingir sucesso: estourou o prazo, vira erro (e a consulta tenta de novo). */
const withDeadline = async <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Tempo esgotado ao carregar ${label}`)), ms);
  });
  try {
    return await Promise.race([promise, deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

const fetchWalletData = async (): Promise<WalletData> => {
  // Nomes e e-mails vêm à parte (fetchUserIdentities), só para quem aparece na tela.
  // Assinaturas e eventos da ValidaPay são o painel inteiro: se falharem, é erro
  // (antes viravam lista vazia em silêncio e o painel mostrava R$ 0,00).
  const [subscriptions, refunds, validapay] = await Promise.all([
    withDeadline(fetchAllSubscriptions(), 30_000, "assinaturas"),
    withTimeout(
      supabase
        .from("refund_requests")
        .select("payment_id,refund_amount,processed_at,status")
        .limit(1000)
        .then((result) => result),
      20_000,
      { data: [] as RefundRow[], error: null } as { data: RefundRow[] | null; error: unknown },
    ),
    withDeadline(fetchAllValidaPayEvents(), 30_000, "pagamentos"),
  ]);

  return {
    subscriptions,
    refunds: Array.isArray(refunds.data) ? refunds.data : [],
    validapayEvents: validapay.rows,
    validapayAvailable: validapay.available,
  };
};


/** A Edge Function só entende day/month/year — os recortes novos caem no mais próximo. */
const toApiPeriod = (period: Period): "day" | "month" | "year" => {
  if (period === "today" || period === "yesterday") return "day";
  if (period === "year" || period === "last3m" || period === "last365") return "year";
  return "month";
};

/** Só confiamos nas métricas do provedor quando o recorte é exatamente o que ele calcula. */
const providerMatchesPeriod = (period: Period) =>
  period === "today" || period === "this_month" || period === "year";

const fetchFinanceData = async (period: Period): Promise<FinanceData> => {
  const { data, error } = await supabase.functions.invoke("admin-wallet-finance", {
    body: { period: toApiPeriod(period) },
  });
  if (error) throw error;
  if (!data?.metrics || !data?.series) throw new Error("Resposta financeira incompleta");
  if (data.provider !== "validapay") {
    throw new Error("A consolidação financeira ainda não está isolada na ValidaPay");
  }
  return data as FinanceData;
};

const deduplicateSubscriptions = (subscriptions: SubscriptionRow[]) => {
  const byPayment = new Map<string, SubscriptionRow>();
  const statusPriority = (status: string) => {
    const normalized = status.toLowerCase();
    if (PAID_STATUSES.has(normalized)) return 3;
    if (["pending", "in_process", "authorized"].includes(normalized)) return 2;
    return 1;
  };

  subscriptions.forEach((subscription) => {
    const paymentId = String(
      subscription.validapay_charge_id ??
      subscription.validapay_subscription_id ??
      subscription.mp_payment_id ??
      "",
    ).trim();
    const key = paymentId || `subscription:${subscription.id}`;
    const current = byPayment.get(key);
    if (!current) {
      byPayment.set(key, subscription);
      return;
    }
    const currentPriority = statusPriority(current.status);
    const nextPriority = statusPriority(subscription.status);
    const currentTime = new Date(subscriptionEventAt(current)).getTime();
    const nextTime = new Date(subscriptionEventAt(subscription)).getTime();
    if (nextPriority > currentPriority || (nextPriority === currentPriority && nextTime > currentTime)) {
      byPayment.set(key, subscription);
    }
  });

  return [...byPayment.values()];
};

const getSubscriptionStatus = (status: string) => {
  const normalized = status.toLowerCase();
  if (["paid", "approved", "completed"].includes(normalized)) {
    return { label: "Paga", tone: "success" as const };
  }
  if (["active", "trialing"].includes(normalized)) {
    return { label: "Ativa", tone: "success" as const };
  }
  if (["rejected", "failed", "past_due"].includes(normalized)) {
    return { label: "Falhou", tone: "danger" as const };
  }
  if (["pending", "in_process", "authorized", "suspended_payment_pending"].includes(normalized)) {
    return { label: "Pendente", tone: "warning" as const };
  }
  if (["cancelled", "canceled"].includes(normalized)) return { label: "Cancelada", tone: "neutral" as const };
  if (normalized === "refunded") return { label: "Reembolsada", tone: "neutral" as const };
  return { label: "Não reconhecido", tone: "neutral" as const };
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

// Alguns webhooks da ValidaPay incluem o saldo do livro-caixa após a transação.
// Ele é uma fonte real e pode sustentar a tela enquanto o endpoint de saldo não
// responde. Não inferimos saldo a partir de faturamento, reembolsos ou projeções.
const normalizeValidaPayStatus = (status: string | null, event: string) => {
  const value = `${status ?? ""} ${event}`.toLowerCase();
  if (["refund", "refunded", "reembols"].some((word) => value.includes(word))) return "refunded";
  if (["cancel", "canceled", "cancelled", "expired"].some((word) => value.includes(word))) return "cancelled";
  if (["reject", "rejected", "fail", "failed", "denied"].some((word) => value.includes(word))) return "failed";
  if (["paid", "approved", "confirmed", "succeeded", "success"].some((word) => value.includes(word))) return "approved";
  return "pending";
};

const getValidaPayEventKey = (row: ValidaPayEventRow) =>
  row.charge_id || row.payment_id || row.subscription_id || row.id;

const AdminPainelPage = () => {
  // atualização automática pausa quando o painel está numa aba escondida
  const polling5min = useAdminPolling(5 * 60_000);
  const [period, setPeriod] = useState<Period>(getStoredPeriod);
  const [customRange, setCustomRange] = useState<PeriodRange | null>(getStoredRange);
  const [groupingChoice, setGroupingChoice] = useState<Grouping | "auto">(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches ? "week" : "auto",
  );
  const periodRange = useMemo(
    () => (period === "custom" && customRange ? customRange : getPeriodRange(period === "custom" ? "last30" : period)),
    [period, customRange],
  );
  // Período próprio da tabela de transações; null = acompanha o período do topo.
  const [txPeriod, setTxPeriod] = useState<Period | null>(null);
  const [txCustomRange, setTxCustomRange] = useState<PeriodRange | null>(null);
  const tableRange = useMemo(
    () =>
      txPeriod === null
        ? periodRange
        : txPeriod === "custom" && txCustomRange
          ? txCustomRange
          : getPeriodRange(txPeriod === "custom" ? "last30" : txPeriod),
    [txPeriod, txCustomRange, periodRange],
  );
  const todayKey = getBelemDateKey(new Date());
  const [hiddenCards, setHiddenCards] = useState<Set<Cartao>>(getStoredHiddenCards);
  const [comparing, setComparing] = useState(true);
  const overviewRef = useRef<HTMLDivElement>(null);
  const saveHiddenCards = (next: Set<Cartao>) => {
    setHiddenCards(next);
    writeStorage(CARTOES_STORAGE_KEY, JSON.stringify([...next]));
  };
  const toggleCard = (id: Cartao) => {
    const next = new Set(hiddenCards);
    if (!next.delete(id)) next.add(id);
    saveHiddenCards(next);
  };
  const shows = (id: Cartao) => !hiddenCards.has(id);
  const grouping: Grouping = groupingChoice === "auto" ? getAutoGrouping(periodRange) : groupingChoice;
  const [activityPage, setActivityPage] = useState(1);
  const [activitySearch, setActivitySearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<ActivityStatusFilter>("all");
  const activitySectionRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const { data = EMPTY_DATA, isLoading, isError, isFetching, refetch: refetchWallet } = useQuery({
    queryKey: ["admin-wallet-v8-validapay-only"],
    queryFn: fetchWalletData,
    // Recarregar tudo a cada 30s sobrecarregava o banco; o foco na aba também atualiza.
    refetchInterval: polling5min,
    retry: 2,
    retryDelay: (attempt) => Math.min(1500 * 2 ** attempt, 6000),
  });
  const {
    data: providerFinance,
    isError: isFinanceError,
    isLoading: isFinanceLoading,
    isFetching: isFinanceFetching,
  } = useQuery({
    queryKey: ["admin-wallet-finance-v2-validapay-only", period],
    queryFn: () => fetchFinanceData(period),
    // intervalo livre é calculado só com os dados locais
    enabled: period !== "custom",
    refetchInterval: polling5min,
    retry: 1,
  });

  useEffect(() => {
    writeStorage(PERIOD_STORAGE_KEY, period);
    if (period === "custom" && customRange) writeStorage(RANGE_STORAGE_KEY, JSON.stringify(customRange));
  }, [period, customRange]);

  const uniqueSubscriptions = useMemo(
    () => deduplicateSubscriptions(data.subscriptions),
    [data.subscriptions],
  );

  const visibleSubscriptions = useMemo(
    () => {
      const subscriptions = uniqueSubscriptions.filter(
        (subscription) =>
          !data.validapayAvailable &&
          hasPaymentReference(subscription) &&
          isValidaPaySubscription(subscription) &&
          BILLING_ACTIVITY_STATUSES.has(String(subscription.status ?? "").toLowerCase()) &&
          isInRange(subscriptionEventAt(subscription), tableRange),
      );
      return [...subscriptions].sort(
        (left, right) =>
          new Date(subscriptionEventAt(right)).getTime() - new Date(subscriptionEventAt(left)).getTime(),
      );
    },
    [data.validapayAvailable, uniqueSubscriptions, tableRange],
  );

  const allValidapayActivities = useMemo<FinanceActivity[]>(() => {
    const latestByCharge = new Map<string, ValidaPayEventRow>();
    const subscriptionByCharge = new Map<string, SubscriptionRow>();
    const subscriptionByProviderId = new Map<string, SubscriptionRow>();
    uniqueSubscriptions.forEach((subscription) => {
      if (subscription.validapay_charge_id) subscriptionByCharge.set(subscription.validapay_charge_id, subscription);
      if (subscription.validapay_subscription_id) {
        subscriptionByProviderId.set(subscription.validapay_subscription_id, subscription);
      }
    });
    data.validapayEvents.forEach((row) => {
      const payload = asRecord(row.payload);
      const metadata = asRecord(payload.metadata);
      if (String(metadata.kind ?? "") === "store_order" || metadata.store_order_id) return;
      // A venda e o reembolso da mesma cobrança são fatos separados, cada um no
      // seu dia: se só o último evento contasse, um estorno feito hoje apagaria
      // a venda de ontem e mudaria o faturamento de um dia que já passou.
      const isRefundEvent = normalizeValidaPayStatus(row.status, row.event) === "refunded";
      const key = `${getValidaPayEventKey(row)}${isRefundEvent ? ":refund" : ""}`;
      const current = latestByCharge.get(key);
      if (!current || new Date(row.created_at).getTime() > new Date(current.created_at).getTime()) {
        latestByCharge.set(key, row);
      }
    });

    const candidates = [...latestByCharge.values()].flatMap((row) => {
      const payload = asRecord(row.payload);
      const metadata = asRecord(payload.metadata);
      const customer = asRecord(payload.customer);
      const payer = asRecord(payload.payer);
      const currentCycle = asRecord(payload.currentCycle);
      const firstItem = asRecord(Array.isArray(payload.items) ? payload.items[0] : undefined);
      const itemPrice = asRecord(firstItem.price);
      const eventAt = String(
        payload.paidAt ?? currentCycle.paidAt ?? payload.createdAt ?? currentCycle.chargeDate ?? row.created_at,
      );
      const matchedSubscription =
        (row.charge_id ? subscriptionByCharge.get(row.charge_id) : undefined) ??
        (row.subscription_id ? subscriptionByProviderId.get(row.subscription_id) : undefined);
      // O webhook da ValidaPay traz o valor em lugares diferentes conforme o
      // evento (currentCycle em assinaturas, items em cobranças avulsas).
      const amount =
        [
          row.amount,
          payload.amount,
          currentCycle.amount,
          firstItem.amount,
          itemPrice.amount,
          matchedSubscription?.amount,
        ]
          .map((value) => Number(value ?? 0))
          .find((value) => Number.isFinite(value) && value > 0) ?? 0;
      const plan =
        String(matchedSubscription?.plan ?? metadata.plan ?? payload.plan ?? firstItem.name ?? "").trim() || null;
      const status = normalizeValidaPayStatus(row.status, row.event);
      const recurrence = String(
        payload.interval ?? itemPrice.recurrenceType ?? metadata.cycle ?? "",
      ).toUpperCase();
      return [{
        activity: {
          id: `${getValidaPayEventKey(row)}${status === "refunded" ? ":refund" : ""}`,
          user_id: matchedSubscription?.user_id ?? (String(metadata.user_id ?? metadata.userId ?? "").trim() || null),
          payer_name: String(customer.name ?? payer.name ?? "").trim() || null,
          payer_email: String(customer.email ?? payload.email ?? "").trim() || null,
          amount,
          status,
          payment_method:
            String(
              payload.paymentMethod ??
                currentCycle.paymentMethod ??
                matchedSubscription?.payment_method ??
                "",
            ).trim() || null,
          plan,
          interval:
            recurrence.includes("YEAR") || recurrence.includes("ANNUAL") || amount >= 300 ? "Anual" : "Mensal",
          created_at: eventAt,
          source: "validapay",
        } satisfies FinanceActivity,
        subscriptionId: row.subscription_id,
      }];
    });

    const resolvedSubscriptions = new Set(
      candidates
        .filter((candidate) => candidate.subscriptionId && candidate.activity.status !== "pending")
        .map((candidate) => candidate.subscriptionId as string),
    );

    return candidates
      .filter((candidate) => !(candidate.activity.status === "pending" && candidate.subscriptionId && resolvedSubscriptions.has(candidate.subscriptionId)))
      .map((candidate) => candidate.activity)
      .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime());
  }, [data.validapayEvents, uniqueSubscriptions]);

  /** Recorte do período usado pelas métricas e pela tabela. */
  const validapayActivities = useMemo(
    () => allValidapayActivities.filter((activity) => isInRange(activity.created_at, periodRange)),
    [allValidapayActivities, periodRange],
  );

  const paidSubscriptionsInPeriod = useMemo(
    () =>
      uniqueSubscriptions.filter(
        (subscription) =>
          !data.validapayAvailable &&
          hasPaymentReference(subscription) &&
          isValidaPaySubscription(subscription) &&
          PAID_STATUSES.has(subscription.status.toLowerCase()) &&
          isInRange(subscriptionEventAt(subscription), periodRange),
      ),
    [data.validapayAvailable, uniqueSubscriptions, periodRange],
  );
  const approvedValidaPayActivities = useMemo(
    () => validapayActivities.filter((activity) => activity.status === "approved"),
    [validapayActivities],
  );
  const localGrossRevenue = useMemo(
    () =>
      paidSubscriptionsInPeriod.reduce((sum, subscription) => sum + Number(subscription.amount ?? 0), 0) +
      approvedValidaPayActivities.reduce((sum, activity) => sum + activity.amount, 0),
    [approvedValidaPayActivities, paidSubscriptionsInPeriod],
  );
  const localRefunds = useMemo(
    () => {
      const validapayReferences = new Set<string>();
      uniqueSubscriptions.forEach((subscription) => {
        if (!isValidaPaySubscription(subscription)) return;
        [subscription.validapay_charge_id, subscription.validapay_subscription_id, subscription.mp_payment_id]
          .filter((value): value is string => !!value)
          .forEach((value) => validapayReferences.add(value));
      });
      const databaseRefunds = data.refunds
        .filter(
          (item) =>
            !data.validapayAvailable &&
            REFUND_STATUSES.has(String(item.status ?? "").toLowerCase()) &&
            !!item.payment_id &&
            validapayReferences.has(item.payment_id) &&
            isInRange(item.processed_at, periodRange),
        )
        .reduce((sum, item) => sum + Number(item.refund_amount ?? 0), 0);
      const validapayRefunds = validapayActivities
        .filter((activity) => activity.status === "refunded")
        .reduce((sum, activity) => sum + activity.amount, 0);
      return databaseRefunds + validapayRefunds;
    },
    [data.refunds, data.validapayAvailable, periodRange, uniqueSubscriptions, validapayActivities],
  );

  const localFinance = useMemo<FinanceData>(() => ({
    provider: "validapay",
    source: data.validapayAvailable ? "providers" : "database",
    activity_source: data.validapayAvailable ? "validapay_webhooks" : "database",
    metrics: {
      approved_sales: paidSubscriptionsInPeriod.length + approvedValidaPayActivities.length,
      gross_revenue: localGrossRevenue,
      refunds: localRefunds,
      fees: 0,
      costs: localRefunds,
      withdrawals: 0,
      net_revenue: localGrossRevenue - localRefunds,
    },
    series: { revenue: [], costs: [] },
  }), [approvedValidaPayActivities.length, data.validapayAvailable, localGrossRevenue, localRefunds, paidSubscriptionsInPeriod.length]);
  // A ValidaPay às vezes responde sem métricas (sem conexão / período ainda não
  // consolidado). Nesse caso os cards ficavam zerados mesmo com transações na
  // lista — por isso caímos para o cálculo local quando o provedor vem vazio.
  const providerHasMetrics =
    !!providerFinance &&
    (Number(providerFinance.metrics?.gross_revenue ?? 0) > 0 ||
      Number(providerFinance.metrics?.approved_sales ?? 0) > 0 ||
      Number(providerFinance.metrics?.refunds ?? 0) > 0 ||
      Number(providerFinance.metrics?.withdrawals ?? 0) > 0);
  const localHasMetrics =
    localFinance.metrics.gross_revenue > 0 ||
    localFinance.metrics.approved_sales > 0 ||
    localFinance.metrics.refunds > 0;
  const finance =
    providerMatchesPeriod(period) && (providerHasMetrics || !localHasMetrics)
      ? (providerFinance ?? localFinance)
      : localFinance;
  const hasLocalFinanceRecords = data.validapayEvents.length > 0 || data.subscriptions.length > 0;
  const financialDataLoading = isLoading || (isFinanceLoading && !hasLocalFinanceRecords);
  const financialDataUnavailable = isError && isFinanceError && !hasLocalFinanceRecords;
  const hideFinancialValues = financialDataLoading || financialDataUnavailable;
  const panelRefreshing = (isFetching || isFinanceFetching) && !financialDataLoading;
  const databaseActivities = useMemo<FinanceActivity[]>(
    () => visibleSubscriptions.map((subscription) => {
      const eventAt = subscriptionEventAt(subscription);
      return {
        id: String(subscription.mp_payment_id || subscription.id),
        user_id: subscription.user_id,
        payer_name: null,
        payer_email: null,
        amount: Number(subscription.amount ?? 0),
        status: subscription.status,
        payment_method: subscription.payment_method,
        plan: subscription.plan,
        interval: getBillingInterval(subscription),
        created_at: eventAt,
        source: "database",
      };
    }),
    [visibleSubscriptions],
  );
  /** Recorte da tabela de transações (pode ter período próprio). */
  const tableValidapayActivities = useMemo(
    () => allValidapayActivities.filter((activity) => isInRange(activity.created_at, tableRange)),
    [allValidapayActivities, tableRange],
  );
  const paymentActivities = useMemo(
    () => [...tableValidapayActivities, ...databaseActivities].sort(
      (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
    ),
    [databaseActivities, tableValidapayActivities],
  );
  /** Faturamento bruto aprovado nos dias escolhidos na tabela. */
  const tableRevenue = useMemo(
    () =>
      data.validapayAvailable
        ? paymentActivities
            .filter((activity) => activity.status === "approved")
            .reduce((sum, activity) => sum + activity.amount, 0)
        : visibleSubscriptions
            .filter((subscription) => PAID_STATUSES.has(subscription.status.toLowerCase()))
            .reduce((sum, subscription) => sum + Number(subscription.amount ?? 0), 0),
    [data.validapayAvailable, paymentActivities, visibleSubscriptions],
  );

  // Nomes só de quem aparece na tela; os números não esperam por eles para aparecer.
  const identityUserIds = useMemo(
    () =>
      [
        ...new Set(
          [...paymentActivities.map((activity) => activity.user_id), ...visibleSubscriptions.map((subscription) => subscription.user_id)]
            .filter((id): id is string => !!id),
        ),
      ].sort(),
    [paymentActivities, visibleSubscriptions],
  );
  const { data: identities } = useQuery({
    queryKey: ["admin-wallet-identities", identityUserIds],
    queryFn: () => fetchUserIdentities(identityUserIds),
    enabled: identityUserIds.length > 0,
    staleTime: 10 * 60_000,
    placeholderData: (previous) => previous,
  });
  const identitiesByUser = useMemo(
    () => new Map<string, AdminUserIdentity>((identities ?? []).map((identity) => [identity.user_id, identity])),
    [identities],
  );
  const normalizedActivitySearch = activitySearch.trim().toLocaleLowerCase("pt-BR");
  const filteredPaymentActivities = useMemo(
    () => paymentActivities.filter((activity) => {
      if (!matchesActivityStatusFilter(activity.status, statusFilter)) return false;
      if (!normalizedActivitySearch) return true;
      const identity = activity.user_id ? identitiesByUser.get(activity.user_id) : undefined;
      return [identity?.name, identity?.email, activity.payer_name, activity.payer_email, activity.plan, activity.payment_method]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(normalizedActivitySearch);
    }),
    [identitiesByUser, normalizedActivitySearch, paymentActivities, statusFilter],
  );
  const filteredSubscriptions = useMemo(
    () => visibleSubscriptions.filter((subscription) => {
      if (!matchesActivityStatusFilter(subscription.status, statusFilter)) return false;
      if (!normalizedActivitySearch) return true;
      const identity = identitiesByUser.get(subscription.user_id);
      return [identity?.name, identity?.email, subscription.plan, subscription.payment_method]
        .filter(Boolean)
        .join(" ")
        .toLocaleLowerCase("pt-BR")
        .includes(normalizedActivitySearch);
    }),
    [identitiesByUser, normalizedActivitySearch, statusFilter, visibleSubscriptions],
  );
  const usePaymentActivities = data.validapayAvailable;
  const activityCount = usePaymentActivities ? filteredPaymentActivities.length : filteredSubscriptions.length;
  const activityTotalPages = Math.max(1, Math.ceil(activityCount / ACTIVITY_PAGE_SIZE));
  const activityPageStart = (activityPage - 1) * ACTIVITY_PAGE_SIZE;
  const paginatedPaymentActivities = filteredPaymentActivities.slice(
    activityPageStart,
    activityPageStart + ACTIVITY_PAGE_SIZE,
  );
  const paginatedSubscriptions = filteredSubscriptions.slice(
    activityPageStart,
    activityPageStart + ACTIVITY_PAGE_SIZE,
  );

  useEffect(() => {
    setActivityPage(1);
  }, [activitySearch, tableRange, statusFilter]);

  useEffect(() => {
    setActivityPage((current) => Math.min(current, activityTotalPages));
  }, [activityTotalPages]);

  const changeActivityPage = (nextPage: number) => {
    const safePage = Math.min(Math.max(nextPage, 1), activityTotalPages);
    setActivityPage(safePage);
    window.requestAnimationFrame(() => {
      activitySectionRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    });
  };

  const churnedSubscriptionsInPeriod = useMemo(
    () =>
      uniqueSubscriptions.filter(
        (subscription) =>
          isValidaPaySubscription(subscription) &&
          hasPaymentReference(subscription) &&
          CHURN_STATUSES.has(String(subscription.status ?? "").toLowerCase()) &&
          isInRange(subscriptionEventAt(subscription), periodRange),
      ),
    [uniqueSubscriptions, periodRange],
  );
  const churnBase = paidSubscriptionsInPeriod.length + churnedSubscriptionsInPeriod.length;
  const transactionalChurnCount = paymentActivities.filter(
    (activity) => ["refunded", "cancelled", "canceled"].includes(activity.status.toLowerCase()),
  ).length;
  const transactionalPaidCount = paymentActivities.filter(
    (activity) => ["active", "paid", "approved", "completed"].includes(activity.status.toLowerCase()),
  ).length;
  const transactionalChurnBase = transactionalPaidCount + paymentActivities.filter(
    (activity) => ["cancelled", "canceled"].includes(activity.status.toLowerCase()),
  ).length;
  const churnRate = usePaymentActivities
    ? (transactionalChurnBase > 0 ? transactionalChurnCount / transactionalChurnBase : 0)
    : (churnBase > 0 ? churnedSubscriptionsInPeriod.length / churnBase : 0);

  // ---- séries do gráfico: baldes reais dentro do intervalo escolhido ----
  const previousRange = useMemo(() => getPreviousRange(periodRange), [periodRange]);
  const buckets = useMemo(() => buildBuckets(periodRange, grouping), [periodRange, grouping]);

  const allApprovedActivities = useMemo(
    () => allValidapayActivities.filter((activity) => activity.status === "approved"),
    [allValidapayActivities],
  );
  const allRefundedActivities = useMemo(
    () => allValidapayActivities.filter((activity) => activity.status === "refunded"),
    [allValidapayActivities],
  );
  const allPaidSubscriptions = useMemo(
    () =>
      data.validapayAvailable
        ? []
        : uniqueSubscriptions.filter(
            (subscription) =>
              hasPaymentReference(subscription) &&
              isValidaPaySubscription(subscription) &&
              PAID_STATUSES.has(subscription.status.toLowerCase()),
          ),
    [data.validapayAvailable, uniqueSubscriptions],
  );

  type SeriesEvent = { at: string | null; amount: number };
  const revenueEvents = useMemo<SeriesEvent[]>(
    () => [
      ...allApprovedActivities.map((activity) => ({ at: activity.created_at, amount: activity.amount })),
      ...allPaidSubscriptions.map((subscription) => ({
        at: subscriptionEventAt(subscription),
        amount: Number(subscription.amount ?? 0),
      })),
    ],
    [allApprovedActivities, allPaidSubscriptions],
  );
  const refundEvents = useMemo<SeriesEvent[]>(
    () => allRefundedActivities.map((activity) => ({ at: activity.created_at, amount: activity.amount })),
    [allRefundedActivities],
  );

  /** Soma (ou conta) os eventos de cada balde do intervalo. */
  const seriesFor = useCallback(
    (events: SeriesEvent[], range: PeriodRange, keys: string[]) => {
      const totals = new Map<string, number>();
      events.forEach((event) => {
        if (!isInRange(event.at, range)) return;
        const bucket = getBucketKey(event.at as string, grouping);
        totals.set(bucket, (totals.get(bucket) ?? 0) + event.amount);
      });
      return keys.map((key) => totals.get(key) ?? 0);
    },
    [grouping],
  );

  const revenueSparklineValues = useMemo(
    () => seriesFor(revenueEvents, periodRange, buckets),
    [revenueEvents, periodRange, buckets, seriesFor],
  );
  const revenueSparklineLabels = buckets;
  const costSparklineValues = useMemo(
    () => seriesFor(refundEvents, periodRange, buckets),
    [refundEvents, periodRange, buckets, seriesFor],
  );
  const netSparklineValues = useMemo(
    () => revenueSparklineValues.map((value, index) => Math.max(value - (costSparklineValues[index] ?? 0), 0)),
    [revenueSparklineValues, costSparklineValues],
  );

  /**
   * Série tracejada do período anterior, alinhada balde a balde com a atual.
   *
   * Compara resultado líquido com resultado líquido: o gráfico mostra entradas
   * menos saídas, então a linha de referência precisa descontar os reembolsos
   * daquela janela também.
   */
  const previousNetSeries = useMemo(() => {
    const previousBuckets = buildBuckets(previousRange, grouping);
    const receita = seriesFor(revenueEvents, previousRange, previousBuckets);
    const saidas = seriesFor(refundEvents, previousRange, previousBuckets);
    const liquido = receita.map((value, index) => Math.max(value - (saidas[index] ?? 0), 0));
    if (liquido.length === buckets.length) return liquido;
    return buckets.map((_, index) => liquido[liquido.length - buckets.length + index] ?? 0);
  }, [previousRange, grouping, revenueEvents, refundEvents, buckets, seriesFor]);

  // ---- cartões da Visão geral ----
  // Tudo aqui sai das mesmas vendas e reembolsos (webhooks da ValidaPay), nas
  // duas janelas, para o número grande sempre bater com o gráfico.
  /** Todas as vendas aprovadas, com o dia de Belém já calculado e a marca de renovação. */
  const sales = useMemo(
    () =>
      marcarRenovacoes([
        ...allApprovedActivities.map((activity) => ({
          at: activity.created_at,
          amount: activity.amount,
          userId: activity.user_id,
          cliente: activity.user_id || activity.payer_email?.toLowerCase() || null,
          plano: getPlanLabel(activity.plan ?? ""),
          anual: activity.interval === "Anual",
        })),
        ...allPaidSubscriptions.map((subscription) => ({
          at: subscriptionEventAt(subscription),
          amount: Number(subscription.amount ?? 0),
          userId: subscription.user_id,
          cliente: subscription.user_id,
          plano: getPlanLabel(subscription.plan),
          anual: getBillingInterval(subscription) === "Anual",
        })),
      ]).map((sale) => ({ ...sale, day: getBelemDateKey(sale.at) })),
    [allApprovedActivities, allPaidSubscriptions],
  );
  const refunds = useMemo(
    () => refundEvents.map((event) => ({ at: String(event.at), amount: event.amount, day: getBelemDateKey(String(event.at)) })),
    [refundEvents],
  );
  /** Cobranças geradas, pagas ou não. */
  const charges = useMemo(
    () =>
      (data.validapayAvailable
        ? allValidapayActivities
            .filter((activity) => activity.status !== "refunded")
            .map((activity) => ({ at: activity.created_at, status: activity.status }))
        : uniqueSubscriptions
            .filter((subscription) => hasPaymentReference(subscription) && isValidaPaySubscription(subscription))
            .map((subscription) => ({ at: subscriptionEventAt(subscription), status: subscription.status.toLowerCase() }))
      ).map((charge) => ({ ...charge, day: getBelemDateKey(charge.at) })),
    [allValidapayActivities, data.validapayAvailable, uniqueSubscriptions],
  );

  const singleDay = periodRange.startKey === periodRange.endKey;
  const previousBuckets = useMemo(() => {
    const keys = buildBuckets(previousRange, grouping);
    // por hora o dia anterior aparece inteiro; nos demais, os dois terminam juntos
    return grouping === "hour" ? keys : keys.slice(-buckets.length);
  }, [previousRange, grouping, buckets.length]);

  /** Números e séries de uma janela (a atual ou a anterior). */
  const summarizeWindow = useCallback(
    (range: PeriodRange, keys: string[]) => {
      const inside = <T extends { day: string }>(items: T[]) =>
        items.filter((item) => item.day >= range.startKey && item.day <= range.endKey);
      const bucketOf = (item: { at: string; day: string }) =>
        grouping === "hour" ? getBelemHourKey(item.at) : bucketKeyFromDayKey(item.day, grouping);
      const split = <T extends { at: string; day: string }>(items: T[]) => {
        const groups = new Map<string, T[]>(keys.map((key) => [key, []]));
        items.forEach((item) => groups.get(bucketOf(item))?.push(item));
        return keys.map((key) => groups.get(key) ?? []);
      };
      const total = (items: Array<{ amount: number }>) => items.reduce((sum, item) => sum + item.amount, 0);

      const windowSales = inside(sales);
      const windowRefunds = inside(refunds);
      const windowCharges = inside(charges);
      const salesByBucket = split(windowSales);
      const refundsByBucket = split(windowRefunds);
      const gross = total(windowSales);
      const refunded = total(windowRefunds);
      const cancelled = windowCharges.filter((charge) => ["cancelled", "canceled"].includes(charge.status)).length;
      const churnBaseCount = windowSales.length + cancelled;
      return {
        sales: windowSales,
        gross,
        refunded,
        net: gross - refunded,
        count: windowSales.length,
        charges: windowCharges.length,
        average: windowSales.length > 0 ? gross / windowSales.length : 0,
        returning: taxaDeRecorrentes(windowSales),
        firstPurchases: total(windowSales.filter((sale) => sale.nova)),
        renewals: total(windowSales.filter((sale) => !sale.nova)),
        monthly: total(windowSales.filter((sale) => !sale.anual)),
        yearly: total(windowSales.filter((sale) => sale.anual)),
        newBuyers: windowSales.filter((sale) => sale.nova).length,
        churn: churnBaseCount > 0 ? Math.min((windowRefunds.length + cancelled) / churnBaseCount, 1) : 0,
        series: {
          gross: salesByBucket.map(total),
          net: salesByBucket.map((items, index) => total(items) - total(refundsByBucket[index])),
          count: salesByBucket.map((items) => items.length),
          charges: split(windowCharges).map((items) => items.length),
          average: salesByBucket.map((items) => (items.length > 0 ? total(items) / items.length : 0)),
          returning: salesByBucket.map((items) => taxaDeRecorrentes(items)),
          newBuyers: salesByBucket.map((items) => items.filter((sale) => sale.nova).length),
        },
      };
    },
    [charges, grouping, refunds, sales],
  );
  const now = useMemo(() => summarizeWindow(periodRange, buckets), [summarizeWindow, periodRange, buckets]);
  const before = useMemo(() => summarizeWindow(previousRange, previousBuckets), [summarizeWindow, previousRange, previousBuckets]);
  const overviewLoading = isLoading;
  const overviewUnavailable = isError && !hasLocalFinanceRecords;
  const overviewWarning = overviewUnavailable ? "Não foi possível carregar as vendas agora." : null;
  const known = (value: number) => (overviewLoading || overviewUnavailable ? null : value);
  const previousOf = (value: number) => (comparing ? value : null);
  const previousSeriesOf = (values: number[]) => (comparing ? values : null);

  // canal de origem de quem comprou (perfil da conta)
  const buyerIds = useMemo(
    () => [...new Set(now.sales.map((sale) => sale.userId).filter((id): id is string => !!id))].sort(),
    [now.sales],
  );
  const originsQuery = useQuery({
    queryKey: ["admin-visao-origens", buyerIds],
    queryFn: () => fetchOrigens(buyerIds),
    enabled: buyerIds.length > 0 && !hiddenCards.has("canais"),
    staleTime: 10 * 60_000,
    placeholderData: (previous) => previous,
  });
  const channels = useMemo(() => {
    const byUser = new Map((originsQuery.data ?? []).map((origin) => [origin.user_id, origin]));
    return somarPor(
      now.sales,
      (sale) => canalDeOrigem(sale.userId ? byUser.get(sale.userId) : undefined),
      (sale) => sale.amount,
    ).filter((channel) => channel.value > 0);
  }, [originsQuery.data, now.sales]);

  const planBars = useMemo(() => {
    const label = (sale: VendaMarcada) => `${sale.plano} · ${sale.anual ? "Anual" : "Mensal"}`;
    const previousByPlan = new Map(somarPor(before.sales, label, (sale) => sale.amount).map((item) => [item.label, item.value]));
    return somarPor(now.sales, label, (sale) => sale.amount).map((item) => ({
      label: item.label,
      valor: item.value,
      anterior: previousByPlan.get(item.label) ?? 0,
    }));
  }, [before.sales, now.sales]);

  // sessões dos lojistas no painel, nas duas janelas
  // a primeira leitura do dia pode passar do limite de 8 s do banco; a seguinte
  // acha os dados já na memória e responde em menos de 1 s
  const coldStartRetry = { retry: 2, retryDelay: 1_500 };
  const sessionsQuery = useQuery({
    queryKey: ["admin-visao-sessoes", grouping === "hour", previousRange.startKey, periodRange.endKey, todayKey],
    queryFn: async () => {
      if (grouping !== "hour") {
        const rows = await fetchSessoesPorDia(daysBetween(previousRange.startKey, todayKey) + 1);
        return rows.map((row) => ({ day: row.dia, hour: null as string | null, count: row.sessoes }));
      }
      const starts = await fetchInicioDasSessoes(
        `${previousRange.startKey}T00:00:00-03:00`,
        `${dateToKey(shiftDays(keyToDate(periodRange.endKey), 1))}T00:00:00-03:00`,
      );
      return starts.map((at) => {
        const hour = getBelemHourKey(at);
        return { day: hour.slice(0, 10), hour: hour as string | null, count: 1 };
      });
    },
    enabled: !(hiddenCards.has("sessoes") && hiddenCards.has("conversao")),
    refetchInterval: polling5min,
    ...coldStartRetry,
  });
  const sessionSeries = (range: PeriodRange, keys: string[]) => {
    const totals = new Map<string, number>();
    (sessionsQuery.data ?? []).forEach((row) => {
      if (row.day < range.startKey || row.day > range.endKey) return;
      const key = grouping === "hour" ? row.hour : bucketKeyFromDayKey(row.day, grouping);
      if (key) totals.set(key, (totals.get(key) ?? 0) + row.count);
    });
    return keys.map((key) => totals.get(key) ?? 0);
  };
  const sumOf = (values: number[]) => values.reduce((total, value) => total + value, 0);
  const sessionsNow = sessionSeries(periodRange, buckets);
  const sessionsBefore = sessionSeries(previousRange, previousBuckets);
  const ratio = (part: number, whole: number) => (whole > 0 ? part / whole : 0);
  const sessionsWarning = sessionsQuery.isError ? "Não foi possível carregar as sessões agora." : null;

  // funil por coorte: janelas de N dias contadas a partir de agora
  const funnelDays = daysBetween(periodRange.startKey, periodRange.endKey);
  const funnelOffset = daysBetween(periodRange.endKey, todayKey) - 1;
  const funnelQuery = useQuery({
    queryKey: ["admin-visao-funil", funnelDays, funnelOffset],
    queryFn: () => fetchFunil(funnelDays, funnelOffset),
    enabled: !hiddenCards.has("funil"),
    staleTime: 60_000,
    ...coldStartRetry,
  });
  const previousFunnelQuery = useQuery({
    queryKey: ["admin-visao-funil", funnelDays, funnelOffset + funnelDays],
    queryFn: () => fetchFunil(funnelDays, funnelOffset + funnelDays),
    // só depois do período atual: os dois juntos disputam o banco
    enabled: comparing && !hiddenCards.has("funil") && funnelQuery.isSuccess,
    staleTime: 60_000,
    ...coldStartRetry,
  });

  const bucketLabels = buckets.map((key) => formatBucketLabel(key, grouping));
  const previousBucketLabels = previousBuckets.map((key) => formatBucketLabel(key, grouping));
  const axisKeys = singleDay && grouping === "hour" && comparing && previousBuckets.length > buckets.length ? previousBuckets : buckets;
  const axisTexts = axisKeys.map((key) =>
    grouping === "month" ? `${MONTH_SHORT[Number(key.slice(5, 7)) - 1] ?? ""} ${key.slice(0, 4)}` : formatAxisLabel(key, grouping),
  );
  const rangeText = formatDateRange(periodRange, todayKey);
  const previousRangeText = formatDateRange(previousRange, todayKey);
  const chartText = {
    rotulos: bucketLabels,
    rotulosAnteriores: previousBucketLabels,
    eixo: axisTexts,
    legenda: rangeText,
    legendaAnterior: previousRangeText,
  };
  const countVisible = (ids: Cartao[]) => ids.filter((id) => shows(id)).length;
  const refreshOverview = () => {
    void refetchWallet();
    void sessionsQuery.refetch();
    void funnelQuery.refetch();
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void overviewRef.current?.requestFullscreen?.();
  };

  const periodStatuses = usePaymentActivities
    ? paymentActivities.map((activity) => activity.status)
    : visibleSubscriptions.map((subscription) => subscription.status);
  const issueCount = periodStatuses.filter((status) => matchesActivityStatusFilter(status, "issue")).length;

  const downloadReport = () => {
    const activityRows = usePaymentActivities
      ? paymentActivities.map((activity) => {
          const identity = activity.user_id ? identitiesByUser.get(activity.user_id) : undefined;
          return [
            activity.id,
            activity.id,
            identity?.name || activity.payer_name || activity.payer_email || "Assinante não identificado",
            identity?.email || activity.payer_email || "—",
            formatChargeDay(activity.created_at),
            formatDate(activity.created_at),
            formatTime(activity.created_at),
            activity.interval,
            activity.amount > 0 ? formatBRL(activity.amount) : "—",
            getPlanLabel(activity.plan ?? ""),
            getPaymentMethodLabel(activity.payment_method),
            getSubscriptionStatus(activity.status).label,
          ];
        })
      : visibleSubscriptions.map((subscription) => {
          const identity = identitiesByUser.get(subscription.user_id);
          const eventAt = subscriptionEventAt(subscription);
          const chargeAt = subscription.next_charge_at || subscription.current_period_start || eventAt;
          return [
            subscription.id,
            subscription.mp_payment_id || "—",
            identity?.name || "Assinante não identificado",
            identity?.email || "—",
            formatChargeDay(chargeAt),
            formatDate(eventAt),
            formatTime(eventAt),
            getBillingInterval(subscription),
            formatBRL(Number(subscription.amount ?? 0)),
            getPlanLabel(subscription.plan),
            getPaymentMethodLabel(subscription.payment_method),
            getSubscriptionStatus(subscription.status).label,
          ];
        });
    const rows = [
      ["Assinatura", "Pagamento ValidaPay", "Assinante", "E-mail", "Dia de cobrança", "Data", "Horário", "Intervalo", "Valor", "Produto", "Método de pagamento", "Status"],
      ...activityRows,
    ];
    const csv = rows
      .map((row) => row.map((cell) => `"${String(cell).split('"').join('""')}"`).join(";"))
      .join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `assinaturas-velo-${periodRange.startKey}_a_${periodRange.endKey}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <AdminShell active="dashboard" userId="admin" fullBleed>
      <motion.div
        className="ov-page relative min-h-full px-5 pb-8 pt-1 max-md:p-0 md:pt-4 lg:px-7"
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? undefined : { opacity: 0, y: -5 }}
        transition={{ duration: reduceMotion ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
      >
        <div className="min-h-full md:hidden">
          <AdminMobileHome
            loading={hideFinancialValues}
            approvedSales={finance.metrics.approved_sales}
            grossRevenue={finance.metrics.gross_revenue}
            costs={finance.metrics.costs}
            churnRate={churnRate}
            netRevenue={finance.metrics.net_revenue}
            series={netSparklineValues}
            comparison={previousNetSeries}
            labels={revenueSparklineLabels}
            grouping={grouping}
            groupingChoice={groupingChoice}
            groupingOptions={MOBILE_GROUPING_OPTIONS}
            onGroupingChange={(value) => setGroupingChoice(value as Grouping | "auto")}
            days={daysBetween(periodRange.startKey, periodRange.endKey)}
          />
        </div>

        <div ref={overviewRef} className="at-page vg max-md:hidden -mx-5 -mt-1 md:-mt-4 lg:-mx-7" data-admin-native>
          <header className="vg-topo">
            <h1>Visão geral</h1>
            <div className="flex items-center gap-2">
              {isError && !isFetching ? (
                <span className="vg-erro">
                  Não foi possível carregar os dados.
                  <button type="button" onClick={() => void refetchWallet()}>Tentar de novo</button>
                </span>
              ) : null}
              <button
                type="button"
                className="vg-icone"
                data-girando={panelRefreshing || undefined}
                onClick={refreshOverview}
                aria-label="Atualizar agora"
                title="Atualizar agora (o painel também se atualiza sozinho a cada 5 minutos)"
              >
                <VgAtualizar />
                <span className="vg-icone-ponto" aria-hidden="true" />
              </button>
              <button type="button" className="vg-icone" onClick={toggleFullscreen} aria-label="Tela cheia" title="Tela cheia">
                <VgTelaCheia />
              </button>
              <VgMenu botao="Personalizar" className="vg-botao" lado="end" label="Personalizar a visão geral">
                {() => (
                  <>
                    <p className="vg-menu-titulo">Cartões à vista</p>
                    {CARTOES.map((card) => (
                      <label key={card.id} className="vg-menu-item">
                        <input type="checkbox" checked={shows(card.id)} onChange={() => toggleCard(card.id)} />
                        {card.label}
                      </label>
                    ))}
                    <label className="vg-menu-agrupar">
                      Agrupar gráficos
                      <select value={groupingChoice} onChange={(event) => setGroupingChoice(event.target.value as Grouping | "auto")}>
                        {MOBILE_GROUPING_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="vg-menu-item"
                      disabled={hiddenCards.size === 0}
                      onClick={() => saveHiddenCards(new Set())}
                    >
                      Mostrar todos
                    </button>
                  </>
                )}
              </VgMenu>
            </div>
          </header>

          <div className="vg-filtros">
            <AdminDateRangePicker
              align="start"
              icon={<VgCalendario />}
              presets={PERIOD_OPTIONS}
              value={period}
              range={periodRange}
              todayKey={todayKey}
              onPreset={(value) => {
                setPeriod(value as Period);
                setTxPeriod(null);
              }}
              onCustom={(range) => {
                setCustomRange(range);
                setPeriod("custom");
                setTxPeriod(null);
              }}
            />
            <VgMenu
              botao={comparing ? `Comparar com: ${previousRangeText}` : "Sem comparação"}
              className="vg-pilula"
              label="Escolher comparação"
            >
              {(close) => (
                <>
                  {[
                    { on: true, label: `Período anterior (${previousRangeText})` },
                    { on: false, label: "Sem comparação" },
                  ].map((option) => (
                    <button
                      key={option.label}
                      type="button"
                      className="vg-menu-item"
                      aria-pressed={comparing === option.on}
                      onClick={() => {
                        setComparing(option.on);
                        close();
                      }}
                    >
                      {option.label}
                    </button>
                  ))}
                </>
              )}
            </VgMenu>
          </div>

          <div className="vg-corpo">
            <VgLinha tipo="resumo" colunas={countVisible(["vendas_brutas", "recorrentes", "aprovadas", "cobrancas"])}>
              {shows("vendas_brutas") ? (
                <VgResumo
                  titulo="Vendas brutas"
                  dica="Soma das vendas aprovadas no período, antes dos reembolsos."
                  valor={known(now.gross)}
                  anterior={previousOf(before.gross)}
                  formato="currency"
                  serie={now.series.gross}
                  serieAnterior={previousSeriesOf(before.series.gross)}
                  carregando={overviewLoading}
                />
              ) : null}
              {shows("recorrentes") ? (
                <VgResumo
                  titulo="Taxa de clientes recorrentes"
                  dica="De quem comprou no período, quantos já tinham comprado antes."
                  valor={known(now.returning)}
                  anterior={previousOf(before.returning)}
                  formato="percent"
                  serie={now.series.returning}
                  serieAnterior={previousSeriesOf(before.series.returning)}
                  carregando={overviewLoading}
                />
              ) : null}
              {shows("aprovadas") ? (
                <VgResumo
                  titulo="Vendas aprovadas"
                  dica="Quantidade de vendas com pagamento confirmado no período."
                  valor={known(now.count)}
                  anterior={previousOf(before.count)}
                  formato="integer"
                  serie={now.series.count}
                  serieAnterior={previousSeriesOf(before.series.count)}
                  carregando={overviewLoading}
                />
              ) : null}
              {shows("cobrancas") ? (
                <VgResumo
                  titulo="Cobranças geradas"
                  dica="Todas as cobranças criadas no período, pagas ou não."
                  valor={known(now.charges)}
                  anterior={previousOf(before.charges)}
                  formato="integer"
                  serie={now.series.charges}
                  serieAnterior={previousSeriesOf(before.series.charges)}
                  carregando={overviewLoading}
                />
              ) : null}
            </VgLinha>

            <VgLinha tipo="cartoes" colunas={(shows("vendas_tempo") ? 2 : 0) + (shows("composicao") ? 1 : 0)}>
              {shows("vendas_tempo") ? (
                <VgGrafico
                  {...chartText}
                  titulo="Vendas ao longo do tempo"
                  dica="Vendas aprovadas menos reembolsos, em cada parte do período."
                  valor={known(now.net)}
                  anterior={before.net}
                  formato="currency"
                  serie={now.series.net}
                  serieAnterior={previousSeriesOf(before.series.net)}
                  altura={230}
                  passos={3}
                  largo
                  carregando={overviewLoading}
                  aviso={overviewWarning}
                />
              ) : null}
              {shows("composicao") ? (
                <VgComposicao
                  titulo="Composição das vendas"
                  dica="De onde veio o total do período e o que saiu em reembolsos."
                  comparar={comparing}
                  carregando={overviewLoading}
                  semDados={overviewUnavailable}
                  linhas={[
                    { label: "Vendas brutas", dica: "Soma das vendas aprovadas.", valor: now.gross, anterior: before.gross },
                    { label: "Primeiras compras", dica: "Vendas para quem nunca tinha comprado.", valor: now.firstPurchases, anterior: before.firstPurchases },
                    { label: "Renovações", dica: "Vendas para quem já tinha comprado antes.", valor: now.renewals, anterior: before.renewals },
                    { label: "Planos mensais", dica: "Vendas de planos mensais.", valor: now.monthly, anterior: before.monthly },
                    { label: "Planos anuais", dica: "Vendas de planos anuais.", valor: now.yearly, anterior: before.yearly },
                    { label: "Reembolsos", dica: "Valor devolvido no período.", valor: now.refunded, anterior: before.refunded, saida: true, menosEhBom: true },
                    { label: "Taxa de cancelamento", dica: "Reembolsos e cancelamentos ÷ vendas e cancelamentos do período.", valor: now.churn, anterior: before.churn, formato: "percent", menosEhBom: true },
                    { label: "Vendas líquidas", dica: "Vendas brutas menos reembolsos.", valor: now.net, anterior: before.net },
                  ]}
                />
              ) : null}
            </VgLinha>

            <VgLinha tipo="cartoes" colunas={countVisible(["canais", "ticket", "planos"])}>
              {shows("canais") ? (
                <VgRosca
                  titulo="Vendas por canal de origem"
                  dica="Vendas brutas pelo canal que trouxe a pessoa até a Velo."
                  fatias={channels}
                  total={known(now.gross)}
                  anterior={previousOf(before.gross)}
                  carregando={overviewLoading || (originsQuery.isLoading && buyerIds.length > 0)}
                  aviso={overviewWarning ?? (originsQuery.isError ? "Não foi possível carregar os canais agora." : null)}
                />
              ) : null}
              {shows("ticket") ? (
                <VgGrafico
                  {...chartText}
                  titulo="Ticket médio ao longo do tempo"
                  dica="Valor médio de cada venda aprovada."
                  valor={known(now.average)}
                  anterior={before.average}
                  formato="currency"
                  serie={now.series.average}
                  serieAnterior={previousSeriesOf(before.series.average)}
                  altura={86}
                  passos={1}
                  carregando={overviewLoading}
                  aviso={overviewWarning}
                />
              ) : null}
              {shows("planos") ? (
                <VgBarras
                  titulo="Vendas por plano"
                  dica="Vendas brutas de cada plano; a barra clara é o período anterior."
                  barras={planBars}
                  comparar={comparing}
                  carregando={overviewLoading}
                  aviso={overviewWarning}
                />
              ) : null}
            </VgLinha>

            <VgLinha tipo="cartoes" colunas={countVisible(["sessoes", "conversao", "funil"])}>
              {shows("sessoes") ? (
                <VgGrafico
                  {...chartText}
                  titulo="Sessões ao longo do tempo"
                  dica="Quantas vezes os lojistas entraram para usar o painel da Velo."
                  valor={sessionsQuery.isSuccess ? sumOf(sessionsNow) : null}
                  anterior={sumOf(sessionsBefore)}
                  formato="integer"
                  serie={sessionsNow}
                  serieAnterior={previousSeriesOf(sessionsBefore)}
                  altura={180}
                  passos={4}
                  carregando={sessionsQuery.isLoading}
                  aviso={sessionsWarning}
                />
              ) : null}
              {shows("conversao") ? (
                <VgGrafico
                  {...chartText}
                  titulo="Taxa de conversão ao longo do tempo"
                  dica="Primeiras compras ÷ sessões no painel da Velo."
                  valor={sessionsQuery.isSuccess ? known(ratio(now.newBuyers, sumOf(sessionsNow))) : null}
                  anterior={ratio(before.newBuyers, sumOf(sessionsBefore))}
                  formato="percent"
                  serie={now.series.newBuyers.map((value, index) => ratio(value, sessionsNow[index] ?? 0))}
                  serieAnterior={previousSeriesOf(before.series.newBuyers.map((value, index) => ratio(value, sessionsBefore[index] ?? 0)))}
                  altura={180}
                  passos={4}
                  carregando={sessionsQuery.isLoading || overviewLoading}
                  aviso={sessionsWarning ?? overviewWarning}
                />
              ) : null}
              {shows("funil") ? (
                <VgFunil
                  titulo="Detalhamento da conversão"
                  dica="De quem visitou a página inicial, quantos criaram conta, foram pagar e pagaram. Conta em blocos de 24 horas até agora, como a aba Funil do Rastreio."
                  etapas={funnelQuery.data ?? []}
                  etapasAnteriores={comparing ? (previousFunnelQuery.data ?? null) : null}
                  carregando={funnelQuery.isLoading}
                  aviso={funnelQuery.isError ? "Não foi possível carregar o funil agora. Tente um período menor." : null}
                />
              ) : null}
            </VgLinha>

            {shows("transacoes") ? (
            <motion.section
              ref={activitySectionRef}
              className="at-panel vg-transacoes scroll-mt-4"
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: reduceMotion ? 0 : 0.5, delay: reduceMotion ? 0 : 0.15, ease: [0.22, 1, 0.36, 1] }}
            >
              <header className="flex flex-wrap items-center gap-3">
                <h3 className="at-panel-title">
                  Transações recentes
                  <span className="text-[13px] font-normal text-[color:var(--at-text-3)] tabular-nums">
                    {activityCount.toLocaleString("pt-BR")} no período
                  </span>
                  {!hideFinancialValues ? (
                    <span className="at-tx-revenue" title="Faturamento aprovado nos dias escolhidos">
                      {formatBRL(tableRevenue)} faturados
                    </span>
                  ) : null}
                </h3>
                <AdminDateRangePicker
                  align="start"
                  presets={PERIOD_OPTIONS}
                  value={txPeriod ?? period}
                  range={tableRange}
                  todayKey={todayKey}
                  onPreset={(value) => setTxPeriod(value as Period)}
                  onCustom={(range) => {
                    setTxCustomRange(range);
                    setTxPeriod("custom");
                  }}
                />
                <div className="ml-auto flex flex-wrap items-center gap-2">
                  <label className="at-table-search">
                    <MagnifyingGlassIcon aria-hidden="true" />
                    <span className="sr-only">Buscar assinante</span>
                    <input value={activitySearch} onChange={(event) => setActivitySearch(event.target.value)} placeholder="Buscar um nome…" />
                  </label>
                  <AtSegmented<ActivityStatusFilter>
                    label="Filtrar por status"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={[
                      { value: "all", label: "Todas" },
                      { value: "approved", label: "Aprovadas" },
                      { value: "pending", label: "Pendentes" },
                      { value: "issue", label: "Com problema", dot: issueCount > 0 },
                    ]}
                  />
                  <button type="button" onClick={downloadReport} className="at-icon-btn" aria-label="Baixar relatório CSV" title="Baixar relatório CSV">
                    <ArrowDownToLine aria-hidden="true" strokeWidth={1.8} />
                  </button>
                </div>
              </header>

              <div className="mt-4 overflow-x-auto">
                <table className="at-tx">
                  <thead>
                    <tr>
                      <th>Atividade</th>
                      <th>Data</th>
                      <th>Valor</th>
                      <th>Produto</th>
                      <th>Pagamento</th>
                      <th>Intervalo</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading
                      ? Array.from({ length: 6 }, (_, rowIndex) => (
                          <tr key={rowIndex}>
                            {Array.from({ length: 7 }, (_, cellIndex) => (
                              <td key={cellIndex}>
                                <span className="at-shimmer h-3.5 w-24" style={{ animationDelay: `${(rowIndex + cellIndex) * 60}ms` }} />
                              </td>
                            ))}
                          </tr>
                        ))
                      : (usePaymentActivities
                          ? paginatedPaymentActivities.map((activity) => {
                              const identity = activity.user_id ? identitiesByUser.get(activity.user_id) : undefined;
                              const name = identity?.name || activity.payer_name || activity.payer_email || "Assinante não identificado";
                              const email = identity?.email || activity.payer_email;
                              return {
                                key: "payment:" + activity.id,
                                name,
                                email: email && email !== name ? email : null,
                                eventAt: activity.created_at,
                                interval: activity.interval as string,
                                amount: activity.amount > 0 ? formatBRL(activity.amount) : "—",
                                plan: getPlanLabel(activity.plan ?? ""),
                                method: getPaymentMethodLabel(activity.payment_method),
                                attempts: 0,
                                rawStatus: activity.status,
                              };
                            })
                          : paginatedSubscriptions.map((subscription) => {
                              const identity = identitiesByUser.get(subscription.user_id);
                              return {
                                key: subscription.id,
                                name: identity?.name || identity?.email || "Assinante não identificado",
                                email: identity?.name && identity.email ? identity.email : null,
                                eventAt: subscriptionEventAt(subscription),
                                interval: getBillingInterval(subscription) as string,
                                amount: formatBRL(Number(subscription.amount ?? 0)),
                                plan: getPlanLabel(subscription.plan),
                                method: getPaymentMethodLabel(subscription.payment_method),
                                attempts: subscription.charge_attempts,
                                rawStatus: subscription.status,
                              };
                            })
                        ).map((row, index) => {
                          const status = getSubscriptionStatus(row.rawStatus);
                          return (
                            <motion.tr
                              key={row.key}
                              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ duration: reduceMotion ? 0 : 0.3, delay: reduceMotion ? 0 : Math.min(index, 10) * 0.03 }}
                            >
                              <td className="max-w-[300px]">
                                <div className="flex items-center gap-3">
                                  <AtAvatar name={row.name} />
                                  <div className="min-w-0">
                                    <p className="truncate font-medium text-[color:var(--at-text)]">{row.name}</p>
                                    {row.email ? <p className="at-sub truncate">{row.email}</p> : null}
                                  </div>
                                </div>
                              </td>
                              <td className="whitespace-nowrap">
                                {formatDate(row.eventAt)} <span className="text-[color:var(--at-text-3)]">{formatTime(row.eventAt)}</span>
                              </td>
                              <td className="font-medium tabular-nums text-[color:var(--at-text)]">{row.amount}</td>
                              <td>{row.plan}</td>
                              <td>
                                <p>{row.method}</p>
                                {row.attempts > 0 ? (
                                  <p className="at-sub">{row.attempts} tentativa{row.attempts === 1 ? "" : "s"}</p>
                                ) : null}
                              </td>
                              <td>{row.interval}</td>
                              <td title={"Status registrado: " + row.rawStatus}>
                                <span className="at-status" data-tone={status.tone}>{status.label}</span>
                              </td>
                            </motion.tr>
                          );
                        })}
                  </tbody>
                </table>
              </div>

              {!isLoading && isError ? (
                <div className="grid min-h-40 place-items-center px-6 text-center text-[13.5px] text-[color:var(--at-bad)]">
                  Não foi possível carregar os dados do painel.
                </div>
              ) : null}
              {!isLoading && !isError && activityCount === 0 ? (
                <div className="grid min-h-40 place-items-center px-6 text-center">
                  <div>
                    <Search size={18} className="mx-auto text-[color:var(--at-text-3)]" />
                    <p className="mt-2.5 text-[13.5px] text-[color:var(--at-text-3)]">Nenhuma transação encontrada neste período.</p>
                  </div>
                </div>
              ) : null}
              {!isLoading && !isError && activityCount > 0 ? (
                <div className="mt-2 overflow-hidden rounded-[12px]">
                  <ActivityPagination
                    page={activityPage}
                    totalPages={activityTotalPages}
                    totalItems={activityCount}
                    pageSize={ACTIVITY_PAGE_SIZE}
                    onPageChange={changeActivityPage}
                  />
                </div>
              ) : null}
            </motion.section>
            ) : null}
          </div>
        </div>
      </motion.div>
    </AdminShell>
  );
};

const WalletMetric = ({
  title,
  value,
  description,
  action,
  values,
  loading,
  divided = false,
}: {
  title: string;
  value: number | null;
  description: string;
  action: string;
  values: number[];
  loading: boolean;
  divided?: boolean;
}) => {
  return (
  <article className={`relative min-h-[154px] pb-4 ${divided ? "lg:border-l lg:border-[#f0f0ee] lg:pl-8" : "lg:pr-8"}`}>
    <p className="text-[13px] font-semibold tracking-[-0.01em]">{title}</p>
    <div className="mt-5 flex items-start justify-between gap-4 pl-4">
      <div className="min-w-0">
        {loading ? (
          <LoadingShimmer className="h-8 w-40 sm:w-52" />
        ) : (
          <AnimatedMetricNumber
            value={value}
            format="currency"
            className="block whitespace-nowrap text-[29px] font-medium leading-none tracking-[-0.045em] sm:text-[33px]"
          />
        )}
        {loading ? <LoadingShimmer className="mt-3 h-2.5 w-56 max-w-full" delay={0.08} /> : (
          <motion.p
            key={description}
            className="mt-3 text-[11px] text-[#999994]"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
          >
            {description}
          </motion.p>
        )}
      </div>
      <MiniLedger values={values} loading={loading} />
    </div>
    {loading ? <LoadingShimmer className="ml-4 mt-5 h-2.5 w-44" delay={0.15} /> : (
      <motion.button
        key={action}
        type="button"
        className="mt-5 pl-4 text-[11px] font-semibold text-[#555550] hover:text-black"
        initial={{ opacity: 0, y: 3 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28 }}
      >
        {action}
      </motion.button>
    )}
  </article>
  );
};

const MiniLedger = ({ values, loading }: { values: number[]; loading: boolean }) => {
  const reduceMotion = useReducedMotion();
  if (loading) {
    return (
      <div className="mt-[-4px] flex h-[54px] w-[88px] shrink-0 items-end justify-between px-1 pb-1" aria-hidden="true">
        {Array.from({ length: 11 }, (_, index) => (
          <motion.span
            key={index}
            className="w-px origin-bottom bg-[#d5d5d1]"
            initial={{ height: 8, opacity: 0.45 }}
            animate={reduceMotion ? undefined : { height: [8, 14 + (index % 4) * 4, 8], opacity: [0.45, 0.9, 0.45] }}
            transition={{ duration: 1.15, delay: index * 0.045, repeat: Infinity, ease: "easeInOut" }}
          />
        ))}
      </div>
    );
  }

  const max = Math.max(...values, 1);
  const points = values
    .map((value, index) => `${index * (72 / Math.max(values.length - 1, 1))},${34 - (value / max) * 22}`)
    .join(" ");

  return (
    <svg viewBox="0 0 76 42" className="mt-[-4px] h-[54px] w-[88px] shrink-0 overflow-visible" aria-hidden="true">
      {values.map((value, index) => {
        const x = index * (72 / Math.max(values.length - 1, 1));
        const y = 34 - (value / max) * 22;
        return (
          <motion.line
            key={`${x}-${value}`}
            x1={x}
            y1={y}
            x2={x}
            y2="39"
            stroke="#a7a7a2"
            strokeWidth="1"
            initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: reduceMotion ? 0 : 0.28, delay: reduceMotion ? 0 : index * 0.025 }}
          />
        );
      })}
      <motion.polyline
        key={points}
        points={points}
        fill="none"
        stroke="#5d5d59"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
        initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ duration: reduceMotion ? 0 : 0.72, ease: [0.22, 1, 0.36, 1] }}
      />
    </svg>
  );
};

type MetricFormat = "currency" | "integer" | "percent";

const formatMetricValue = (value: number, format: MetricFormat) => {
  if (format === "currency") return formatBRL(value);
  if (format === "percent") return formatPercent(value);
  return Math.round(value).toLocaleString("pt-BR");
};

const AnimatedMetricNumber = ({
  value,
  format,
  className,
}: {
  value: number | null;
  format: MetricFormat;
  className?: string;
}) => {
  const reduceMotion = useReducedMotion();
  const previousValue = useRef(0);
  const [displayValue, setDisplayValue] = useState(value ?? 0);

  useEffect(() => {
    if (value === null) return;
    if (reduceMotion) {
      previousValue.current = value;
      setDisplayValue(value);
      return;
    }

    const controls = animate(previousValue.current, value, {
      duration: 0.82,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: setDisplayValue,
    });
    previousValue.current = value;
    return () => controls.stop();
  }, [reduceMotion, value]);

  if (value === null) return <span className={className}>—</span>;

  return (
    <motion.span
      className={className}
      initial={reduceMotion ? false : { opacity: 0, y: 5, filter: "blur(3px)" }}
      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      transition={{ duration: reduceMotion ? 0 : 0.34 }}
      aria-label={formatMetricValue(value, format)}
    >
      {formatMetricValue(displayValue, format)}
    </motion.span>
  );
};

const SummaryItem = ({
  icon: Icon,
  label,
  value,
  format,
  loading,
}: {
  icon: LucideIcon;
  label: string;
  value: number | null;
  format: MetricFormat;
  loading: boolean;
}) => (
  <motion.article
    className="flex min-h-[80px] items-center gap-3 border-b border-[#efefed] px-5 py-4 last:border-b-0 sm:border-b-0 sm:border-r sm:last:border-r-0 lg:px-7"
    whileHover={{ backgroundColor: "#fafaf8" }}
    transition={{ duration: 0.2 }}
  >
    <span className="grid h-7 w-7 shrink-0 place-items-center text-[#666661]"><Icon size={17} strokeWidth={1.65} /></span>
    <div className="min-w-0 flex-1">
      <p className="flex items-center gap-1.5 text-[12px] font-semibold text-[#62625d]">
        {label}<ChevronDown size={12} strokeWidth={1.8} />
      </p>
    </div>
    {loading ? <LoadingShimmer className="h-5 w-20" /> : (
      <AnimatedMetricNumber
        value={value}
        format={format}
        className="block truncate text-[18px] font-semibold tracking-[-0.035em] text-[#1d1d1b]"
      />
    )}
  </motion.article>
);

const LoadingShimmer = ({ className, delay = 0 }: { className: string; delay?: number }) => {
  const reduceMotion = useReducedMotion();
  return (
    <span className={`relative block overflow-hidden rounded-sm bg-[color:var(--ov-shimmer)] ${className}`} aria-hidden="true">
      <motion.span
        className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-[color:var(--ov-shimmer-glint)] to-transparent"
        initial={{ x: "-120%" }}
        animate={reduceMotion ? { opacity: [0.35, 0.8, 0.35] } : { x: ["-120%", "240%"] }}
        transition={{
          duration: reduceMotion ? 1.4 : 1.25,
          delay,
          repeat: Infinity,
          repeatDelay: 0.12,
          ease: "easeInOut",
        }}
      />
    </span>
  );
};

const ActivityPagination = ({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
}) => {
  const visiblePageCount = Math.min(5, totalPages);
  const firstVisiblePage = Math.max(1, Math.min(page - 2, totalPages - visiblePageCount + 1));
  const pages = Array.from({ length: visiblePageCount }, (_, index) => firstVisiblePage + index);
  const rangeStart = (page - 1) * pageSize + 1;
  const rangeEnd = Math.min(page * pageSize, totalItems);

  return (
    <motion.footer
      className="flex flex-col gap-3 border-t border-[color:var(--ov-divider)] bg-[color:var(--ov-footer)] px-6 py-3 sm:flex-row sm:items-center sm:justify-between"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <p className="text-[12.5px] font-normal text-[color:var(--ov-text-4)]">
        Exibindo <span className="font-medium text-[color:var(--ov-text-2)]">{rangeStart}–{rangeEnd}</span> de {totalItems} atividades
      </p>
      <div className="flex items-center gap-1" aria-label="Paginação das atividades">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          aria-label="Página anterior"
          className="grid h-7 w-7 place-items-center rounded-md text-[color:var(--ov-text-3)] transition hover:bg-[color:var(--ov-surface)] hover:text-[color:var(--ov-text)] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronLeft size={13} strokeWidth={1.8} />
        </button>
        {firstVisiblePage > 1 ? <span className="px-1 text-[11px] text-[color:var(--ov-text-5)]">…</span> : null}
        {pages.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => onPageChange(pageNumber)}
            aria-current={pageNumber === page ? "page" : undefined}
            aria-label={`Página ${pageNumber}`}
            className={`grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-[11.5px] font-medium transition ${
              pageNumber === page
                ? "bg-[color:var(--ov-text)] text-[color:var(--ov-panel)]"
                : "text-[color:var(--ov-text-3)] hover:bg-[color:var(--ov-surface)] hover:text-[color:var(--ov-text)]"
            }`}
          >
            {pageNumber}
          </button>
        ))}
        {firstVisiblePage + visiblePageCount - 1 < totalPages ? (
          <span className="px-1 text-[11px] text-[color:var(--ov-text-5)]">…</span>
        ) : null}
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page === totalPages}
          aria-label="Próxima página"
          className="grid h-7 w-7 place-items-center rounded-md text-[color:var(--ov-text-3)] transition hover:bg-[color:var(--ov-surface)] hover:text-[color:var(--ov-text)] disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight size={13} strokeWidth={1.8} />
        </button>
      </div>
    </motion.footer>
  );
};

export default AdminPainelPage;
