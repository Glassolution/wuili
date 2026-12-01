/*
  Etapa de conversa do /vender (01/12/2026, pedido do dono, modelo da página de
  exemplo). Gera conexão: um chat no jeito do WhatsApp em tela cheia, com
  "digitando…", hora em cada balão, respostas rápidas e um depoimento em áudio.

  Quem fala é o Fabio, pessoa real do time da Velo (foto e nome dele, com o aval
  dele para usar no funil). Para trocar quem fala, mude `REMETENTE`.
  O áudio da cliente é configurado em `depoimentoEmAudio.ts`.
*/
import { isValidElement, useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BadgeCheck, CheckCheck, Mic, Pause, Phone, Play, SendHorizontal, Video } from "lucide-react";
import fotoDoFabio from "@/assets/vender/fabio-avatar.jpg";
import { DEPOIMENTO_EM_AUDIO, temDepoimentoEmAudio } from "./depoimentoEmAudio";

const REMETENTE = { nome: "Fabio", foto: fotoDoFabio };

// Cores no jeito do WhatsApp (pedido do dono, 01/12/2026): fundo esverdeado, balões brancos.
const VERDE = "#1FAF5A";
const FUNDO_DO_CHAT = "#E4ECE2";

type Fala = { tipo: "texto"; texto: ReactNode } | { tipo: "audio" };
const texto = (conteudo: ReactNode): Fala => ({ tipo: "texto", texto: conteudo });

const PRIMEIRAS: Fala[] = [
  texto(
    <>
      Opa! Interrompi aqui só pra te falar uma coisa muito <strong>importante</strong>!
    </>,
  ),
  texto(<>Antes que você ache que vender no Mercado Livre é algo complicado, ou que precisa investir alto em estoque…</>),
  texto(
    <>
      Você está <strong>enganado</strong>! Quem vende com a Velo começou do mesmo jeito: sem estoque, sem aparecer e de casa.
    </>,
  ),
  texto(
    <>
      E qualquer pessoa pode começar, basta seguir os passos certos. <strong>Posso te mostrar?</strong>
    </>,
  ),
];

const EXPLICACAO: Fala[] = [
  texto(<>Boa, bora pra cima então! Vou te explicar resumidinho ✅</>),
  texto(
    <>
      A verdade é que <strong>qualquer pessoa consegue</strong>! Isso porque…
    </>,
  ),
  texto(
    <>
      Diferente de outros modelos de negócio na internet, este <strong>não depende</strong> de conhecimento técnico.
    </>,
  ),
  texto(
    <>
      Você escolhe o produto no catálogo, a <strong>IA da Velo monta o anúncio</strong> e você publica no Mercado Livre. Sem
      estoque: você só paga o fornecedor depois que vende.
    </>,
  ),
];

// Só entra com um depoimento real configurado (ou no `npm run dev`, para ver o desenho).
const mostraDepoimento = temDepoimentoEmAudio() || import.meta.env.DEV;
const nomeDaCliente = DEPOIMENTO_EM_AUDIO.nome || "Cliente";

const DEPOIMENTO: Fala[] = mostraDepoimento
  ? [
      texto(
        <>
          E caso você ache que é papo de vendedor, dá uma olhada no <strong>áudio que eu recebi</strong> 👇
        </>,
      ),
      { tipo: "audio" },
      texto(<>Esse é o relato da {nomeDaCliente}, que vende com a Velo. Seria interessante pra você também? 👀</>),
    ]
  : [texto(<>Seria interessante pra você também? 👀</>)];

const FINAL: Fala[] = [
  texto(
    <>
      Show, bora pra cima! Vou ser bem direto e <strong>sem papo de vendedor</strong>.
    </>,
  ),
  texto(<>Agora vou te mostrar, em 4 passos, como funciona na prática 👇</>),
];

const PRIMEIRA_RESPOSTA = "Sim, quero ver‼️";
const SEGUNDA_RESPOSTA = "Com certeza! 🚀";

