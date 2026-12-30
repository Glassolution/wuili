import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Maximize, Minus, Monitor, Plus, Smartphone } from "lucide-react";
import { supabase, supabaseUrl } from "@/integrations/supabase/client";
import { listarOpcoesDaFornecedora } from "../../../../supabase/functions/_shared/supplierOptions";
import { MEDIDAS, caminhosDaVelo, nomeDoQuadro, type Aparelho, type TelaDoFluxo } from "@/lib/lousa/fluxo";
import { buscarClientesAntigos, buscarFluxo, contarFluxo } from "@/lib/lousa/numerosDoFluxo";
import { PRESETS, belemKey, buildWindow, isTimeout, type Preset } from "@/lib/adminRastreioAcessos";
import { AdminDateRangePicker, type DateRange } from "@/components/admin/AdminDateRangePicker";
import { NumerosDaTela } from "@/components/admin/lousa/NumerosDaTela";
import { useMoverLousa } from "@/components/admin/lousa/useMoverLousa";
import "@/styles/admin-lousa.css";

/*
 * Lousa do Trackeamento: as telas reais da Velo, na ordem em que a pessoa passa
 * por elas, da página inicial ao painel. A ordem vem de src/lib/lousa/fluxo.ts; o isolamento
 * de cada quadro, de public/lousa-ambiente.js. Embaixo de cada tela até o
 * pagamento, quantas pessoas chegaram, passaram e saíram (lib/lousa/numerosDoFluxo).
 */

const CHAVE_DO_APARELHO = "velo:lousa-aparelho";
/** Quantos quadros carregam ao mesmo tempo. */
const POR_VEZ = 2;
/** Depois disso a fila anda, mesmo que a tela não tenha avisado. */
const DESISTIR_EM = 30_000;
const ESPACO: Record<Aparelho, number> = { celular: 110, computador: 220 };
const ENTRE_CAMINHOS = 400;
/** Barra de cima e nome da tela. */
const TOPO = 124;
/** Rodapé que fica livre para os números e o zoom (--lousa-rodape no CSS). */
const rodapeDe = (el: HTMLElement) => parseFloat(getComputedStyle(el).getPropertyValue("--lousa-rodape")) || 0;

const lerAparelho = (): Aparelho => {
  try {
    return window.localStorage.getItem(CHAVE_DO_APARELHO) === "computador" ? "computador" : "celular";
  } catch {
    return "celular";
  }
};

/** Um produto real, à venda e sem opções a escolher, para a ficha e a publicação. */
const buscarProduto = async (): Promise<string | null> => {
  const { data, error } = await supabase
    .from("catalog_products")
    .select("id, source, images, variants, cost_price")
    .eq("is_active", true)
    .eq("is_blocked", false)
    .gt("stock_quantity", 0)
    .order("reviews_count", { ascending: false, nullsFirst: false })
    .limit(60);
  if (error) throw error;
  const lista = (data ?? []).filter((p) => p.source !== "aliexpress" && Array.isArray(p.images) && p.images.length > 1);
  const simples = lista.find((p) => !listarOpcoesDaFornecedora(p.variants, Number(p.cost_price ?? 0)).length);
  return (simples ?? lista[0])?.id ?? null;
};

type Situacao = { altura?: number; pronta?: boolean; chegou?: boolean };

type AvisoDoQuadro = { fonte?: string; id?: string; altura?: number; pronta?: boolean; chegou?: boolean };

type QuadroProps = {
  tela: TelaDoFluxo;
  ordem: number;
  aparelho: Aparelho;
  situacao: Situacao;
  carregar: boolean;
  numeros?: ReactNode;
};

