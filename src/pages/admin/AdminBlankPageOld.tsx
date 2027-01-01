import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence, animate, motion, useReducedMotion } from "framer-motion";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleDollarSign,
  Download,
  ShoppingBag,
  X,
  UserMinus,
  type LucideIcon,
} from "lucide-react";
import { OldAdminShell } from "@/components/admin/OldAdminShell";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages, fetchUserIdentities, type AdminUserIdentity } from "@/lib/adminWalletFetch";
import { estaNoPeriodoAnterior, periodoAnterior } from "@/lib/adminPeriodoAnterior";
import { variacao } from "@/lib/adminVisaoGeral";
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
  /** Período que a function realmente usou (versões antigas tratavam "week" como ano). */
  period?: string;
};

const EMPTY_DATA: WalletData = {
  subscriptions: [],
  refunds: [],
  validapayEvents: [],
  validapayAvailable: false,
};

/**
 * "custom:AAAA-MM-DD:AAAA-MM-DD" carrega o intervalo escolhido (datas de Belém)
 * dentro do próprio valor, então tudo que recalcula quando o período muda já
 * acompanha a troca de datas.
 */
type CustomPeriod = `custom:${string}:${string}`;
type Period = "week" | "month" | "day" | CustomPeriod;
type DateRange = { from: string; to: string };

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_CUSTOM_DAYS = 366;

const makeCustomPeriod = (from: string, to: string): CustomPeriod =>
  from <= to ? `custom:${from}:${to}` : `custom:${to}:${from}`;

const parseCustomPeriod = (period: string): DateRange | null => {
  const [kind, from, to] = period.split(":");
  if (kind !== "custom" || !DATE_KEY_PATTERN.test(from ?? "") || !DATE_KEY_PATTERN.test(to ?? "") || from > to) return null;
  return { from, to };
};

