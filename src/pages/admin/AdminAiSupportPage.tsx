import { useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquareText,
  PenLine,
  Upload,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminPageLoading } from "@/components/admin/AdminPageLoading";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { fetchAllPages } from "@/lib/adminWalletFetch";
import {
  createHelpCategory,
  fetchHelpCenter,
  helpCenterErrorMessage,
  helpCenterKeys,
  saveHelpArticle,
  slugify,
  type HelpArticle,
  type HelpCategory,
} from "@/lib/helpCenter";
import { diffFaq, parseFaqMarkdown, type FaqChange, type FaqDiff } from "@/lib/helpCenterImport";
import { veloToast } from "@/components/ui/velo-toast";
import { cn } from "@/lib/utils";

/**
 * IA do suporte, só para acompanhar:
 * - gasto medido da support-assistant (support_ai_usage, um registro por chamada ao Gemini);
 * - situação (alerta quando ela falha por falta de crédito);
 * - FAQ: publica artigos na Central de Ajuda (help_articles). É a mesma fonte
 *   que a Velo mostra em /ajuda e que a IA consulta (search_help_articles).
 * O Google não informa o saldo por API: o saldo real fica no AI Studio.
 */

type UsageRow = Pick<Tables<"support_ai_usage">, "created_at" | "http_status" | "prompt_tokens" | "output_tokens" | "thinking_tokens" | "error">;

/**
 * Preço do gemini-3.8-flash (padrão pago, US$ por 1 milhão de tokens), conferido
 * em 12/12/2026 e válido até 31/12/2026. Revisar em jan/2027: as fontes divergem
 * sobre o preço depois disso. Pensamento conta como saída.
 */
const PRICE_INPUT_USD_PER_MTOK = 0.75;
const PRICE_OUTPUT_USD_PER_MTOK = 3.75;
const USD_TO_BRL = 5.0;
const AI_STUDIO_URL = "https://aistudio.google.com/";
const DOC_LIMIT = 60_000;

const formatBRL = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
const formatInt = (value: number) => value.toLocaleString("pt-BR");
const formatWhen = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }).format(new Date(iso)).replace(".", "");

const belemDayKey = (value: string | Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Belem", year: "numeric", month: "2-digit", day: "2-digit" }).format(
    typeof value === "string" ? new Date(value) : value,
  );

/** Erro de cota/crédito: 402 é saldo zerado; 429 com RESOURCE_EXHAUSTED costuma ser o mesmo caso. */
const isCreditError = (row: UsageRow) =>
  row.http_status === 402 || (row.http_status === 429 && /RESOURCE_EXHAUSTED|quota|billing|credit/i.test(row.error ?? ""));

const isMissingTable = (error: unknown) =>
  /support_ai_|does not exist|schema cache|PGRST205|42P01/i.test(error instanceof Error ? error.message : String((error as { message?: string })?.message ?? error));

/** Tabela ainda não criada (migration pendente): não adianta tentar de novo. */
const retryUnlessMissing = (count: number, error: unknown) => !isMissingTable(error) && count < 2;

const costOf = (row: UsageRow) =>
  ((row.prompt_tokens * PRICE_INPUT_USD_PER_MTOK + (row.output_tokens + row.thinking_tokens) * PRICE_OUTPUT_USD_PER_MTOK) / 1_000_000) * USD_TO_BRL;

const fetchUsage = async (sinceIso: string) =>
  fetchAllPages<UsageRow>((from, to) =>
    supabase
      .from("support_ai_usage")
      .select("created_at,http_status,prompt_tokens,output_tokens,thinking_tokens,error")
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: false })
      .range(from, to),
  );

const EMPTY_USAGE: UsageRow[] = [];

