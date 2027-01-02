import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion, useReducedMotion, type Variants } from "framer-motion";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronsRight,
  ExternalLink,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { ENTRADA_POS_ONBOARDING } from "@/lib/dashboardIntro";
import { useIsMobile } from "@/hooks/use-mobile";
import { trackSignup } from "@/lib/signupFunnel";
import { QUESTIONS, type Question } from "@/lib/perguntasDoQuiz";

type Answers = Record<string, string>;

// Controle de exibição do onboarding — flag próprio, independente do estado de
// loja/perfil no Supabase. Puramente frontend (localStorage), keyed por usuário.
const onboardingDoneKey = (userId: string) => `velo-onboarding-done:${userId}`;

// Evento disparado no momento em que o usuário conclui o onboarding. Serve para
// que outras telas (ex.: o tutorial em vídeo do dashboard) só reajam DEPOIS que
// o cadastro terminou, em vez de abrir por cima do modal de onboarding.
export const ONBOARDING_COMPLETED_EVENT = "velo-onboarding-completed";

export const hasSeenOnboarding = (userId: string): boolean => {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(onboardingDoneKey(userId)) === "1";
};

export const markOnboardingSeen = (userId: string): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(onboardingDoneKey(userId), "1");
  window.dispatchEvent(new CustomEvent(ONBOARDING_COMPLETED_EVENT, { detail: { userId } }));
};

// Sinal explícito de "acabou de se cadastrar", gravado no signup para garantir
// que o modal apareça no primeiro acesso independentemente do metadata do Auth.
const onboardingPendingKey = (userId: string) => `velo-onboarding-pending:${userId}`;

export const markOnboardingPending = (userId: string): void => {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(onboardingPendingKey(userId), "1");
};

export const hasPendingOnboarding = (userId: string): boolean => {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(onboardingPendingKey(userId)) === "1";
};

const onboardingDeferredPrefix = "velo-onboarding-deferred:";

export const markOnboardingDeferred = (userId: string): void => {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(`${onboardingDeferredPrefix}${userId}`, "1");
  } catch {
    // Modo privado restrito: sessionStorage lança ao gravar. Aqui o adiamento
    // simplesmente não é gravado e a tela continua funcionando.
  }
};

export const hasDeferredOnboarding = (userId: string): boolean => {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(`${onboardingDeferredPrefix}${userId}`) === "1";
  } catch {
    // sessionStorage lança só de ser lido em alguns navegadores — tratar como
    // "não adiado" é a leitura segura.
    return false;
  }
};

export const clearOnboardingDeferred = (): void => {
  if (typeof window === "undefined") return;
  try {
    for (const key of Object.keys(window.sessionStorage)) {
      if (key.startsWith(onboardingDeferredPrefix)) window.sessionStorage.removeItem(key);
    }
  } catch {
    // Idem: limpar o que não foi gravado não pode quebrar a saída.
  }
};

// Considera "cadastro recente" quando o metadata de onboarding pendente está
// marcado (definido no signup) ou quando criação e último login ocorreram na
// mesma janela de ~10 min. Não depende do perfil salvo no banco.
export const isFreshSignup = (user: {
  created_at?: string;
  last_sign_in_at?: string | null;
  user_metadata?: { velo_onboarding_pending?: boolean } | null;
} | null): boolean => {
  if (!user) return false;
  if (user.user_metadata?.velo_onboarding_pending === true) return true;
  const createdAt = new Date(user.created_at ?? "").getTime();
  const lastSignInAt = new Date(user.last_sign_in_at ?? "").getTime();
  return (
    Number.isFinite(createdAt) &&
    Number.isFinite(lastSignInAt) &&
    Math.abs(lastSignInAt - createdAt) <= 10 * 60 * 1000
  );
};

type OnboardingUser = {
  id?: string;
  created_at?: string;
  last_sign_in_at?: string | null;
  user_metadata?: { velo_onboarding_pending?: boolean } | null;
} | null;

// Verdadeiro quando o usuário é um cadastro recente que ainda NÃO concluiu o
// onboarding — ou seja, quando o modal de onboarding está (ou deveria estar) na
// tela. Fonte única de verdade usada pelo layout e pelo tutorial em vídeo.
export const shouldShowOnboarding = (user: OnboardingUser): boolean => {
  if (!user?.id) return false;
  const wants = hasPendingOnboarding(user.id) || isFreshSignup(user);
  return wants && !hasSeenOnboarding(user.id) && !hasDeferredOnboarding(user.id);
};