const Quadro = ({ tela, ordem, aparelho, situacao, carregar, numeros }: QuadroProps) => {
  const { largura, altura } = MEDIDAS[aparelho];
  const alto = tela.soTopo ? altura : (situacao.altura ?? altura);
  return (
    <figure
      className="lousa-tela"
      style={{ width: largura, height: alto, "--alto": `${alto}px` } as CSSProperties}
      data-aparelho={aparelho}
      data-tela={tela.id}
      data-contada={numeros ? "" : undefined}
    >
      <figcaption className="lousa-nome">
        <span className="lousa-ordem">{ordem}</span>
        <span className="truncate">{tela.nome}</span>
        {tela.quem ? <span className="lousa-quem">{tela.quem}</span> : null}
      </figcaption>
      <div className="lousa-quadro">
        {tela.rota ? (
          <>
            {carregar ? (
              <iframe
                name={nomeDoQuadro(tela, supabaseUrl)}
                src={tela.rota}
                title={tela.nome}
                width={largura}
                height={alto}
                tabIndex={-1}
                aria-hidden="true"
                sandbox="allow-scripts allow-same-origin allow-forms"
                data-pronta={situacao.pronta || undefined}
              />
            ) : null}
            {situacao.pronta ? null : <div className="lousa-espera" aria-hidden="true" />}
            {situacao.pronta && situacao.chegou === false ? (
              <p className="lousa-aviso">O caminho até esta tela mudou. Atualize os passos dela em fluxo.ts.</p>
            ) : null}
          </>
        ) : (
          <div className="lousa-fora">
            <strong>ValidaPay</strong>
            <span>Pix ou cartão, na página segura da ValidaPay.</span>
          </div>
        )}
      </div>
      {numeros}
    </figure>
  );
};

const Botao = ({ rotulo, onClick, children, ligado }: { rotulo: string; onClick: () => void; children: ReactNode; ligado?: boolean }) => (
  <button type="button" className="lousa-botao" aria-label={rotulo} title={rotulo} aria-pressed={ligado} onClick={onClick}>
    {children}
  </button>
);

