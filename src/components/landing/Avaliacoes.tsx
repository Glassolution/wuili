import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ChevronDown, Pause, Play, Star, TrendingUp } from "lucide-react";
import { LISTRAS } from "@/components/landing/TresPassos";
import { useNumerosDoFunil } from "@/hooks/useNumerosDoFunil";

/*
  "Eles já estão vendendo. Por que não você?", 30/12/2026 (pedido do dono; celular em 31/12, `max-sm:`).
  Só gente falando da Velo: a primeira versão misturava suporte, envio e garantia no mesmo mural
  e confundia. Título, selo e cartões menores seguem as medidas da tradelle.io/pt.

  A primeira avaliação é o destaque, num balão grande com o áudio da pessoa. Da segunda em diante
  elas viram cartões embaixo; com mais de 6, o fim esmaece e aparece "Mostrar mais avaliações".

  REGRA: só entra avaliação REAL, com autorização da pessoa para usar nome, foto e voz. Estrelas só
  quando a pessoa deu a nota (`nota`). Para incluir uma, basta acrescentar em `DEPOIMENTOS` (Index).
  O selo do alto mostra quantos lojistas venderam nos últimos 30 dias (`funil-numeros`, só vendas
  pagas) e some se o número não vier do banco.
*/

export type Avaliacao = {
  frase: string;
  /** Trecho da própria frase que ganha a cor azul no destaque. */
  destaque?: string;
  nome: string;
  detalhe?: string;
  foto?: string;
  nota?: 1 | 2 | 3 | 4 | 5;
  audio?: { endereco: string; segundos: number; onda: readonly number[] };
};

const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";
const MARINHO = "text-[rgb(0,31,68)]";
const LIMITE_ABERTO = 6;

const iniciais = (nome: string) => {
  const partes = nome.trim().split(/\s+/);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
};

const Foto = ({ nome, foto, className }: { nome: string; foto?: string; className: string }) =>
  foto ? (
    <img src={foto} alt="" width={192} height={192} loading="lazy" decoding="async" className={`shrink-0 rounded-full object-cover ${className}`} />
  ) : (
    <span aria-hidden="true" className={`${POPPINS} grid shrink-0 place-items-center rounded-full bg-[rgb(226,236,255)] font-semibold text-[rgb(10,71,169)] ${className}`}>{iniciais(nome)}</span>
  );

const Estrelas = ({ nota, className = "" }: { nota: number; className?: string }) => (
  <p role="img" aria-label={`Nota ${nota} de 5`} className={`flex gap-[2.8px] ${className}`}>
    {Array.from({ length: 5 }, (_, i) => <Star key={i} aria-hidden="true" className={`size-[15.5px] ${i < nota ? "fill-[rgb(245,158,11)] text-[rgb(245,158,11)]" : "fill-[rgb(226,232,240)] text-[rgb(226,232,240)]"}`} />)}
  </p>
);

const relogio = (s: number) => `0:${String(Math.floor(s)).padStart(2, "0")}`;

/** Mensagem de voz: botão, a onda do próprio áudio (enche conforme toca) e o tempo. */
function MensagemDeVoz({ audio, nome }: { audio: NonNullable<Avaliacao["audio"]>; nome: string }) {
  const som = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [atual, setAtual] = useState(0);
  const alternar = () => {
    const el = som.current;
    if (!el) return;
    if (el.paused) el.play().catch(() => undefined);
    else el.pause();
  };
  const Icone = tocando ? Pause : Play;
  const parte = atual / audio.segundos;
  return (
    <div className="flex w-full items-center gap-3.5 md:w-auto">
      <button
        type="button"
        onClick={alternar}
        aria-label={tocando ? "Pausar o áudio" : `Ouvir o áudio de ${nome}`}
        className="velo-botao-azul grid size-[52px] shrink-0 place-items-center rounded-full text-white"
      >
        <Icone aria-hidden="true" className={`size-5 fill-current ${tocando ? "" : "ml-0.5"}`} strokeWidth={1.5} />
      </button>
      <div className="min-w-0 flex-1 md:w-[318px] md:flex-none">
        <div aria-hidden="true" className="flex h-9 items-center gap-0.5">
          {audio.onda.map((v, i) => (
            <span key={i} className={`flex-1 rounded-full transition-colors duration-150 ${i / audio.onda.length < parte ? "bg-[rgb(0,113,245)]" : "bg-[rgb(190,208,232)]"}`} style={{ height: `${v}%` }} />
          ))}
        </div>
        <p className="mt-0.5 flex justify-between text-[12.5px] tabular-nums text-[rgb(77,98,124)]">
          <span>Ouça na voz de {nome}</span>
          <span>{relogio(tocando || atual ? atual : audio.segundos)}</span>
        </p>
      </div>
      {/* preload="none": o áudio só baixa quando a pessoa pede. */}
      <audio
        ref={som}
        src={audio.endereco}
        preload="none"
        onTimeUpdate={(e) => setAtual(e.currentTarget.currentTime)}
        onPlay={() => setTocando(true)}
        onPause={() => setTocando(false)}
        onEnded={() => { setTocando(false); setAtual(0); }}
      />
    </div>
  );
}