type OnboardingModalProps = {
  /** Chamado quando o usuário conclui a última etapa. */
  onComplete: (answers: Answers) => void;
  /** Adia o quiz nesta aba sem marcar sua conclusão. */
  onSkipToCatalog: () => void;
};

// Easing "ease-out expo" — sensação suave/premium usada nas transições de etapa.
const EASE = [0.22, 1, 0.36, 1] as const;

// Título do computador: Poppins, como no login e na landing (o ! vence a regra de títulos do painel).
const POPPINS = "velo-sem-serifa [&&]:![font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";
const SANS = '"Inter", system-ui, -apple-system, sans-serif';

const VELO_LOGO_SRC = "/logo.png";

/*
  PARA REVISÃO (Felipe): passos genéricos de criação de conta no Mercado Livre.
  De propósito NÃO afirmam exigências específicas (documento, CNPJ, prazo de
  liberação, idade mínima), porque isso muda com o tempo e não foi confirmado
  numa fonte oficial. Se quiser detalhar, edite só os textos abaixo.
*/
const PASSOS_MERCADO_LIVRE = [
  "Abra o Mercado Livre e crie sua conta com o seu e-mail.",
  "Dentro da conta, escolha a opção de começar a vender.",
  "Preencha os dados que o Mercado Livre pedir para vendedores.",
  "Volte aqui na Velo e conecte a sua conta para publicar.",
];

// Cor do ícone de cada nicho na grade do celular.
const COR_NICHO: Record<string, string> = {
  beleza: "linear-gradient(135deg,#F472B6,#EC4899)",
  moda: "linear-gradient(135deg,#A78BFA,#7C3AED)",
  tech: "linear-gradient(135deg,#60A5FA,#2563EB)",
  casa: "linear-gradient(135deg,#FBBF24,#F59E0B)",
  saude: "linear-gradient(135deg,#34D399,#10B981)",
  outro: "linear-gradient(135deg,#94A3B8,#64748B)",
};

// Boas-vindas do celular: o que cada pergunta quer saber, em poucas palavras.
const RESUMO_DAS_PERGUNTAS: Record<string, { titulo: string; detalhe: string }> = {
  nome: { titulo: "Seu nome", detalhe: "Para saber como te chamar." },
  mercadoLivre: { titulo: "Sua conta no Mercado Livre", detalhe: "Não tem? Mostramos como criar." },
  nicho: { titulo: "O que você quer vender", detalhe: "Ainda não sabe? Tudo bem." },
};

/* ── Telas do fluxo ──────────────────────────────────────────────────────────
   welcome → nome → mercadoLivre → (guia do ML, só para quem respondeu "não")
   → nicho → fim. */
type Screen = { kind: "welcome" } | { kind: "question"; question: Question } | { kind: "ml-guide" };

