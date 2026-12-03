import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, MousePointerClick, X } from "lucide-react";
import { int, isTimeout } from "@/lib/adminRastreioAcessos";
import {
  type Aparelho,
  type Gravidade,
  type PassoDoFluxo,
  BASE_MINIMA_DO_VENDER,
  ETAPAS_DO_VENDER,
  buscarFluxoDoVender,
  formatarTempo,
  gravidadeDoPasso,
  imagemDaEtapa,
  montarFluxo,
  recomendacaoDoPasso,
} from "@/lib/fluxoDoVender";
import { TrkCard, TrkMessage, TrkStats, TrkToolbar } from "./RastreioUi";

/*
  Aba "Página de vendas" do Rastreio: o /vender tela por tela, com a foto de
  cada tela, quantas pessoas chegam, quantas saem e o que fazer com ela.
  Regras e números em src/lib/fluxoDoVender.ts.
*/

const PERIODOS = [
  { value: "1", label: "Últimas 24 horas" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "14", label: "Últimos 14 dias" },
  { value: "30", label: "Últimos 30 dias" },
];

const APARELHOS = [
  { value: "", label: "Todos" },
  { value: "mobile", label: "Celular" },
  { value: "desktop", label: "Computador" },
];

const ROTULO: Record<Gravidade, string> = {
  alta: "Atrito alto",
  atencao: "Atenção",
  ok: "Segura bem",
  pouco: "Poucos dados",
};

const pct = (a: number, base: number) => (base ? `${Math.round((a / base) * 100)}%` : "—");

const Select = ({ label, value, options, onChange }: { label: string; value: string; options: Array<{ value: string; label: string }>; onChange: (v: string) => void }) => (
  <label className="at-select">
    {label}
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={label}>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  </label>
);

const Selo = ({ g }: { g: Gravidade }) => (
  <span className="vf-selo" data-g={g}>
    {ROTULO[g]}
  </span>
);

const Tela = ({ id, nome }: { id: string; nome: string }) => (
  <img className="vf-tela" src={imagemDaEtapa(id)} alt={`Tela "${nome}" no celular`} loading="lazy" decoding="async" width={390} height={844} />
);

