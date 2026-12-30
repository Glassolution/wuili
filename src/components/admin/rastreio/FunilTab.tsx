import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AtShimmer } from "@/components/admin/AdminAtelier";
import { supabase } from "@/integrations/supabase/client";
import { RasAviso, RasCabeca, RasCorpo, RasInfo, RasLinhasCarregando, RasNome, RasNumeros, RasSelect, RasTabela } from "./RasUi";
import { int, isTimeout } from "@/lib/adminRastreioAcessos";

/*
  Funil POR COORTE: só pessoas que criaram conta no período e ainda não
  assinavam antes. As consultas do funil e da origem passam do tempo limite
  do banco em períodos longos (medido em 03/12/2026: funil até 7 dias, origem
  até 3 dias), por isso os períodos oferecidos aqui são curtos.
*/

type EtapaRow = { ordem: number; etapa: string; definicao: string; pessoas: number; nao_precisava: number; medicao_desde: string | null };
type EntradaRow = { total: number; via_landing: number; direto: number };
type PagouRow = { pagaram: number; ativaram: number; horas_medias: number | null; reembolsos: number };
type ErroRow = { tipo: string; motivo: string; ocorrencias: number; pessoas: number };

// 30 e 90 dias voltaram em 03/12/2026, depois que as RPCs de coorte foram otimizadas (90 d ≈ 1 s).
type Dias = "1" | "3" | "7" | "30" | "90";
const PERIODOS: Array<{ value: Dias; label: string }> = [
  { value: "1", label: "Últimas 24 horas" },
  { value: "3", label: "Últimos 3 dias" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "30", label: "Últimos 30 dias" },
  { value: "90", label: "Últimos 90 dias" },
];
const BASE_MINIMA = 30; // abaixo disso não mostramos porcentagem

const ORIGENS = [
  { value: "", label: "Todas" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "google", label: "Google" },
  { value: "direto", label: "Direto" },
];
const APARELHOS = [
  { value: "", label: "Todos" },
  { value: "mobile", label: "Celular" },
  { value: "desktop", label: "Computador" },
];
const NAVEGADORES = [
  { value: "", label: "Todos" },
  { value: "interno", label: "Dentro de app" },
  { value: "normal", label: "Navegador normal" },
];

const FASES = [
  { titulo: "Chegada", de: 1, ate: 3 },
  { titulo: "Primeiros passos", de: 4, ate: 7 },
  { titulo: "Mercado Livre e anúncio", de: 8, ate: 10 },
  { titulo: "Pagamento", de: 11, ate: 13 },
  { titulo: "Resultado", de: 14, ate: 15 },
];

