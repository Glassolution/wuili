import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { useReducedMotion } from "framer-motion";
import { AtShimmer, atFormat, smoothPath, useWidth, type AtFormat } from "@/components/admin/AdminAtelier";
import { degrauDoEixo, variacao, type EtapaDoFunil } from "@/lib/adminVisaoGeral";

/*
 * Peças da Visão geral do admin (24/12/2026), medidas na referência do dono:
 * fundo #f1f1f1, cartões brancos, linha azul com o período anterior pontilhado,
 * variação com setinha na diagonal. Só apresentação: os números chegam prontos.
 * Estilos em src/styles/admin-painel.css (classes .vg-*).
 */

/* ------------------------------------------------------------------------ */
/* Ícones                                                                   */
/* ------------------------------------------------------------------------ */

const Icone = ({ children, size = 20 }: { children: ReactNode; size?: number }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 20 20"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

export const VgCalendario = () => (
  <Icone>
    <rect x="3.5" y="4.25" width="13" height="12.25" rx="2.75" />
    <path d="M3.75 8.5h12.5M7 2.75v3M13 2.75v3" />
  </Icone>
);

/** Atualizar: dois arcos em volta de pontinhos. */
export const VgAtualizar = () => (
  <Icone>
    <path d="M4 8.25A6.4 6.4 0 0 1 14.7 5.3L16 6.6M16.25 3.5v3.25H13M16 11.75A6.4 6.4 0 0 1 5.3 14.7L4 13.4M3.75 16.5v-3.25H7" />
    <circle cx="8.4" cy="10" r=".6" fill="currentColor" />
    <circle cx="11.6" cy="10" r=".6" fill="currentColor" />
  </Icone>
);

export const VgTelaCheia = () => (
  <Icone>
    <path d="M11.75 4h4.25v4.25M15.75 4.25 11.5 8.5M8.25 16H4v-4.25M4.25 15.75 8.5 11.5" />
  </Icone>
);

const Seta = ({ sobe }: { sobe: boolean }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 10 10"
    width="8"
    height="8"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={sobe ? undefined : { transform: "scaleY(-1)" }}
  >
    <path d="M1.75 8.25 8 2M3.25 1.9H8.1v4.85" />
  </svg>
);

/* ------------------------------------------------------------------------ */
/* Texto                                                                    */
/* ------------------------------------------------------------------------ */

const pct1 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const pct0 = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 });
const pct2 = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 2 });

const formatar = (valor: number, formato: AtFormat) => (formato === "percent" ? pct2.format(valor) : atFormat(valor, formato));

const compacto = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const formatarEixo = (valor: number, formato: AtFormat) => {
  if (formato === "currency") return `R$ ${compacto.format(valor)}`;
  if (formato === "percent") {
    return new Intl.NumberFormat("pt-BR", { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 2 }).format(valor);
  }
  return compacto.format(valor);
};

/** Variação contra o período anterior: verde quando é boa notícia, cinza no resto. */
export const VgVariacao = ({ atual, anterior, menosEhBom }: { atual: number; anterior: number | null; menosEhBom?: boolean }) => {
  if (anterior === null) return null;
  const taxa = variacao(atual, anterior);
  if (taxa === null || Math.abs(taxa) < 0.0005) {
    return (
      <span className="vg-var" title={taxa === null ? "Sem valor no período anterior para comparar" : "Igual ao período anterior"}>
        —
      </span>
    );
  }
  const sobe = taxa > 0;
  const boa = menosEhBom ? !sobe : sobe;
  const numero = Math.abs(taxa) * 100;
  const texto = `${(numero < 10 ? pct1 : pct0).format(numero)}%`;
  return (
    <span className="vg-var" data-boa={boa || undefined} aria-label={`${sobe ? "Subiu" : "Caiu"} ${texto}`}>
      <Seta sobe={sobe} />
      {texto}
    </span>
  );
};

const Titulo = ({ children, dica }: { children: ReactNode; dica: string }) => (
  <h3 className="vg-titulo">
    <span title={dica}>{children}</span>
  </h3>
);

const Grande = ({
  valor,
  anterior,
  formato,
  carregando,
  menosEhBom,
}: {
  valor: number | null;
  anterior: number | null;
  formato: AtFormat;
  carregando: boolean;
  menosEhBom?: boolean;
}) => (
  <p className="vg-grande">
    {carregando ? <AtShimmer className="h-6 w-32" /> : valor === null ? "—" : formatar(valor, formato)}
    {!carregando && valor !== null ? <VgVariacao atual={valor} anterior={anterior} menosEhBom={menosEhBom} /> : null}
  </p>
);

