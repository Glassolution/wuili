import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChartNoAxesColumn, Megaphone, Workflow } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AdminDateRangePicker, type DateRange } from "@/components/admin/AdminDateRangePicker";
import { AtPageHead, AtShimmer } from "@/components/admin/AdminAtelier";
import { LousaDoFluxo } from "@/components/admin/lousa/LousaDoFluxo";
import { TrkCard, TrkMessage, TrkStats, TrkToolbar } from "@/components/admin/rastreio/RastreioUi";
import { PRESETS, belemKey, buildWindow, int, type Preset } from "@/lib/adminRastreioAcessos";
import {
  buscarEventos,
  buscarOrigens,
  resumirEnvios,
  resumirOrigens,
  type LinhaDeOrigem,
  type SituacaoDoEnvio,
} from "@/lib/adminTrackeamento";
import "@/styles/admin-rastreio.css";

/*
 * Trackeamento: a lousa com as telas da Velo na ordem do fluxo e, no botão
 * Números, a medição: de qual canal e campanha vieram as contas e assinaturas, e se
 * os eventos enviados à Meta e ao TikTok chegaram. Dados em adminTrackeamento.
 */

const reais = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const porcento = (parte: number, total: number) =>
  total > 0 ? `${((parte / total) * 100).toFixed(1).replace(".", ",")}%` : "–";
const quando = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Belem", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(new Date(iso))
    : "–";

const SITUACAO: Record<SituacaoDoEnvio, { texto: string; cor: string }> = {
  ok: { texto: "Chegando", cor: "var(--trk-signup)" },
  falhas: { texto: "Com falhas", cor: "var(--trk-login)" },
  desligado: { texto: "Não enviado", cor: "var(--at-text-4)" },
  vazio: { texto: "Sem eventos no período", cor: "var(--at-text-4)" },
};

const CAMPANHAS_A_VISTA = 10;

const Carregando = () => (
  <div className="space-y-3">
    {[0, 1, 2].map((i) => (
      <AtShimmer key={i} className="h-9 w-full opacity-60" />
    ))}
  </div>
);

