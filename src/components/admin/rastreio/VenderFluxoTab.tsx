import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { int, isTimeout } from "@/lib/adminRastreioAcessos";
import { FUNIL_VENDER_ATIVO } from "@/lib/entradaDoFunil";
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
import { RasAviso, RasCabeca, RasCorpo, RasInfo, RasLinhasCarregando, RasNome, RasNumeros, RasSelect } from "./RasUi";

/*
  Aba "Página de vendas" do Rastreio: o /vender tela por tela, com a foto de
  cada tela, quantas pessoas chegam, quantas saem e, na tela escolhida, o que
  fazer com ela.
  Regras e números em src/lib/fluxoDoVender.ts.
*/

const PERIODOS = [
  { value: "1", label: "Últimas 24 horas" },
  { value: "7", label: "Últimos 7 dias" },
  { value: "14", label: "Últimos 14 dias" },
  { value: "30", label: "Últimos 30 dias" },
];

const APARELHOS: Array<{ value: Aparelho; label: string }> = [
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

const Selo = ({ g }: { g: Gravidade }) => (
  <span className="ras-selo" data-g={g}>
    {ROTULO[g]}
  </span>
);

const Tela = ({ id, nome }: { id: string; nome: string }) => (
  <img className="ras-tela" src={imagemDaEtapa(id)} alt={`Tela "${nome}" no celular`} loading="lazy" decoding="async" width={390} height={844} />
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
  const noVideo = passos.find((p) => p.etapa.id === "video")?.chegaram ?? 0;
  const abriram = fluxo?.abriram ?? 0;
  const numero = (n: number) => ({
    valor: fluxo ? int(n) : "—",
    fatia: abriram ? pct(n, abriram) : undefined,
    parte: abriram ? n / abriram : 0,
  });
  const planos = Object.entries(fluxo?.planos ?? {})
    .map(([plano, n]) => `${plano === "pro" ? "Pro" : plano === "base" ? "Base" : plano} ${int(n)}`)
    .join(" · ");

  return (
    <>
      <RasCabeca titulo="Onde as pessoas param no /vender" apoio="A página de vendas, tela por tela">
        <RasSelect periodo rotulo="Período" valor={dias} opcoes={PERIODOS} onChange={setDias} />
      </RasCabeca>

      <RasNumeros
        carregando={carregando}
        itens={[
          { rotulo: "Abriram", valor: fluxo ? int(abriram) : "—", parte: abriram ? 1 : 0, info: "Pessoas que viram a primeira tela." },
          {
            ...numero(chegaramAosPlanos),
            rotulo: "Viram os planos",
            info: "Pessoas que passaram por todas as telas até a escolha do plano.",
          },
          {
            ...numero(fluxo?.escolheramPlano ?? 0),
            rotulo: "Escolheram plano",
            info: planos ? `Por plano: ${planos}.` : "Ninguém escolheu um plano neste período.",
          },
          {
            ...numero(fluxo?.criaramConta ?? 0),
            rotulo: "Criaram a conta",
            info: "Cadastro concluído no mesmo aparelho depois de abrir a página de vendas.",
          },
        ]}
      />

      <RasCorpo>
        <div className="ras-linha">
          <RasSelect<Aparelho> rotulo="Aparelho" valor={aparelho} opcoes={APARELHOS} onChange={setAparelho} />
        </div>

        {consulta.error ? (
          <RasAviso erro onRetry={() => void consulta.refetch()}>
            {isTimeout(consulta.error)
              ? "O banco demorou demais para responder. Tente um período menor."
              : "Não deu para carregar o fluxo da página de vendas."}
          </RasAviso>
        ) : null}

        {semDados ? (
          <RasAviso>
            Ninguém passou pelo /vender neste período.
            {FUNIL_VENDER_ATIVO ? " A medição tela por tela começou em 03/12/2026." : " A página está suspensa: os visitantes não são mais levados até ela."}
          </RasAviso>
        ) : null}

        <div className="ras-lado-a-lado">
          <div className="ras-tabela-caixa">
            <table className="ras-tabela">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="ras-junto">
                      Tela
                      <RasInfo rotulo="Como ler">
                        Cada pessoa conta uma vez por tela. Com menos de {BASE_MINIMA_DO_VENDER} pessoas numa tela, a perda ainda não é
                        confiável. Escolha uma tela para ver o detalhe.
                      </RasInfo>
                    </span>
                  </th>
                  <th scope="col" className="num">
                    Chegaram
                  </th>
                  <th scope="col" className="num">
                    Saíram
                  </th>
                  <th scope="col" className="num ras-so-largo">
                    Tempo típico
                  </th>
                </tr>
              </thead>
              <tbody>
                {carregando ? (
                  <RasLinhasCarregando colunas={4} linhas={8} />
                ) : (
                  passos.map((passo, i) => {
                    const g = gravidadeDoPasso(passo);
                    const ativo = selecionado?.etapa.id === passo.etapa.id;
                    return (
                      <tr key={passo.etapa.id} data-ativo={ativo || undefined}>
                        <td>
                          <button type="button" className="ras-passo" aria-pressed={ativo} onClick={() => setEscolhida(passo.etapa.id)}>
                            <img src={imagemDaEtapa(passo.etapa.id)} alt="" loading="lazy" decoding="async" width={390} height={844} />
                            <RasNome
                              nome={`${i + 1}. ${passo.etapa.nome}`}
                              sub={g === "alta" || g === "atencao" ? recomendacaoDoPasso(passo).titulo : undefined}
                            />
                          </button>
                        </td>
                        <td className="num">
                          {int(passo.chegaram)}
                          {abriram ? <small>{pct(passo.chegaram, abriram)}</small> : null}
                        </td>
                        <td className="num" data-g={g}>
                          {int(passo.sairam)}
                          {passo.chegaram ? <small>{pct(passo.sairam, passo.chegaram)}</small> : null}
                        </td>
                        <td className="num ras-so-largo">{formatarTempo(passo.tempoMediano)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {selecionado ? (
            <aside className="ras-detalhe" aria-live="polite">
              <div className="ras-detalhe-topo">
                <h2>{selecionado.etapa.nome}</h2>
                <Selo g={gravidadeDoPasso(selecionado)} />
              </div>
              <Tela id={selecionado.etapa.id} nome={selecionado.etapa.nome} />
              <dl>
                <dt>O que mostra</dt>
                <dd>{selecionado.etapa.resumo}</dd>
                <dt>O que pede da pessoa</dt>
                <dd>{selecionado.etapa.esforco}</dd>
                <dt>{selecionado.etapa.id === "planos" ? "Escolheram plano" : "Seguiram"}</dt>
                <dd>
                  {int(selecionado.seguiram)} de {int(selecionado.chegaram)}
                  {selecionado.tempoMediano !== null ? `, em ${formatarTempo(selecionado.tempoMediano)}` : ""}
                </dd>
                <dt>{recomendacaoDoPasso(selecionado).titulo}</dt>
                <dd>{recomendacaoDoPasso(selecionado).texto}</dd>
              </dl>
            </aside>
          ) : null}
        </div>

        {fluxo?.vsl ? (
          <section className="ras-caixa">
            <h2>Quanto do vídeo assistem</h2>
            <ol className="ras-video">
              {fluxo.vsl.map((m) => (
                <li key={m.marco}>
                  <span>{m.marco === 0 ? "Deu play" : `${m.marco}%`}</span>
                  <span className="ras-barra" aria-hidden="true">
                    <i style={{ width: `${(m.pessoas / Math.max(1, noVideo)) * 100}%` }} />
                  </span>
                  <b>{int(m.pessoas)}</b>
                </li>
              ))}
            </ol>
          </section>
        ) : null}
      </RasCorpo>
    </>
  );
};

export default VenderFluxoTab;
