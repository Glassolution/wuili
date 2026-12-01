/*
  Player da VSL do funil /vender (01/12/2026). O vídeo é configurado em `videoDaVsl.ts`.

  Arquivo .mp4: começa sozinho e mudo (o navegador só deixa assim) com um selo
  grande "Toque para ouvir". O toque volta para o começo e liga o som: ninguém
  perde o início da fala. Mede quanto foi assistido.

  Sem os controles do navegador (pedido do dono, 01/12/2026): não dá para pular.
  Tocar no vídeo pausa/continua, um botão liga/desliga o som e a barra embaixo
  só mostra o andamento, sem arrastar.
*/
import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { PISO_DE_PESSOAS_AO_VIVO, usePessoasAoVivo } from "@/hooks/usePessoasAoVivo";
import { medirVsl } from "@/lib/funilVender";
import { fonteDoVideo, VIDEO_DA_VSL } from "./videoDaVsl";

const vertical = VIDEO_DA_VSL.formato === "vertical";

// Vertical: limitado pela altura da tela, para o vídeo inteiro caber sem rolar.
const MOLDURA = `relative mx-auto w-full overflow-hidden rounded-[22px] bg-[#111111] shadow-[0_24px_60px_-30px_rgba(17,17,17,0.55)] ring-1 ring-black/5 ${
  vertical ? "aspect-[9/16] max-w-[min(100%,calc(64svh*9/16))]" : "aspect-video rounded-[18px]"
}`;

const MARCOS = [25, 50, 75, 100];
const ESCONDE_EM_MS = 2500;

/** Selo "● N assistindo agora" no topo do vídeo, com a contagem real de presença. */
const SeloAoVivo = ({ total }: { total: number | null }) => {
  if (total === null || total < PISO_DE_PESSOAS_AO_VIVO) return null;
  return (
    <span className="pointer-events-none absolute left-1/2 top-3 z-10 inline-flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black/55 px-3 py-1.5 text-[12.5px] font-semibold text-white backdrop-blur-md">
      <span className="relative flex h-2 w-2">
        <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#EF4444] opacity-75 motion-reduce:animate-none" />
        <span className="relative inline-flex h-2 w-2 rounded-full bg-[#EF4444]" />
      </span>
      <span className="tabular-nums">{total.toLocaleString("pt-BR")}</span> assistindo agora
    </span>
  );
};

type AoProgredir = (fracao: number) => void;