type Mensagem = { id: number; de: "fabio" | "voce"; fala: Fala; hora: string };

const horaAgora = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const esperar = (ms: number) => new Promise((resolver) => window.setTimeout(resolver, ms));

/** Quantas letras tem uma fala (texto puro, <strong> e fragmentos). */
const contarLetras = (no: ReactNode): number => {
  if (typeof no === "string" || typeof no === "number") return String(no).length;
  if (Array.isArray(no)) return no.reduce((soma: number, filho) => soma + contarLetras(filho), 0);
  if (isValidElement<{ children?: ReactNode }>(no)) return contarLetras(no.props.children);
  return 0;
};

const entre = (minimo: number, valor: number, maximo: number) => Math.min(maximo, Math.max(minimo, valor));

/*
  Ritmo de quem digita de verdade (pedidos do dono, 01/12/2026: primeiro estava
  rápido demais para ler, depois lento demais). "Digitando…" dura conforme o
  tamanho da frase, e depois de cada balão há uma pausa curta de leitura.
  O áudio é encaminhado: chega sem "digitando…", só depois de uma pausa.
*/
const tempoDigitando = (fala: Fala) => (fala.tipo === "audio" ? 0 : entre(1100, 500 + contarLetras(fala.texto) * 15, 2200));
const tempoAntesDoAudio = 900;
const tempoDeLeitura = (fala: Fala) => (fala.tipo === "audio" ? 2200 : entre(1100, contarLetras(fala.texto) * 26, 2800));

// Entrada dos balões: sobe um pouco e cresce a partir do canto de onde "saiu".
const SUAVE = [0.22, 1, 0.36, 1] as const;

