import { skipToken, useQuery } from "@tanstack/react-query";
import { BarChart3, Image, MessageCircle, Package, RefreshCw, type LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ROTA_DAS_CONFIGURACOES } from "@/lib/abasDasConfiguracoes";
import { contarUsoDoTilo } from "../../../supabase/functions/_shared/atlas-quota";
import { getPlanLimits, normalizePlanKey } from "../../../supabase/functions/_shared/plan-limits";
import { readAccessPlan } from "../../../supabase/functions/_shared/subscriptionAccess";
import { brasiliaUsageDay, utcUsageMonth } from "../../../supabase/functions/_shared/usagePeriods";

const nomesDosPlanos = { gratis: "Grátis", base: "Base", pro: "Pro", business: "Business" };
const numero = new Intl.NumberFormat("pt-BR");
const dataDaRenovacao = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const horaDaAtualizacao = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

const lerContagem = (resultado: PromiseSettledResult<{ count: number | null; error: unknown }>) =>
  resultado.status === "fulfilled" && !resultado.value.error ? resultado.value.count : null;

const carregarUso = async (userId: string) => {
  const agora = Date.now();
  const dia = brasiliaUsageDay(agora);
  const mes = utcUsageMonth(agora);
  const [plano, [tilo, imagens, ativos, novos]] = await Promise.all([
    readAccessPlan(supabase, userId, agora),
    Promise.allSettled([
      contarUsoDoTilo(supabase, userId, dia.start),
      supabase.from("ai_image_generations").select("id", { count: "exact", head: true })
        .eq("user_id", userId).gte("created_at", mes.start),
      supabase.from("user_publications").select("id", { count: "exact", head: true })
        .eq("user_id", userId).in("status", ["active", "published"]),
      supabase.from("user_publications").select("id", { count: "exact", head: true })
        .eq("user_id", userId).gte("created_at", mes.start),
    ]),
  ]);

  return {
    plano: plano === "go" ? "Go" : nomesDosPlanos[normalizePlanKey(plano)],
    limites: getPlanLimits(plano),
    usadas: {
      tilo: lerContagem(tilo),
      imagens: lerContagem(imagens),
      ativos: lerContagem(ativos),
      novos: lerContagem(novos),
    },
    renova: { dia: dia.reset, mes: mes.reset },
  };
};

const LinhaDeUso = ({ Icone, titulo, periodo, usadas, limite }: {
  Icone: LucideIcon;
  titulo: string;
  periodo: string;
  usadas: number | null;
  limite: number | null;
}) => {
  const cota = usadas !== null && limite !== null && limite > 0
    ? { usadas, limite, percentual: Math.min(usadas * 100 / limite, 100) }
    : null;
  const noLimite = cota !== null && cota.usadas >= cota.limite;

  return (
    <li className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:items-center sm:gap-5">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-700 dark:bg-white/[0.07] dark:text-zinc-200">
          <Icone size={17} strokeWidth={1.65} aria-hidden="true" />
        </span>
        <div>
          <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{titulo}</p>
          <p className="mt-0.5 text-xs leading-4 text-slate-600 dark:text-zinc-400">{periodo}</p>
        </div>
      </div>
      <div className="min-w-0 pl-11 sm:pl-0">
        {cota ? (
          <>
            <div className="mb-1.5 flex flex-wrap justify-between gap-x-2 gap-y-1 text-xs tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-zinc-100">
                {numero.format(cota.usadas)} de {numero.format(cota.limite)}
              </span>
              <span className={noLimite ? "text-red-700 dark:text-red-300" : "text-slate-600 dark:text-zinc-400"}>
                {noLimite ? "Limite atingido" : `${Math.floor(cota.percentual)}% usado`}
              </span>
            </div>
            <div
              role="progressbar"
              aria-label={titulo}
              aria-valuemin={0}
              aria-valuemax={cota.limite}
              aria-valuenow={Math.min(cota.usadas, cota.limite)}
              aria-valuetext={`${cota.usadas} de ${cota.limite} usados`}
              className="h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-white/10"
            >
              <div className={`h-full rounded-full ${noLimite ? "bg-red-600 dark:bg-red-400" : "bg-blue-600 dark:bg-blue-400"}`} style={{ width: `${cota.percentual}%` }} />
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-600 dark:text-zinc-400">
            {usadas === null ? "Consumo indisponível" : (
              <>
                <span className="font-semibold tabular-nums text-slate-900 dark:text-zinc-100">{numero.format(usadas)}</span>
                <span className="ml-2">{limite === 0 ? "Fora do seu plano" : "Sem limite"}</span>
              </>
            )}
          </p>
        )}
      </div>
    </li>
  );
};