export const LousaDoFluxo = ({ extra }: { extra?: ReactNode }) => {
  const janela = useRef<HTMLDivElement>(null);
  const mundo = useRef<HTMLDivElement>(null);
  const { vista, porcento, aplicar, zoomNoCentro } = useMoverLousa(janela, mundo);
  const [aparelho, setAparelho] = useState<Aparelho>(lerAparelho);
  const [situacoes, setSituacoes] = useState<Record<string, Situacao>>({});

  const produto = useQuery({ queryKey: ["admin-lousa-produto"], queryFn: buscarProduto, staleTime: Infinity });
  const produtoId = produto.data ?? "";
  const caminhos = useMemo(() => caminhosDaVelo({ aparelho, produtoId }), [aparelho, produtoId]);
  const telas = useMemo(() => caminhos.flatMap((caminho) => caminho.telas), [caminhos]);

  // Números do período, sempre do aparelho escolhido.
  const [preset, setPreset] = useState<Preset | "custom">("last7");
  const [custom, setCustom] = useState<DateRange | null>(null);
  const [agora, setAgora] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(Date.now()), 5 * 60_000);
    return () => window.clearInterval(id);
  }, []);
  const periodo = useMemo(() => buildWindow(preset, custom, agora), [preset, custom, agora]);
  const fim = periodo.from + periodo.span;
  const fluxo = useQuery({
    queryKey: ["admin-lousa-fluxo", periodo.from, fim],
    queryFn: () => buscarFluxo(periodo.from, fim),
    placeholderData: keepPreviousData,
    refetchInterval: 5 * 60_000,
    staleTime: 60_000,
    retry: (vezes, erro) => !isTimeout(erro) && vezes < 1,
  });
  const antigos = useQuery({
    queryKey: ["admin-lousa-clientes-antigos", periodo.range.startKey],
    queryFn: () => buscarClientesAntigos(periodo.from),
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    retry: (vezes, erro) => !isTimeout(erro) && vezes < 1,
  });
  const contadas = useMemo(() => {
    const ids = caminhos[0].telas.map((tela) => tela.id);
    return ids.slice(0, ids.indexOf("pagamento") + 1);
  }, [caminhos]);
  const numeros = useMemo(
    () => (fluxo.data && antigos.data ? contarFluxo(fluxo.data, contadas, aparelho, antigos.data) : undefined),
    [fluxo.data, antigos.data, contadas, aparelho],
  );
  const semNumeros = fluxo.isError || antigos.isError;

  // Fila: uma tela só abre quando as anteriores terminaram, para não pesar.
  const abertas = useMemo(() => {
    const lista = new Set<string>();
    let abrindo = 0;
    for (const tela of telas) {
      if (!tela.rota) continue;
      if (!situacoes[tela.id]?.pronta) {
        if (abrindo >= POR_VEZ || (tela.rota.startsWith("/dashboard/catalogo/") && !produtoId)) continue;
        abrindo += 1;
      }
      lista.add(tela.id);
    }
    return lista;
  }, [telas, situacoes, produtoId]);

  useEffect(() => {
    const ouvir = (e: MessageEvent<AvisoDoQuadro>) => {
      if (e.origin !== window.location.origin || e.data?.fonte !== "velo-lousa" || !e.data.id) return;
      const quadro = mundo.current?.querySelector<HTMLIFrameElement>(`[data-tela="${CSS.escape(e.data.id)}"] iframe`);
      if (!quadro || quadro.contentWindow !== e.source) return;
      const { id, altura, pronta, chegou } = e.data;
      setSituacoes((atual) => ({
        ...atual,
        [id]: {
          altura: altura ? Math.min(20_000, Math.ceil(altura)) : atual[id]?.altura,
          pronta: pronta || atual[id]?.pronta,
          chegou: chegou ?? atual[id]?.chegou,
        },
      }));
    };
    window.addEventListener("message", ouvir);
    return () => window.removeEventListener("message", ouvir);
  }, []);

  // Só desenha o que está à vista (e um pouco em volta): tudo de uma vez esgota a placa de vídeo.
  useEffect(() => {
    const observador = new IntersectionObserver(
      (entradas) => {
        for (const { target, isIntersecting } of entradas) (target as HTMLElement).dataset.fora = isIntersecting ? "" : "sim";
      },
      { root: janela.current, rootMargin: "200px" },
    );
    mundo.current?.querySelectorAll(".lousa-quadro").forEach((quadro) => observador.observe(quadro));
    return () => observador.disconnect();
  }, [telas]);

  const esperando = [...abertas].filter((id) => !situacoes[id]?.pronta).join("|");
  useEffect(() => {
    if (!esperando) return;
    const id = window.setTimeout(() => {
      setSituacoes((atual) => {
        const nova = { ...atual };
        for (const tela of esperando.split("|")) nova[tela] = { ...nova[tela], pronta: true };
        return nova;
      });
    }, DESISTIR_EM);
    return () => window.clearTimeout(id);
  }, [esperando]);

  /** Começo do caminho: umas três telas à vista, a partir da primeira. */
  const irAoComeco = useCallback(
    (suave = false) => {
      const el = janela.current;
      if (!el?.clientWidth) return;
      const { largura, altura } = MEDIDAS[aparelho];
      const quantas = el.clientWidth < 640 ? 1.25 : aparelho === "celular" ? 4.4 : 2.6;
      const livre = el.clientHeight - TOPO - rodapeDe(el);
      const zoom = Math.min(livre / altura, el.clientWidth / (quantas * (largura + ESPACO[aparelho])));
      const margem = el.clientWidth < 640 ? 24 : 56;
      aplicar({ zoom, x: margem, y: TOPO + Math.max(0, (livre - altura * zoom) / 2) }, suave);
    },
    [aparelho, aplicar],
  );

  const verTudo = useCallback(() => {
    const el = janela.current;
    const tudo = mundo.current;
    if (!el || !tudo) return;
    const largura = tudo.offsetWidth;
    const altura = tudo.offsetHeight;
    const livre = el.clientHeight - TOPO - rodapeDe(el);
    const zoom = Math.min((el.clientWidth - 80) / largura, livre / altura, 1);
    aplicar({ zoom, x: (el.clientWidth - largura * zoom) / 2, y: TOPO + Math.max(0, (livre - altura * zoom) / 2) }, true);
  }, [aplicar]);

  // Enquadra ao abrir e ao trocar de aparelho; a aba escondida ainda não tem tamanho.
  useLayoutEffect(() => {
    const el = janela.current;
    if (!el) return;
    if (el.clientWidth) {
      irAoComeco();
      return;
    }
    const observador = new ResizeObserver(() => {
      if (!el.clientWidth) return;
      observador.disconnect();
      irAoComeco();
    });
    observador.observe(el);
    return () => observador.disconnect();
  }, [irAoComeco]);

  const trocarAparelho = (novo: Aparelho) => {
    if (novo === aparelho) return;
    setSituacoes({});
    setAparelho(novo);
    try {
      window.localStorage.setItem(CHAVE_DO_APARELHO, novo);
    } catch {
      // Sem storage: só não lembra a escolha.
    }
  };

  const teclar = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const mover = (dx: number, dy: number) => aplicar({ ...vista.current, x: vista.current.x + dx, y: vista.current.y + dy }, true);
    const acoes: Record<string, () => void> = {
      ArrowLeft: () => mover(160, 0),
      ArrowRight: () => mover(-160, 0),
      ArrowUp: () => mover(0, 160),
      ArrowDown: () => mover(0, -160),
      "+": () => zoomNoCentro(1.25),
      "=": () => zoomNoCentro(1.25),
      "-": () => zoomNoCentro(0.8),
      "0": () => irAoComeco(true),
      "1": verTudo,
    };
    const acao = acoes[e.key];
    if (!acao || e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    acao();
  };

  return (
    <div
      ref={janela}
      className="lousa"
      role="application"
      aria-label="Lousa com as telas da Velo em ordem, da página inicial ao painel. Setas movem, mais e menos dão zoom."
      tabIndex={0}
      onKeyDown={teclar}
    >
      <div ref={mundo} className="lousa-mundo" style={{ gap: ENTRE_CAMINHOS }}>
        {caminhos.map((caminho) => (
          <div key={caminho.id} className="lousa-caminho" style={{ gap: ESPACO[aparelho] }} aria-label={caminho.nome}>
            {caminho.telas.map((tela, indice) => (
              <Quadro
                key={`${aparelho}-${tela.id}`}
                tela={tela}
                ordem={indice + 1}
                aparelho={aparelho}
                situacao={situacoes[tela.id] ?? {}}
                carregar={abertas.has(tela.id)}
                numeros={
                  caminho === caminhos[0] && contadas.includes(tela.id) && !semNumeros ? (
                    <NumerosDaTela
                      numeros={numeros?.[tela.id]}
                      ultima={tela.id === contadas[contadas.length - 1]}
                      trocando={fluxo.isPlaceholderData || antigos.isPlaceholderData}
                    />
                  ) : null
                }
              />
            ))}
          </div>
        ))}
      </div>

      <div className="lousa-barra" data-lousa-controle>
        <div className="lousa-grupo" role="group" aria-label="Aparelho">
          <Botao rotulo="Tela de celular" ligado={aparelho === "celular"} onClick={() => trocarAparelho("celular")}>
            <Smartphone size={17} strokeWidth={1.8} />
            <span>Celular</span>
          </Botao>
          <Botao rotulo="Tela de computador" ligado={aparelho === "computador"} onClick={() => trocarAparelho("computador")}>
            <Monitor size={17} strokeWidth={1.8} />
            <span>Computador</span>
          </Botao>
        </div>
        <AdminDateRangePicker
          presets={PRESETS}
          value={preset}
          range={periodo.range}
          todayKey={belemKey(new Date(agora))}
          onPreset={(valor) => setPreset(valor as Preset)}
          onCustom={(intervalo) => {
            setCustom(intervalo);
            setPreset("custom");
          }}
        />
        {extra}
      </div>

      {semNumeros ? (
        <p className="lousa-falha" role="alert" data-lousa-controle>
          Não foi possível carregar os números das telas.
          <button
            type="button"
            onClick={() => {
              if (fluxo.isError) void fluxo.refetch();
              if (antigos.isError) void antigos.refetch();
            }}
          >
            Tentar de novo
          </button>
        </p>
      ) : null}

      <div className="lousa-zoom" data-lousa-controle>
        <Botao rotulo="Tirar zoom" onClick={() => zoomNoCentro(0.8)}>
          <Minus size={17} />
        </Botao>
        <button type="button" className="lousa-botao lousa-porcento" title="Voltar ao começo" onClick={() => irAoComeco(true)}>
          {porcento}%
        </button>
        <Botao rotulo="Dar zoom" onClick={() => zoomNoCentro(1.25)}>
          <Plus size={17} />
        </Botao>
        <Botao rotulo="Ver tudo" onClick={verTudo}>
          <Maximize size={16} />
        </Botao>
      </div>
    </div>
  );
};