const Avatar = ({ online }: { online: boolean }) => (
  <span className="relative shrink-0">
    <img src={REMETENTE.foto} alt="" className="h-10 w-10 rounded-full bg-[#CFD8CF] object-cover" />
    {online && <span className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-white" style={{ background: VERDE }} />}
  </span>
);

const Digitando = () => (
  <motion.div
    initial={{ opacity: 0, y: 10, scale: 0.85 }}
    animate={{ opacity: 1, y: 0, scale: 1 }}
    exit={{ opacity: 0, scale: 0.85, transition: { duration: 0.15 } }}
    transition={{ duration: 0.35, ease: SUAVE }}
    style={{ transformOrigin: "left bottom" }}
    className="flex w-fit items-center gap-[5px] rounded-[12px] rounded-tl-[3px] bg-white px-3.5 py-3 shadow-[0_1px_1px_rgba(17,17,17,0.12)]"
    aria-label={`${REMETENTE.nome} está digitando`}
  >
    {[0, 1, 2].map((ponto) => (
      <motion.span
        key={ponto}
        className="h-[7px] w-[7px] rounded-full bg-[#9AA39A]"
        animate={{ y: [0, -4, 0], opacity: [0.45, 1, 0.45] }}
        transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut", delay: ponto * 0.18 }}
      />
    ))}
  </motion.div>
);

// Alturas fixas das barrinhas da onda (só desenho; não é a onda real do áudio).
const ONDA = [6, 10, 14, 8, 18, 12, 22, 16, 9, 20, 14, 24, 11, 17, 8, 21, 15, 12, 19, 7, 16, 22, 10, 14, 18, 9, 13, 20, 8, 12];

const tempo = (segundos: number) => {
  const s = Math.max(0, Math.round(segundos));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Balão de áudio no jeito do WhatsApp, com o depoimento da cliente. */
const BalaoDeAudio = () => {
  const audio = useRef<HTMLAudioElement>(null);
  const [tocando, setTocando] = useState(false);
  const [atual, setAtual] = useState(0);
  const [duracao, setDuracao] = useState(0);
  const temArquivo = Boolean(DEPOIMENTO_EM_AUDIO.endereco);
  const fracao = duracao ? atual / duracao : 0;

  const alternar = () => {
    const elemento = audio.current;
    if (!elemento) return;
    if (elemento.paused) elemento.play().catch(() => undefined);
    else elemento.pause();
  };

  return (
    <div className="flex w-full items-center gap-2 pt-0.5">
      <button
        type="button"
        onClick={alternar}
        disabled={!temArquivo}
        aria-label={tocando ? "Pausar o áudio" : `Ouvir o áudio da ${nomeDaCliente}`}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#54656F] outline-none focus-visible:ring-2 focus-visible:ring-[#1FAF5A] disabled:opacity-60"
      >
        {tocando ? <Pause className="h-6 w-6 fill-current" /> : <Play className="ml-0.5 h-6 w-6 fill-current" />}
      </button>
      <div className="min-w-0 flex-1">
        <div aria-hidden="true" className="flex h-7 items-center gap-[2px] overflow-hidden">
          {ONDA.map((altura, indice) => (
            <span
              key={indice}
              className="w-[3px] shrink-0 rounded-full transition-colors"
              style={{ height: altura, background: indice / ONDA.length < fracao ? VERDE : "#B7C2BB" }}
            />
          ))}
        </div>
        <span className="mt-0.5 block text-[11px] tabular-nums text-[#8696A0]">
          {temArquivo ? tempo(tocando || atual ? atual : duracao) : "0:30 · falta o áudio"}
        </span>
      </div>
      <span className="relative shrink-0">
        {DEPOIMENTO_EM_AUDIO.foto ? (
          <img src={DEPOIMENTO_EM_AUDIO.foto} alt="" className="h-11 w-11 rounded-full object-cover" />
        ) : (
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#CFE9D6] text-[16px] font-bold text-[#14803F]">
            {nomeDaCliente.charAt(0)}
          </span>
        )}
        <span className="absolute -bottom-0.5 -left-0.5 flex h-[18px] w-[18px] items-center justify-center rounded-full bg-white">
          <Mic className="h-3 w-3" style={{ color: VERDE }} strokeWidth={2.6} />
        </span>
      </span>
      {temArquivo && (
        <audio
          ref={audio}
          src={DEPOIMENTO_EM_AUDIO.endereco}
          preload="metadata"
          onLoadedMetadata={(evento) => setDuracao(evento.currentTarget.duration || 0)}
          onTimeUpdate={(evento) => setAtual(evento.currentTarget.currentTime)}
          onPlay={() => setTocando(true)}
          onPause={() => setTocando(false)}
          onEnded={() => {
            setTocando(false);
            setAtual(0);
          }}
        />
      )}
    </div>
  );
};

export const EtapaConversa = ({ aoAvancar }: { aoAvancar: () => void }) => {
  const semMovimento = useReducedMotion();
  const [mensagens, setMensagens] = useState<Mensagem[]>([]);
  const [digitando, setDigitando] = useState(false);
  const [resposta, setResposta] = useState<string | null>(null);
  // No fim da conversa abre o botão "Continuar" (pedido do dono, 01/12/2026).
  const [podeContinuar, setPodeContinuar] = useState(false);
  const aoResponder = useRef<(() => void) | null>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const proximoId = useRef(0);

  const ritmo = semMovimento ? 0.35 : 1;

  const acrescentar = (de: Mensagem["de"], fala: Fala) =>
    setMensagens((atuais) => [...atuais, { id: proximoId.current++, de, fala, hora: horaAgora() }]);

  useEffect(() => {
    // `vivo` diz se esta execução ainda vale (a etapa não fechou nem recomeçou).
    let vivo = true;
    // Começa sempre do zero (no hot reload o estado fica e o efeito roda de novo).
    setMensagens([]);
    setResposta(null);
    setPodeContinuar(false);

    const fabioDiz = async (falas: Fala[]) => {
      for (const fala of falas) {
        if (!vivo) return;
        if (fala.tipo === "audio") {
          await esperar(tempoAntesDoAudio * ritmo);
        } else {
          setDigitando(true);
          await esperar(tempoDigitando(fala) * ritmo);
        }
        if (!vivo) return;
        setDigitando(false);
        acrescentar("fabio", fala);
        await esperar(tempoDeLeitura(fala) * ritmo);
      }
    };

    // Mostra o botão de resposta e espera o toque.
    const perguntar = (textoDaResposta: string) =>
      new Promise<void>((resolver) => {
        if (!vivo) return;
        setResposta(textoDaResposta);
        aoResponder.current = () => {
          aoResponder.current = null;
          setResposta(null);
          acrescentar("voce", texto(textoDaResposta));
          resolver();
        };
      });

    (async () => {
      await esperar(1000 * ritmo);
      await fabioDiz(PRIMEIRAS);
      await perguntar(PRIMEIRA_RESPOSTA);
      await esperar(800 * ritmo);
      await fabioDiz([...EXPLICACAO, ...DEPOIMENTO]);
      await perguntar(SEGUNDA_RESPOSTA);
      await esperar(800 * ritmo);
      await fabioDiz(FINAL);
      if (vivo) setPodeContinuar(true);
    })();

    return () => {
      vivo = false;
      aoResponder.current = null;
    };
    // Roda uma vez ao abrir a etapa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    rolagem.current?.scrollTo({ top: rolagem.current.scrollHeight, behavior: semMovimento ? "auto" : "smooth" });
  }, [mensagens, digitando, resposta, podeContinuar, semMovimento]);

  return (
    <div
      className="flex h-[100svh] flex-col overflow-hidden sm:h-[min(780px,calc(100svh-4rem))] sm:rounded-[24px] sm:shadow-[0_24px_60px_-34px_rgba(17,17,17,0.5)] sm:ring-1 sm:ring-black/[0.06]"
      style={{ background: FUNDO_DO_CHAT }}
    >
      {/* Cabeçalho da conversa */}
      <div className="flex items-center gap-3 border-b border-black/[0.06] bg-white px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <Avatar online />
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-1 text-[15px] font-semibold leading-tight text-[#111B21]">
            <span className="truncate">{REMETENTE.nome}</span>
            <BadgeCheck className="h-4 w-4 shrink-0 text-white" style={{ fill: VERDE }} />
          </p>
          <p className="text-[12.5px] leading-tight" style={{ color: VERDE }}>
            {digitando ? "digitando…" : "Online"}
          </p>
        </div>
        <span aria-hidden="true" className="flex items-center gap-4 pr-1" style={{ color: VERDE }}>
          <Video className="h-[22px] w-[22px]" strokeWidth={1.8} />
          <Phone className="h-5 w-5" strokeWidth={1.8} />
        </span>
      </div>

      {/* Mensagens */}
      <div ref={rolagem} className="flex flex-1 flex-col gap-1.5 overflow-y-auto px-3 py-3" aria-live="polite">
        {mensagens.map((mensagem) => (
          <motion.div
            key={mensagem.id}
            initial={semMovimento ? false : { opacity: 0, y: 14, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, ease: SUAVE }}
            style={{ transformOrigin: mensagem.de === "fabio" ? "left bottom" : "right bottom" }}
            className={`max-w-[85%] rounded-[10px] px-2.5 pb-1 pt-1.5 text-[14px] leading-[1.35] text-[#111B21] shadow-[0_1px_1px_rgba(17,17,17,0.12)] [&_strong]:font-bold ${
              mensagem.de === "fabio" ? "self-start rounded-tl-[3px] bg-white" : "self-end rounded-tr-[3px] bg-[#D9FDD3]"
            } ${mensagem.fala.tipo === "audio" ? "w-[85%]" : ""}`}
          >
            {mensagem.fala.tipo === "audio" ? <BalaoDeAudio /> : mensagem.fala.texto}
            <span className="-mt-0.5 block text-right text-[10.5px] text-[#8696A0]">
              {mensagem.hora}
              {mensagem.de === "voce" && <CheckCheck className="ml-1 inline h-3.5 w-3.5 text-[#53BDEB]" />}
            </span>
          </motion.div>
        ))}
        <AnimatePresence>{digitando && <Digitando />}</AnimatePresence>
      </div>

      {/* Resposta rápida */}
      <AnimatePresence mode="wait">
        {resposta && (
          <motion.div
            key={resposta}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="flex justify-center px-4 pb-2.5"
          >
            <motion.button
              type="button"
              onClick={() => aoResponder.current?.()}
              animate={semMovimento ? undefined : { scale: [1, 1.04, 1] }}
              transition={{ duration: 1.2, repeat: Infinity, repeatDelay: 0.6 }}
              className="rounded-full border-2 bg-[#F2FBF0] px-5 py-2 text-[14px] font-semibold text-[#14803F] shadow-[0_8px_20px_-12px_rgba(31,175,90,0.9)] outline-none focus-visible:ring-4 focus-visible:ring-[#1FAF5A]/30"
              style={{ borderColor: VERDE }}
            >
              {resposta}
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>

      {/*
        Fim da conversa: no lugar da barra de digitar entra o botão grande verde-limão
        com brilho (modelo da página de exemplo, pedido do dono, 01/12/2026).
      */}
      {podeContinuar ? (
        <motion.div
          initial={semMovimento ? false : { opacity: 0, y: 24, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 20 }}
          className="px-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] pt-2"
        >
          <motion.button
            type="button"
            onClick={aoAvancar}
            animate={
              semMovimento
                ? undefined
                : {
                    boxShadow: [
                      "0 0 0 0 rgba(200,236,60,0.55), 0 12px 28px -12px rgba(120,160,20,0.9)",
                      "0 0 0 10px rgba(200,236,60,0), 0 12px 28px -12px rgba(120,160,20,0.9)",
                    ],
                  }
            }
            transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
            whileTap={{ scale: 0.97 }}
            className="relative flex h-[62px] w-full items-center justify-center overflow-hidden rounded-full border-2 border-[#B5D62A] bg-[#D4F347] pl-6 pr-[62px] text-[16px] font-extrabold uppercase tracking-[0.02em] text-[#1F3A0A] outline-none focus-visible:ring-4 focus-visible:ring-[#B5D62A]/50"
          >
            {/* Reflexo passando de tempos em tempos. */}
            {!semMovimento && (
              <motion.span
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 -left-1/3 w-1/3 -skew-x-12 bg-gradient-to-r from-transparent via-white/55 to-transparent"
                animate={{ x: ["0%", "420%"] }}
                transition={{ duration: 1.4, repeat: Infinity, repeatDelay: 1.8, ease: "easeInOut" }}
              />
            )}
            <span className="relative">Continuar agora 🚀</span>
            <span className="absolute right-2 top-1/2 flex h-[42px] w-[42px] -translate-y-1/2 items-center justify-center rounded-full bg-white/75 text-[#1F3A0A]">
              <ArrowRight className="h-5 w-5" strokeWidth={2.6} />
            </span>
          </motion.button>
        </motion.div>
      ) : (
        /* Barra de digitar: só aparência de conversa; a resposta é pelo botão acima. */
        <div aria-hidden="true" className="flex items-center gap-2 px-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] pt-1">
          <span className="flex h-11 flex-1 items-center rounded-full bg-white px-4 text-[14px] text-[#8696A0] shadow-[0_1px_1px_rgba(17,17,17,0.08)]">
            Escreva uma mensagem…
          </span>
          <span className="flex h-11 w-11 items-center justify-center rounded-full text-white" style={{ background: VERDE }}>
            <SendHorizontal className="h-[18px] w-[18px]" />
          </span>
        </div>
      )}
    </div>
  );
};