const OnboardingModal = ({ onComplete, onSkipToCatalog }: OnboardingModalProps) => {
  const [started, setStarted] = useState(false);
  const [index, setIndex] = useState(0);
  const [mostrandoGuiaML, setMostrandoGuiaML] = useState(false);
  const [direction, setDirection] = useState(0);
  const [answers, setAnswers] = useState<Answers>({});
  const [nome, setNome] = useState("");
  const reduce = useReducedMotion();
  const isMobileHook = useIsMobile();
  const isMobile = isMobileHook || (typeof window !== "undefined" && window.innerWidth < 768);
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const nomeInputRef = useRef<HTMLInputElement | null>(null);
  const concluido = useRef(false);

  const question = QUESTIONS[index];
  const screen: Screen = !started
    ? { kind: "welcome" }
    : mostrandoGuiaML
      ? { kind: "ml-guide" }
      : { kind: "question", question };

  /* ── Medição ──────────────────────────────────────────────────────────────
     Por pergunta: viu / respondeu / pulou / voltou / concluiu. O abandono é
     deduzido no painel (viu a pergunta e não tem "answer" nem "complete"). */
  useEffect(() => {
    trackSignup("onboarding_view");
    return () => {
      if (!concluido.current) trackSignup("onboarding_skip", "abandonou");
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- uma vez por montagem
  }, []);

  useEffect(() => {
    if (!started || mostrandoGuiaML) return;
    trackSignup("onboarding_question_view", question.id);
    if (question.kind === "text") {
      const timer = window.setTimeout(() => nomeInputRef.current?.focus(), 420);
      return () => window.clearTimeout(timer);
    }
  }, [started, mostrandoGuiaML, question.id, question.kind]);

  const finalizar = (respostas: Answers) => {
    concluido.current = true;
    trackSignup("onboarding_complete");
    onComplete(respostas);
  };

  const avancar = (respostas: Answers) => {
    setDirection(1);
    if (index >= QUESTIONS.length - 1) {
      finalizar(respostas);
      return;
    }
    setIndex((v) => v + 1);
  };

  // Escolha única avança sozinha: sem botão "Continuar".
  const escolher = (questionId: string, value: string) => {
    const respostas = { ...answers, [questionId]: value };
    setAnswers(respostas);
    trackSignup("onboarding_answer", `${questionId}:${value}`);
    if (questionId === "mercadoLivre" && value === "nao") {
      setDirection(1);
      setMostrandoGuiaML(true);
      trackSignup("onboarding_ml_guide");
      return;
    }
    // Pequeno atraso: a pessoa vê o card marcar antes da tela trocar.
    window.setTimeout(() => avancar(respostas), reduce ? 0 : 260);
  };

  const confirmarNome = () => {
    const limpo = nome.trim().split(/\s+/)[0]?.slice(0, 24) ?? "";
    const respostas = { ...answers, nome: limpo };
    setAnswers(respostas);
    trackSignup(limpo ? "onboarding_answer" : "onboarding_skip", "nome");
    avancar(respostas);
  };

  const sairDoGuia = () => {
    setMostrandoGuiaML(false);
    setDirection(1);
    if (index >= QUESTIONS.length - 1) finalizar(answers);
    else setIndex((v) => v + 1);
  };

  const handleBack = () => {
    setDirection(-1);
    trackSignup("onboarding_back", question.id);
    if (mostrandoGuiaML) {
      setMostrandoGuiaML(false);
      return;
    }
    if (index === 0) {
      setStarted(false);
      return;
    }
    setIndex((v) => Math.max(0, v - 1));
  };

  const handleStart = () => {
    setDirection(1);
    setStarted(true);
    trackSignup("onboarding_start");
  };

  const handleSkipToCatalog = () => {
    concluido.current = true;
    trackSignup("onboarding_skip", "ver_catalogo");
    onSkipToCatalog();
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/login", { replace: true });
  };

  const isFirstEntrance = useRef(true);
  useEffect(() => {
    isFirstEntrance.current = false;
  }, []);

  const contentVariants: Variants = useMemo(
    () => ({
      initial: (dir: number) => ({ opacity: 0, x: reduce || isFirstEntrance.current ? 0 : dir >= 0 ? 24 : -24 }),
      animate: {
        opacity: 1,
        x: 0,
        transition: {
          duration: reduce ? 0.001 : 0.34,
          ease: EASE,
          staggerChildren: reduce ? 0 : isFirstEntrance.current ? 0.09 : 0.035,
          delayChildren: reduce ? 0 : isFirstEntrance.current ? 0.55 : 0.04,
        },
      },
      exit: (dir: number) => ({
        opacity: 0,
        x: reduce ? 0 : dir >= 0 ? -24 : 24,
        transition: { duration: reduce ? 0.001 : 0.2, ease: EASE },
      }),
    }),
    [reduce],
  );

  const itemVariants: Variants = {
    initial: { opacity: 0, y: reduce ? 0 : 14 },
    animate: { opacity: 1, y: 0, transition: { duration: reduce ? 0.001 : 0.7, ease: EASE } },
  };

  const passoAtual = mostrandoGuiaML ? 1 : index;

  /* ── Celular ─────────────────────────────────────────────────────────────
     Redesenho de 19/12/2026, na estrutura da referência de app de quiz que o dono
     mandou (só estrutura, nada de nome, marca ou texto dela): fundo cinza-claro,
     um cartão branco grande com título forte e subtítulo cinza; embaixo, um botão
     azul largo com "»". Nas boas-vindas (02/01/2027, pedido do dono: mais fácil de
     entender), um passo a passo alinhado: as 3 perguntas e o que vem depois. Não são
     cartões porque pareciam botões. Nas perguntas, o topo mostra voltar e "Pergunta N/3". */
  if (isMobile) {
    const chaveTela =
      screen.kind === "welcome" ? "welcome" : screen.kind === "ml-guide" ? "ml-guide" : screen.question.id;

    const titulo =
      screen.kind === "welcome" ? "" : screen.kind === "ml-guide" ? "Crie sua conta no Mercado Livre" : screen.question.label;
    const subtitulo =
      screen.kind === "welcome"
        ? ""
        : screen.kind === "ml-guide"
          ? "Leva poucos minutos. Você pode olhar os produtos enquanto isso."
          : screen.question.subtitle;

    const botaoSeguir = (onClick: () => void, rotulo: string, enabled = true) => (
      <motion.button
        variants={itemVariants}
        type="button"
        onClick={onClick}
        disabled={!enabled}
        whileTap={reduce || !enabled ? undefined : { scale: 0.98 }}
        className={`flex h-[52px] w-full items-center justify-center gap-1.5 rounded-full text-[15.5px] font-semibold tracking-[-0.01em] transition-colors duration-200 ${
          enabled ? "bg-[#2563EB] text-white active:bg-[#1D4ED8]" : "bg-[#CBD5E1] text-white"
        }`}
      >
        {rotulo}
        <ChevronsRight size={18} strokeWidth={2.2} aria-hidden="true" />
      </motion.button>
    );

    const passos = [
      ...QUESTIONS.map((q) => RESUMO_DAS_PERGUNTAS[q.id] ?? { titulo: q.label, detalhe: q.subtitle }),
      { titulo: "Pronto!", detalhe: "Você já vê os produtos para vender." },
    ];

    return (
      <motion.div
        className="fixed inset-0 z-[120] flex flex-col overflow-hidden bg-[#F2F3F5] text-[#0F1111]"
        role="dialog"
        aria-modal="true"
        aria-label="Boas-vindas da Velo"
        data-velo-flat-buttons=""
        initial={reduce ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: reduce ? 0.001 : ENTRADA_POS_ONBOARDING.modalExit, ease: "easeInOut" } }}
        transition={{ duration: reduce ? 0.001 : 0.4, ease: "easeOut" }}
        style={{ fontFamily: SANS }}
      >
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={chaveTela}
            custom={direction}
            variants={contentVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className="flex min-h-0 flex-1 flex-col"
            style={{ paddingBottom: "max(16px, env(safe-area-inset-bottom))" }}
          >
            {/* Topo: logo e sair nas boas-vindas; voltar e "Pergunta N/3" nas etapas. */}
            <div
              className="relative flex h-[60px] shrink-0 items-center justify-between px-4"
              style={{ marginTop: "env(safe-area-inset-top)" }}
            >
              {screen.kind === "welcome" ? (
                <>
                  <span className="flex items-center gap-2">
                    <img src={VELO_LOGO_SRC} alt="" className="h-7 w-7 object-contain" />
                    <span className="text-[18px] font-bold tracking-[-0.03em]">Velo</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    aria-label="Sair da conta"
                    className="-mr-2 flex h-11 items-center rounded-full px-3 text-[15px] font-medium text-[#4B5563] active:bg-black/[0.05]"
                  >
                    Sair
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleBack}
                    aria-label="Voltar"
                    className="grid h-10 w-10 place-items-center rounded-full bg-white text-[#0F1111] shadow-[0_1px_3px_rgba(15,23,42,0.08)] active:scale-95"
                  >
                    <ArrowLeft size={18} strokeWidth={2} />
                  </button>
                  <div className="pointer-events-none absolute inset-x-0 text-center">
                    <p className="text-[11.5px] text-[#6B7280]">{screen.kind === "ml-guide" ? "Mercado Livre" : "Primeiros passos"}</p>
                    <p className="text-[14px] font-semibold tracking-[-0.01em]">
                      {screen.kind === "ml-guide" ? "Guia rápido" : `Pergunta ${passoAtual + 1}/${QUESTIONS.length}`}
                    </p>
                  </div>
                  <span className="w-10" />
                </>
              )}
            </div>

            {/* Cartão branco com o conteúdo da etapa. */}
            <div className="mx-3 mt-1 flex min-h-0 flex-1 flex-col overflow-y-auto rounded-[28px] bg-white px-5 pb-6 pt-7 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {screen.kind === "welcome" ? (
                <div className="my-auto px-1 [@media(max-height:620px)]:-my-3">
                  <motion.h2 variants={itemVariants} className="text-[29px] font-bold leading-[1.12] tracking-[-0.035em]">
                    Bem-vindo à Velo
                  </motion.h2>
                  <motion.p variants={itemVariants} className="mt-2.5 text-[16px] leading-[1.45] text-[#4B5563]">
                    Responda {QUESTIONS.length} perguntas para começar. Leva menos de 1 minuto.
                  </motion.p>

                  <ol className="mt-8 [@media(max-height:620px)]:mt-5">
                    {passos.map((passo, i) => {
                      const fim = i === passos.length - 1;
                      return (
                        <motion.li
                          key={passo.titulo}
                          variants={itemVariants}
                          className={`relative flex gap-4 ${fim ? "" : "pb-7 [@media(max-height:620px)]:pb-3"}`}
                        >
                          {fim ? null : <span aria-hidden="true" className="absolute bottom-1 left-[17px] top-10 w-0.5 rounded-full bg-[#DCE6FB]" />}
                          <span
                            aria-hidden="true"
                            className={`grid size-9 shrink-0 place-items-center rounded-full text-[16px] font-bold ${
                              fim ? "bg-[#2563EB] text-white" : "bg-[#E8F0FF] text-[#1D4ED8]"
                            }`}
                          >
                            {fim ? <Check size={19} strokeWidth={2.8} /> : i + 1}
                          </span>
                          <span className="min-w-0 pt-[5px]">
                            <span className="block text-[17px] font-semibold leading-[1.3] tracking-[-0.015em] max-[340px]:text-[15px]">{passo.titulo}</span>
                            <span className="mt-1 block text-[15px] leading-[1.4] text-[#4B5563] max-[340px]:text-[13.5px]">{passo.detalhe}</span>
                          </span>
                        </motion.li>
                      );
                    })}
                  </ol>
                </div>
              ) : (
                <>
                  <motion.h2
                    variants={itemVariants}
                    className="mx-auto max-w-[300px] text-center text-[24px] font-bold leading-[1.15] tracking-[-0.035em]"
                  >
                    {titulo}
                  </motion.h2>
                  <motion.p variants={itemVariants} className="mx-auto mt-2 max-w-[290px] text-center text-[13px] leading-[1.45] text-[#6B7280]">
                    {subtitulo}
                  </motion.p>
                </>
              )}

              {/* Nome */}
              {screen.kind === "question" && screen.question.kind === "text" ? (
                <motion.div variants={itemVariants} className="mt-7">
                  <input
                    ref={nomeInputRef}
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && nome.trim()) confirmarNome();
                    }}
                    placeholder={screen.question.placeholder}
                    autoComplete="given-name"
                    autoCapitalize="words"
                    enterKeyHint="next"
                    maxLength={24}
                    className="h-[54px] w-full rounded-[16px] border border-[#E5E7EB] bg-[#F9FAFB] px-5 text-center text-[17px] font-medium text-[#0F1111] outline-none transition-colors placeholder:font-normal placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-white"
                  />
                </motion.div>
              ) : null}

              {/* Mercado Livre: escolha única, avança no toque. */}
              {screen.kind === "question" && screen.question.kind === "choice" && !screen.question.optional ? (
                <div role="radiogroup" aria-label={screen.question.label} className="mt-7 flex flex-col gap-3">
                  {screen.question.options.map((option) => {
                    const selected = answers[screen.question.id] === option.value;
                    const Icon = option.icon;
                    return (
                      <motion.button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        variants={itemVariants}
                        onClick={() => escolher(screen.question.id, option.value)}
                        whileTap={reduce ? undefined : { scale: 0.985 }}
                        className={`flex min-h-[68px] w-full items-center gap-3 rounded-[16px] border px-3.5 py-3 text-left shadow-[0_6px_18px_rgba(15,23,42,0.06)] transition-colors duration-200 ${
                          selected ? "border-[#2563EB] bg-[#F5F8FF]" : "border-[#EEF0F3] bg-white"
                        }`}
                      >
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#EFF4FF] text-[#2563EB]">
                          <Icon size={19} strokeWidth={1.9} />
                        </span>
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="text-[15px] font-semibold leading-tight">{option.label}</span>
                          {option.description ? (
                            <span className="mt-0.5 text-[12.5px] leading-snug text-[#6B7280]">{option.description}</span>
                          ) : null}
                        </span>
                        {selected ? <Check size={18} strokeWidth={2.4} className="shrink-0 text-[#2563EB]" /> : null}
                      </motion.button>
                    );
                  })}
                </div>
              ) : null}

              {/* Nicho: grade 2×3. "Ainda não sei" fica no rodapé. */}
              {screen.kind === "question" && screen.question.kind === "choice" && screen.question.optional ? (
                <div role="radiogroup" aria-label={screen.question.label} className="mt-6 grid grid-cols-2 gap-2.5">
                  {screen.question.options
                    .filter((option) => option.value !== "geral")
                    .map((option) => {
                      const selected = answers[screen.question.id] === option.value;
                      const Icon = option.icon;
                      return (
                        <motion.button
                          key={option.value}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          variants={itemVariants}
                          onClick={() => escolher(screen.question.id, option.value)}
                          whileTap={reduce ? undefined : { scale: 0.97 }}
                          className={`flex h-[92px] flex-col items-start justify-between rounded-[16px] border p-3 text-left shadow-[0_6px_18px_rgba(15,23,42,0.05)] transition-colors duration-200 ${
                            selected ? "border-[#2563EB] bg-[#F5F8FF]" : "border-[#EEF0F3] bg-white"
                          }`}
                        >
                          <span className="grid h-8 w-8 place-items-center rounded-full text-white" style={{ background: COR_NICHO[option.value] }}>
                            <Icon size={16} strokeWidth={2} />
                          </span>
                          <span className="text-[13.5px] font-semibold leading-tight">{option.label}</span>
                        </motion.button>
                      );
                    })}
                </div>
              ) : null}

              {/* Guia do Mercado Livre: passos numerados como os cartões das boas-vindas. */}
              {screen.kind === "ml-guide" ? (
                <div className="mt-7 flex flex-col gap-3">
                  {PASSOS_MERCADO_LIVRE.map((passo, i) => (
                    <motion.div
                      key={passo}
                      variants={itemVariants}
                      className="flex items-start gap-3 rounded-[16px] bg-white px-3.5 py-3 shadow-[0_6px_18px_rgba(15,23,42,0.06)] ring-1 ring-black/[0.03]"
                    >
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-[#0F1111] text-[11.5px] font-bold text-white">
                        {i + 1}
                      </span>
                      <span className="pt-[2px] text-[13.5px] leading-snug">{passo}</span>
                    </motion.div>
                  ))}
                  <motion.a
                    variants={itemVariants}
                    href="https://www.mercadolivre.com.br/registration"
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-1 flex items-center justify-center gap-1.5 text-[14px] font-semibold text-[#2563EB]"
                  >
                    Abrir o Mercado Livre
                    <ExternalLink size={14} strokeWidth={2} />
                  </motion.a>
                </div>
              ) : null}
            </div>

            {/* Rodapé: botão azul largo; a escolha do Mercado Livre avança sozinha, sem botão. */}
            <div className="shrink-0 px-4 pt-3">
              {screen.kind === "welcome" ? (
                botaoSeguir(handleStart, "Começar")
              ) : screen.kind === "ml-guide" ? (
                botaoSeguir(sairDoGuia, "Continuar")
              ) : screen.question.kind === "text" ? (
                botaoSeguir(confirmarNome, "Continuar", nome.trim().length > 0)
              ) : screen.question.optional ? (
                <motion.button
                  variants={itemVariants}
                  type="button"
                  onClick={() => escolher(screen.question.id, "geral")}
                  className="flex h-[52px] w-full items-center justify-center rounded-full border border-[#E5E7EB] bg-white text-[15px] font-semibold text-[#0F1111] active:bg-[#F9FAFB]"
                >
                  Ainda não sei
                </motion.button>
              ) : null}
            </div>
          </motion.div>
        </AnimatePresence>
      </motion.div>
    );
  }

  /* ── Computador e tablet ─────────────────────────────────────────────────
     Refeito em 02/01/2027 (pedido do dono: "mais clean e fácil de compreender"), no
     mesmo estilo do login: página branca, logo no meio do alto, uma coluna no centro,
     título em Poppins e o botão azul da landing. Uma coisa por tela. */
  const naPergunta = screen.kind === "question" ? screen.question : null;
  const nicho = naPergunta?.kind === "choice" && naPergunta.optional ? naPergunta : null;
  const titulo =
    screen.kind === "welcome" ? "Boas-vindas à Velo" : screen.kind === "ml-guide" ? "Crie sua conta no Mercado Livre" : screen.question.label;
  const subtitulo =
    screen.kind === "welcome"
      ? "São 3 perguntas rápidas. Depois você já entra no catálogo de produtos."
      : screen.kind === "ml-guide"
        ? "Leva poucos minutos. Você pode olhar os produtos enquanto isso."
        : screen.question.subtitle;

  const foco = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0071F5]";
  const botaoAzul = `velo-botao-azul pequeno inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-[8px] text-[16px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${foco}`;
  const botaoClaro = `inline-flex h-12 w-full items-center justify-center gap-2 rounded-[8px] border !border-[#B4C2D4] bg-white text-[16px] font-medium text-[#001F44] transition-colors hover:!border-[#7C90A8] hover:bg-[#F7FAFE] ${foco}`;
  const botaoDoTopo = `inline-flex h-11 items-center gap-2 rounded-[8px] px-3 text-[15px] font-medium text-[#526780] transition-colors hover:bg-[#F4F7FB] hover:text-[#001F44] ${foco}`;
  const numero = "grid size-7 shrink-0 place-items-center rounded-full bg-[#EAF3FF] text-[14px] font-semibold text-[#0056CC]";
  const lista = "divide-y divide-[#E6ECF3] rounded-[12px] border border-[#D3DCE8] text-left text-[16px] leading-6 text-[#001F44]";

  return (
    <motion.div
      className="fixed inset-0 z-[120] flex flex-col overflow-y-auto bg-white text-[#001F44]"
      role="dialog"
      aria-modal="true"
      aria-label="Boas-vindas da Velo"
      data-velo-flat-buttons=""
      initial={reduce ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0.001 : ENTRADA_POS_ONBOARDING.modalExit, ease: "easeInOut" } }}
      transition={{ duration: reduce ? 0.001 : 0.4, ease: "easeOut" }}
      style={{ fontFamily: SANS }}
    >
      <header className="grid h-20 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-6">
        <div>
          {screen.kind !== "welcome" && (
            <button type="button" onClick={handleBack} className={botaoDoTopo}>
              <ArrowLeft size={18} strokeWidth={2} aria-hidden="true" />
              Voltar
            </button>
          )}
        </div>
        <span className="flex items-center gap-2">
          <img src={VELO_LOGO_SRC} alt="" className="h-8 w-8 object-contain" />
          <span className="text-[24px] font-semibold leading-none tracking-[-0.04em]">Velo</span>
        </span>
        <div className="flex justify-end">
          <button type="button" onClick={handleSignOut} className={botaoDoTopo}>
            Sair
          </button>
        </div>
      </header>

      {/* O pé tem a altura do cabeçalho: o bloco fica no centro da tela. */}
      <div className="flex flex-1 items-center justify-center px-6 pb-20 pt-2">
        <AnimatePresence mode="wait" custom={direction}>
          <motion.div
            key={screen.kind === "question" ? screen.question.id : screen.kind}
            custom={direction}
            variants={contentVariants}
            initial="initial"
            animate="animate"
            exit="exit"
            className={`w-full text-center ${nicho ? "max-w-[740px]" : screen.kind === "ml-guide" ? "max-w-[520px]" : "max-w-[480px]"}`}
          >
            {screen.kind !== "welcome" && (
              <motion.div variants={itemVariants} className="mb-6">
                <p className="text-[14px] font-medium leading-5 text-[#526780]">
                  {naPergunta ? `Pergunta ${passoAtual + 1} de ${QUESTIONS.length}` : "Guia rápido"}
                </p>
                <div className="mt-2.5 flex justify-center gap-1.5" aria-hidden="true">
                  {QUESTIONS.map((q, i) => (
                    <span key={q.id} className={`h-1 w-10 rounded-full ${i <= passoAtual ? "bg-[#0071F5]" : "bg-[#E1E8F0]"}`} />
                  ))}
                </div>
              </motion.div>
            )}

            <motion.h1 variants={itemVariants} className={`${POPPINS} text-balance text-[28px] !font-semibold leading-[1.25] !tracking-[-0.02em]`}>
              {titulo}
            </motion.h1>
            <motion.p variants={itemVariants} className="mx-auto mt-2 max-w-[400px] text-balance text-[16px] leading-6 text-[#526780]">
              {subtitulo}
            </motion.p>

            {screen.kind === "welcome" && (
              <>
                <motion.ol variants={itemVariants} className={`mt-8 ${lista}`}>
                  {QUESTIONS.map((q, i) => (
                    <li key={q.id} className="flex items-center gap-3.5 px-4 py-3.5">
                      <span className={numero}>{i + 1}</span>
                      {q.label}
                    </li>
                  ))}
                </motion.ol>
                <motion.div variants={itemVariants} className="mt-6 space-y-2">
                  <button type="button" onClick={handleStart} className={botaoAzul}>
                    Começar
                    <ArrowRight size={17} strokeWidth={2.5} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onClick={handleSkipToCatalog}
                    className={`h-11 rounded-[8px] px-4 text-[15px] font-semibold text-[#0056CC] transition-colors hover:text-[#003F96] ${foco}`}
                  >
                    Pular e ver o catálogo
                  </button>
                </motion.div>
              </>
            )}

            {naPergunta?.kind === "text" && (
              <motion.form
                variants={itemVariants}
                className="mt-8 space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (nome.trim()) confirmarNome();
                }}
              >
                <input
                  ref={nomeInputRef}
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder={naPergunta.placeholder}
                  aria-label={naPergunta.label}
                  autoComplete="given-name"
                  maxLength={24}
                  className="h-12 w-full rounded-[8px] border border-[#7C90A8] bg-white px-4 text-[16px] text-[#001F44] caret-[#0071F5] outline-none transition-[border-color,box-shadow] placeholder:text-[#526780] hover:border-[#526780] focus:border-[#0071F5] focus:shadow-[0_0_0_3px_rgba(0,113,245,0.18)]"
                />
                <button type="submit" disabled={!nome.trim()} className={botaoAzul}>
                  Continuar
                </button>
              </motion.form>
            )}

            {/* Escolher já avança, sem botão de confirmar. */}
            {naPergunta?.kind === "choice" && (
              <div
                role="radiogroup"
                aria-label={naPergunta.label}
                className={`mt-8 grid gap-3 ${nicho ? "grid-cols-2 lg:grid-cols-3" : ""}`}
              >
                {naPergunta.options
                  .filter((option) => option.value !== "geral")
                  .map((option) => {
                    const selected = answers[naPergunta.id] === option.value;
                    const Icon = option.icon;
                    return (
                      <motion.button
                        key={option.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        variants={itemVariants}
                        onClick={() => escolher(naPergunta.id, option.value)}
                        className={`flex min-h-[72px] items-center gap-3.5 rounded-[12px] border px-4 py-3 text-left transition-colors duration-150 ${foco} ${
                          selected
                            ? "!border-[#0071F5] bg-[#F2F8FF]"
                            : "!border-[#D3DCE8] bg-white hover:!border-[#0071F5] hover:bg-[#F7FAFE]"
                        }`}
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-[10px] bg-[#EAF3FF] text-[#0071F5]">
                          <Icon size={20} strokeWidth={1.9} aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[16px] font-semibold leading-5">{option.label}</span>
                          {option.description && <span className="mt-1 block text-[14px] leading-5 text-[#526780]">{option.description}</span>}
                        </span>
                        {selected && <Check size={18} strokeWidth={2.5} className="shrink-0 text-[#0071F5]" aria-hidden="true" />}
                      </motion.button>
                    );
                  })}
              </div>
            )}

            {nicho && (
              <motion.div variants={itemVariants} className="mx-auto mt-6 max-w-[320px]">
                <button type="button" onClick={() => escolher(nicho.id, "geral")} className={botaoClaro}>
                  Ainda não sei
                </button>
              </motion.div>
            )}

            {screen.kind === "ml-guide" && (
              <>
                <motion.ol variants={itemVariants} className={`mt-8 ${lista}`}>
                  {PASSOS_MERCADO_LIVRE.map((passo, i) => (
                    <li key={passo} className="flex items-start gap-3.5 px-4 py-3.5">
                      <span className={numero}>{i + 1}</span>
                      <span className="pt-0.5">{passo}</span>
                    </li>
                  ))}
                </motion.ol>
                <motion.div variants={itemVariants} className="mt-6 grid grid-cols-2 gap-3">
                  <a href="https://www.mercadolivre.com.br/registration" target="_blank" rel="noreferrer noopener" className={botaoClaro}>
                    Abrir o Mercado Livre
                    <ExternalLink size={16} strokeWidth={2} aria-hidden="true" />
                  </a>
                  <button type="button" onClick={sairDoGuia} className={botaoAzul}>
                    Continuar
                  </button>
                </motion.div>
              </>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </motion.div>
  );
};

export default OnboardingModal;