/** Dias de calendário de from até to (inclusive), sem depender do fuso do navegador. */
const listDateKeys = (from: string, to: string) => {
  const keys: string[] = [];
  const cursor = new Date(`${from}T12:00:00Z`);
  while (keys.length < MAX_CUSTOM_DAYS) {
    const key = cursor.toISOString().slice(0, 10);
    if (key > to) break;
    keys.push(key);
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return keys;
};

const formatDateKey = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}`;

const formatRangeLabel = ({ from, to }: DateRange) =>
  from === to ? formatDateKey(from) : `${formatDateKey(from)} – ${formatDateKey(to)}`;

const PERIOD_STORAGE_KEY = "velo:admin-wallet-period";
const DEFAULT_PERIOD: Period = "day";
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
  if (normalized === "pix") return "Pix";
  if (["credit_card", "card", "credito"].includes(normalized)) return "Cartão de crédito";
  if (["debit_card", "debito"].includes(normalized)) return "Cartão de débito";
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

const getPeriodContext = (period: Period) => {
  const now = new Date();
  const custom = parseCustomPeriod(period);
  if (custom) {
    return custom.from === custom.to
      ? `em ${formatDateKey(custom.from)}`
      : `de ${formatDateKey(custom.from)} a ${formatDateKey(custom.to)}`;
  }
  if (period === "day") return "hoje";
  if (period === "week") return "na semana";
  if (period === "month") {
    const month = new Intl.DateTimeFormat("pt-BR", { month: "long" }).format(now);
    return `em ${month}`;
  }
  return "no período";
};

const getStoredPeriod = (): Period => {
  if (typeof window === "undefined") return DEFAULT_PERIOD;
  const stored = window.localStorage.getItem(PERIOD_STORAGE_KEY);
  if (stored === "day" || stored === "month" || stored === "week") return stored;
  const custom = stored ? parseCustomPeriod(stored) : null;
  return custom ? makeCustomPeriod(custom.from, custom.to) : DEFAULT_PERIOD;
};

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

/** Hora (0–23) no fuso de Belém, usada no gráfico hora a hora do período "Hoje". */
const getBelemHour = (value: string | Date) =>
  Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "America/Belem", hour: "2-digit", hourCycle: "h23" }).format(
      typeof value === "string" ? new Date(value) : value,
    ),
  );

const isInPeriod = (value: string | null, period: Period) => {
  if (!value) return false;
  const valueKey = getBelemDateKey(value);
  const custom = parseCustomPeriod(period);
  if (custom) return valueKey >= custom.from && valueKey <= custom.to;
  const todayKey = getBelemDateKey(new Date());
  if (period === "day") return valueKey === todayKey;
  if (period === "week") {
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - 6);
    return valueKey >= getBelemDateKey(weekStart) && valueKey <= todayKey;
  }
  if (period === "month") return valueKey.slice(0, 7) === todayKey.slice(0, 7);
  return false;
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
  } catch {
    return { rows: [] as ValidaPayEventRow[], available: false };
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

const fetchWalletData = async (): Promise<WalletData> => {
  // Nomes e e-mails vêm à parte (fetchUserIdentities), só para quem aparece na tela.
  const [subscriptions, refunds, validapay] = await Promise.all([
    withTimeout(fetchAllSubscriptions(), 20_000, [] as SubscriptionRow[]),
    withTimeout(
      supabase
        .from("refund_requests")
        .select("payment_id,refund_amount,processed_at,status")
        .limit(1000)
        .then((result) => result),
      20_000,
      { data: [] as RefundRow[], error: null } as { data: RefundRow[] | null; error: unknown },
    ),
    withTimeout(fetchAllValidaPayEvents(), 20_000, { rows: [] as ValidaPayEventRow[], available: false }),
  ]);

  return {
    subscriptions,
    refunds: (refunds.data as RefundRow[] | null) ?? [],
    validapayEvents: validapay.rows,
    validapayAvailable: validapay.available,
  };
};


const fetchFinanceData = async (period: Period): Promise<FinanceData> => {
  const custom = parseCustomPeriod(period);
  const { data, error } = await supabase.functions.invoke("admin-wallet-finance", {
    body: custom ? { period: "custom", start: custom.from, end: custom.to } : { period },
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

const parseValidaPayAmount = (value: unknown): number | null => {
  if (typeof value !== "number" && typeof value !== "string") return null;
  const normalized = typeof value === "string"
    ? value.replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}(?:\D|$))/g, "").replace(",", ".")
    : value;
  const amount = Number(normalized);
  return Number.isFinite(amount) ? amount : null;
};

const firstValidaPayAmount = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const amount = parseValidaPayAmount(record[key]);
    if (amount !== null) return amount;
  }
  return null;
};

// Alguns webhooks da ValidaPay incluem o saldo do livro-caixa após a transação.
// Ele é uma fonte real e pode sustentar a tela enquanto o endpoint de saldo não
// responde. Não inferimos saldo a partir de faturamento, reembolsos ou projeções.
const getBalanceFromValidaPayEvents = (events: ValidaPayEventRow[]): ValidaPayBalance | null => {
  const ordered = [...events].sort(
    (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
  );

  for (const event of ordered) {
    const payload = asRecord(event.payload);
    const data = asRecord(payload.data);
    const transaction = asRecord(payload.transaction);
    const dataTransaction = asRecord(data.transaction);
    const wallet = asRecord(payload.wallet);
    const dataWallet = asRecord(data.wallet);
    const balance = asRecord(payload.balance);
    const dataBalance = asRecord(data.balance);
    const candidates = [dataTransaction, transaction, dataWallet, wallet, dataBalance, balance, data, payload];

    for (const candidate of candidates) {
      const available = firstValidaPayAmount(candidate, [
        "availableBalance",
        "available_balance",
        "balanceAvailable",
        "saldoDisponivel",
        "balanceAfter",
        "balance_after",
      ]);
      if (available === null) continue;

      return {
        available,
        blocked: firstValidaPayAmount(candidate, [
          "blockedBalance",
          "blocked_balance",
          "balanceBlocked",
          "saldoBloqueado",
        ]),
        receivable: firstValidaPayAmount(candidate, [
          "receivableBalance",
          "receivable_balance",
          "pendingBalance",
          "balanceReceivable",
          "amountToReceive",
          "saldoAReceber",
        ]),
      };
    }
  }

  return null;
};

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

/** Uma linha por cobrança, com o aviso mais recente dela, só do que caiu dentro do período. */
const buildValidaPayActivities = (
  events: ValidaPayEventRow[],
  subscriptions: SubscriptionRow[],
  isInside: (value: string) => boolean,
): FinanceActivity[] => {
  const latestByCharge = new Map<string, ValidaPayEventRow>();
  const subscriptionByCharge = new Map<string, SubscriptionRow>();
  const subscriptionByProviderId = new Map<string, SubscriptionRow>();
  subscriptions.forEach((subscription) => {
    if (subscription.validapay_charge_id) subscriptionByCharge.set(subscription.validapay_charge_id, subscription);
    if (subscription.validapay_subscription_id) {
      subscriptionByProviderId.set(subscription.validapay_subscription_id, subscription);
    }
  });
  events.forEach((row) => {
    const payload = asRecord(row.payload);
    const metadata = asRecord(payload.metadata);
    if (String(metadata.kind ?? "") === "store_order" || metadata.store_order_id) return;
    const key = getValidaPayEventKey(row);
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
    if (!isInside(eventAt)) return [];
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
        id: getValidaPayEventKey(row),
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
};

const getTransactionalChurn = (activities: FinanceActivity[]) => {
  const count = (statuses: string[]) =>
    activities.filter((activity) => statuses.includes(activity.status.toLowerCase())).length;
  const base = count(["active", "paid", "approved", "completed", "refunded"]) + count(["cancelled", "canceled"]);
  return base > 0 ? count(["refunded", "cancelled", "canceled"]) / base : 0;
};

const AdminPainelPage = () => {
  const [period, setPeriod] = useState<Period>(getStoredPeriod);
  const [activityPage, setActivityPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<ActivityStatusFilter>("all");
  const [salesChartOpen, setSalesChartOpen] = useState(false);
  const activitySectionRef = useRef<HTMLElement>(null);
  const reduceMotion = useReducedMotion();
  const { data = EMPTY_DATA, isLoading, isError, isFetching } = useQuery({
    queryKey: ["admin-wallet-v8-validapay-only"],
    queryFn: fetchWalletData,
    // Recarregar tudo a cada 30s sobrecarregava o banco; o foco na aba também atualiza.
    refetchInterval: 5 * 60_000,
    retry: 1,
  });
  const {
    data: providerFinance,
    isError: isFinanceError,
    isLoading: isFinanceLoading,
    isFetching: isFinanceFetching,
  } = useQuery({
    queryKey: ["admin-wallet-finance-v2-validapay-only", period],
    queryFn: () => fetchFinanceData(period),
    refetchInterval: 5 * 60_000,
    retry: 1,
  });

  useEffect(() => {
    window.localStorage.setItem(PERIOD_STORAGE_KEY, period);
  }, [period]);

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
          isInPeriod(subscriptionEventAt(subscription), period),
      );
      return [...subscriptions].sort(
        (left, right) =>
          new Date(subscriptionEventAt(right)).getTime() - new Date(subscriptionEventAt(left)).getTime(),
      );
    },
    [data.validapayAvailable, uniqueSubscriptions, period],
  );

  const validapayActivities = useMemo(
    () => buildValidaPayActivities(data.validapayEvents, uniqueSubscriptions, (value) => isInPeriod(value, period)),
    [data.validapayEvents, period, uniqueSubscriptions],
  );

  const paidSubscriptionsInPeriod = useMemo(
    () =>
      uniqueSubscriptions.filter(
        (subscription) =>
          !data.validapayAvailable &&
          hasPaymentReference(subscription) &&
          isValidaPaySubscription(subscription) &&
          PAID_STATUSES.has(subscription.status.toLowerCase()) &&
          isInPeriod(subscriptionEventAt(subscription), period),
      ),
    [data.validapayAvailable, uniqueSubscriptions, period],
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
            isInPeriod(item.processed_at, period),
        )
        .reduce((sum, item) => sum + Number(item.refund_amount ?? 0), 0);
      const validapayRefunds = validapayActivities
        .filter((activity) => activity.status === "refunded")
        .reduce((sum, activity) => sum + activity.amount, 0);
      return databaseRefunds + validapayRefunds;
    },
    [data.refunds, data.validapayAvailable, period, uniqueSubscriptions, validapayActivities],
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
  // Só vale o que a function calculou para o MESMO período pedido: a versão
  // antiga trata "week" e "custom" como o ano inteiro.
  const periodFinance =
    providerFinance && providerFinance.period === (parseCustomPeriod(period) ? "custom" : period)
      ? providerFinance
      : undefined;
  const providerHasMetrics =
    !!periodFinance &&
    (Number(periodFinance.metrics?.gross_revenue ?? 0) > 0 ||
      Number(periodFinance.metrics?.approved_sales ?? 0) > 0 ||
      Number(periodFinance.metrics?.refunds ?? 0) > 0 ||
      Number(periodFinance.metrics?.withdrawals ?? 0) > 0);
  const localHasMetrics =
    localFinance.metrics.gross_revenue > 0 ||
    localFinance.metrics.approved_sales > 0 ||
    localFinance.metrics.refunds > 0;
  const finance = providerHasMetrics || !localHasMetrics ? (periodFinance ?? localFinance) : localFinance;
  const eventWalletBalance = useMemo(
    () => getBalanceFromValidaPayEvents(data.validapayEvents),
    [data.validapayEvents],
  );
  const walletBalance = providerFinance?.balance ?? eventWalletBalance;
  const hasLocalFinanceRecords = data.validapayEvents.length > 0 || data.subscriptions.length > 0;
  const financialDataLoading = isLoading || (isFinanceLoading && !hasLocalFinanceRecords);
  const financialDataUnavailable = isError && isFinanceError && !hasLocalFinanceRecords;
  const hideFinancialValues = financialDataLoading || financialDataUnavailable;
  const panelRefreshing = (isFetching || isFinanceFetching) && !financialDataLoading;
  const walletBalanceDetails = walletBalance
    ? [
        walletBalance.blocked === null ? null : `Bloqueado ${formatBRL(walletBalance.blocked)}`,
        walletBalance.receivable === null ? null : `A receber ${formatBRL(walletBalance.receivable)}`,
      ].filter((value): value is string => value !== null).join(" · ")
    : "";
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
  const paymentActivities = useMemo(
    () => [...validapayActivities, ...databaseActivities].sort(
      (left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime(),
    ),
    [databaseActivities, validapayActivities],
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
  const usePaymentActivities = data.validapayAvailable;
  const filteredPaymentActivities = useMemo(
    () => paymentActivities.filter((activity) => matchesActivityStatus(activity.status, statusFilter)),
    [paymentActivities, statusFilter],
  );
  const filteredSubscriptions = useMemo(
    () => visibleSubscriptions.filter((subscription) => matchesActivityStatus(subscription.status, statusFilter)),
    [statusFilter, visibleSubscriptions],
  );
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
  }, [period, statusFilter]);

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
          isInPeriod(subscriptionEventAt(subscription), period),
      ),
    [uniqueSubscriptions, period],
  );
  const churnBase = paidSubscriptionsInPeriod.length + churnedSubscriptionsInPeriod.length;
  const churnRate = usePaymentActivities
    ? getTransactionalChurn(paymentActivities)
    : (churnBase > 0 ? churnedSubscriptionsInPeriod.length / churnBase : 0);
  const periodContext = getPeriodContext(period);

  // Só compara quando o número da tela também saiu dos avisos da ValidaPay: misturar
  // com o extrato (outra conta, sem corte de horário) daria uma variação falsa.
  const canCompare = !hideFinancialValues && data.validapayAvailable && finance === localFinance;
  const previous = useMemo(() => {
    if (!canCompare) return null;
    const range = periodoAnterior(parseCustomPeriod(period) ?? (period as "day" | "week" | "month"), new Date());
    const activities = buildValidaPayActivities(
      data.validapayEvents.filter((event) => new Date(event.created_at) <= range.ate),
      uniqueSubscriptions,
      (value) => estaNoPeriodoAnterior(value, range),
    );
    const total = (status: string) =>
      activities.reduce((sum, activity) => (activity.status === status ? sum + activity.amount : sum), 0);
    const revenue = total("approved");
    const costs = total("refunded");
    return {
      label: range.rotulo,
      sales: activities.filter((activity) => activity.status === "approved").length,
      revenue,
      costs,
      net: revenue - costs,
      churn: getTransactionalChurn(activities),
    };
  }, [canCompare, data.validapayEvents, period, uniqueSubscriptions]);

  // Um ponto por dia, só dentro do período: semana = últimos 7 dias, mês = do dia 1 até hoje.
  const chartBuckets = useMemo(() => {
    const custom = parseCustomPeriod(period);
    if (custom) {
      return listDateKeys(custom.from, custom.to).map((key) => ({ key, label: formatDateKey(key) }));
    }
    const now = new Date();
    const todayKey = getBelemDateKey(now);
    const length = period === "month" ? Number(todayKey.slice(8, 10)) : period === "week" ? 7 : 1;
    return Array.from({ length }, (_, index) => {
      const date = new Date(now);
      date.setDate(now.getDate() - (length - 1 - index));
      return {
        key: getBelemDateKey(date),
        label: new Intl.DateTimeFormat("pt-BR", {
          day: "2-digit",
          month: "2-digit",
          timeZone: "America/Belem",
        }).format(date),
      };
    });
  }, [period]);

  const localRevenueSeries = useMemo(() => {
    return chartBuckets.map(({ key }) =>
      approvedValidaPayActivities.reduce((sum, item) => {
        return getBelemDateKey(item.created_at) === key ? sum + item.amount : sum;
      }, 0),
    );
  }, [approvedValidaPayActivities, chartBuckets]);

  const localSalesCountSeries = useMemo(() => {
    return chartBuckets.map(({ key }) => {
      const validaPaySales = approvedValidaPayActivities.filter((item) => getBelemDateKey(item.created_at) === key).length;
      const databaseSales = paidSubscriptionsInPeriod.filter((subscription) => getBelemDateKey(subscriptionEventAt(subscription)) === key).length;
      return validaPaySales + databaseSales;
    });
  }, [approvedValidaPayActivities, chartBuckets, paidSubscriptionsInPeriod]);

  const localCostSeries = useMemo(() => {
    return chartBuckets.map(({ key }) =>
      validapayActivities.reduce((sum, item) => {
        if (item.status !== "refunded") return sum;
        return getBelemDateKey(item.created_at) === key ? sum + item.amount : sum;
      }, 0),
    );
  }, [chartBuckets, validapayActivities]);

  const hourlyDayKey = useMemo(() => {
    if (period === "day") return getBelemDateKey(new Date());
    const custom = parseCustomPeriod(period);
    return custom && custom.from === custom.to ? custom.from : null;
  }, [period]);

  const salesChartData = useMemo(() => {
    if (hourlyDayKey) {
      // Um dia só ("Hoje" ou personalizado de um dia) aparece hora a hora.
      const isTodayAt = (value: string | null | undefined, hour: number) =>
        Boolean(value) && getBelemDateKey(value as string) === hourlyDayKey && getBelemHour(value as string) === hour;
      return Array.from({ length: 24 }, (_, hour) => {
        const receita = approvedValidaPayActivities.reduce(
          (sum, item) => (isTodayAt(item.created_at, hour) ? sum + item.amount : sum),
          0,
        );
        const saidas = validapayActivities.reduce(
          (sum, item) => (item.status === "refunded" && isTodayAt(item.created_at, hour) ? sum + item.amount : sum),
          0,
        );
        const vendas =
          approvedValidaPayActivities.filter((item) => isTodayAt(item.created_at, hour)).length +
          paidSubscriptionsInPeriod.filter((subscription) => isTodayAt(subscriptionEventAt(subscription), hour)).length;
        return {
          label: `${String(hour).padStart(2, "0")}h`,
          vendas,
          receita,
          liquido: Math.max(receita - saidas, 0),
        };
      });
    }

    return chartBuckets.map((bucket, index) => {
      const receita = localRevenueSeries[index] ?? 0;
      const saidas = localCostSeries[index] ?? 0;
      return {
        label: bucket.label,
        vendas: localSalesCountSeries[index] ?? 0,
        receita,
        liquido: Math.max(receita - saidas, 0),
      };
    });
  }, [
    approvedValidaPayActivities,
    chartBuckets,
    localCostSeries,
    localRevenueSeries,
    localSalesCountSeries,
    hourlyDayKey,
    paidSubscriptionsInPeriod,
    validapayActivities,
  ]);

  const salesChartTotals = useMemo(() => {
    const sales = salesChartData.reduce((sum, item) => sum + item.vendas, 0);
    const revenue = salesChartData.reduce((sum, item) => sum + item.receita, 0);
    return {
      sales,
      revenue,
      averageTicket: sales > 0 ? revenue / sales : 0,
    };
  }, [salesChartData]);
  const revenueSparklineValues = periodFinance?.series.revenue.map((item) => item.value) ?? localRevenueSeries;
  const costSparklineValues = periodFinance?.series.costs.map((item) => item.value) ?? localCostSeries;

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
    link.download = `assinaturas-velo-${period}-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <OldAdminShell active="dashboard" userId="admin" fullBleed>
      <motion.div
        className="relative min-h-full overflow-hidden pb-10 text-[#303030]"
        initial={reduceMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reduceMotion ? undefined : { opacity: 0, y: -5 }}
        transition={{ duration: reduceMotion ? 0 : 0.42, ease: [0.22, 1, 0.36, 1] }}
      >
        <AnimatePresence>
          {panelRefreshing ? <PanelRefreshIndicator /> : null}
        </AnimatePresence>
        <motion.header
          className="flex items-center justify-between gap-4 border-b border-[#e3e3e3] px-4 py-4 sm:px-6"
          initial={reduceMotion ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.38, delay: reduceMotion ? 0 : 0.04 }}
        >
          <div className="min-w-0">
            <h1 className="text-[20px] font-semibold tracking-[-0.03em]">Carteira</h1>
            <p className="mt-0.5 text-[12.5px] text-[#616161]">
              {providerFinance?.source === "providers"
                ? "Extrato financeiro da ValidaPay"
                : data.validapayAvailable
                ? "Eventos confirmados da ValidaPay"
                : providerFinance?.source === "database"
                ? "Registros confirmados da ValidaPay"
                : isFinanceError
                ? "Extrato da ValidaPay indisponível · exibindo apenas registros ValidaPay confirmados"
                : "Conectando ao extrato da ValidaPay..."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setSalesChartOpen(true)}
              className="inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[10px] border border-[#e3e3e3] bg-white px-3.5 text-[13px] font-medium text-[#303030] shadow-[0_1px_0_rgba(26,26,26,0.07)] transition hover:bg-[#f7f7f7] focus:outline-none focus:ring-2 focus:ring-black/10"
            >
              <BarChart3 size={14} strokeWidth={1.8} />
              Ver gráfico
            </button>
            <button
              type="button"
              onClick={downloadReport}
              className="hidden h-10 items-center gap-2 whitespace-nowrap rounded-[10px] bg-[#303030] px-3.5 text-[13px] font-medium text-white transition hover:bg-[#1a1a1a] focus:outline-none focus:ring-2 focus:ring-black/20 sm:inline-flex"
            >
              <Download size={14} strokeWidth={1.8} />
              Baixar relatório
            </button>
          </div>
        </motion.header>

        {/* Um período só: vale para os cartões, o resumo e a tabela. */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[#e3e3e3] px-4 py-3 sm:px-6">
          <PeriodFilter value={period} onChange={setPeriod} />
          {previous ? <p className="text-[12.5px] text-[#616161]">Comparado com {previous.label}</p> : null}
        </div>

        <AnimatePresence>
          {salesChartOpen ? (
            <SalesChartModal
              data={salesChartData}
              loading={financialDataLoading}
              periodLabel={periodContext}
              hourly={hourlyDayKey !== null}
              totals={salesChartTotals}
              onClose={() => setSalesChartOpen(false)}
            />
          ) : null}
        </AnimatePresence>

        <motion.section
          className="mt-5 grid gap-4 px-4 sm:px-6 lg:grid-cols-2"
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.46, delay: reduceMotion ? 0 : 0.1, ease: [0.22, 1, 0.36, 1] }}
        >
          <WalletMetric
            title={walletBalance ? "Saldo disponível na ValidaPay" : `Resultado líquido ${periodContext}`}
            value={hideFinancialValues ? null : walletBalance?.available ?? finance.metrics.net_revenue}
            description={walletBalance
              ? "Valor disponível agora para movimentação ou saque"
              : "Entradas menos saídas registradas no período; não representa o saldo disponível"}
            action={walletBalance
              ? walletBalanceDetails || "Saldo obtido do último evento confirmado da ValidaPay"
              : financialDataUnavailable
              ? "Não foi possível consultar dados financeiros da ValidaPay"
              : "Saldo oficial da ValidaPay ainda sem conexão"}
            values={revenueSparklineValues}
            previous={walletBalance ? undefined : previous?.net}
            loading={financialDataLoading}
          />
          <WalletMetric
            title={`Total de saídas ${periodContext}`}
            value={hideFinancialValues ? null : finance.metrics.costs}
            description="Débitos efetivamente registrados no extrato da ValidaPay"
            action={`Reembolsos ${formatBRL(finance.metrics.refunds)} · Taxas ${formatBRL(finance.metrics.fees)} · Saques ${formatBRL(finance.metrics.withdrawals)}`}
            values={costSparklineValues}
            previous={previous?.costs}
            lowerIsBetter
            loading={financialDataLoading}
          />
        </motion.section>

        <motion.section
          className="mt-4 px-4 sm:px-6"
          aria-label="Resumo de atividades"
          initial={reduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.46, delay: reduceMotion ? 0 : 0.17, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="overflow-hidden rounded-[12px] border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(26,26,26,0.07)]">
            <h2 className="border-b border-[#ebebeb] px-4 py-3 text-[14px] font-semibold tracking-[-0.01em] sm:px-5">Resumo de atividades</h2>
            <div className="grid sm:grid-cols-3">
            <SummaryItem
              icon={ShoppingBag}
              label="Vendas aprovadas"
              value={hideFinancialValues ? null : finance.metrics.approved_sales}
              format="integer"
              loading={financialDataLoading}
              previous={previous?.sales}
            />
            <SummaryItem
              icon={CircleDollarSign}
              label="Total de entradas"
              value={hideFinancialValues ? null : finance.metrics.gross_revenue}
              format="currency"
              loading={financialDataLoading}
              previous={previous?.revenue}
            />
            <SummaryItem
              icon={UserMinus}
              label="Taxa de churn"
              value={hideFinancialValues ? null : churnRate}
              format="percent"
              loading={financialDataLoading}
              previous={previous?.churn}
              lowerIsBetter
            />
            </div>
          </div>
        </motion.section>

        <motion.section
          ref={activitySectionRef}
          className="mt-4 px-4 sm:px-6"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduceMotion ? 0 : 0.5, delay: reduceMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
        >
          {/* Sem overflow-hidden aqui: o menu do filtro precisa passar da borda do cartão. */}
          <div className="rounded-[12px] border border-[#e3e3e3] bg-white shadow-[0_1px_0_rgba(26,26,26,0.07)]">
            <div className="flex items-center justify-between gap-4 border-b border-[#ebebeb] px-4 py-2.5 sm:px-5">
              <h2 className="text-[14px] font-semibold tracking-[-0.01em]">Atividade recente</h2>
              <DropdownFilter<ActivityStatusFilter>
                value={statusFilter}
                onChange={setStatusFilter}
                options={ACTIVITY_STATUS_OPTIONS}
                ariaLabel="Filtrar por status"
              />
            </div>
            <div className="divide-y divide-[#ebebeb] lg:hidden">
              {isLoading ? (
                Array.from({ length: 5 }, (_, index) => (
                  <div key={index} className="p-4">
                    <div className="h-3 w-36 animate-pulse rounded bg-[#e5e7eb]" />
                    <div className="mt-2 h-2.5 w-48 animate-pulse rounded bg-[#eef0f4]" />
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <div className="h-12 animate-pulse rounded-xl bg-[#f3f4f6]" />
                      <div className="h-12 animate-pulse rounded-xl bg-[#f3f4f6]" />
                    </div>
                  </div>
                ))
              ) : usePaymentActivities ? paginatedPaymentActivities.map((activity, index) => {
                const status = getSubscriptionStatus(activity.status);
                const identity = activity.user_id ? identitiesByUser.get(activity.user_id) : undefined;
                const name = identity?.name || activity.payer_name || activity.payer_email || "Assinante não identificado";
                const email = identity?.email || activity.payer_email;
                return (
                  <motion.article
                    key={`mobile-payment:${activity.id}`}
                    className="p-4 text-[#222220]"
                    initial={reduceMotion ? false : { opacity: 0, y: 7 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.28, delay: reduceMotion ? 0 : Math.min(index, 8) * 0.025 }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold">{name}</p>
                        {email && email !== name ? <p className="mt-1 truncate text-[10.5px] text-[#8f96a3]">{email}</p> : null}
                      </div>
                      <StatusBadge label={status.label} tone={status.tone} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                      <MobileActivityField label="Cobrança" value={`${formatChargeDay(activity.created_at)} · ${formatDate(activity.created_at)}`} />
                      <MobileActivityField label="Valor" value={activity.amount > 0 ? formatBRL(activity.amount) : "—"} strong />
                      <MobileActivityField label="Intervalo" value={activity.interval} />
                      <MobileActivityField label="Produto" value={getPlanLabel(activity.plan ?? "")} />
                      <MobileActivityField label="Pagamento" value={getPaymentMethodLabel(activity.payment_method)} wide />
                    </div>
                  </motion.article>
                );
              }) : paginatedSubscriptions.map((subscription, index) => {
                const status = getSubscriptionStatus(subscription.status);
                const identity = identitiesByUser.get(subscription.user_id);
                const eventAt = subscriptionEventAt(subscription);
                const chargeAt = subscription.next_charge_at || subscription.current_period_start || eventAt;
                const name = identity?.name || identity?.email || "Assinante não identificado";
                return (
                  <motion.article
                    key={`mobile-subscription:${subscription.id}`}
                    className="p-4 text-[#222220]"
                    initial={reduceMotion ? false : { opacity: 0, y: 7 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: reduceMotion ? 0 : 0.28, delay: reduceMotion ? 0 : Math.min(index, 8) * 0.025 }}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-semibold">{name}</p>
                        {identity?.name && identity.email ? <p className="mt-1 truncate text-[10.5px] text-[#8f96a3]">{identity.email}</p> : null}
                      </div>
                      <StatusBadge label={status.label} tone={status.tone} />
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2 text-[11px]">
                      <MobileActivityField label="Cobrança" value={`${formatChargeDay(chargeAt)} · ${formatDate(eventAt)}`} />
                      <MobileActivityField label="Valor" value={formatBRL(Number(subscription.amount ?? 0))} strong />
                      <MobileActivityField label="Intervalo" value={getBillingInterval(subscription)} />
                      <MobileActivityField label="Produto" value={getPlanLabel(subscription.plan)} />
                      <MobileActivityField label="Pagamento" value={getPaymentMethodLabel(subscription.payment_method)} wide />
                    </div>
                  </motion.article>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full border-collapse whitespace-nowrap text-left">
                <thead>
                  <tr className="bg-[#f7f7f7] text-[12px] font-medium text-[#616161]">
                    <th className="w-full py-2.5 pl-5 pr-3 font-medium">Assinante</th>
                    <th className="px-3 py-2.5 font-medium">Dia de cobrança</th>
                    <th className="px-3 py-2.5 font-medium">Intervalo</th>
                    <th className="px-3 py-2.5 font-medium">Valor</th>
                    <th className="px-3 py-2.5 font-medium">Produto</th>
                    <th className="px-3 py-2.5 font-medium">Pagamento</th>
                    <th className="py-2.5 pl-3 pr-5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? <ActivityTableSkeleton /> : usePaymentActivities ? paginatedPaymentActivities.map((activity, index) => {
                    const status = getSubscriptionStatus(activity.status);
                    const identity = activity.user_id ? identitiesByUser.get(activity.user_id) : undefined;
                    const name = identity?.name || activity.payer_name || activity.payer_email || "Assinante não identificado";
                    const email = identity?.email || activity.payer_email;
                    return (
                      <motion.tr
                        key={`payment:${activity.id}`}
                        className="border-t border-[#ebebeb] text-[12.5px] text-[#303030] transition-colors hover:bg-[#f7f7f7]"
                        initial={reduceMotion ? false : { opacity: 0, y: 7 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.32, delay: reduceMotion ? 0 : Math.min(index, 10) * 0.035 }}
                      >
                        <td className="w-full min-w-[150px] max-w-[150px] py-3 pl-5 pr-3" title={email && email !== name ? `${name} · ${email}` : name}>
                          <p className="truncate font-semibold">{name}</p>
                          {email && email !== name ? <p className="mt-1 truncate text-[11px] text-[#616161]">{email}</p> : null}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium">{formatChargeDay(activity.created_at)}</p>
                          <p className="mt-1 text-[11px] text-[#616161]">{formatDate(activity.created_at)} · {formatTime(activity.created_at)}</p>
                        </td>
                        <td className="px-3 py-3"><span className="rounded-[6px] bg-[#f1f1f1] px-2 py-1 text-[11.5px] font-medium text-[#4a4a4a]">{activity.interval}</span></td>
                        <td className="px-3 py-3 font-semibold">{activity.amount > 0 ? formatBRL(activity.amount) : "—"}</td>
                        <td className="px-3 py-3 font-medium">{getPlanLabel(activity.plan ?? "")}</td>
                        <td className="px-3 py-3"><p className="font-medium">{getPaymentMethodLabel(activity.payment_method)}</p></td>
                        <td className="py-3 pl-3 pr-5" title={`Status registrado: ${activity.status}`}><StatusBadge label={status.label} tone={status.tone} /></td>
                      </motion.tr>
                    );
                  }) : paginatedSubscriptions.map((subscription, index) => {
                    const status = getSubscriptionStatus(subscription.status);
                    const identity = identitiesByUser.get(subscription.user_id);
                    const eventAt = subscriptionEventAt(subscription);
                    const chargeAt = subscription.next_charge_at || subscription.current_period_start || eventAt;
                    return (
                      <motion.tr
                        key={subscription.id}
                        className="border-t border-[#ebebeb] text-[12.5px] text-[#303030] transition-colors hover:bg-[#f7f7f7]"
                        initial={reduceMotion ? false : { opacity: 0, y: 7 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: reduceMotion ? 0 : 0.32, delay: reduceMotion ? 0 : Math.min(index, 10) * 0.035 }}
                      >
                        <td className="w-full min-w-[150px] max-w-[150px] py-3 pl-5 pr-3" title={[identity?.name, identity?.email].filter(Boolean).join(" · ") || undefined}>
                          <p className="truncate font-semibold">{identity?.name || identity?.email || "Assinante não identificado"}</p>
                          {identity?.name && identity.email ? <p className="mt-1 truncate text-[11px] text-[#616161]">{identity.email}</p> : null}
                        </td>
                        <td className="px-3 py-3">
                          <p className="font-medium">{formatChargeDay(chargeAt)}</p>
                          <p className="mt-1 text-[11px] text-[#616161]">{formatDate(eventAt)} · {formatTime(eventAt)}</p>
                        </td>
                        <td className="px-3 py-3"><span className="rounded-[6px] bg-[#f1f1f1] px-2 py-1 text-[11.5px] font-medium text-[#4a4a4a]">{getBillingInterval(subscription)}</span></td>
                        <td className="px-3 py-3 font-semibold">{formatBRL(Number(subscription.amount ?? 0))}</td>
                        <td className="px-3 py-3 font-medium">{getPlanLabel(subscription.plan)}</td>
                        <td className="px-3 py-3">
                          <p className="font-medium">{getPaymentMethodLabel(subscription.payment_method)}</p>
                          {subscription.charge_attempts > 0 ? <p className="mt-1 text-[11px] text-[#616161]">{subscription.charge_attempts} tentativa{subscription.charge_attempts === 1 ? "" : "s"}</p> : null}
                        </td>
                        <td className="py-3 pl-3 pr-5" title={`Status registrado: ${subscription.status}`}>
                          <StatusBadge label={status.label} tone={status.tone} />
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {!isLoading && isError ? (
              <div className="grid min-h-40 place-items-center px-6 text-center text-[12px] text-[#9b3d3d]">
                Não foi possível carregar os dados do painel.
              </div>
            ) : null}
            {!isLoading && !isError && activityCount === 0 ? (
              <div className="grid min-h-40 place-items-center px-6 text-center text-[12px] text-[#777772]">
                Nenhuma assinatura encontrada neste período.
              </div>
            ) : null}
            {!isLoading && !isError && activityCount > 0 ? (
              <ActivityPagination
                page={activityPage}
                totalPages={activityTotalPages}
                totalItems={activityCount}
                pageSize={ACTIVITY_PAGE_SIZE}
                onPageChange={changeActivityPage}
              />
            ) : null}
          </div>
        </motion.section>
      </motion.div>
    </OldAdminShell>
  );
};

type SalesChartDatum = {
  label: string;
  vendas: number;
  receita: number;
  liquido: number;
};

const SalesChartModal = ({
  data,
  loading,
  periodLabel,
  hourly,
  totals,
  onClose,
}: {
  data: SalesChartDatum[];
  loading: boolean;
  periodLabel: string;
  hourly: boolean;
  totals: { sales: number; revenue: number; averageTicket: number };
  onClose: () => void;
}) => {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#171717]/28 p-4 backdrop-blur-[2px]"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onMouseDown={onClose}
    >
      <motion.section
        role="dialog"
        aria-modal="true"
        aria-label="Gráfico de vendas"
        className="w-full max-w-4xl overflow-hidden rounded-[18px] border border-[#e1e1dc] bg-white shadow-[0_24px_80px_rgba(20,20,16,0.2)]"
        initial={{ opacity: 0, y: 14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 10, scale: 0.98 }}
        transition={{ duration: 0.18 }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex items-start justify-between gap-4 border-b border-[#ededeb] px-5 py-4">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.1em] text-[#8d8d87]">Vendas</p>
            <h2 className="mt-1 text-[18px] font-semibold tracking-[-0.035em] text-[#171717]">Gráfico de vendas</h2>
            <p className="mt-1 text-[11px] text-[#8f8f89]">
              {hourly
                ? `Receita confirmada ${periodLabel}, hora a hora.`
                : `Receita confirmada ${periodLabel}, dia a dia.`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar gráfico"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#777772] transition hover:bg-[#f4f4f1] hover:text-[#171717]"
          >
            <X size={16} strokeWidth={1.8} />
          </button>
        </header>

        <div className="grid gap-4 px-5 py-5 lg:grid-cols-[1fr_210px]">
          <div className="min-h-[315px] min-w-0">
            {loading ? (
              <LoadingShimmer className="h-[315px] w-full rounded-[14px]" />
            ) : (
              <ResponsiveContainer width="100%" height={315}>
                <AreaChart data={data} margin={{ top: 12, right: 18, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="salesRevenueFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor="#5fb0e6" stopOpacity={0.22} />
                      <stop offset="100%" stopColor="#5fb0e6" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="salesNetFill" x1="0" x2="0" y1="0" y2="1">
                      <stop offset="5%" stopColor="#d4d4d4" stopOpacity={0.13} />
                      <stop offset="100%" stopColor="#d4d4d4" stopOpacity={0.01} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="#363636" vertical={false} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#a8a8a8", fontSize: 11 }}
                    minTickGap={14}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: "#a8a8a8", fontSize: 11 }}
                    tickFormatter={(value: number) => formatBRL(value).replace(",00", "")}
                    width={74}
                  />
                  <Tooltip
                    cursor={{ stroke: "#6a6a6a", strokeDasharray: "3 3" }}
                    formatter={(value: number | string, name: string) => [
                      formatBRL(Number(value ?? 0)),
                      name === "receita" ? "Receita" : "Líquido",
                    ]}
                    labelFormatter={(label: string) => (hourly ? `Às ${label}` : `Dia ${label}`)}
                    contentStyle={{
                      border: "1px solid #444444",
                      background: "#262626",
                      color: "#f1f1f1",
                      borderRadius: 12,
                      boxShadow: "0 12px 30px rgba(20,20,16,0.12)",
                      fontSize: 12,
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="liquido"
                    stroke="#d4d4d4"
                    strokeWidth={1.6}
                    fill="url(#salesNetFill)"
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                  <Area
                    type="monotone"
                    dataKey="receita"
                    stroke="#5fb0e6"
                    strokeWidth={2}
                    fill="url(#salesRevenueFill)"
                    dot={false}
                    activeDot={{ r: 4 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            )}
          </div>

          <aside className="grid gap-2 self-start">
            <SalesChartStat label="Vendas" value={totals.sales.toLocaleString("pt-BR")} />
            <SalesChartStat label="Receita" value={formatBRL(totals.revenue)} />
            <SalesChartStat label="Ticket médio" value={formatBRL(totals.averageTicket)} />
          </aside>
        </div>
      </motion.section>
    </motion.div>
  );
};

const SalesChartStat = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-[12px] border border-[#e8e8e4] bg-[#fbfbfa] px-4 py-3">
    <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#92928c]">{label}</p>
    <p className="mt-1 text-[17px] font-semibold tracking-[-0.03em] text-[#171717]">{value}</p>
  </div>
);

const WalletMetric = ({
  title,
  value,
  description,
  action,
  values,
  loading,
  previous,
  lowerIsBetter,
}: {
  title: string;
  value: number | null;
  description: string;
  action: string;
  values: number[];
  loading: boolean;
  previous?: number;
  lowerIsBetter?: boolean;
}) => {
  return (
    <article className="flex min-w-0 flex-col rounded-[12px] border border-[#e3e3e3] bg-white p-4 shadow-[0_1px_0_rgba(26,26,26,0.07)] sm:p-5">
      <p className="text-[14px] font-semibold tracking-[-0.01em]">{title}</p>
      <div className="mt-3 flex items-start justify-between gap-4">
        {loading ? (
          <LoadingShimmer className="h-8 w-40 sm:w-52" />
        ) : (
          <AnimatedMetricNumber
            value={value}
            format="currency"
            className="block whitespace-nowrap text-[28px] font-semibold leading-none tracking-[-0.04em] sm:text-[32px]"
          />
        )}
        <MiniLedger values={values} loading={loading} />
      </div>
      <PeriodChange value={value} previous={previous} format="currency" lowerIsBetter={lowerIsBetter} />
      {loading ? <LoadingShimmer className="mt-2 h-2.5 w-56 max-w-full" delay={0.08} /> : (
        <p className="mt-2 text-[12px] leading-[1.45] text-[#616161]">{description}</p>
      )}
      <div className="mt-auto pt-4">
        {loading ? <LoadingShimmer className="h-2.5 w-44" delay={0.15} /> : (
          <p className="border-t border-[#ebebeb] pt-3 text-[12px] font-medium text-[#4a4a4a]">{action}</p>
        )}
      </div>
    </article>
  );
};

const MiniLedger = ({ values, loading }: { values: number[]; loading: boolean }) => {
  const reduceMotion = useReducedMotion();
  if (loading) {
    return (
      <div className="flex h-[48px] w-[88px] shrink-0 items-end justify-between px-1 pb-1" aria-hidden="true">
        {Array.from({ length: 11 }, (_, index) => (
          <motion.span
            key={index}
            className="w-px origin-bottom bg-[#a6cae9]"
            initial={{ height: 8, opacity: 0.45 }}
            animate={reduceMotion ? undefined : { height: [8, 14 + (index % 4) * 4, 8], opacity: [0.45, 0.9, 0.45] }}
            transition={{ duration: 1.15, delay: index * 0.045, repeat: Infinity, ease: "easeInOut" }}
          />
        ))}
      </div>
    );
  }

  // Sem pontos bastantes para uma linha (é o caso de Hoje), não reserva espaço vazio.
  if (values.length < 2) return null;

  const max = Math.max(...values, 1);
  const points = values
    .map((value, index) => `${index * (72 / Math.max(values.length - 1, 1))},${34 - (value / max) * 22}`)
    .join(" ");

  return (
    <svg viewBox="0 0 76 42" className="h-[48px] w-[88px] shrink-0 overflow-visible" aria-hidden="true">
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
            stroke="#a6cae9"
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
        stroke="#45a1dc"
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

/** Quanto mudou em relação ao período anterior. A cor diz se foi bom, a seta diz o sentido. */
const PeriodChange = ({
  value,
  previous,
  format,
  lowerIsBetter = false,
}: {
  value: number | null;
  previous?: number;
  format: MetricFormat;
  lowerIsBetter?: boolean;
}) => {
  if (value === null || previous === undefined) return null;
  const isRate = format === "percent";
  // Taxa muda em pontos; valor sem base (zero ou negativo) não tem porcentagem.
  const change = isRate ? value - previous : variacao(value, previous);
  const direction = Math.sign(Math.round((value - previous) * 1000));
  const Arrow = direction > 0 ? ArrowUp : ArrowDown;
  const good = lowerIsBetter ? direction < 0 : direction > 0;
  const amount = Math.abs(change ?? 0) * 100;
  const text = `${amount.toLocaleString("pt-BR", { maximumFractionDigits: isRate ? 1 : 0 })}${isRate ? " p.p." : "%"}`;
  return (
    <p className="mt-2 flex flex-wrap items-center gap-x-2 text-[12px] leading-[1.45] text-[#616161]">
      {direction === 0 ? <span className="font-medium">Igual</span> : change !== null ? (
        <span className={`inline-flex items-center gap-0.5 font-medium ${good ? "text-[#0c5132]" : "text-[#8e1f0b]"}`}>
          <Arrow size={13} strokeWidth={2.2} aria-hidden="true" />
          <span className="sr-only">{direction > 0 ? "Subiu" : "Caiu"} </span>
          {text}
        </span>
      ) : null}
      <span>Antes: {formatMetricValue(previous, format)}</span>
    </p>
  );
};

const SummaryItem = ({
  icon: Icon,
  label,
  value,
  format,
  loading,
  previous,
  lowerIsBetter,
}: {
  icon: LucideIcon;
  label: string;
  value: number | null;
  format: MetricFormat;
  loading: boolean;
  previous?: number;
  lowerIsBetter?: boolean;
}) => (
  <article className="flex min-w-0 items-center justify-between gap-3 border-b border-[#ebebeb] px-4 py-3.5 last:border-b-0 sm:block sm:border-b-0 sm:border-r sm:px-5 sm:py-4 sm:last:border-r-0">
    <p className="flex min-w-0 items-center gap-2 text-[12.5px] font-medium text-[#616161]">
      <Icon size={16} strokeWidth={1.75} className="shrink-0" />
      <span className="truncate">{label}</span>
    </p>
    {loading ? <LoadingShimmer className="h-6 w-20 sm:mt-2" /> : (
      <div className="flex shrink-0 flex-col items-end sm:block">
        <AnimatedMetricNumber
          value={value}
          format={format}
          className="block whitespace-nowrap text-[18px] font-semibold tracking-[-0.03em] text-[#303030] sm:mt-2 sm:text-[22px]"
        />
        <PeriodChange value={value} previous={previous} format={format} lowerIsBetter={lowerIsBetter} />
      </div>
    )}
  </article>
);

const LoadingShimmer = ({ className, delay = 0 }: { className: string; delay?: number }) => {
  const reduceMotion = useReducedMotion();
  return (
    <span className={`relative block overflow-hidden rounded-sm bg-[#eeeeeb] ${className}`} aria-hidden="true">
      <motion.span
        className="absolute inset-y-0 w-1/2 bg-gradient-to-r from-transparent via-white/90 to-transparent"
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

const PanelRefreshIndicator = () => (
  <motion.div
    className="pointer-events-none absolute inset-x-0 top-0 z-30 h-px overflow-hidden bg-[#ededeb]"
    initial={{ opacity: 0 }}
    animate={{ opacity: 1 }}
    exit={{ opacity: 0 }}
  >
    <motion.span
      className="block h-full w-[28%] bg-gradient-to-r from-transparent via-[#292927] to-transparent"
      initial={{ x: "-120%" }}
      animate={{ x: "460%" }}
      transition={{ duration: 1.05, repeat: Infinity, ease: [0.4, 0, 0.2, 1] }}
    />
  </motion.div>
);

const ActivityTableSkeleton = () => (
  <>
    {Array.from({ length: 6 }, (_, rowIndex) => (
      <motion.tr
        key={rowIndex}
        className="border-t border-[#f2f2f0]"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.28, delay: rowIndex * 0.045 }}
      >
        <td className="px-3 py-3">
          <LoadingShimmer className="h-3 w-36" delay={rowIndex * 0.04} />
          <LoadingShimmer className="mt-2 h-2 w-44" delay={0.08 + rowIndex * 0.04} />
        </td>
        <td className="px-3 py-3">
          <LoadingShimmer className="h-3 w-14" delay={0.04 + rowIndex * 0.04} />
          <LoadingShimmer className="mt-2 h-2 w-28" delay={0.1 + rowIndex * 0.04} />
        </td>
        <td className="px-3 py-3"><LoadingShimmer className="h-6 w-16 rounded-full" delay={0.08 + rowIndex * 0.04} /></td>
        <td className="px-3 py-3"><LoadingShimmer className="h-3 w-16" delay={0.12 + rowIndex * 0.04} /></td>
        <td className="px-3 py-3"><LoadingShimmer className="h-3 w-20" delay={0.16 + rowIndex * 0.04} /></td>
        <td className="px-3 py-3"><LoadingShimmer className="h-3 w-24" delay={0.2 + rowIndex * 0.04} /></td>
        <td className="px-3 py-3"><LoadingShimmer className="h-6 w-16 rounded-full" delay={0.24 + rowIndex * 0.04} /></td>
      </motion.tr>
    ))}
  </>
);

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
      className="flex flex-col gap-3 rounded-b-[12px] border-t border-[#ebebeb] px-4 py-3 sm:px-5 sm:flex-row sm:items-center sm:justify-between"
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28 }}
    >
      <p className="text-[12px] text-[#616161]">
        Exibindo <span className="font-medium text-[#303030]">{rangeStart}–{rangeEnd}</span> de {totalItems} atividades
      </p>
      <div className="flex items-center gap-1" aria-label="Paginação das atividades">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page === 1}
          aria-label="Página anterior"
          className="grid h-7 w-7 place-items-center rounded-md border border-transparent text-[#6f6f69] transition hover:border-[#e4e4df] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronLeft size={13} strokeWidth={1.8} />
        </button>
        {firstVisiblePage > 1 ? <span className="px-1 text-[10px] text-[#9b9b95]">…</span> : null}
        {pages.map((pageNumber) => (
          <button
            key={pageNumber}
            type="button"
            onClick={() => onPageChange(pageNumber)}
            aria-current={pageNumber === page ? "page" : undefined}
            aria-label={`Página ${pageNumber}`}
            className={`grid h-7 min-w-7 place-items-center rounded-md px-1.5 text-[10px] font-semibold transition ${
              pageNumber === page
                ? "bg-[#303030] text-white"
                : "text-[#73736d] hover:bg-white hover:text-[#20201e]"
            }`}
          >
            {pageNumber}
          </button>
        ))}
        {firstVisiblePage + visiblePageCount - 1 < totalPages ? (
          <span className="px-1 text-[10px] text-[#9b9b95]">…</span>
        ) : null}
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page === totalPages}
          aria-label="Próxima página"
          className="grid h-7 w-7 place-items-center rounded-md border border-transparent text-[#6f6f69] transition hover:border-[#e4e4df] hover:bg-white disabled:cursor-not-allowed disabled:opacity-30"
        >
          <ChevronRight size={13} strokeWidth={1.8} />
        </button>
      </div>
    </motion.footer>
  );
};

const PERIOD_FILTER_OPTIONS: Array<{ value: "day" | "week" | "month"; label: string }> = [
  { value: "day", label: "Hoje" },
  { value: "week", label: "Semanal" },
  { value: "month", label: "Mensal" },
];

const shiftDateKey = (key: string, days: number) => {
  const date = new Date(`${key}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Hoje / Semanal / Mensal + Personalizado, em que se escolhe "de" e "até". */
const PeriodFilter = ({
  value,
  onChange,
}: {
  value: Period;
  onChange: (value: Period) => void;
}) => {
  const [open, setOpen] = useState(false);
  const [customOpen, setCustomOpen] = useState(false);
  const [alignLeft, setAlignLeft] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const todayKey = getBelemDateKey(new Date());
  const custom = parseCustomPeriod(value);
  const [from, setFrom] = useState(custom?.from ?? shiftDateKey(todayKey, -6));
  const [to, setTo] = useState(custom?.to ?? todayKey);

  const rangeDays = from && to ? listDateKeys(from <= to ? from : to, from <= to ? to : from).length : 0;
  const rangeError = !from || !to
    ? "Escolha as duas datas."
    : to > todayKey || from > todayKey
    ? "Não dá para escolher datas futuras."
    : from > to
    ? "A data inicial vem antes da final."
    : rangeDays >= MAX_CUSTOM_DAYS
    ? "Escolha no máximo 1 ano."
    : null;

  useEffect(() => {
    if (!open) return;
    // Sem espaço à esquerda (barra lateral ou borda do celular), o menu abre para a direita.
    const root = rootRef.current;
    const rect = root?.getBoundingClientRect();
    const areaLeft = root?.closest("main")?.getBoundingClientRect().left ?? 0;
    setAlignLeft(!!rect && rect.right - (customOpen ? 256 : 160) < areaLeft + 8);
  }, [open, customOpen]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const openMenu = () => {
    if (!open) {
      const current = parseCustomPeriod(value);
      setCustomOpen(!!current);
      if (current) {
        setFrom(current.from);
        setTo(current.to);
      }
    }
    setOpen(!open);
  };

  const applyCustom = () => {
    if (rangeError) return;
    onChange(makeCustomPeriod(from, to));
    setOpen(false);
  };

  const triggerLabel = custom
    ? formatRangeLabel(custom)
    : PERIOD_FILTER_OPTIONS.find((option) => option.value === value)?.label ?? "Hoje";

  const dateInputClass =
    "h-9 w-full min-w-0 rounded-[10px] border border-[#dfe5f2] bg-white px-2.5 text-[12.5px] font-medium text-[#20201e] outline-none transition focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563eb]/15";

  return (
    <div ref={rootRef} className="relative inline-flex">
      <motion.button
        type="button"
        onClick={openMenu}
        className="inline-flex h-10 min-w-[120px] items-center justify-between gap-2 rounded-[10px] border border-[#e3e3e3] bg-white px-3 text-[13px] font-medium text-[#303030] shadow-[0_1px_0_rgba(26,26,26,0.07)] outline-none transition hover:bg-[#f7f7f7] focus-visible:ring-2 focus-visible:ring-[#2563eb]/25"
        whileTap={{ scale: 0.97 }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Selecionar período"
      >
        <CalendarDays size={15} strokeWidth={1.75} className="shrink-0 text-[#4a4a4a]" />
        <span className="flex-1 truncate whitespace-nowrap text-left">{triggerLabel}</span>
        <ChevronDown size={12} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </motion.button>

      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className={`absolute top-[calc(100%+8px)] z-50 overflow-hidden rounded-[14px] border border-[#dfe5f2] bg-white p-1.5 shadow-[0_18px_38px_rgba(15,23,42,0.14)] ${
              alignLeft ? "left-0" : "right-0"
            } ${customOpen ? "w-[300px]" : "w-[160px]"}`}
            role="listbox"
          >
            {PERIOD_FILTER_OPTIONS.map((option) => {
              const selected = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex h-9 w-full items-center justify-between rounded-[10px] px-3 text-left text-[12px] font-semibold transition ${
                    selected ? "bg-[#eef4ff] text-[#2563EB]" : "text-[#565650] hover:bg-[#f7f8fb] hover:text-[#20201e]"
                  }`}
                  role="option"
                  aria-selected={selected}
                >
                  <span>{option.label}</span>
                  {selected ? <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" /> : null}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setCustomOpen((state) => !state)}
              className={`flex h-9 w-full items-center justify-between gap-2 rounded-[10px] px-3 text-left text-[12px] font-semibold transition ${
                custom || customOpen ? "bg-[#eef4ff] text-[#2563EB]" : "text-[#565650] hover:bg-[#f7f8fb] hover:text-[#20201e]"
              }`}
              role="option"
              aria-selected={!!custom}
              aria-expanded={customOpen}
            >
              <span className="inline-flex items-center gap-2">
                <CalendarDays size={13} />
                Personalizado
              </span>
              {custom ? (
                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
              ) : (
                <ChevronDown size={12} className={`transition-transform ${customOpen ? "rotate-180" : ""}`} />
              )}
            </button>

            {customOpen ? (
              <div className="mt-1.5 border-t border-[#eef0f5] px-1.5 pb-1 pt-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#8a8a84]">De</span>
                    <input
                      type="date"
                      value={from}
                      max={to || todayKey}
                      onChange={(event) => setFrom(event.target.value)}
                      className={dateInputClass}
                    />
                  </label>
                  <label className="min-w-0 space-y-1">
                    <span className="block text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#8a8a84]">Até</span>
                    <input
                      type="date"
                      value={to}
                      min={from || undefined}
                      max={todayKey}
                      onChange={(event) => setTo(event.target.value)}
                      className={dateInputClass}
                    />
                  </label>
                </div>
                <p className={`mt-2 min-h-[16px] text-[11px] ${rangeError ? "text-[#c2410c]" : "text-[#8a8a84]"}`}>
                  {rangeError ?? `${rangeDays} ${rangeDays === 1 ? "dia" : "dias"}`}
                </p>
                <button
                  type="button"
                  onClick={applyCustom}
                  disabled={!!rangeError}
                  className="mt-2 h-9 w-full rounded-[10px] bg-[#2563EB] text-[12.5px] font-semibold text-white transition hover:bg-[#1d4ed8] disabled:cursor-not-allowed disabled:bg-[#c7d2fe]"
                >
                  Aplicar
                </button>
              </div>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

type ActivityStatusFilter = "all" | "paid" | "pending" | "refunded";

const ACTIVITY_STATUS_OPTIONS: Array<{ value: ActivityStatusFilter; label: string }> = [
  { value: "all", label: "Todos" },
  { value: "paid", label: "Pago" },
  { value: "pending", label: "Pendente" },
  { value: "refunded", label: "Reembolsada" },
];

/** Usa o mesmo rótulo exibido no badge de status, para o filtro bater com o que se vê na tabela. */
const matchesActivityStatus = (status: string, filter: ActivityStatusFilter) => {
  if (filter === "all") return true;
  const { label } = getSubscriptionStatus(status);
  if (filter === "paid") return label === "Paga" || label === "Ativa";
  if (filter === "pending") return label === "Pendente";
  return label === "Reembolsada";
};

const DropdownFilter = <T extends string,>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
  ariaLabel: string;
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return;

    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      <motion.button
        type="button"
        onClick={() => setOpen((state) => !state)}
        className="inline-flex h-9 min-w-[96px] items-center justify-between gap-2 rounded-[10px] border border-[#e3e3e3] bg-white px-3 text-[13px] font-medium text-[#303030] shadow-[0_1px_0_rgba(26,26,26,0.07)] outline-none transition hover:bg-[#f7f7f7] focus-visible:ring-2 focus-visible:ring-[#2563eb]/25"
        whileTap={{ scale: 0.97 }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className="truncate">{current.label}</span>
        <ChevronDown size={12} className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`} />
      </motion.button>

      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -4, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.12 }}
            className="absolute right-0 top-[calc(100%+8px)] z-50 w-[132px] overflow-hidden rounded-[14px] border border-[#dfe5f2] bg-white p-1.5 shadow-[0_18px_38px_rgba(15,23,42,0.14)]"
            role="listbox"
          >
            {options.map((option) => {
              const selected = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`flex h-9 w-full items-center justify-between rounded-[10px] px-3 text-left text-[12px] font-semibold transition ${
                    selected
                      ? "bg-[#eef4ff] text-[#2563EB]"
                      : "text-[#565650] hover:bg-[#f7f8fb] hover:text-[#20201e]"
                  }`}
                  role="option"
                  aria-selected={selected}
                >
                  <span>{option.label}</span>
                  {selected ? <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" /> : null}
                </button>
              );
            })}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
};

const MobileActivityField = ({
  label,
  value,
  strong = false,
  wide = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
  wide?: boolean;
}) => (
  <div className={`min-w-0 rounded-xl border border-[#edf0f5] bg-[#f8fafc] px-3 py-2 ${wide ? "col-span-2" : ""}`}>
    <p className="text-[9px] font-semibold uppercase tracking-[0.08em] text-[#9aa3b2]">{label}</p>
    <p className={`mt-1 truncate text-[11px] text-[#343431] ${strong ? "font-bold" : "font-semibold"}`}>{value}</p>
  </div>
);

const StatusBadge = ({
  label,
  tone,
}: {
  label: string;
  tone: "success" | "danger" | "warning" | "neutral";
}) => {
  const toneClass = {
    success: "bg-[#f0faeb] text-[#65a64b]",
    danger: "bg-[#fff0f1] text-[#d9757c]",
    warning: "bg-[#fff7df] text-[#b47a18]",
    neutral: "bg-[#f2f2f0] text-[#777772]",
  }[tone];

  return (
    <motion.span
      className={`inline-flex rounded-full px-2.5 py-1 text-[10px] font-semibold ${toneClass}`}
      initial={{ opacity: 0, scale: 0.88 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
    >
      {label}
    </motion.span>
  );
};

export default AdminPainelPage;