const VenderFluxoTab = () => {
  const [dias, setDias] = useState("7");
  const [aparelho, setAparelho] = useState<Aparelho>("");
  const [escolhida, setEscolhida] = useState<string | null>(null);

  const consulta = useQuery({
    queryKey: ["admin-rastreio-vender", dias],
    queryFn: () => buscarFluxoDoVender(Date.now() - Number(dias) * 86_400_000),
    staleTime: 60_000,
  });

  const fluxo = useMemo(() => (consulta.data ? montarFluxo(consulta.data, aparelho) : null), [consulta.data, aparelho]);
  // Sem nenhum passo medido, mostra as telas na ordem atual, zeradas.
  const passos: PassoDoFluxo[] = fluxo?.passos.length
    ? fluxo.passos
    : ETAPAS_DO_VENDER.map((etapa) => ({ etapa, chegaram: 0, seguiram: 0, sairam: 0, perda: 0, tempoMediano: null }));
  const carregando = consulta.isLoading;
  const semDados = !carregando && !consulta.error && fluxo !== null && fluxo.abriram === 0;

  const atritos = passos
    .filter((p) => gravidadeDoPasso(p) === "alta" || gravidadeDoPasso(p) === "atencao")
    .sort((a, b) => b.sairam - a.sairam);

  const selecionado: PassoDoFluxo | undefined =
    passos.find((p) => p.etapa.id === escolhida) ?? atritos[0] ?? passos[0];

  const chegaramAosPlanos = passos.find((p) => p.etapa.id === "planos")?.chegaram ?? 0;

  return (
    <div className="trk-stack">
      <TrkToolbar
        icon={MousePointerClick}
        value={fluxo ? int(fluxo.abriram) : "—"}
        label="pessoas abriram a página de vendas"
        loading={carregando}
      >
        <div className="trk-filters">
          <Select label="Período" value={dias} options={PERIODOS} onChange={setDias} />
          <Select label="Aparelho" value={aparelho} options={APARELHOS} onChange={(v) => setAparelho(v as Aparelho)} />
        </div>
      </TrkToolbar>

      {consulta.error ? (
        <TrkMessage tone="error" onRetry={() => void consulta.refetch()}>
          {isTimeout(consulta.error)
            ? "O banco demorou demais para responder. Tente um período menor."
            : "Não deu para carregar o fluxo da página de vendas."}
        </TrkMessage>
      ) : null}

      {semDados ? (
        <TrkMessage>
          Ainda não há passos medidos neste período. A medição tela por tela começou em 03/12/2026: os números
          aparecem aqui assim que as pessoas passarem pelo /vender com a versão nova no ar. Enquanto isso, as fotos
          abaixo mostram o fluxo como ele está hoje.
        </TrkMessage>
      ) : null}

      <TrkStats
        loading={carregando}
        items={[
          {
            label: "Abriram",
            color: "var(--trk-visit)",
            value: fluxo ? int(fluxo.abriram) : "—",
            foot: "viram a primeira tela",
          },
          {
            label: "Chegaram aos planos",
            value: fluxo ? int(chegaramAosPlanos) : "—",
            foot: fluxo ? `${pct(chegaramAosPlanos, fluxo.abriram)} de quem abriu` : null,
            info: "Pessoas que passaram por todas as telas até a escolha do plano.",
          },
          {
            label: "Escolheram um plano",
            color: "var(--trk-login)",
            value: fluxo ? int(fluxo.escolheramPlano) : "—",
            foot: fluxo
              ? Object.entries(fluxo.planos)
                  .map(([plano, n]) => `${plano === "pro" ? "Pro" : plano === "base" ? "Base" : plano} ${int(n)}`)
                  .join(" · ") || "nenhum ainda"
              : null,
          },
          {
            label: "Criaram a conta",
            color: "var(--trk-signup)",
            value: fluxo ? int(fluxo.criaramConta) : "—",
            foot: fluxo ? `${pct(fluxo.criaramConta, fluxo.abriram)} de quem abriu` : null,
            info: "Cadastro concluído no mesmo aparelho depois de abrir a página de vendas.",
          },
        ]}
      />

      <TrkCard
        title="O fluxo, tela por tela"
        hint="Toque numa tela para ver o detalhe. Entre uma tela e outra, quantos saíram."
        info={`Cada pessoa conta uma vez por tela. Com menos de ${BASE_MINIMA_DO_VENDER} pessoas numa tela, a perda ainda não é confiável.`}
      >
        <div className="vf-trilha" role="list">
          {passos.map((passo, i) => {
            const g = gravidadeDoPasso(passo);
            const ultima = i === passos.length - 1;
            return (
              <Fragment key={passo.etapa.id}>
                <button
                  type="button"
                  role="listitem"
                  className="vf-passo"
                  data-ativo={selecionado?.etapa.id === passo.etapa.id || undefined}
                  onClick={() => setEscolhida(passo.etapa.id)}
                >
                  <span className="vf-passo-n">{i + 1}</span>
                  <Tela id={passo.etapa.id} nome={passo.etapa.nome} />
                  <span className="vf-passo-nome">{passo.etapa.nome}</span>
                  <span className="vf-passo-num">
                    <strong>{int(passo.chegaram)}</strong> {pct(passo.chegaram, fluxo?.abriram ?? 0)}
                  </span>
                  <span className="vf-barra" aria-hidden="true">
                    <span style={{ width: `${fluxo?.abriram ? (passo.chegaram / fluxo.abriram) * 100 : 0}%` }} />
                  </span>
                </button>
                <div className="vf-ligacao" data-g={g} aria-label={ultima ? `${int(passo.sairam)} saíram sem escolher plano` : `${int(passo.sairam)} saíram nesta tela`}>
                  {ultima ? <X aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
                  <span>{passo.chegaram ? `−${int(passo.sairam)}` : ""}</span>
                  <small>{passo.chegaram ? `${Math.round(passo.perda * 100)}%` : ""}</small>
                </div>
              </Fragment>
            );
          })}
          {fluxo?.passos.length ? (
            <div className="vf-fim">
              <span>Escolheram plano</span>
              <strong>{int(fluxo?.escolheramPlano ?? 0)}</strong>
              <span>Criaram conta</span>
              <strong>{int(fluxo?.criaramConta ?? 0)}</strong>
            </div>
          ) : null}
        </div>
      </TrkCard>

      {selecionado ? (
        <div className="trk-grid-2">
          <TrkCard title={`${passos.indexOf(selecionado) + 1}. ${selecionado.etapa.nome}`} aside={<Selo g={gravidadeDoPasso(selecionado)} />}>
            <div className="vf-detalhe">
              <Tela id={selecionado.etapa.id} nome={selecionado.etapa.nome} />
              <div className="min-w-0">
                <p className="vf-resumo">{selecionado.etapa.resumo}</p>
                <dl className="vf-numeros">
                  <div>
                    <dt>Chegaram</dt>
                    <dd>{int(selecionado.chegaram)}</dd>
                  </div>
                  <div>
                    <dt>{selecionado.etapa.id === "planos" ? "Escolheram plano" : "Seguiram"}</dt>
                    <dd>{int(selecionado.seguiram)}</dd>
                  </div>
                  <div>
                    <dt>Saíram aqui</dt>
                    <dd data-g={gravidadeDoPasso(selecionado)}>
                      {int(selecionado.sairam)} <small>{pct(selecionado.sairam, selecionado.chegaram)}</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Tempo típico</dt>
                    <dd>{formatarTempo(selecionado.tempoMediano)}</dd>
                  </div>
                </dl>
                <p className="vf-rotulo">O que ela pede da pessoa</p>
                <p className="vf-texto">{selecionado.etapa.esforco}</p>
                <div className="vf-reco" data-g={gravidadeDoPasso(selecionado)}>
                  <p className="vf-rotulo">{recomendacaoDoPasso(selecionado).titulo}</p>
                  <p className="vf-texto">{recomendacaoDoPasso(selecionado).texto}</p>
                </div>
              </div>
            </div>
          </TrkCard>

          <div className="trk-stack">
            <TrkCard title="Onde as pessoas param" hint="Telas que mais perdem gente, da maior saída para a menor.">
              {atritos.length ? (
                <ol className="vf-atritos">
                  {atritos.map((p) => (
                    <li key={p.etapa.id}>
                      <button type="button" onClick={() => setEscolhida(p.etapa.id)}>
                        <span className="vf-atrito-nome">
                          {p.etapa.nome}
                          <small>{recomendacaoDoPasso(p).titulo}</small>
                        </span>
                        <span className="vf-atrito-num" data-g={gravidadeDoPasso(p)}>
                          −{int(p.sairam)} <small>{Math.round(p.perda * 100)}%</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="trk-empty">
                  {passos.some((p) => gravidadeDoPasso(p) === "pouco")
                    ? `Ainda sem telas com ${BASE_MINIMA_DO_VENDER}+ pessoas para apontar atrito.`
                    : "Nenhuma tela perde 20% ou mais. O fluxo está segurando bem."}
                </p>
              )}
            </TrkCard>

            {fluxo?.vsl ? (
              <TrkCard title="Quanto do vídeo assistem" hint="De quem chegou à tela do vídeo.">
                <ol className="vf-vsl">
                  {fluxo.vsl.map((m) => (
                    <li key={m.marco}>
                      <span>{m.marco === 0 ? "Deu play" : `${m.marco}%`}</span>
                      <span className="vf-barra" aria-hidden="true">
                        <span style={{ width: `${(m.pessoas / Math.max(1, passos.find((p) => p.etapa.id === "video")?.chegaram ?? 1)) * 100}%` }} />
                      </span>
                      <strong>{int(m.pessoas)}</strong>
                    </li>
                  ))}
                </ol>
              </TrkCard>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
};

export default VenderFluxoTab;