const pct = (a: number, base: number, casas = 0) => `${((a / base) * 100).toFixed(casas).replace(".", ",")}%`;
const pctOuNada = (a: number, base: number) => (base >= BASE_MINIMA ? pct(a, base) : null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- RPCs do rastreio ainda não estão nos tipos gerados
const rpc = (name: string, args: Record<string, unknown>) => (supabase as any).rpc(name, args);

const FunilTab = () => {
  const [dias, setDias] = useState<Dias>("7");
  const [origem, setOrigem] = useState("");
  const [aparelho, setAparelho] = useState("");
  const [navegador, setNavegador] = useState("");
  const [comparar, setComparar] = useState(false);
  const days = Number(dias);

  const args = { p_days: days, p_origem: origem || null, p_device: aparelho || null, p_browser: navegador || null };

  const atual = useQuery({
    queryKey: ["admin-funil-coorte", days, origem, aparelho, navegador],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_cohort_funnel", { ...args, p_offset_days: 0 });
      if (error) throw error;
      return (data ?? []) as EtapaRow[];
    },
    retry: (count, error) => !isTimeout(error) && count < 1,
    staleTime: 60_000,
  });
  const anterior = useQuery({
    enabled: comparar,
    queryKey: ["admin-funil-coorte-ant", days, origem, aparelho, navegador],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_cohort_funnel", { ...args, p_offset_days: days });
      if (error) throw error;
      return (data ?? []) as EtapaRow[];
    },
    retry: false,
    staleTime: 60_000,
  });
  const entrada = useQuery({
    queryKey: ["admin-funil-entrada", days],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_cohort_entry", { p_days: days, p_offset_days: 0 });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as EntradaRow | null;
    },
    retry: false,
    staleTime: 60_000,
  });
  const pagou = useQuery({
    queryKey: ["admin-pagou-sem-vendedor-coorte", days],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_paid_without_seller_cohort", { p_days: days });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as PagouRow | null;
    },
    staleTime: 60_000,
  });
  const erros = useQuery({
    queryKey: ["admin-erros", days],
    queryFn: async () => {
      const { data, error } = await rpc("rpc_admin_error_breakdown", { p_days: days });
      if (error) throw error;
      return (data ?? []) as ErroRow[];
    },
    staleTime: 60_000,
  });

  const linhas = useMemo(() => {
    const etapas = (atual.data ?? []).slice().sort((a, b) => a.ordem - b.ordem);
    const antes = new Map((anterior.data ?? []).map((e) => [e.ordem, Number(e.pessoas)]));
    const inicio = Number(etapas[0]?.pessoas ?? 0);
    const calc = etapas.map((e, i) => {
      const pessoas = Number(e.pessoas);
      const naoPrecisava = Number(e.nao_precisava ?? 0);
      const avancaram = pessoas + naoPrecisava;
      const anteriorQtd = i === 0 ? avancaram : Number(etapas[i - 1].pessoas) + Number(etapas[i - 1].nao_precisava ?? 0);
      return {
        ...e,
        pessoas,
        naoPrecisava,
        avancaram,
        anteriorQtd,
        perda: Math.max(anteriorQtd - avancaram, 0),
        avanco: i === 0 || avancaram > anteriorQtd ? null : pctOuNada(avancaram, anteriorQtd),
        acumulado: pctOuNada(avancaram, inicio),
        comparado: antes.get(e.ordem) ?? null,
      };
    });
    // etapa com menos gente que a seguinte = o registro daquela tela não está chegando
    const lacuna = calc.map((l, i) => i < calc.length - 1 && l.avancaram < calc[i + 1].avancaram);
    const confiavel = (i: number) => i > 0 && !lacuna[i] && !lacuna[i - 1];
    const maiorPerda = Math.max(0, ...calc.filter((_, i) => confiavel(i)).map((l) => l.perda));
    return calc.map((l, i) => ({ ...l, lacuna: lacuna[i], destaque: confiavel(i) && l.perda > 0 && l.perda >= maiorPerda * 0.6 }));
  }, [atual.data, anterior.data]);

  const etapa = (ordem: number) => linhas.find((l) => l.ordem === ordem);
  const maxPessoas = Math.max(1, ...linhas.map((l) => l.avancaram));
  const baseCoorte = Number(etapa(3)?.pessoas ?? 0);
  const visitantes = Number(etapa(1)?.pessoas ?? 0);
  const pagaram = Number(etapa(13)?.pessoas ?? 0);
  const publicaram = Number(etapa(15)?.pessoas ?? 0);
  const semFiltros = !origem && !aparelho && !navegador;
  const viaLanding = Number(entrada.data?.via_landing ?? 0);
  const direto = Number(entrada.data?.direto ?? 0);
  const totalEntrada = Number(entrada.data?.total ?? 0);
  // com base pequena a porcentagem engana: a barrinha e a fatia somem juntas
  const daCoorte = (n: number) =>
    baseCoorte >= BASE_MINIMA ? { fatia: pct(n, baseCoorte, 1), parte: n / baseCoorte } : { nota: "base pequena" };
  const explicaFatia = (n: number) =>
    baseCoorte >= BASE_MINIMA
      ? `${pct(n, baseCoorte, 1)} das contas novas do período.`
      : `Com menos de ${BASE_MINIMA} contas novas, a porcentagem não é confiável.`;
  const taxaDeConta =
    semFiltros && totalEntrada && visitantes >= BASE_MINIMA ? `${pct(viaLanding, visitantes, 1)} criaram conta` : undefined;
  const numero = (ordem: number) => {
    const l = etapa(ordem);
    if (!l) return { valor: "—" };
    return { valor: int(l.pessoas), comparacao: comparar && l.comparado !== null ? { agora: l.pessoas, antes: l.comparado } : undefined };
  };
  const lacunas = linhas.filter((l) => l.lacuna).length;
  const comAntes = comparar && !!anterior.data;
  const loading = atual.isLoading;

  const fases = FASES.map((f) => ({ ...f, linhas: linhas.filter((l) => l.ordem >= f.de && l.ordem <= f.ate) })).filter(
    (f) => f.linhas.length,
  );
  const soltas = linhas.filter((l) => !FASES.some((f) => l.ordem >= f.de && l.ordem <= f.ate));
  if (soltas.length) fases.push({ titulo: "Outras etapas", de: 0, ate: 0, linhas: soltas });

  return (
    <>
      <RasCabeca titulo="Da visita ao anúncio publicado" apoio="Quem criou conta no período e ainda não assinava antes">
        <RasSelect<Dias> periodo rotulo="Período" valor={dias} opcoes={PERIODOS} onChange={setDias} />
      </RasCabeca>

      <RasNumeros
        carregando={loading}
        itens={[
          {
            ...numero(1),
            rotulo: "Visitantes",
            // ao comparar, a variação ocupa este lugar e a taxa fica na explicação
            nota: comparar ? undefined : taxaDeConta,
            info: `Pessoas diferentes que visitaram a página inicial.${taxaDeConta ? ` ${taxaDeConta} por ela.` : ""}`,
          },
          { ...numero(3), rotulo: "Contas novas", parte: baseCoorte > 0 ? 1 : 0 },
          { ...numero(13), ...daCoorte(pagaram), rotulo: "Pagaram", info: explicaFatia(pagaram) },
          { ...numero(15), ...daCoorte(publicaram), rotulo: "Publicaram", info: explicaFatia(publicaram) },
        ]}
      />

      <RasCorpo>
        <div className="ras-linha">
          <RasSelect rotulo="Origem" valor={origem} opcoes={ORIGENS} onChange={setOrigem} />
          <RasSelect rotulo="Aparelho" valor={aparelho} opcoes={APARELHOS} onChange={setAparelho} />
          <RasSelect rotulo="Navegador" valor={navegador} opcoes={NAVEGADORES} onChange={setNavegador} />
          {!semFiltros ? (
            <button
              type="button"
              className="ras-limpar"
              onClick={() => {
                setOrigem("");
                setAparelho("");
                setNavegador("");
              }}
            >
              Limpar
            </button>
          ) : null}
          <div className="ras-linha-fim">
            <button type="button" className="ras-botao" aria-pressed={comparar} onClick={() => setComparar((v) => !v)}>
              Comparar com o período anterior
            </button>
          </div>
        </div>

        {atual.isError ? (
          <RasAviso erro onRetry={() => void atual.refetch()}>
            {isTimeout(atual.error)
              ? "O banco demorou demais para montar o funil deste período. Escolha um período menor ou tente de novo."
              : "Não foi possível carregar o funil."}
          </RasAviso>
        ) : null}
        {comparar && anterior.isError ? (
          <RasAviso erro onRetry={() => void anterior.refetch()}>
            Não foi possível carregar o período anterior.
          </RasAviso>
        ) : null}

        <div className="ras-tabela-caixa">
          <table className="ras-tabela ras-funil">
            <thead>
              <tr>
                <th scope="col">
                  <span className="ras-junto">
                    Etapa
                    <RasInfo rotulo="Como ler o funil">
                      A barra mostra quanta gente chegou até ali. Em laranja, onde mais gente desiste.
                      {lacunas
                        ? ` Em cinza, ${lacunas === 1 ? "1 etapa com registro incompleto" : `${lacunas} etapas com registro incompleto`}: aparece menos gente do que na etapa seguinte.`
                        : ""}
                    </RasInfo>
                  </span>
                </th>
                <th scope="col">Pessoas</th>
                {comAntes ? (
                  <th scope="col" className="num">
                    Antes
                  </th>
                ) : null}
                <th scope="col" className="num">
                  Avançaram
                </th>
                <th scope="col" className="num">
                  Saíram
                </th>
              </tr>
            </thead>
            {loading ? (
              <tbody>
                <RasLinhasCarregando colunas={4} linhas={10} />
              </tbody>
            ) : !linhas.length ? (
              <tbody>
                <tr>
                  <td colSpan={4} className="ras-vazio">
                    {atual.isError ? "O funil não carregou." : "Sem dados para este período."}
                  </td>
                </tr>
              </tbody>
            ) : (
              fases.map((fase) => (
                <tbody key={fase.titulo}>
                  <tr className="ras-fase">
                    <th scope="colgroup" colSpan={comAntes ? 5 : 4}>
                      {fase.titulo}
                    </th>
                  </tr>
                  {fase.linhas.map((l) => {
                    const semTaxa = l.ordem === linhas[0]?.ordem || l.lacuna || l.avancaram > l.anteriorQtd;
                    return (
                      <tr key={l.ordem} data-tom={l.lacuna ? "lacuna" : l.destaque ? "queda" : undefined}>
                        <td>
                          <span className="ras-junto">
                            <span className="ras-ordem">{l.ordem}</span>
                            <b>{l.etapa}</b>
                            <RasInfo rotulo={`O que conta em ${l.etapa}`}>
                              {l.definicao}
                              {l.lacuna ? " Registro incompleto: aparece menos gente do que na etapa seguinte." : ""}
                            </RasInfo>
                          </span>
                        </td>
                        <td>
                          <span className="ras-medida">
                            <b>{int(l.pessoas)}</b>
                            <span className="ras-barra" aria-hidden="true">
                              <i style={{ width: `${Math.max((l.avancaram / maxPessoas) * 100, 1.5)}%` }} />
                            </span>
                            {l.naoPrecisava > 0 ? <small title="Já tinham feito isso antes do período">+{int(l.naoPrecisava)} já tinham</small> : null}
                          </span>
                        </td>
                        {comAntes ? <td className="num">{l.comparado !== null ? int(l.comparado) : "—"}</td> : null}
                        <td className="num">{semTaxa ? "—" : (l.avanco ?? "—")}</td>
                        <td className="num ras-saida">{semTaxa ? "—" : l.perda > 0 ? int(l.perda) : "0"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              ))
            )}
          </table>
        </div>

        <div className="ras-dupla">
          <section className="ras-caixa">
            <h2 className="ras-junto">
              Por onde as contas novas entraram
              <RasInfo rotulo="Sobre a entrada">Quem vem de anúncio pode cair direto no cadastro, sem passar pela página inicial.</RasInfo>
            </h2>
            {entrada.isError ? (
              <RasAviso erro onRetry={() => void entrada.refetch()}>
                Não foi possível calcular a origem das contas.
              </RasAviso>
            ) : entrada.isLoading ? (
              <AtShimmer className="h-16 w-full" />
            ) : (
              <>
                <dl className="ras-pares">
                  {[
                    { label: "Pela página inicial", v: viaLanding, cor: "var(--ras-1)" },
                    { label: "Direto no cadastro", v: direto, cor: "var(--ras-2)" },
                  ].map((k) => (
                    <div key={k.label}>
                      <dt>
                        <i className="ras-ponto" style={{ background: k.cor }} aria-hidden="true" />
                        {k.label}
                      </dt>
                      <dd>
                        {int(k.v)}
                        {totalEntrada > 0 ? <small>{pct(k.v, totalEntrada)}</small> : null}
                      </dd>
                    </div>
                  ))}
                </dl>
                <div className="ras-partes" aria-hidden="true">
                  {viaLanding > 0 ? <i style={{ flexGrow: viaLanding, background: "var(--ras-1)" }} /> : null}
                  {direto > 0 ? <i style={{ flexGrow: direto, background: "var(--ras-2)" }} /> : null}
                </div>
              </>
            )}
          </section>

          <section className="ras-caixa">
            <h2 className="ras-junto">
              Pagou antes de ligar o Mercado Livre
              <RasInfo rotulo="Sobre este número">Contas novas que assinaram sem a conta do Mercado Livre ligada.</RasInfo>
            </h2>
            {pagou.isError ? (
              <RasAviso erro onRetry={() => void pagou.refetch()}>
                Não foi possível carregar.
              </RasAviso>
            ) : pagou.isLoading ? (
              <AtShimmer className="h-16 w-full" />
            ) : (
              <dl className="ras-pares">
                {[
                  { label: "Pagaram sem ligar", v: int(Number(pagou.data?.pagaram ?? 0)) },
                  { label: "Ligaram depois", v: int(Number(pagou.data?.ativaram ?? 0)) },
                  {
                    label: "Tempo até ligar",
                    v: pagou.data?.horas_medias != null ? `${String(pagou.data.horas_medias).replace(".", ",")} h` : "—",
                  },
                  { label: "Pediram reembolso", v: int(Number(pagou.data?.reembolsos ?? 0)) },
                ].map((k) => (
                  <div key={k.label}>
                    <dt>{k.label}</dt>
                    <dd>{k.v}</dd>
                  </div>
                ))}
              </dl>
            )}
          </section>
        </div>

        <h2 className="ras-secao">Erros que travam as pessoas</h2>
        {erros.isError ? (
          <RasAviso erro onRetry={() => void erros.refetch()}>
            Não foi possível carregar os erros.
          </RasAviso>
        ) : (
          <RasTabela
            carregando={erros.isLoading}
            vazio="Nenhum erro registrado no período."
            colunas={[{ titulo: "Erro" }, { titulo: "Vezes", num: true }, { titulo: "Pessoas", num: true }]}
            linhas={(erros.data ?? []).slice(0, 12).map((e, i) => ({
              key: `${e.tipo}-${e.motivo}-${i}`,
              celulas: [<RasNome key="n" nome={e.motivo} sub={e.tipo} />, int(Number(e.ocorrencias)), int(Number(e.pessoas))],
            }))}
          />
        )}
      </RasCorpo>
    </>
  );
};

export default FunilTab;