const AdminAiSupportPage = () => {
  const { user, loading } = useAuth();

  // Do mais antigo entre o início do mês e 14 dias atrás.
  const sinceIso = useMemo(() => {
    const monthStart = new Date(`${belemDayKey(new Date()).slice(0, 7)}-01T00:00:00-03:00`).getTime();
    return new Date(Math.min(monthStart, Date.now() - 13 * 86_400_000)).toISOString();
  }, []);

  const usageQuery = useQuery({
    queryKey: ["admin-ai-support-usage", sinceIso],
    enabled: !!user?.id,
    retry: retryUnlessMissing,
    queryFn: () => fetchUsage(sinceIso),
    refetchInterval: 60_000,
  });
  const usage = usageQuery.data ?? EMPTY_USAGE;
  const notReady = !!usageQuery.error && isMissingTable(usageQuery.error);

  const summary = useMemo(() => {
    const todayKey = belemDayKey(new Date());
    const monthKey = todayKey.slice(0, 7);
    let today = 0, month = 0, callsToday = 0, callsMonth = 0;
    const days = new Map<string, { calls: number; cost: number; errors: number }>();
    for (let i = 13; i >= 0; i--) days.set(belemDayKey(new Date(Date.now() - i * 86_400_000)), { calls: 0, cost: 0, errors: 0 });

    for (const row of usage) {
      const key = belemDayKey(row.created_at);
      const cost = costOf(row);
      const ok = row.http_status >= 200 && row.http_status < 300;
      if (key === todayKey) { today += cost; if (ok) callsToday += 1; }
      if (key.startsWith(monthKey)) { month += cost; if (ok) callsMonth += 1; }
      const day = days.get(key);
      if (day) { day.cost += cost; if (ok) day.calls += 1; else day.errors += 1; }
    }
    return { today, month, callsToday, callsMonth, days: [...days.entries()] };
  }, [usage]);

  // Situação: olha as chamadas mais recentes (a lista vem do mais novo para o mais antigo).
  const status = useMemo(() => {
    const last = usage[0];
    if (!last) return { tone: "idle" as const, title: "Sem respostas registradas ainda", detail: "Assim que a IA responder um ticket, o gasto aparece aqui." };
    if (isCreditError(last)) {
      return { tone: "danger" as const, title: "A IA parou: sem crédito no Google AI Studio", detail: `Última tentativa ${formatWhen(last.created_at)} falhou (HTTP ${last.http_status}). Adicione crédito no AI Studio para ela voltar a responder.` };
    }
    const recent = usage.slice(0, 20);
    const failures = recent.filter((row) => row.http_status >= 400).length;
    if (failures >= 5) {
      return { tone: "warn" as const, title: "A IA está falhando com frequência", detail: `${failures} das últimas ${recent.length} chamadas deram erro. Veja os detalhes no log da function support-assistant.` };
    }
    return { tone: "ok" as const, title: "Funcionando", detail: `Última resposta ${formatWhen(last.created_at)}.` };
  }, [usage]);

  if (loading) return <AdminPageLoading message="Carregando IA do suporte..." />;
  if (!user) return <Navigate to="/login" replace />;

  const usageLoading = usageQuery.isLoading;

  return (
    <AdminShell active="settings" userId={user.id} title="IA do suporte" subtitle="Situação e gasto da IA que responde os tickets, e o FAQ da Velo.">
      <div className="space-y-5 text-[#171715]" data-admin-native>
        {notReady ? (
          <div className="flex gap-3 rounded-[14px] border border-[#FDE7B2] bg-[#FFF7E6] p-4 text-[13px] text-[#92400E]">
            <AlertTriangle size={18} className="mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold">O gasto ainda não está sendo medido</p>
              <p className="mt-1 leading-5">
                Peça à Lovable para aplicar a migration <code className="rounded bg-white/70 px-1">0097_support_ai_usage</code> e fazer o deploy da function{" "}
                <code className="rounded bg-white/70 px-1">support-assistant</code>. O FAQ abaixo já funciona.
              </p>
            </div>
          </div>
        ) : (
          <StatusBanner {...status} loading={usageLoading} />
        )}

        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatCard icon={MessageSquareText} tone="green" label="Respostas hoje" loading={usageLoading}
            value={formatInt(summary.callsToday)} hint="Chamadas com sucesso" />
          <StatCard icon={MessageSquareText} tone="blue" label="Respostas no mês" loading={usageLoading}
            value={formatInt(summary.callsMonth)} hint="Chamadas com sucesso" />
          <StatCard icon={Coins} tone="indigo" label="Gasto hoje" loading={usageLoading}
            value={formatBRL(summary.today)} hint="Estimado pelos tokens" />
          <StatCard icon={Coins} tone="slate" label="Gasto no mês" loading={usageLoading}
            value={formatBRL(summary.month)} hint="Estimado pelos tokens" />
        </div>

        <DaysChart days={summary.days} loading={usageLoading} />

        <FaqPanel userId={user.id} />
      </div>
    </AdminShell>
  );
};

/* ---------------------------------------------------------------- partes */