function FraseEmDestaque({ frase, destaque }: Pick<Avaliacao, "frase" | "destaque">) {
  const inicio = destaque ? frase.indexOf(destaque) : -1;
  if (!destaque || inicio < 0) return <>{frase}</>;
  return <>{frase.slice(0, inicio)}<span className="text-[rgb(0,113,245)]">{destaque}</span>{frase.slice(inicio + destaque.length)}</>;
}

/** A avaliação principal: a fala num balão, e a pessoa embaixo dele, com a voz dela. */
function Destaque({ frase, destaque, nome, detalhe, foto, nota, audio }: Avaliacao) {
  return (
    <figure className="relative overflow-hidden rounded-[20px] border border-[rgba(10,44,104,.11)] bg-[linear-gradient(180deg,rgb(214,232,255),rgb(238,246,255)_62%,rgb(247,250,255))] px-5 py-7 max-sm:px-3.5 max-sm:py-5 md:px-10 md:py-10 lg:px-[72px] lg:py-[56px]">
      <span aria-hidden="true" className="absolute inset-0" style={{ backgroundImage: LISTRAS }} />
      <div className="relative rounded-[24px] bg-white px-7 py-8 max-sm:rounded-[18px] max-sm:p-5 shadow-[0_28px_58px_-30px_rgba(0,31,68,.3),0_2px_8px_-3px_rgba(0,75,185,.12)] md:px-11 md:py-10 lg:px-14 lg:py-12">
        {nota && <Estrelas nota={nota} className="mb-4" />}
        <blockquote className={`${POPPINS} text-pretty text-[24px] font-medium leading-[1.42] tracking-[-0.018em] max-sm:text-[20px] lg:text-[29px] xl:text-[33px] ${MARINHO}`}>
          “<FraseEmDestaque frase={frase} destaque={destaque} />”
        </blockquote>
        <svg aria-hidden="true" viewBox="0 0 40 26" className="absolute -bottom-[25px] left-[66px] max-sm:left-[42px] h-[26px] w-10 text-white lg:left-[84px]"><path d="M0 0h40C30 4 14 12 8 26 7 16 5 6 0 0Z" fill="currentColor" /></svg>
      </div>
      <figcaption className="relative mt-9 flex flex-col gap-6 md:flex-row md:items-center md:justify-between md:px-4">
        <span className="flex items-center gap-[18px]">
          <Foto nome={nome} foto={foto} className="size-[84px] border-[3px] border-white text-[26px] shadow-[0_10px_24px_-10px_rgba(0,31,68,.45)] lg:size-24" />
          <span>
            <span className={`${POPPINS} block text-[22px] font-semibold leading-[1.2] tracking-[-0.015em] ${MARINHO}`}>{nome}</span>
            {detalhe && <span className="mt-1 block text-[15px] leading-[1.4] text-[rgb(51,76,105)]">{detalhe}</span>}
          </span>
        </span>
        {audio && <MensagemDeVoz audio={audio} nome={nome} />}
      </figcaption>
    </figure>
  );
}

const Cartao = ({ frase, nome, detalhe, foto, nota }: Avaliacao) => (
  <figure className="rounded-[12px] border border-[rgb(230,237,246)] bg-[rgb(248,250,253)] px-6 py-[23px]">
    {nota && <Estrelas nota={nota} className="mb-3" />}
    <blockquote className={`text-[15px] leading-6 ${MARINHO}`}>{frase}</blockquote>
    <figcaption className="mt-4 flex items-center gap-[11px]">
      <Foto nome={nome} foto={foto} className="size-[38px] text-[13.5px]" />
      <span className="min-w-0">
        <span className={`block text-[15px] font-semibold leading-[1.25] ${MARINHO}`}>{nome}</span>
        {detalhe && <span className="mt-0.5 block text-[12.5px] leading-[1.3] text-[rgb(77,98,124)]">{detalhe}</span>}
      </span>
    </figcaption>
  </figure>
);

function SeloDeVendas() {
  const { lojistasQueVenderam } = useNumerosDoFunil().numeros;
  if (lojistasQueVenderam === null) return null;
  return (
    <p className="velo-linha-do-catalogo inline-flex items-center gap-[7px] rounded-[8px] border border-[rgb(225,234,246)] bg-[rgb(246,249,254)] px-3.5 text-[13.5px] leading-[1.3] max-sm:gap-1.5 max-sm:whitespace-nowrap max-sm:rounded-full max-sm:px-3 max-sm:text-[12px]">
      <TrendingUp aria-hidden="true" className="size-[15px] text-[rgb(245,158,11)]" strokeWidth={2.6} />
      <strong className="font-semibold text-[rgb(0,31,68)]">{lojistasQueVenderam.toLocaleString("pt-BR")} lojistas</strong>
      <i aria-hidden="true" className="block size-[3.5px] rounded-full bg-[rgb(197,211,230)]" />
      <span className="font-medium text-[rgb(77,98,124)]">venderam nos últimos 30 dias</span>
    </p>
  );
}