const VideoComSom = ({ src, aoProgredir }: { src: string; aoProgredir?: AoProgredir }) => {
  const video = useRef<HTMLVideoElement>(null);
  const [comSom, setComSom] = useState(false);
  const [pausado, setPausado] = useState(false);
  const [mudo, setMudo] = useState(false);
  const [andamento, setAndamento] = useState(0);
  // Controles escondidos enquanto o vídeo roda: o 1º toque mostra por alguns
  // segundos, o 2º (com eles na tela) pausa (pedido do dono, 01/12/2026).
  const [controlesVisiveis, setControlesVisiveis] = useState(false);
  const esconderDepois = useRef<number | null>(null);
  const medidos = useRef(new Set<number>());
  // Até onde a pessoa já assistiu COM SOM. Libera o "Continuar" e impede pular.
  const maisLonge = useRef(0);
  const aoVivo = usePessoasAoVivo();

  useEffect(() => {
    const elemento = video.current;
    if (!elemento) return;
    elemento.muted = true;
    // Autoplay mudo pode ser recusado (economia de dados): aí fica a capa com o selo.
    elemento.play().catch(() => undefined);
  }, []);

  const ouvir = () => {
    const elemento = video.current;
    if (!elemento) return;
    elemento.currentTime = 0;
    maisLonge.current = 0;
    elemento.muted = false;
    setMudo(false);
    setComSom(true);
    medidos.current.clear();
    medirVsl(0);
    elemento.play().catch(() => undefined);
  };

  const mostrarControles = () => {
    setControlesVisiveis(true);
    if (esconderDepois.current) window.clearTimeout(esconderDepois.current);
    esconderDepois.current = window.setTimeout(() => {
      // Pausado, os controles ficam: é por eles que a pessoa volta a assistir.
      if (!video.current?.paused) setControlesVisiveis(false);
    }, ESCONDE_EM_MS);
  };

  useEffect(
    () => () => {
      if (esconderDepois.current) window.clearTimeout(esconderDepois.current);
    },
    [],
  );

  const pausarOuContinuar = () => {
    const elemento = video.current;
    if (!elemento) return;
    if (elemento.paused) elemento.play().catch(() => undefined);
    else elemento.pause();
    mostrarControles();
  };

  const tocarNaTela = () => {
    if (controlesVisiveis) pausarOuContinuar();
    else mostrarControles();
  };

  const alternarSom = () => {
    const elemento = video.current;
    if (!elemento) return;
    elemento.muted = !elemento.muted;
    setMudo(elemento.muted);
    mostrarControles();
  };

  const aoAvancarNoTempo = () => {
    const elemento = video.current;
    if (!elemento || !elemento.duration) return;
    setAndamento(elemento.currentTime / elemento.duration);

    // O vídeo mudo de fundo não conta: o "Continuar" só enche depois do
    // "Toque para ouvir" (pedido do dono, 01/12/2026).
    if (!comSom) return;

    // Só conta tempo assistido de verdade: um salto para a frente não vale.
    if (elemento.currentTime <= maisLonge.current + 1.5) {
      maisLonge.current = Math.max(maisLonge.current, elemento.currentTime);
    }
    aoProgredir?.(maisLonge.current >= elemento.duration - 0.3 ? 1 : maisLonge.current / elemento.duration);
    const assistido = (elemento.currentTime / elemento.duration) * 100;
    for (const marco of MARCOS) {
      if (assistido >= marco - 1 && !medidos.current.has(marco)) {
        medidos.current.add(marco);
        medirVsl(marco);
      }
    }
  };

  return (
    <div className={MOLDURA} data-pessoas-ao-vivo={aoVivo ?? ""}>
      <SeloAoVivo total={aoVivo} />
      <video
        ref={video}
        src={src}
        poster={VIDEO_DA_VSL.capa || undefined}
        playsInline
        loop={!comSom}
        disablePictureInPicture
        controlsList="nodownload noplaybackrate noremoteplayback"
        onContextMenu={(evento) => evento.preventDefault()}
        preload="auto"
        onPlay={() => setPausado(false)}
        onPause={() => setPausado(true)}
        onTimeUpdate={aoAvancarNoTempo}
        onSeeking={() => {
          const elemento = video.current;
          if (elemento && comSom && elemento.currentTime > maisLonge.current + 1.5) elemento.currentTime = maisLonge.current;
        }}
        onEnded={() => {
          if (comSom) aoProgredir?.(1);
        }}
        className="absolute inset-0 h-full w-full object-cover"
      />
      {!comSom && (
        <button
          type="button"
          onClick={ouvir}
          aria-label="Assistir o vídeo com som"
          className="absolute inset-0 flex items-center justify-center outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
        >
          <span className="flex flex-col items-center gap-2 rounded-[20px] bg-[#2563EB] px-6 py-4 text-white shadow-[0_18px_40px_-16px_rgba(37,99,235,0.9)]">
            <span className="text-[13px] font-semibold">Seu vídeo já começou</span>
            <Volume2 className="h-9 w-9 animate-pulse motion-reduce:animate-none" strokeWidth={2} />
            <span className="text-[14px] font-bold">Toque para ouvir</span>
          </span>
        </button>
      )}
      {comSom && (
        <>
          {/* 1º toque mostra os controles; com eles na tela, o toque pausa ou continua. Não há barra para pular. */}
          <button
            type="button"
            onClick={tocarNaTela}
            aria-label={controlesVisiveis ? (pausado ? "Continuar o vídeo" : "Pausar o vídeo") : "Mostrar os controles do vídeo"}
            className="absolute inset-0 outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
          />
          <div
            className={`pointer-events-none absolute inset-0 z-10 transition-opacity duration-300 ${
              controlesVisiveis || pausado ? "opacity-100" : "opacity-0"
            }`}
          >
            <span className="absolute inset-0 bg-black/20" />
            <span className="absolute left-1/2 top-1/2 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white backdrop-blur-md">
              {pausado ? <Play className="ml-1 h-7 w-7 fill-white" /> : <Pause className="h-7 w-7 fill-white" />}
            </span>
            <button
              type="button"
              onClick={alternarSom}
              tabIndex={controlesVisiveis || pausado ? 0 : -1}
              aria-label={mudo ? "Ligar o som" : "Desligar o som"}
              className={`absolute bottom-4 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-black/45 text-white outline-none backdrop-blur-md focus-visible:ring-2 focus-visible:ring-white ${
                controlesVisiveis || pausado ? "pointer-events-auto" : ""
              }`}
            >
              {mudo ? <VolumeX className="h-[18px] w-[18px]" /> : <Volume2 className="h-[18px] w-[18px]" />}
            </button>
          </div>
          {/* Só mostra o andamento; não é clicável. */}
          <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-1 bg-white/25">
            <span className="block h-full bg-[#2563EB] transition-[width] duration-300 ease-linear" style={{ width: `${andamento * 100}%` }} />
          </span>
        </>
      )}
    </div>
  );
};

export const PlayerDaVsl = ({ aoProgredir }: { aoProgredir?: AoProgredir }) => {
  const fonte = fonteDoVideo(VIDEO_DA_VSL.endereco);

  if (fonte?.tipo === "arquivo") return <VideoComSom src={fonte.src} aoProgredir={aoProgredir} />;

  if (fonte?.tipo === "iframe") {
    return (
      <div className={MOLDURA}>
        <iframe
          src={fonte.src}
          title={VIDEO_DA_VSL.titulo}
          allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
          allowFullScreen
          loading="lazy"
          className="absolute inset-0 h-full w-full border-0"
        />
      </div>
    );
  }

  // Sem vídeo: só aparece no `npm run dev` (em produção a etapa sai do funil).
  return (
    <div className={`${MOLDURA} flex flex-col items-center justify-center gap-3 text-center`}>
      <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/20">
        <Play className="ml-1 h-7 w-7 fill-white text-white" />
      </span>
      <p className="max-w-[260px] px-4 text-[13px] leading-snug text-white/70">
        Espaço da VSL. Cole o link do vídeo em <code className="text-white/90">videoDaVsl.ts</code>.
      </p>
    </div>
  );
};