const Aviso = ({ children }: { children: ReactNode }) => <p className="vg-aviso">{children}</p>;

/* ------------------------------------------------------------------------ */
/* Moldura: linha de cartões que se ajusta quando um deles é escondido       */
/* ------------------------------------------------------------------------ */

export const VgLinha = ({ colunas, tipo, children }: { colunas: number; tipo: "resumo" | "cartoes"; children: ReactNode }) =>
  colunas > 0 ? (
    <div className="vg-linha" data-tipo={tipo} style={{ "--vg-colunas": colunas } as CSSProperties}>
      {children}
    </div>
  ) : null;

/* ------------------------------------------------------------------------ */
/* Cartão pequeno com minigráfico                                           */
/* ------------------------------------------------------------------------ */

const pontosDe = (valores: number[], total: number, largura: number, altura: number, teto: number, folga = 0, piso = 0) =>
  valores.map((v, i) => ({
    x: total > 1 ? (i / (total - 1)) * largura : largura / 2,
    y: folga + (1 - Math.min(Math.max((v - piso) / (teto - piso), 0), 1)) * (altura - folga * 2),
  }));

export const VgResumo = ({
  titulo,
  dica,
  valor,
  anterior,
  formato,
  serie,
  serieAnterior,
  carregando,
}: {
  titulo: string;
  dica: string;
  valor: number | null;
  anterior: number | null;
  formato: AtFormat;
  serie: number[];
  serieAnterior: number[] | null;
  carregando: boolean;
}) => {
  const gradiente = useId();
  const L = 84;
  const A = 26;
  const teto = Math.max(...serie, ...(serieAnterior ?? []), 0) || 1;
  const total = Math.max(serie.length, 2);
  const valores = serie.length === 1 ? [serie[0], serie[0]] : serie;
  const linha = smoothPath(pontosDe(valores, total, L, A, teto, 3));
  const antes = serieAnterior && serieAnterior.length > 1 ? smoothPath(pontosDe(serieAnterior, serieAnterior.length, L, A, teto, 3)) : "";
  return (
    <article className="vg-cartao vg-resumo">
      <Titulo dica={dica}>{titulo}</Titulo>
      <div className="vg-resumo-base">
        <p className="vg-resumo-valor">
          {carregando ? <AtShimmer className="h-4 w-24" /> : valor === null ? "—" : formatar(valor, formato)}
          {!carregando && valor !== null ? <VgVariacao atual={valor} anterior={anterior} /> : null}
        </p>
        {!carregando && valor !== null ? (
          <svg viewBox={`0 0 ${L} ${A}`} preserveAspectRatio="none" height={A} aria-hidden="true" className="vg-mini">
            <defs>
              <linearGradient id={gradiente} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" className="vg-area-cima" />
                <stop offset="100%" className="vg-area-baixo" />
              </linearGradient>
            </defs>
            {antes ? <path d={antes} className="vg-traco-antes" /> : null}
            <path d={`${linha} L${L},${A} L0,${A} Z`} fill={`url(#${gradiente})`} />
            <path d={linha} className="vg-traco" />
          </svg>
        ) : null}
      </div>
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Cartão com gráfico de linha                                              */
/* ------------------------------------------------------------------------ */

export const VgGrafico = ({
  titulo,
  dica,
  valor,
  anterior,
  formato,
  serie,
  serieAnterior,
  rotulos,
  rotulosAnteriores,
  eixo,
  legenda,
  legendaAnterior,
  altura,
  passos,
  largo,
  carregando,
  aviso,
}: {
  titulo: string;
  dica: string;
  valor: number | null;
  anterior: number | null;
  formato: AtFormat;
  serie: number[];
  /** null = comparação desligada. */
  serieAnterior: number[] | null;
  /** Texto do balão de cada ponto. */
  rotulos: string[];
  rotulosAnteriores: string[];
  /** Texto do eixo de baixo de cada ponto. */
  eixo: string[];
  legenda: string;
  legendaAnterior: string;
  altura: number;
  /** Divisões do eixo vertical. */
  passos: number;
  largo?: boolean;
  carregando: boolean;
  /** Mensagem no lugar do gráfico (consulta que falhou, por exemplo). */
  aviso?: string | null;
}) => {
  const gradiente = useId();
  const semMovimento = useReducedMotion();
  const [plotRef, largura] = useWidth();
  const [ponto, setPonto] = useState<number | null>(null);

  const valores = serie.length ? serie : [0];
  const antes = serieAnterior && serieAnterior.length ? serieAnterior : null;
  const total = Math.max(valores.length, antes?.length ?? 0, 2);
  const maior = Math.max(...valores, ...(antes ?? []), 0);
  const menor = Math.min(...valores, ...(antes ?? []), 0);
  const degrau = degrauDoEixo(Math.max(maior, -menor), passos);
  // reembolso maior que venda deixa o ponto negativo: o eixo desce abaixo do zero
  const abaixo = Math.ceil(-menor / degrau - 1e-9);
  const acima = abaixo > 0 ? Math.ceil(maior / degrau - 1e-9) : passos;
  const divisoes = acima + abaixo;
  const teto = degrau * acima;
  const piso = -degrau * abaixo;
  const ticks = Array.from({ length: divisoes + 1 }, (_, i) => degrau * (acima - i) || 0);
  // sem movimento só o zero faz sentido; e contagens não têm meio
  const mostrarTick = (tick: number) =>
    tick === 0 || ((maior > 0 || menor < 0) && (formato !== "integer" || Number.isInteger(tick)));

  const pontos = pontosDe(valores.length === 1 ? [valores[0], valores[0]] : valores, total, largura, altura, teto, 0, piso);
  const pontosAntes = antes ? pontosDe(antes, total, largura, altura, teto, 0, piso) : [];
  const linha = largura > 0 ? smoothPath(pontos) : "";
  const linhaAntes = largura > 0 && pontosAntes.length > 1 ? smoothPath(pontosAntes) : "";
  const ultimo = pontos[pontos.length - 1];
  const zero = (teto / (teto - piso)) * altura;
  const area = linha ? `${linha} L${ultimo.x},${zero} L${pontos[0].x},${zero} Z` : "";

  const salto = Math.max(1, Math.ceil(eixo.length / Math.max(2, Math.floor(largura / 96))));
  const x = (i: number) => (i / (total - 1)) * largura;
  const ativo = ponto === null ? null : Math.min(ponto, total - 1);

  return (
    <article className="vg-cartao vg-grafico" data-largo={largo || undefined}>
      <Titulo dica={dica}>{titulo}</Titulo>
      <Grande valor={valor} anterior={antes ? anterior : null} formato={formato} carregando={carregando} />
      {aviso ? (
        <Aviso>{aviso}</Aviso>
      ) : (
        <>
          <div className="vg-plot" style={{ height: altura }}>
            {ticks.map((tick, i) => (
              <span key={i} className="vg-grade" style={{ top: `${(i / divisoes) * 100}%` }}>
                <span className="vg-eixo-y">{mostrarTick(tick) ? formatarEixo(tick, formato) : ""}</span>
              </span>
            ))}
            <div
              ref={plotRef}
              className="vg-tela"
              role="img"
              aria-label={`${titulo}: ${valor === null ? "sem dados" : formatar(valor, formato)}`}
              onPointerMove={(event) => {
                const caixa = event.currentTarget.getBoundingClientRect();
                const razao = Math.min(Math.max((event.clientX - caixa.left) / caixa.width, 0), 1);
                setPonto(Math.round(razao * (total - 1)));
              }}
              onPointerLeave={() => setPonto(null)}
            >
              {carregando ? (
                <AtShimmer className="h-full w-full opacity-60" />
              ) : largura > 0 ? (
                <svg width={largura} height={altura} className="absolute inset-0 overflow-visible" aria-hidden="true">
                  <defs>
                    <linearGradient id={gradiente} x1="0" x2="0" y1="0" y2="1">
                      <stop offset="0%" className="vg-area-cima" />
                      <stop offset="100%" className="vg-area-baixo" />
                    </linearGradient>
                  </defs>
                  <path d={area} fill={`url(#${gradiente})`} />
                  {linhaAntes ? <path d={linhaAntes} className="vg-traco-antes" /> : null}
                  <path d={linha} className="vg-traco" pathLength={1} data-anim={!semMovimento || undefined} />
                  {ativo !== null ? (
                    <>
                      <line x1={x(ativo)} x2={x(ativo)} y1={0} y2={altura} className="vg-guia" />
                      {pontosAntes[ativo] ? <circle cx={x(ativo)} cy={pontosAntes[ativo].y} r={3.5} className="vg-ponto-antes" /> : null}
                      {pontos[ativo] ? <circle cx={x(ativo)} cy={pontos[ativo].y} r={4} className="vg-ponto" /> : null}
                    </>
                  ) : null}
                </svg>
              ) : null}
              {ativo !== null && !carregando ? (
                <div
                  className="vg-balao"
                  style={{ left: x(ativo), transform: `translateX(${ativo / (total - 1) > 0.55 ? "calc(-100% - 12px)" : "12px"})` }}
                >
                  <strong>{titulo}</strong>
                  {ativo < valores.length ? (
                    <span>
                      <i data-serie="agora" />
                      {rotulos[ativo]}
                      <b>{formatar(valores[ativo], formato)}</b>
                    </span>
                  ) : null}
                  {antes && ativo < antes.length ? (
                    <span>
                      <i data-serie="antes" />
                      {rotulosAnteriores[ativo]}
                      <b>{formatar(antes[ativo], formato)}</b>
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
          <div className="vg-eixo-x" aria-hidden="true">
            {eixo.map((texto, i) => {
              if (i % salto !== 0) return null;
              const razao = eixo.length > 1 ? i / (total - 1) : 0;
              return (
                <span key={i} style={{ left: `${razao * 100}%`, transform: `translateX(${razao > 0.96 ? "-100%" : razao < 0.02 && largura < 420 ? "0" : "-50%"})` }}>
                  {texto}
                </span>
              );
            })}
          </div>
          <div className="vg-legenda">
            <span>
              <i data-serie="agora" />
              <em>{legenda}</em>
            </span>
            {antes ? (
              <span>
                <i data-serie="antes" />
                <em>{legendaAnterior}</em>
              </span>
            ) : null}
          </div>
        </>
      )}
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Composição das vendas                                                    */
/* ------------------------------------------------------------------------ */

export type VgLinhaDaComposicao = {
  label: string;
  dica: string;
  valor: number;
  anterior: number;
  formato?: AtFormat;
  /** Mostra o valor com sinal de menos (dinheiro que saiu). */
  saida?: boolean;
  menosEhBom?: boolean;
};

export const VgComposicao = ({
  titulo,
  dica,
  linhas,
  comparar,
  carregando,
  semDados,
}: {
  titulo: string;
  dica: string;
  linhas: VgLinhaDaComposicao[];
  comparar: boolean;
  carregando: boolean;
  semDados: boolean;
}) => (
  <article className="vg-cartao vg-composicao">
    <Titulo dica={dica}>{titulo}</Titulo>
    <dl>
      {linhas.map((linha) => (
        <div key={linha.label}>
          <dt title={linha.dica}>{linha.label}</dt>
          <dd>
            {carregando ? (
              <AtShimmer className="h-3.5 w-20" />
            ) : semDados ? (
              "—"
            ) : (
              `${linha.saida && linha.valor > 0 ? "-" : ""}${formatar(linha.valor, linha.formato ?? "currency")}`
            )}
          </dd>
          {comparar ? (
            <dd className="vg-composicao-var">
              {carregando || semDados ? null : <VgVariacao atual={linha.valor} anterior={linha.anterior} menosEhBom={linha.menosEhBom} />}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  </article>
);

/* ------------------------------------------------------------------------ */
/* Rosca por canal                                                          */
/* ------------------------------------------------------------------------ */

export type VgFatia = { label: string; value: number };

export const VgRosca = ({
  titulo,
  dica,
  fatias,
  total,
  anterior,
  carregando,
  aviso,
}: {
  titulo: string;
  dica: string;
  fatias: VgFatia[];
  total: number | null;
  anterior: number | null;
  carregando: boolean;
  aviso?: string | null;
}) => {
  const [ativa, setAtiva] = useState<number | null>(null);
  const raio = 63;
  const volta = 2 * Math.PI * raio;
  const soma = fatias.reduce((s, f) => s + f.value, 0);
  const folga = fatias.length > 1 ? 2 : 0;
  let inicio = 0;
  const arcos = fatias.map((fatia) => {
    const tamanho = soma > 0 ? (fatia.value / soma) * volta : 0;
    const arco = { ...fatia, inicio, tamanho };
    inicio += tamanho;
    return arco;
  });
  const visiveis = fatias.slice(0, 2);
  const resto = fatias.slice(2);
  const porcento = (valor: number) => (soma > 0 ? `${pct1.format((valor / soma) * 100)}%` : "0%");
  const destaque = ativa !== null ? fatias[ativa] : null;

  return (
    <article className="vg-cartao vg-rosca">
      <Titulo dica={dica}>{titulo}</Titulo>
      {aviso ? (
        <Aviso>{aviso}</Aviso>
      ) : (
        <>
          <div className="vg-rosca-desenho">
            <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={fatias.map((f) => `${f.label}: ${atFormat(f.value, "currency")}`).join("; ") || "Sem vendas no período"}>
              <circle cx="70" cy="70" r={raio} className="vg-rosca-fundo" />
              {carregando
                ? null
                : arcos.map((arco, i) => (
                    <circle
                      key={arco.label}
                      cx="70"
                      cy="70"
                      r={raio}
                      className="vg-rosca-fatia"
                      data-cor={Math.min(i, 5)}
                      data-apagada={(ativa !== null && ativa !== i) || undefined}
                      strokeDasharray={`${Math.max(arco.tamanho - folga, 1)} ${volta}`}
                      strokeDashoffset={-arco.inicio}
                      transform="rotate(-90 70 70)"
                      onPointerEnter={() => setAtiva(i)}
                      onPointerLeave={() => setAtiva(null)}
                    />
                  ))}
            </svg>
            <div className="vg-rosca-centro">
              {carregando ? (
                <AtShimmer className="h-5 w-16" />
              ) : destaque ? (
                <>
                  <strong>{formatarEixo(destaque.value, "currency")}</strong>
                  <span className="vg-var">{porcento(destaque.value)}</span>
                </>
              ) : (
                <>
                  <strong>{total === null ? "—" : formatarEixo(total, "currency")}</strong>
                  {total !== null ? <VgVariacao atual={total} anterior={anterior} /> : null}
                </>
              )}
            </div>
          </div>
          <div className="vg-legenda vg-legenda-rosca">
            {!carregando && fatias.length === 0 ? <span>Sem vendas no período</span> : null}
            {visiveis.map((fatia, i) => (
              <span key={fatia.label} title={`${fatia.label}: ${atFormat(fatia.value, "currency")} (${porcento(fatia.value)})`}>
                <i data-cor={i} />
                <em>{fatia.label}</em>
              </span>
            ))}
            {resto.length > 0 ? (
              <span className="shrink-0" title={resto.map((f) => `${f.label}: ${atFormat(f.value, "currency")}`).join("\n")}>
                +{resto.length} {resto.length === 1 ? "canal" : "canais"}
              </span>
            ) : null}
          </div>
        </>
      )}
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Barras por plano: em cima o período atual, embaixo o anterior            */
/* ------------------------------------------------------------------------ */

export type VgBarra = { label: string; valor: number; anterior: number };

export const VgBarras = ({
  titulo,
  dica,
  barras,
  comparar,
  carregando,
  aviso,
}: {
  titulo: string;
  dica: string;
  barras: VgBarra[];
  comparar: boolean;
  carregando: boolean;
  aviso?: string | null;
}) => {
  const maior = Math.max(...barras.flatMap((b) => [b.valor, comparar ? b.anterior : 0]), 0) || 1;
  const largura = (valor: number) => ({ width: `calc((100% - 138px) * ${valor / maior})` });
  const visiveis = barras.slice(0, comparar ? 2 : 3);
  const resto = barras.slice(visiveis.length);
  return (
    <article className="vg-cartao vg-barras">
      <Titulo dica={dica}>{titulo}</Titulo>
      {carregando ? (
        <div className="mt-6 space-y-3">
          <AtShimmer className="h-8 w-3/5" />
          <AtShimmer className="h-8 w-4/5" />
        </div>
      ) : barras.length === 0 ? (
        <Aviso>{aviso ?? "Nenhuma venda no período."}</Aviso>
      ) : (
        <ul>
          {visiveis.map((barra) => (
            <li key={barra.label}>
              <p>{barra.label}</p>
              <div className="vg-barra">
                <span style={largura(barra.valor)} />
                {atFormat(barra.valor, "currency")}
                {comparar ? <VgVariacao atual={barra.valor} anterior={barra.anterior} /> : null}
              </div>
              {comparar ? (
                <div className="vg-barra" data-antes title="Período anterior">
                  <span style={largura(barra.anterior)} />
                  {atFormat(barra.anterior, "currency")}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {!carregando && resto.length > 0 ? (
        <p className="vg-mais" title={resto.map((b) => `${b.label}: ${atFormat(b.valor, "currency")}`).join("\n")}>
          +{resto.length} {resto.length === 1 ? "plano" : "planos"}
        </p>
      ) : null}
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Funil de conversão                                                       */
/* ------------------------------------------------------------------------ */

export const VgFunil = ({
  titulo,
  dica,
  etapas,
  etapasAnteriores,
  carregando,
  aviso,
}: {
  titulo: string;
  dica: string;
  etapas: EtapaDoFunil[];
  etapasAnteriores: EtapaDoFunil[] | null;
  carregando: boolean;
  aviso?: string | null;
}) => {
  const base = etapas[0]?.pessoas ?? 0;
  const taxa = (lista: EtapaDoFunil[] | null) => {
    const visitantes = lista?.[0]?.pessoas ?? 0;
    return visitantes > 0 ? (lista?.[lista.length - 1]?.pessoas ?? 0) / visitantes : null;
  };
  const conversao = taxa(etapas);
  // A primeira etapa é muito maior que as outras: ela ocupa a altura toda, com
  // o corte desenhado na barra, e as demais usam uma escala própria.
  const segundaMaior = Math.max(...etapas.slice(1).map((e) => e.pessoas), 0) || 1;
  const cortada = segundaMaior < base * 0.6;
  const alturas = etapas.map((etapa, i) =>
    i === 0 ? 100 : cortada ? (etapa.pessoas / segundaMaior) * 84 : base > 0 ? (etapa.pessoas / base) * 100 : 0,
  );

  return (
    <article className="vg-cartao vg-funil">
      <Titulo dica={dica}>{titulo}</Titulo>
      <Grande valor={conversao} anterior={taxa(etapasAnteriores)} formato="percent" carregando={carregando} />
      {aviso ? (
        <Aviso>{aviso}</Aviso>
      ) : carregando ? (
        <AtShimmer className="mt-6 h-[180px] w-full" />
      ) : base === 0 ? (
        <Aviso>Nenhuma visita registrada no período.</Aviso>
      ) : (
        <ol>
          {etapas.map((etapa, i) => {
            const proxima = alturas[i + 1];
            return (
              <li key={etapa.label} title={`${etapa.label}: ${atFormat(etapa.pessoas, "integer")} pessoas`}>
                <span className="vg-funil-nome">{etapa.label}</span>
                <span className="vg-funil-taxa">{pct2.format(etapa.pessoas / base)}</span>
                <span className="vg-funil-area">
                  <span className="vg-funil-barra" style={{ height: `${Math.max(alturas[i], etapa.pessoas > 0 ? 2 : 0)}%` }}>
                    {i === 0 && cortada ? <span className="vg-funil-corte" /> : null}
                  </span>
                  {proxima !== undefined ? (
                    <svg viewBox="0 0 10 100" preserveAspectRatio="none" aria-hidden="true">
                      <polygon points={`0,${100 - alturas[i]} 10,${100 - proxima} 10,100 0,100`} />
                    </svg>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </article>
  );
};

/* ------------------------------------------------------------------------ */
/* Botão com caixinha (Comparar, Personalizar)                              */
/* ------------------------------------------------------------------------ */

export const VgMenu = ({
  botao,
  className,
  lado = "start",
  label,
  children,
}: {
  botao: ReactNode;
  className: string;
  lado?: "start" | "end";
  label: string;
  children: (fechar: () => void) => ReactNode;
}) => {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const clique = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setAberto(false);
    };
    const tecla = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAberto(false);
    };
    document.addEventListener("mousedown", clique);
    document.addEventListener("keydown", tecla);
    return () => {
      document.removeEventListener("mousedown", clique);
      document.removeEventListener("keydown", tecla);
    };
  }, [aberto]);
  return (
    <div ref={ref} className="relative">
      <button type="button" className={className} aria-haspopup="dialog" aria-expanded={aberto} onClick={() => setAberto((v) => !v)}>
        {botao}
      </button>
      {aberto ? (
        <div className="vg-menu" data-lado={lado} role="dialog" aria-label={label}>
          {children(() => setAberto(false))}
        </div>
      ) : null}
    </div>
  );
};