const StatusBanner = ({ tone, title, detail, loading }: { tone: "ok" | "warn" | "danger" | "idle"; title: string; detail: string; loading: boolean }) => {
  const style = {
    ok: "border-[#CDEFD9] bg-[#F3FBF6] text-[#087443]",
    warn: "border-[#FDE7B2] bg-[#FFF7E6] text-[#92400E]",
    danger: "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]",
    idle: "border-[#E6EAF2] bg-white text-[#475569]",
  }[tone];
  const Icon = tone === "ok" ? CheckCircle2 : tone === "idle" ? MessageSquareText : AlertTriangle;
  return (
    <div className={cn("flex flex-col gap-3 rounded-[14px] border p-4 sm:flex-row sm:items-center sm:justify-between", style)}>
      <div className="flex gap-3">
        {loading ? <Loader2 size={18} className="mt-0.5 shrink-0 animate-spin" /> : <Icon size={18} className="mt-0.5 shrink-0" />}
        <div>
          <p className="text-[14px] font-semibold">{loading ? "Conferindo a IA…" : title}</p>
          {!loading ? <p className="mt-0.5 text-[12.5px] opacity-90">{detail}</p> : null}
        </div>
      </div>
      <a href={AI_STUDIO_URL} target="_blank" rel="noreferrer"
        className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-full border border-[#E2E8F0] bg-white px-4 text-[12.5px] font-semibold text-[#171715] transition hover:bg-[#F8FAFC]">
        Ver saldo no AI Studio <ExternalLink size={13} />
      </a>
    </div>
  );
};

type Tone = "blue" | "green" | "indigo" | "slate";
const toneStyle: Record<Tone, string> = {
  blue: "bg-[#EEF4FF] text-[#2563EB] ring-[#DCE7FF]",
  green: "bg-[#ECFDF3] text-[#16A34A] ring-[#CDEFD9]",
  indigo: "bg-[#EEF2FF] text-[#1E3A8A] ring-[#DCE2FB]",
  slate: "bg-[#F1F5F9] text-[#64748B] ring-[#E2E8F0]",
};

const StatCard = ({ icon: Icon, tone, label, value, hint, loading }: { icon: LucideIcon; tone: Tone; label: string; value: string; hint: string; loading: boolean }) => (
  <article className="flex min-w-0 items-center gap-3 rounded-[16px] border border-[#E6EAF2] bg-white p-3.5 sm:p-4">
    <span className={cn("hidden h-10 w-10 shrink-0 items-center justify-center rounded-[12px] ring-1 sm:flex", toneStyle[tone])}>
      <Icon size={19} strokeWidth={1.9} />
    </span>
    <div className="min-w-0">
      <p className="truncate text-[12.5px] font-medium text-[#64748B]">{label}</p>
      <p className="truncate text-[19px] font-semibold tracking-[-0.02em] tabular-nums sm:text-[21px]">{loading ? "…" : value}</p>
      <p className="truncate text-[11px] text-[#94A3B8]">{hint}</p>
    </div>
  </article>
);

const Panel = ({ title, children, action, description }: { title: string; children: React.ReactNode; action?: React.ReactNode; description?: React.ReactNode }) => (
  <section className="rounded-[16px] border border-[#E6EAF2] bg-white p-4 sm:p-5">
    <header className="mb-3 flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-[14px] font-semibold">{title}</h2>
      {action}
    </header>
    {description ? <p className="mb-3 text-[12px] leading-5 text-[#64748B]">{description}</p> : null}
    {children}
  </section>
);

type DayStat = { calls: number; cost: number; errors: number };

const weekdayShort = (key: string) =>
  new Intl.DateTimeFormat("pt-BR", { weekday: "short", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`)).replace(".", "");

/** Colunas por dia (mais antigo à esquerda). Tocar num dia mostra os números dele. */
const DaysChart = ({ days, loading }: { days: Array<[string, DayStat]>; loading: boolean }) => {
  const [picked, setPicked] = useState<string | null>(null);
  const totals = days.reduce((acc, [, d]) => ({ calls: acc.calls + d.calls, cost: acc.cost + d.cost, errors: acc.errors + d.errors }), { calls: 0, cost: 0, errors: 0 });
  const max = Math.max(1, ...days.map(([, d]) => d.calls + d.errors));
  const selectedKey = picked ?? days[days.length - 1]?.[0] ?? null;
  const selected = days.find(([key]) => key === selectedKey)?.[1];
  const empty = !loading && totals.calls + totals.errors === 0;

  return (
    <section className="rounded-[16px] border border-[#E6EAF2] bg-white p-4 sm:p-5">
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="text-[14px] font-semibold">Últimos 14 dias</h2>
          <p className="mt-0.5 text-[12px] text-[#94A3B8]">Respostas por dia</p>
        </div>
        <dl className="flex gap-5 text-right">
          <div>
            <dt className="text-[11px] text-[#94A3B8]">Respostas</dt>
            <dd className="text-[16px] font-semibold tabular-nums">{loading ? "…" : formatInt(totals.calls)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-[#94A3B8]">Gasto</dt>
            <dd className="text-[16px] font-semibold tabular-nums">{loading ? "…" : formatBRL(totals.cost)}</dd>
          </div>
          {totals.errors ? (
            <div>
              <dt className="text-[11px] text-[#94A3B8]">Erros</dt>
              <dd className="text-[16px] font-semibold tabular-nums text-[#B91C1C]">{formatInt(totals.errors)}</dd>
            </div>
          ) : null}
        </dl>
      </header>

      {loading ? (
        <div className="flex h-[168px] items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" /></div>
      ) : (
        <>
          <div className="relative">
            {empty ? (
              <p className="absolute inset-x-0 top-[42px] z-10 text-center text-[12.5px] text-[#94A3B8]">Nenhuma resposta registrada nesses dias.</p>
            ) : null}
            <div className="grid h-[120px] grid-cols-[repeat(14,minmax(0,1fr))] items-end gap-1 border-b border-[#E6EAF2] sm:gap-2">
              {days.map(([key, d]) => {
                const active = key === selectedKey;
                const okHeight = (d.calls / max) * 100;
                const errHeight = (d.errors / max) * 100;
                return (
                  <button key={key} type="button" onClick={() => setPicked(key)}
                    aria-label={`${key.slice(8, 10)}/${key.slice(5, 7)}: ${d.calls} respostas, ${formatBRL(d.cost)}`}
                    className="group flex h-full flex-col justify-end rounded-t-[6px] outline-none focus-visible:ring-2 focus-visible:ring-[#DCE7FF]">
                    {errHeight ? <span className="block w-full rounded-t-[4px] bg-[#FCA5A5]" style={{ height: `${errHeight}%` }} /> : null}
                    <span
                      className={cn(
                        "block w-full transition-colors",
                        errHeight ? "" : "rounded-t-[6px]",
                        d.calls ? (active ? "bg-[#2563EB]" : "bg-[#BFD3FB] group-hover:bg-[#93B4F6]") : active ? "bg-[#C7D2FE]" : "bg-[#EEF1F6]",
                      )}
                      style={{ height: d.calls ? `max(${okHeight}%, 4px)` : "4px" }}
                    />
                  </button>
                );
              })}
            </div>
            <div className="mt-1.5 grid grid-cols-[repeat(14,minmax(0,1fr))] gap-1 sm:gap-2">
              {days.map(([key], index) => (
                <span key={key} className={cn("text-center text-[10px] tabular-nums sm:text-[11px]", key === selectedKey ? "font-semibold text-[#2563EB]" : "text-[#94A3B8]", index % 2 === 1 && key !== selectedKey ? "max-sm:invisible" : "")}>
                  {key.slice(8, 10)}
                </span>
              ))}
            </div>
          </div>

          {selected && selectedKey ? (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-[12px] bg-[#F8FAFC] px-3.5 py-2.5 text-[12.5px]">
              <span className="font-semibold capitalize">{weekdayShort(selectedKey)}, {selectedKey.slice(8, 10)}/{selectedKey.slice(5, 7)}</span>
              <span className="flex gap-4 tabular-nums text-[#475569]">
                <span><strong className="font-semibold text-[#171715]">{formatInt(selected.calls)}</strong> resp.</span>
                <span><strong className="font-semibold text-[#171715]">{formatBRL(selected.cost)}</strong></span>
                {selected.errors ? <span className="text-[#B91C1C]">{selected.errors} erro{selected.errors > 1 ? "s" : ""}</span> : null}
              </span>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
};

const inputClass =
  "h-10 w-full rounded-[10px] border border-[#DDE3EE] bg-white px-3 text-[13px] text-[#171715] outline-none transition placeholder:text-[#A0A7B4] focus:border-[#2563EB] focus:ring-2 focus:ring-[#DCE7FF]";

type Draft = { categoryId: string; targetId: string; title: string; content: string };
const NEW_ARTICLE = "novo";
const EMPTY_CATEGORIES: HelpCategory[] = [];
const EMPTY_ARTICLES: HelpArticle[] = [];

/** Slug livre: se já existir, acrescenta -2, -3… */
const uniqueSlug = (title: string, taken: Set<string>) => {
  const base = slugify(title) || "faq";
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base.slice(0, 76)}-${n}`;
  return slug;
};

/**
 * FAQ = artigos da Central de Ajuda. Publicar aqui grava em help_articles, o
 * mesmo lugar que /ajuda mostra e que a IA pesquisa: uma fonte só.
 */
const FaqPanel = ({ userId }: { userId: string }) => {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [bulk, setBulk] = useState<{ fileName: string; diff: FaqDiff } | null>(null);

  const help = useQuery({
    queryKey: helpCenterKeys.admin,
    queryFn: () => fetchHelpCenter({ includeDrafts: true }),
  });
  const categories = help.data?.categories ?? EMPTY_CATEGORIES;
  const articles = help.data?.articles ?? EMPTY_ARTICLES;
  const categoryById = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);
  const recent = useMemo(
    () => [...articles].sort((a, b) => b.updated_at.localeCompare(a.updated_at)).slice(0, 4),
    [articles],
  );

  const publish = useMutation({
    mutationFn: async (d: Draft) => {
      const title = d.title.trim();
      const content = d.content.trim();
      if (!d.categoryId) throw new Error("Escolha a coleção da Central.");
      if (!title) throw new Error("Dê um título ao artigo.");
      if (!content) throw new Error("O texto está vazio.");
      if (content.length > DOC_LIMIT) throw new Error(`O texto passa de ${formatInt(DOC_LIMIT)} caracteres. Divida em mais de um artigo.`);
      const target = d.targetId !== NEW_ARTICLE ? articles.find((a) => a.id === d.targetId) : undefined;
      if (target) {
        await saveHelpArticle(
          { category_id: d.categoryId, slug: target.slug, title, summary: target.summary, content, keywords: target.keywords, status: "published", position: target.position },
          userId,
          target.id,
        );
        return "atualizado";
      }
      const inCategory = articles.filter((a) => a.category_id === d.categoryId);
      await saveHelpArticle(
        {
          category_id: d.categoryId,
          slug: uniqueSlug(title, new Set(articles.map((a) => a.slug))),
          title,
          summary: null,
          content,
          keywords: [],
          status: "published",
          position: inCategory.reduce((max, a) => Math.max(max, a.position), 0) + 1,
        },
        userId,
      );
      return "publicado";
    },
    onSuccess: (kind) => {
      veloToast.success(kind === "atualizado" ? "Artigo atualizado na Central de Ajuda." : "Artigo publicado na Central de Ajuda.");
      setDraft(null);
      void queryClient.invalidateQueries({ queryKey: helpCenterKeys.all });
    },
    onError: (error) => veloToast.error(helpCenterErrorMessage(error)),
  });

  const startDraft = (title = "", content = "") =>
    setDraft({ categoryId: categories[0]?.id ?? "", targetId: NEW_ARTICLE, title, content });

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!/\.(txt|md|markdown)$/i.test(file.name)) {
      veloToast.error("Envie um arquivo .txt ou .md. Para Word ou PDF, copie o texto e use \"Escrever\".");
      return;
    }
    const text = await file.text();
    const parsed = parseFaqMarkdown(text);
    // Arquivo no formato da Central (áreas e artigos com "###"): compara tudo.
    if (parsed.articles.length) {
      setBulk({ fileName: file.name, diff: diffFaq(parsed, categories, articles) });
      return;
    }
    // Texto solto: vira (ou substitui) um artigo.
    startDraft(file.name.replace(/\.(txt|md|markdown)$/i, ""), text);
  };

  return (
    <Panel
      title="FAQ da Velo"
      description={
        <>
          Envie o FAQ inteiro (o .md com as áreas e os artigos): a página compara com a <strong className="font-semibold text-[#334155]">Central de Ajuda</strong>, adiciona os tópicos novos e atualiza os que mudaram. O cliente vê em /ajuda e a IA do suporte responde com o mesmo texto. Artigo que não estiver no arquivo fica como está.
        </>
      }
      action={
        <div className="flex gap-2">
          <input ref={fileRef} type="file" accept=".txt,.md,.markdown,text/plain,text/markdown" className="hidden"
            onChange={(e) => { void onFile(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" disabled={!categories.length} onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2563EB] px-3.5 text-[12.5px] font-semibold text-white transition hover:bg-[#1D4ED8] disabled:bg-[#C7D2FE]">
            <Upload size={14} /> <span className="hidden sm:inline">Enviar arquivo</span><span className="sm:hidden">Arquivo</span>
          </button>
          <button type="button" disabled={!categories.length} onClick={() => startDraft()}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border border-[#DDE3EE] bg-white px-3.5 text-[12.5px] font-semibold text-[#171715] transition hover:bg-[#F8FAFC] disabled:opacity-50">
            <PenLine size={14} /> Escrever
          </button>
        </div>
      }
    >
      {help.isLoading ? (
        <div className="flex h-24 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-[#2563EB]" /></div>
      ) : help.isError ? (
        <p className="text-[13px] text-[#B91C1C]">{helpCenterErrorMessage(help.error)}</p>
      ) : (
        <>
          <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">Atualizados por último</p>
          <ul className="divide-y divide-[#EEF1F6]">
            {recent.map((article) => (
              <RecentArticle key={article.id} article={article} category={categoryById.get(article.category_id)} />
            ))}
          </ul>
          <Link to="/admin/central-de-ajuda" className="mt-3 inline-flex text-[12.5px] font-semibold text-[#2563EB] hover:underline">
            Ver e organizar todos os {formatInt(articles.length)} artigos na Central de ajuda →
          </Link>
        </>
      )}

      {draft ? (
        <PublishModal
          draft={draft}
          setDraft={setDraft}
          categories={categories}
          articles={articles}
          busy={publish.isPending}
          onPublish={() => publish.mutate(draft)}
        />
      ) : null}

      {bulk ? (
        <ImportModal
          fileName={bulk.fileName}
          diff={bulk.diff}
          categories={categories}
          articles={articles}
          userId={userId}
          onClose={() => setBulk(null)}
          onDone={() => {
            setBulk(null);
            void queryClient.invalidateQueries({ queryKey: helpCenterKeys.all });
          }}
        />
      ) : null}
    </Panel>
  );
};

/* ------------------------------------------------- envio do FAQ inteiro */

type Pending = Exclude<FaqChange, { kind: "igual" }>;
const changeKey = (c: FaqChange) => `${c.kind}:${c.article.slug}`;

const ImportModal = ({
  fileName,
  diff,
  categories,
  articles,
  userId,
  onClose,
  onDone,
}: {
  fileName: string;
  diff: FaqDiff;
  categories: HelpCategory[];
  articles: HelpArticle[];
  userId: string;
  onClose: () => void;
  onDone: () => void;
}) => {
  const pending = useMemo(() => diff.changes.filter((c): c is Pending => c.kind !== "igual"), [diff]);
  const same = diff.changes.filter((c) => c.kind === "igual");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(pending.map(changeKey)));
  const [open, setOpen] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const categoryTitle = (slug: string) =>
    categories.find((c) => c.slug === slug)?.title ?? diff.newCategories.find((c) => c.slug === slug)?.title ?? slug;
  const count = (kind: FaqChange["kind"]) => diff.changes.filter((c) => c.kind === kind).length;
  const chosen = pending.filter((c) => selected.has(changeKey(c)));

  const toggle = (key: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const apply = async () => {
    if (!chosen.length || progress) return;
    setProgress({ done: 0, total: chosen.length });
    const failures: string[] = [];
    try {
      // Áreas novas usadas pelo que foi marcado.
      const categoryIds = new Map(categories.map((c) => [c.slug, c.id]));
      let nextCategoryPosition = categories.reduce((max, c) => Math.max(max, c.position), 0) + 1;
      for (const cat of diff.newCategories) {
        if (!chosen.some((c) => c.categorySlug === cat.slug)) continue;
        const id = await createHelpCategory({ slug: cat.slug, title: cat.title, description: null, icon: null, section: "Central de ajuda", featured: false, position: nextCategoryPosition++ });
        categoryIds.set(cat.slug, id);
      }

      const nextPosition = new Map<string, number>();
      const positionAtEnd = (categoryId: string) => {
        const value = nextPosition.get(categoryId) ?? articles.filter((a) => a.category_id === categoryId).reduce((max, a) => Math.max(max, a.position), 0) + 1;
        nextPosition.set(categoryId, value + 1);
        return value;
      };
      const takenSlugs = new Set(articles.map((a) => a.slug));

      for (const [index, change] of chosen.entries()) {
        const categoryId = categoryIds.get(change.categorySlug);
        try {
          if (!categoryId) throw new Error("área não encontrada");
          const { article } = change;
          if (change.kind === "novo") {
            const slug = uniqueSlug(article.slug, takenSlugs);
            takenSlugs.add(slug);
            await saveHelpArticle(
              { category_id: categoryId, slug, title: article.title, summary: article.summary, content: change.content, keywords: [], status: article.status, position: positionAtEnd(categoryId) },
              userId,
            );
          } else {
            const { current } = change;
            await saveHelpArticle(
              {
                category_id: categoryId,
                slug: current.slug,
                title: article.title,
                summary: article.summary ?? current.summary,
                content: change.content,
                keywords: current.keywords,
                status: article.status,
                position: categoryId === current.category_id ? current.position : positionAtEnd(categoryId),
              },
              userId,
              current.id,
            );
          }
        } catch (error) {
          failures.push(`${change.article.title}: ${helpCenterErrorMessage(error)}`);
        }
        setProgress({ done: index + 1, total: chosen.length });
      }
    } catch (error) {
      failures.push(helpCenterErrorMessage(error));
    }

    const ok = chosen.length - failures.length;
    if (failures.length) {
      veloToast.error(`${ok} de ${chosen.length} aplicados. Falhou: ${failures.slice(0, 2).join("; ")}${failures.length > 2 ? "…" : ""}`);
    } else {
      veloToast.success(`FAQ atualizado: ${chosen.filter((c) => c.kind === "novo").length} novos e ${chosen.filter((c) => c.kind === "alterado").length} atualizados.`);
    }
    onDone();
  };

  const untouched = diff.untouched.length;

  return (
    <Modal title="Atualizar o FAQ da Velo" onClose={progress ? () => undefined : onClose}>
      <p className="-mt-1 mb-3 truncate text-[12px] text-[#94A3B8]">{fileName} · {formatInt(diff.changes.length)} artigos no arquivo</p>

      <div className="grid grid-cols-3 gap-2">
        <CountTile label="Novos" value={count("novo")} tone="green" />
        <CountTile label="Alterados" value={count("alterado")} tone="blue" />
        <CountTile label="Iguais" value={count("igual")} tone="slate" />
      </div>
      {untouched ? (
        <p className="mt-2 text-[12px] text-[#64748B]">
          {untouched === 1 ? "1 artigo da Central não está no arquivo e fica como está." : `${formatInt(untouched)} artigos da Central não estão no arquivo e ficam como estão.`}
        </p>
      ) : null}

      {diff.newCategories.length ? (
        <Notice tone="blue">Áreas novas que serão criadas: {diff.newCategories.map((c) => c.title).join(", ")}.</Notice>
      ) : null}
      {diff.withoutCategory.length ? (
        <Notice tone="amber">Sem área definida, não entram: {diff.withoutCategory.map((a) => a.title).join(", ")}. Coloque-os abaixo de uma linha "## Categoria: …".</Notice>
      ) : null}

      {pending.length ? (
        <>
          <div className="mb-1.5 mt-4 flex items-center justify-between">
            <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">O que vai mudar</p>
            <button type="button" disabled={!!progress} className="text-[12px] font-semibold text-[#2563EB] disabled:opacity-50"
              onClick={() => setSelected(chosen.length === pending.length ? new Set() : new Set(pending.map(changeKey)))}>
              {chosen.length === pending.length ? "Desmarcar todos" : "Marcar todos"}
            </button>
          </div>
          <ul className="divide-y divide-[#EEF1F6] rounded-[12px] border border-[#E6EAF2]">
            {pending.map((change) => {
              const key = changeKey(change);
              const isOpen = open === key;
              return (
                <li key={key} className="px-3 py-2.5">
                  <div className="flex items-start gap-3">
                    <input type="checkbox" checked={selected.has(key)} onChange={() => toggle(key)} disabled={!!progress}
                      aria-label={`Aplicar ${change.article.title}`} className="mt-1 h-4 w-4 shrink-0 accent-[#2563EB]" />
                    <button type="button" onClick={() => setOpen(isOpen ? null : key)} className="min-w-0 flex-1 text-left">
                      <span className="block text-[13px] font-medium leading-5">{change.article.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-[#94A3B8]">
                        <span className={cn("rounded-full px-1.5 py-px font-semibold", change.kind === "novo" ? "bg-[#ECFDF3] text-[#087443]" : "bg-[#EEF4FF] text-[#2563EB]")}>
                          {change.kind === "novo" ? "Novo" : `Muda: ${change.fields.join(", ")}`}
                        </span>
                        {categoryTitle(change.categorySlug)}
                        <span className="text-[#2563EB]">· {isOpen ? "fechar" : "ver texto"}</span>
                      </span>
                    </button>
                  </div>
                  {isOpen ? <ChangePreview change={change} /> : null}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <Notice tone="green">Tudo igual: a Central já está com o texto deste arquivo.</Notice>
      )}

      {same.length ? (
        <details className="mt-3 text-[12px] text-[#64748B]">
          <summary className="cursor-pointer font-medium">Ver os {formatInt(same.length)} iguais</summary>
          <p className="mt-1.5 leading-5">{same.map((c) => c.article.title).join(" · ")}</p>
        </details>
      ) : null}
      {diff.ignored.length ? (
        <p className="mt-2 text-[11.5px] text-[#94A3B8]">Trechos que não são artigo foram ignorados: {diff.ignored.join(" · ")}.</p>
      ) : null}

      <div className="sticky bottom-0 -mx-4 -mb-4 mt-4 flex items-center justify-between gap-3 border-t border-[#EEF1F6] bg-white px-4 py-3 sm:-mx-5 sm:-mb-5 sm:px-5">
        <span className="text-[12px] text-[#64748B]">
          {progress ? `Aplicando ${progress.done} de ${progress.total}…` : `${chosen.length} de ${pending.length} marcados`}
        </span>
        <div className="flex gap-2">
          <button type="button" onClick={onClose} disabled={!!progress} className="h-9 rounded-full px-4 text-[12.5px] font-medium text-[#64748B] hover:bg-[#F1F5F9] disabled:opacity-50">Cancelar</button>
          <button type="button" onClick={() => void apply()} disabled={!chosen.length || !!progress}
            className="inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full bg-[#2563EB] px-4 text-[12.5px] font-semibold text-white hover:bg-[#1D4ED8] disabled:bg-[#C7D2FE]">
            {progress ? <Loader2 size={14} className="animate-spin" /> : null} Aplicar {chosen.length || ""}
          </button>
        </div>
      </div>
    </Modal>
  );
};

const CountTile = ({ label, value, tone }: { label: string; value: number; tone: "green" | "blue" | "slate" }) => (
  <div className={cn("rounded-[12px] px-3 py-2", { green: "bg-[#ECFDF3] text-[#087443]", blue: "bg-[#EEF4FF] text-[#1D4ED8]", slate: "bg-[#F1F5F9] text-[#475569]" }[tone])}>
    <p className="text-[20px] font-semibold leading-6 tabular-nums">{formatInt(value)}</p>
    <p className="text-[11.5px] font-medium">{label}</p>
  </div>
);

const Notice = ({ tone, children }: { tone: "blue" | "amber" | "green"; children: React.ReactNode }) => (
  <p className={cn("mt-3 rounded-[10px] px-3 py-2 text-[12px] leading-5", { blue: "bg-[#EEF4FF] text-[#1E3A8A]", amber: "bg-[#FFF7E6] text-[#92400E]", green: "bg-[#ECFDF3] text-[#087443]" }[tone])}>
    {children}
  </p>
);

/** Linhas que não existem no outro texto ficam marcadas (vermelho no atual, verde no novo). */
const TextBox = ({ label, title, summary, content, tone, compareWith }: { label: string; title: string; summary: string | null; content: string; tone: "old" | "new"; compareWith?: string }) => {
  const other = compareWith === undefined ? null : new Set(compareWith.split("\n").map((line) => line.trim()));
  return (
  <div className={cn("min-w-0 rounded-[10px] border p-2.5", tone === "old" ? "border-[#E6EAF2] bg-[#F8FAFC]" : "border-[#DCE7FF] bg-[#F7FAFF]")}>
    <p className="mb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#94A3B8]">{label}</p>
    <p className="text-[12.5px] font-semibold">{title}</p>
    {summary ? <p className="mt-1 text-[12px] italic text-[#64748B]">{summary}</p> : null}
    <div className="mt-1.5 max-h-56 overflow-y-auto overflow-x-hidden whitespace-pre-wrap break-words text-[12px] leading-5 text-[#334155]">
      {content.split("\n").map((line, index) => {
        const changed = other !== null && line.trim() !== "" && !other.has(line.trim());
        return (
          <div key={index} className={cn(changed && (tone === "old" ? "rounded bg-[#FEE2E2] px-1 text-[#991B1B]" : "rounded bg-[#DCFCE7] px-1 text-[#14532D]"))}>
            {line || "\u00a0"}
          </div>
        );
      })}
    </div>
  </div>
  );
};

const ChangePreview = ({ change }: { change: Pending }) => (
  <div className={cn("ml-7 mt-2 grid gap-2", change.kind === "alterado" ? "sm:grid-cols-2" : "")}>
    {change.kind === "alterado" ? (
      <TextBox label="Hoje na Velo" title={change.current.title} summary={change.current.summary} content={change.current.content} tone="old" compareWith={change.content} />
    ) : null}
    <TextBox label={change.kind === "alterado" ? "Como vai ficar" : "Artigo novo"} title={change.article.title}
      summary={change.article.summary ?? (change.kind === "alterado" ? change.current.summary : null)} content={change.content} tone="new"
      compareWith={change.kind === "alterado" ? change.current.content : undefined} />
  </div>
);

const RecentArticle = ({ article, category }: { article: HelpArticle; category?: HelpCategory }) => {
  const published = article.status === "published";
  const content = (
    <>
      <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px]", published ? "bg-[#EEF4FF] text-[#2563EB]" : "bg-[#F1F5F9] text-[#94A3B8]")}>
        <FileText size={17} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-medium">{article.title}</span>
        <span className="block truncate text-[11.5px] text-[#94A3B8]">
          {category?.title ?? "Sem coleção"} · {formatWhen(article.updated_at)}
        </span>
      </span>
      <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", published ? "bg-[#ECFDF3] text-[#087443]" : "bg-[#F1F5F9] text-[#64748B]")}>
        {published ? "Publicado" : "Rascunho"}
      </span>
    </>
  );
  return (
    <li>
      {published && category ? (
        <a href={`/ajuda/${category.slug}/${article.slug}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 py-2.5 transition hover:opacity-80">
          {content}
        </a>
      ) : (
        <div className="flex items-center gap-3 py-2.5">{content}</div>
      )}
    </li>
  );
};

const PublishModal = ({
  draft,
  setDraft,
  categories,
  articles,
  busy,
  onPublish,
}: {
  draft: Draft;
  setDraft: (d: Draft | null) => void;
  categories: HelpCategory[];
  articles: HelpArticle[];
  busy: boolean;
  onPublish: () => void;
}) => {
  const inCategory = articles.filter((a) => a.category_id === draft.categoryId);
  const target = inCategory.find((a) => a.id === draft.targetId);
  return (
    <Modal title={target ? "Atualizar artigo da Central" : "Publicar na Central de Ajuda"} onClose={() => setDraft(null)}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-[12.5px] font-medium text-[#334155]">
            Coleção
            <select value={draft.categoryId} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value, targetId: NEW_ARTICLE })}
              className={cn(inputClass, "mt-1.5")}>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>
          </label>
          <label className="block text-[12.5px] font-medium text-[#334155]">
            Artigo
            <select value={draft.targetId}
              onChange={(e) => {
                const chosen = inCategory.find((a) => a.id === e.target.value);
                setDraft({ ...draft, targetId: e.target.value, title: chosen && !draft.title.trim() ? chosen.title : draft.title });
              }}
              className={cn(inputClass, "mt-1.5")}>
              <option value={NEW_ARTICLE}>Novo artigo</option>
              {inCategory.map((a) => <option key={a.id} value={a.id}>Substituir: {a.title}</option>)}
            </select>
          </label>
        </div>
        <label className="block text-[12.5px] font-medium text-[#334155]">
          Título
          <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={160}
            placeholder="Ex.: Como funciona o envio" className={cn(inputClass, "mt-1.5")} />
        </label>
        <label className="block text-[12.5px] font-medium text-[#334155]">
          Texto <span className="font-normal text-[#94A3B8]">(aceita Markdown: ## título, - lista, **negrito**)</span>
          <textarea value={draft.content} onChange={(e) => setDraft({ ...draft, content: e.target.value })}
            placeholder={"## Pergunta\nResposta..."}
            className="mt-1.5 h-[40vh] w-full resize-none rounded-[10px] border border-[#DDE3EE] bg-white p-3 font-mono text-[12.5px] leading-5 text-[#171715] outline-none focus:border-[#2563EB] focus:ring-2 focus:ring-[#DCE7FF]" />
        </label>
        {target ? (
          <p className="rounded-[10px] bg-[#FFF7E6] px-3 py-2 text-[12px] text-[#92400E]">
            O texto de "{target.title}" será trocado por este, e o artigo fica publicado.
          </p>
        ) : null}
        <div className="flex items-center justify-between gap-3">
          <span className={cn("text-[11.5px]", draft.content.length > DOC_LIMIT ? "text-[#B91C1C]" : "text-[#94A3B8]")}>
            {formatInt(draft.content.length)} caracteres
          </span>
          <div className="flex gap-2">
            <button type="button" onClick={() => setDraft(null)} className="h-9 rounded-full px-4 text-[12.5px] font-medium text-[#64748B] hover:bg-[#F1F5F9]">Cancelar</button>
            <button type="button" onClick={onPublish} disabled={busy}
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#2563EB] px-4 text-[12.5px] font-semibold text-white hover:bg-[#1D4ED8] disabled:bg-[#C7D2FE]">
              {busy ? <Loader2 size={14} className="animate-spin" /> : null} {target ? "Atualizar" : "Publicar"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};

const Modal = ({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) => (
  <div className="fixed inset-0 z-50 flex items-end justify-center bg-[#0F172A]/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onClick={onClose} data-admin-native>
    <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
      className="max-h-[94dvh] w-full max-w-[720px] overflow-y-auto rounded-t-[18px] bg-white p-4 shadow-[0_24px_60px_rgba(15,23,42,0.2)] sm:rounded-[18px] sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3 className="truncate text-[15px] font-semibold text-[#171715]">{title}</h3>
        <button type="button" onClick={onClose} aria-label="Fechar" className="flex h-8 w-8 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9]">
          <X size={17} />
        </button>
      </div>
      {children}
    </div>
  </div>
);

export default AdminAiSupportPage;