const UsoDaConta = () => {
  const { user } = useAuth();
  const userId = user?.id;
  const consulta = useQuery({
    queryKey: ["uso-da-conta", userId],
    queryFn: userId ? () => carregarUso(userId) : skipToken,
    refetchInterval: 60_000,
  });
  const { data, dataUpdatedAt, isFetching, isError, isPending, refetch } = consulta;

  return (
    <div className="pt-5" aria-busy={isFetching}>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
        {data && (
          <Link
            to={`${ROTA_DAS_CONFIGURACOES}?tab=Plano`}
            className="inline-flex min-h-8 items-center rounded-md border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 dark:border-white/15 dark:text-zinc-200 dark:hover:bg-white/10"
          >
            Plano {data.plano}
          </Link>
        )}
        {userId && (
          <button
            type="button"
            onClick={() => void refetch()}
            disabled={isFetching}
            className="ml-auto inline-flex min-h-9 items-center gap-2 rounded-md px-2.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:opacity-60 dark:text-zinc-300 dark:hover:bg-white/10"
          >
            <RefreshCw size={14} aria-hidden="true" className={isFetching ? "animate-spin motion-reduce:animate-none" : undefined} />
            {isFetching ? "Atualizando…" : "Atualizar"}
          </button>
        )}
      </div>
      {!userId && <p className="mt-4 text-sm text-slate-600 dark:text-zinc-400">Entre na sua conta para acompanhar seu uso.</p>}
      {userId && isPending && <p role="status" className="mt-4 text-sm text-slate-600 dark:text-zinc-400">Carregando uso da conta…</p>}
      {isError && (
        <p role="status" className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-800 dark:bg-red-500/10 dark:text-red-200">
          {data ? "Não foi possível atualizar. Veja abaixo a última consulta." : "Não foi possível carregar seu uso. Tente atualizar."}
        </p>
      )}
      {data && (
        <>
          <section aria-labelledby="uso-ia" className="mt-6">
            <h2 id="uso-ia" className="text-base font-semibold text-slate-900 dark:text-zinc-100">Criação com IA</h2>
            <ul className="mt-2 divide-y divide-slate-100 border-y border-slate-100 dark:divide-white/10 dark:border-white/10">
              <LinhaDeUso Icone={MessageCircle} titulo="Mensagens com o Tilo" periodo={`Diário · reinicia em ${dataDaRenovacao.format(new Date(data.renova.dia))}`} usadas={data.usadas.tilo} limite={data.limites.atlasMessagesPerDay} />
              <LinhaDeUso Icone={Image} titulo="Imagens com IA" periodo={`Mensal · reinicia em ${dataDaRenovacao.format(new Date(data.renova.mes))}`} usadas={data.usadas.imagens} limite={data.limites.aiImagesPerMonth} />
            </ul>
          </section>
          <section aria-labelledby="uso-publicacoes" className="mt-7">
            <h2 id="uso-publicacoes" className="text-base font-semibold text-slate-900 dark:text-zinc-100">Mercado Livre</h2>
            <ul className="mt-2 divide-y divide-slate-100 border-y border-slate-100 dark:divide-white/10 dark:border-white/10">
              <LinhaDeUso Icone={BarChart3} titulo="Novas publicações" periodo={`Mensal · reinicia em ${dataDaRenovacao.format(new Date(data.renova.mes))}`} usadas={data.usadas.novos} limite={data.limites.mlPublicationsPerMonth} />
              <LinhaDeUso Icone={Package} titulo="Anúncios ativos" periodo="Em uso agora" usadas={data.usadas.ativos} limite={data.limites.mlActiveListings} />
            </ul>
          </section>
          <p className="mt-5 text-xs text-slate-600 dark:text-zinc-400">
            Última consulta às {horaDaAtualizacao.format(dataUpdatedAt)} · Horário de Brasília
          </p>
        </>
      )}
    </div>
  );
};

export default UsoDaConta;