type Props = {
  revela: (ms?: number) => { "data-revela": string; style: CSSProperties };
  avaliacoes: readonly Avaliacao[];
};

export function Avaliacoes({ revela, avaliacoes }: Props) {
  const [aberto, setAberto] = useState(false);
  // A consulta do selo varre os pedidos no servidor (uns 7 s): só começa quando o setor está perto.
  const secao = useRef<HTMLElement>(null);
  const [perto, setPerto] = useState(false);
  useEffect(() => {
    if (!secao.current || typeof IntersectionObserver === "undefined") return;
    const olho = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      setPerto(true);
      olho.disconnect();
    }, { rootMargin: "1600px 0px" });
    olho.observe(secao.current);
    return () => olho.disconnect();
  }, []);

  const [principal, ...outras] = avaliacoes;
  if (!principal) return null;
  const temMais = outras.length > LIMITE_ABERTO;
  const numeroDeColunas = Math.min(3, outras.length);
  const colunas = Array.from({ length: numeroDeColunas }, (_, c) => outras.filter((_, i) => i % numeroDeColunas === c));

  return (
    <section ref={secao} id="avaliacoes" aria-labelledby="titulo-avaliacoes" className="scroll-mt-[72px] bg-white py-16 max-sm:py-12 lg:py-[82px]">
      <div className="mx-auto max-w-[1240px] px-6 max-sm:px-4">
        <div {...revela()} className="text-center">
          {/* Altura reservada: o número chega depois e a página não pode pular. */}
          <div className="mb-3 flex h-[30.5px] justify-center">{perto && <SeloDeVendas />}</div>
          <h2 id="titulo-avaliacoes" className={`${POPPINS} text-[44px] font-bold leading-[1.16] tracking-[-0.032em] text-[rgb(0,31,68)] max-sm:text-balance max-sm:text-[33px] xl:text-[52px]`}>
            Eles já estão vendendo. <span className="block text-[rgb(0,113,245)] lg:inline">Por que não você?</span>
          </h2>
          <p className="mx-auto mt-4 max-w-[600px] text-balance text-[16px] leading-[1.5] text-[rgb(51,76,105)] xl:text-[18.5px]">
            Veja o que diz quem já vende com a Velo.
          </p>
        </div>

        <div {...revela(90)} className="mt-9 lg:mt-11"><Destaque {...principal} /></div>

        {outras.length > 0 && (
        <div className="relative mt-3 lg:mt-5">
          <div id="mural-de-avaliacoes" className={`grid items-start gap-3 lg:gap-5 ${["", "", "lg:grid-cols-2", "lg:grid-cols-3"][numeroDeColunas]} ${temMais && !aberto ? "max-h-[560px] overflow-hidden" : ""}`}>
            {colunas.map((coluna, c) => (
              <div key={c} {...revela(c * 90)} className="grid gap-3 lg:gap-5">{coluna.map((a) => <Cartao key={`${a.nome}-${a.frase.slice(0, 20)}`} {...a} />)}</div>
            ))}
          </div>
          {temMais && !aberto && (
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[260px] bg-[linear-gradient(rgba(255,255,255,0),rgba(255,255,255,.72)_48%,rgba(255,255,255,.96)_78%,#fff)]" />
          )}
        </div>
        )}
        {temMais && (
          <div className={`relative flex justify-center ${aberto ? "mt-8" : "-mt-[52px]"}`}>
            <button
              type="button"
              aria-expanded={aberto}
              aria-controls="mural-de-avaliacoes"
              onClick={() => setAberto((v) => !v)}
              className="inline-flex h-12 items-center gap-2 rounded-[8px] bg-white px-[22px] text-[15px] font-semibold text-[rgb(0,31,68)] shadow-[0_0_0_1px_rgb(201,210,222),inset_0_1px_0_#fff,inset_0_-2px_0_rgba(0,31,68,.06),0_1px_2px_rgba(0,31,68,.12),0_6px_16px_-8px_rgba(0,31,68,.18)] transition-colors duration-100 hover:bg-[rgb(248,250,253)]"
            >
              {aberto ? "Mostrar menos avaliações" : "Mostrar mais avaliações"}
              <ChevronDown aria-hidden="true" className={`size-4 text-[rgb(0,113,245)] transition-transform ${aberto ? "rotate-180" : ""}`} strokeWidth={2.2} />
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