const TabelaDeOrigem = ({ linhas, titulo, comCanal }: { linhas: LinhaDeOrigem[]; titulo: string; comCanal?: boolean }) => (
  <div className="overflow-x-auto">
    <table className="trk-table">
      <thead>
        <tr>
          <th>{titulo}</th>
          {comCanal ? <th>Canal</th> : null}
          <th className="num">Contas</th>
          <th className="num">Assinantes</th>
          <th className="num">Conversão</th>
          <th className="num">Valor</th>
        </tr>
      </thead>
      <tbody>
        {linhas.map((linha) => (
          <tr key={linha.key}>
            <td className="max-w-[150px] truncate md:max-w-[360px] !text-[color:var(--at-text)]" title={linha.nome}>
              {linha.nome}
            </td>
            {comCanal ? <td>{linha.canal}</td> : null}
            <td className="num">{int(linha.contas)}</td>
            <td className="num">{int(linha.assinantes)}</td>
            <td className="num">{porcento(linha.assinantes, linha.contas)}</td>
            <td className="num !text-[color:var(--at-text)]">{reais(linha.valor)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const Numeros = ({ verFluxo }: { verFluxo: () => void }) => {
  const [preset, setPreset] = useState<Preset | "custom">("last30");
  const [custom, setCustom] = useState<DateRange | null>(null);
  const [todas, setTodas] = useState(false);
  // a tela fica montada em segundo plano: o relógio só serve para virar o dia
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);

  const win = useMemo(() => buildWindow(preset, custom, agora), [preset, custom, agora]);
  const fim = win.from + win.span;
  const origens = useQuery({
    queryKey: ["admin-trackeamento-origens", win.from, fim],
    queryFn: () => buscarOrigens(win.from, fim),
    select: resumirOrigens,
    staleTime: 60_000,
  });
  const eventos = useQuery({
    queryKey: ["admin-trackeamento-eventos", win.from, fim],
    queryFn: () => buscarEventos(win.from, fim),
    select: resumirEnvios,
    staleTime: 60_000,
  });

  const dados = origens.data;
  const campanhas = dados?.campanhas ?? [];
  const envios = eventos.data ?? [];
  const erros = envios.flatMap((envio) => envio.erros.map((erro) => ({ ...erro, pixel: envio.nome })));
  const presetLabel = PRESETS.find((item) => item.value === preset)?.label.toLocaleLowerCase("pt-BR") ?? "no período";

  return (
    <div className="min-h-full" data-admin-native>
      <AtPageHead
        icon={Megaphone}
        title="Trackeamento"
        aside={
          <button type="button" className="lousa-botao" onClick={verFluxo}>
            <Workflow size={16} strokeWidth={1.8} />
            <span>Ver fluxo</span>
          </button>
        }
      />
      <div className="trk-page">
        <TrkToolbar
          icon={Megaphone}
          value={dados ? int(dados.comOrigem) : "–"}
          label={`contas com origem conhecida · ${presetLabel}`}
          loading={origens.isLoading}
        >
          <AdminDateRangePicker
            presets={PRESETS}
            value={preset}
            range={win.range}
            todayKey={belemKey(new Date(agora))}
            onPreset={(value) => setPreset(value as Preset)}
            onCustom={(range) => {
              setCustom(range);
              setPreset("custom");
            }}
          />
        </TrkToolbar>

        <div className="trk-stack">
          {origens.isError ? (
            <TrkMessage tone="error" onRetry={() => void origens.refetch()}>
              Não foi possível carregar a origem das contas.
            </TrkMessage>
          ) : (
            <>
              <TrkStats
                loading={origens.isLoading}
                items={[
                  { label: "Contas criadas", value: int(dados?.contas ?? 0), foot: "no período" },
                  {
                    label: "Com origem conhecida",
                    value: porcento(dados?.comOrigem ?? 0, dados?.contas ?? 0),
                    foot: `${int(dados?.comOrigem ?? 0)} ${dados?.comOrigem === 1 ? "conta" : "contas"}`,
                    info: "Contas que chegaram por um link marcado (UTM) ou por um clique em anúncio da Meta ou do TikTok.",
                  },
                  {
                    label: "Assinantes",
                    value: int(dados?.assinantes ?? 0),
                    foot: `${porcento(dados?.assinantes ?? 0, dados?.contas ?? 0)} das contas`,
                    info: "Das contas criadas no período, quantas estão com a assinatura ativa agora.",
                  },
                  {
                    label: "Valor das assinaturas",
                    value: reais(dados?.valor ?? 0),
                    foot: "destes assinantes",
                    info: "Soma do valor da assinatura ativa de cada um. Não inclui renovações nem desconta taxas.",
                  },
                ]}
              />

              <TrkCard title="De onde vieram" info="Sem origem é quem digitou o endereço, veio de uma busca ou de um link sem marcação.">
                {origens.isLoading ? (
                  <Carregando />
                ) : dados?.canais.length ? (
                  <TabelaDeOrigem titulo="Canal" linhas={dados.canais} />
                ) : (
                  <p className="trk-empty">Nenhuma conta criada no período.</p>
                )}
              </TrkCard>

              <TrkCard title="Campanhas" hint="As que mais trouxeram assinantes primeiro.">
                {origens.isLoading ? (
                  <Carregando />
                ) : campanhas.length ? (
                  <>
                    <TabelaDeOrigem titulo="Campanha" comCanal linhas={todas ? campanhas : campanhas.slice(0, CAMPANHAS_A_VISTA)} />
                    {campanhas.length > CAMPANHAS_A_VISTA ? (
                      <button type="button" className="trk-text-button mt-3" onClick={() => setTodas(!todas)}>
                        {todas ? "Mostrar menos" : `Ver todas (${campanhas.length})`}
                      </button>
                    ) : null}
                  </>
                ) : (
                  <p className="trk-empty">Nenhuma conta do período veio de campanha marcada.</p>
                )}
              </TrkCard>
            </>
          )}

          {eventos.isError ? (
            <TrkMessage tone="error" onRetry={() => void eventos.refetch()}>
              Não foi possível carregar os envios dos pixels.
            </TrkMessage>
          ) : (
            <TrkCard
              title="Pixels"
              info="Eventos que o nosso servidor manda para a Meta e o TikTok. Os que saem direto do navegador da pessoa não ficam registrados aqui."
            >
              {eventos.isLoading ? (
                <Carregando />
              ) : (
                <>
                  <div className="overflow-x-auto">
                    <table className="trk-table">
                      <thead>
                        <tr>
                          <th>Pixel</th>
                          <th>Situação</th>
                          <th className="num">Enviados</th>
                          <th className="num">Falhas</th>
                          <th className="num">Não enviados</th>
                          <th className="num">Último envio</th>
                        </tr>
                      </thead>
                      <tbody>
                        {envios.map((envio) => (
                          <tr key={envio.id}>
                            <td>
                              <span className="block text-[color:var(--at-text)]">{envio.nome}</span>
                              <span className="block text-[12px] text-[color:var(--at-text-4)]">{envio.oQueManda}</span>
                            </td>
                            <td>
                              <span className="inline-flex items-center gap-2 whitespace-nowrap">
                                <span className="trk-dot" style={{ background: SITUACAO[envio.situacao].cor }} aria-hidden="true" />
                                {SITUACAO[envio.situacao].texto}
                              </span>
                            </td>
                            <td className="num">{int(envio.enviados)}</td>
                            <td className="num">{int(envio.falhas)}</td>
                            <td className="num">{int(envio.parados)}</td>
                            <td className="num whitespace-nowrap">{quando(envio.ultimo)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {erros.length ? (
                    <ul className="mt-4 space-y-2" aria-label="Motivos das falhas">
                      {erros.slice(0, 5).map((erro) => (
                        <li key={`${erro.pixel}-${erro.texto}`} className="text-[13px] text-[color:var(--at-text-3)]">
                          <span className="text-[color:var(--at-text)]">{erro.pixel}</span> · {erro.texto} · {int(erro.vezes)}{" "}
                          {erro.vezes === 1 ? "vez" : "vezes"}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </>
              )}
            </TrkCard>
          )}
        </div>
      </div>
    </div>
  );
};

const AdminTrackeamentoPage = () => {
  const [numeros, setNumeros] = useState(false);
  return (
    <AdminShell active="tracking" userId="admin" title="Trackeamento" fullBleed>
      {/* A lousa continua montada por baixo: voltar não recarrega as telas. */}
      <div hidden={numeros} data-admin-native>
        <LousaDoFluxo
          extra={
            <button type="button" className="lousa-botao lousa-numeros" aria-label="Números" onClick={() => setNumeros(true)}>
              <ChartNoAxesColumn size={17} strokeWidth={1.8} />
              <span>Números</span>
            </button>
          }
        />
      </div>
      {numeros ? <Numeros verFluxo={() => setNumeros(false)} /> : null}
    </AdminShell>
  );
};

export default AdminTrackeamentoPage;
