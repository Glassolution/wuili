import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";
import { markOnboardingPending } from "@/components/onboarding/OnboardingModal";
import { ROTA_DOS_PLANOS } from "@/lib/acessoPago";
import { Eye, EyeOff } from "lucide-react";
import {
  captureOrigin,
  concluirCadastroNoTikTok,
  detectInAppBrowser,
  getVisitorId,
  mensagemDeErro,
  readOrigin,
  sugerirEmail,
  tipoDeErro,
  trackSignup,
} from "@/lib/signupFunnel";
import { emailEhDescartavel, MENSAGEM_EMAIL_DESCARTAVEL } from "@/lib/emailDescartavel";
import { EVENTOS_LANDING, medirLanding } from "@/lib/landingFunnel";
import { metaVeloCadastroConcluido } from "@/lib/veloMetaPixel";
import { linkAbrirNoChrome, recuperarOrigemDoVisitante, urlComOrigem } from "@/lib/origemVisitante";

/* ─── Email check ─────────────────────────────────────────────────────────── */
async function checkEmailExists(email: string): Promise<boolean | null> {
  try {
    // Nunca deixar a tela presa em "Verificando...": limite de 6s.
    const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 6000));
    const request = supabase.functions
      .invoke("auth-email-exists", { body: { email: email.toLowerCase().trim() } })
      .then((res) => res);

    const result = await Promise.race([request, timeout]);
    if (!result || result.error) return null;
    return result.data?.exists ?? false;
  } catch {
    return null;
  }
}

const ease = [0.22, 1, 0.36, 1] as const;
const slideDown = {
  initial: { opacity: 0, y: -10, height: 0, filter: "blur(3px)" },
  animate: { opacity: 1, y: 0, height: "auto", filter: "blur(0px)" },
  exit: { opacity: 0, y: -10, height: 0, filter: "blur(3px)" },
  transition: { duration: 0.38, ease },
};

/*
  Inter em toda a tela, como no resto do site (index.css). Fica explícita aqui para
  o título não herdar o peso 550 da regra global de h1.
*/
const FONTE = "[font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe_UI',sans-serif] [font-feature-settings:normal]";

const AVISO_ESTILO = {
  erro: "border-[#FBD5D5] bg-[#FEF3F2] text-[#B42318]",
  info: "border-[#C7DBFE] bg-[#EFF5FF] text-[#1D4ED8]",
  ok: "border-[#BBF0D0] bg-[#F0FDF4] text-[#15803D]",
} as const;

// Quem entra vai para /dashboard. No desktop ele leva ao Catálogo, e o chat só abre
// pelo "Novo chat" (src/lib/entradaNoPainel.ts, 22/12/2026); no celular o Início é a
// vitrine dos mais vendidos (19/12/2026, pedido do dono).
const destinoPosLogin = () => {
  if (typeof window === "undefined") return "/dashboard";
  const next = new URLSearchParams(window.location.search).get("next");
  if (next) {
    const seguro = oauthReturnPath(next);
    if (seguro !== "/") return seguro;
  }
  // Com ideia escrita na landing: /dashboard leva ao chat do Tilo (App.tsx).
  // Fica /dashboard (e não /dashboard/atlas) porque é o retorno já liberado no OAuth do Google.
  return "/dashboard";
};

// Conta recém-criada ainda não tem plano: vai direto para os planos, sem passar pelo painel.
const destinoPosCadastro = () => {
  const destino = destinoPosLogin();
  return destino.startsWith("/dashboard") ? ROTA_DOS_PLANOS : destino;
};

const AvisoIcone = ({ tipo }: { tipo: "erro" | "info" | "ok" }) => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="mt-[1px] shrink-0">
    <circle cx="8" cy="8" r="7" stroke="currentColor" strokeOpacity="0.45" strokeWidth="1.3" />
    {tipo === "ok" ? (
      <path d="M5 8.2 7 10.2l4-4.4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.7" />
    ) : tipo === "erro" ? (
      <path d="M8 4.6v4.1M8 11.1v.3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    ) : (
      <path d="M8 7.4v4.1M8 4.6v.3" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
    )}
  </svg>
);

/* ─── Google SVG ──────────────────────────────────────────────────────────── */
const GoogleIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
    <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
    <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18A10.96 10.96 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
    <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
  </svg>
);

const getCopy = (step: "initial" | "login" | "signup", resetMode: boolean) => {
  if (resetMode) {
    return {
      title: "Recupere seu acesso",
      subtitle: "Enviamos um link para você criar uma nova senha.",
    };
  }
  if (step === "signup") {
    return {
      title: "Crie sua conta Velo",
      subtitle: "Leva menos de um minuto para começar.",
    };
  }
  if (step === "login") {
    return {
      title: "Bem-vindo de volta",
      subtitle: "Entre com a sua senha para continuar.",
    };
  }
  return {
    title: "Comece a vender com a Velo",
    subtitle: "Crie sua conta ou entre com o seu e-mail.",
  };
};

/* ─── Page ────────────────────────────────────────────────────────────────── */
const LoginPage = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  /*
    Quem chega por /cadastro (ou por ?modo=cadastro) veio do botão principal da
    landing, que é dirigido a quem ainda NÃO tem conta. Abrir na etapa de e-mail,
    sob o título "Entre na Velo", é pedir login a quem nunca se cadastrou — e era
    aí que essa pessoa desistia. O e-mail fica destravado: ninguém o digitou ainda.
  */
  const location = useLocation();
  const entradaPeloCadastro =
    location.pathname === "/cadastro" ||
    new URLSearchParams(location.search).get("modo") === "cadastro";
  // Vindo de um link com ?email= (ou da landing, que manda por estado, fora da URL), o campo já chega preenchido.
  const emailDaUrl = (
    new URLSearchParams(location.search).get("email") ??
    (location.state as { email?: string } | null)?.email ??
    ""
  ).trim();

  const [step, setStep]                   = useState<"initial" | "login" | "signup">(
    entradaPeloCadastro ? "signup" : "initial",
  );
  const [emailLocked, setEmailLocked]     = useState(false);
  const [email, setEmail]                 = useState(emailDaUrl);
  const [password, setPassword]           = useState("");
  const [nome, setNome]                   = useState("");
  const [showPw, setShowPw]               = useState(false);
  const [loading, setLoading]             = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [checkingEmail, setCheckingEmail] = useState(false);
  const [resetMode, setResetMode]         = useState(false);
  const [emailSugerido, setEmailSugerido] = useState<string | null>(null);
  const [navegadorInterno]                = useState<string | null>(() => detectInAppBrowser());
  const [linkCopiado, setLinkCopiado]     = useState(false);
  const [avisoNavegador, setAvisoNavegador] = useState(false);
  /*
    Todo retorno desta tela (erro, aviso, confirmação) aparece aqui dentro do card, e não
    mais como toast. Num formulário o feedback tem que nascer ao lado do campo que o
    causou — a pílula no canto da tela obriga a pessoa a procurar o que deu errado, e some
    sozinha antes de ela terminar de ler.
  */
  const [aviso, setAviso] = useState<{ tipo: "erro" | "info" | "ok"; texto: string } | null>(null);

  /*
    Digitar já é a resposta ao aviso, então ele sai na primeira tecla. Isso mora no
    onChange, e não num efeito com [email, password, nome] nas dependências: o efeito
    disparava no mesmo ciclo em que o aviso acabava de ser posto e a limpeza corria contra
    ele. Trocar de etapa NÃO limpa — "este e-mail já possui conta" e "link enviado"
    existem justamente para sobreviver à troca.
  */
  const aoDigitar = (definir: (valor: string) => void) => (evento: { target: { value: string } }) => {
    setAviso(null);
    definir(evento.target.value);
  };

  /*
    Segura o último aviso durante o fechamento: se o conteúdo saísse junto com o estado, o
    texto piscaria para fora antes de a caixa terminar de colapsar.
  */
  const ultimoAviso = useRef(aviso);
  if (aviso) ultimoAviso.current = aviso;
  const avisoVisivel = aviso ?? ultimoAviso.current;

  const passwordRef = useRef<HTMLInputElement>(null);
  const nomeRef     = useRef<HTMLInputElement>(null);

  /* ── Auth ── */
  const handleGoogleLogin = async () => {
    trackSignup("signup_google_click");
    /*
      Instagram/TikTok abrem links num navegador embutido, e o Google recusa OAuth ali
      (403 disallowed_useragent). Em vez de mandar a pessoa para um erro, mostramos a
      orientação para abrir no navegador do celular — o caminho por e-mail segue ao lado.
    */
    if (navegadorInterno) {
      trackSignup("signup_inapp_browser", navegadorInterno);
      setAvisoNavegador(true);
      return;
    }
    setGoogleLoading(true);
    const toastId = veloToast.loading("Conectando com o Google...", { fullscreen: true, minDuration: 3000 });
    try {
      const [result] = await Promise.all([
        supabase.auth.signInWithOAuth({
          provider: "google",
          options: { redirectTo: `${window.location.origin}${destinoPosLogin()}`, skipBrowserRedirect: true },
        }),
        veloToast.waitForMinimum(toastId),
      ]);
      veloToast.dismiss(toastId);
      if (result.error) { setAviso({ tipo: "erro", texto: result.error.message }); setGoogleLoading(false); return; }
      if (result.data.url) { window.location.assign(result.data.url); return; }
      setAviso({ tipo: "erro", texto: "Não foi possível iniciar o acesso com o Google." });
      setGoogleLoading(false);
    } catch (error) {
      await veloToast.waitForMinimum(toastId);
      veloToast.dismiss(toastId);
      setAviso({ tipo: "erro", texto: error instanceof Error ? error.message : "Erro inesperado." });
      setGoogleLoading(false);
    }
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    trackSignup("login_submit");
    setLoading(true);
    const toastId = veloToast.loading("Entrando...", { fullscreen: true, minDuration: 3000 });
    try {
      const [{ data, error }] = await Promise.all([
        supabase.auth.signInWithPassword({ email: email.trim(), password }),
        veloToast.waitForMinimum(toastId),
      ]);
      veloToast.dismiss(toastId);
      if (error) {
        trackSignup("login_error", tipoDeErro(error.message));
        setAviso({ tipo: "erro", texto: mensagemDeErro(error.message) });
        return;
      }
      if (data.session || data.user) {
        trackSignup("login_success");
        // Quem faz login já tem conta: vai direto ao dashboard, pulando o fluxo de cadastro.
        navigate(destinoPosLogin(), { replace: true }); return;
      }
      setAviso({ tipo: "erro", texto: "Não foi possível concluir o login." });
    } catch (error) {
      await veloToast.waitForMinimum(toastId);
      veloToast.dismiss(toastId);
      setAviso({ tipo: "erro", texto: mensagemDeErro(error instanceof Error ? error.message : "") });
    } finally { setLoading(false); }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    // No cadastro direto o e-mail não passou pela validação da etapa inicial.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setAviso({ tipo: "erro", texto: "Digite um e-mail válido." }); return; }
    if (emailEhDescartavel(email)) { setAviso({ tipo: "erro", texto: MENSAGEM_EMAIL_DESCARTAVEL }); return; }
    if (password.length < 8)    { setAviso({ tipo: "erro", texto: "Crie uma senha com pelo menos 8 caracteres." }); return; }
    trackSignup("signup_submit");
    setLoading(true);
    const toastId = veloToast.loading("Criando conta...", { fullscreen: true, minDuration: 3000 });
    /*
      O nome completo saiu do cadastro: é atrito puro na entrada e pode ser preenchido
      depois no Perfil. O gatilho do banco já cria o perfil com um nome a partir do
      e-mail, então nada mais adiante fica sem nome.
    */
    const nomeInicial = email.trim().split("@")[0].replace(/[._-]+/g, " ").trim();
    const origem = readOrigin();
    const aceiteEm = new Date().toISOString();
    const [{ data, error }] = await Promise.all([
      supabase.auth.signUp({
        email: email.trim(), password,
        options: {
          data: {
            full_name: nomeInicial,
            velo_onboarding_pending: true,
            terms_accepted_at: aceiteEm,
            signup_source: origem.signup_source,
          },
        },
      }),
      veloToast.waitForMinimum(toastId),
    ]);
    veloToast.dismiss(toastId);
    if (error) {
      setLoading(false);
      trackSignup("signup_error", tipoDeErro(error.message));
      if (/already registered/i.test(error.message)) {
        setStep("login");
        setAviso({ tipo: "info", texto: "Este e-mail já tem conta na Velo. Entre com a sua senha." });
        window.setTimeout(() => passwordRef.current?.focus(), 120);
        return;
      }
      setAviso({ tipo: "erro", texto: mensagemDeErro(error.message) });
      // Senha recusada: mantém o e-mail e deixa a senha selecionada para trocar.
      if (/password/i.test(error.message)) {
        window.setTimeout(() => { nomeRef.current?.focus(); nomeRef.current?.select(); }, 120);
      }
      return;
    }
    if (data.user) {
      trackSignup("signup_success");
      // Supabase pode devolver um usuário ofuscado para e-mail já cadastrado.
      if (data.user.identities?.length) {
        metaVeloCadastroConcluido(data.user.id);
      }
      medirLanding(EVENTOS_LANDING.contaCriada, { confirmacao_pendente: !data.session });
      // Registro do aceite e da origem do visitante (comprovação e atribuição de canal).
      await supabase
        .from("profiles")
        .update({
          terms_accepted_at: aceiteEm,
          signup_source: origem.signup_source,
          utm_source: origem.utm_source,
          utm_medium: origem.utm_medium,
          utm_campaign: origem.utm_campaign,
          // Liga o visitante anônimo da landing à conta criada (funil ponta a ponta).
          visitor_id: getVisitorId(),
        })
        .eq("user_id", data.user.id);
      // Navegador sem origem (veio do Instagram): completa pelo visitor_id no banco.
      await recuperarOrigemDoVisitante();
      // TikTok (pixel e servidor) e ttclid no perfil: nada disso segura a navegação.
      concluirCadastroNoTikTok({ id: data.user.id, email: data.user.email });
      // Marca o onboarding como pendente para este usuário: garante que o modal
      // de cadastro apareça no primeiro acesso ao dashboard, depois de pagar.
      markOnboardingPending(data.user.id);
      // A Velo não usa confirmação de e-mail: a conta já entra direto.
      if (data.session) {
        navigate(destinoPosCadastro(), { replace: true });
        return;
      }
      // Rede de segurança: se por algum motivo a sessão não veio, entramos com a
      // própria senha recém-criada, sem pedir confirmação de e-mail.
      const { error: entrarErro } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (!entrarErro) {
        navigate(destinoPosCadastro(), { replace: true });
        return;
      }
      setAviso({ tipo: "erro", texto: mensagemDeErro(entrarErro.message) });
    }
    setLoading(false);
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) { setAviso({ tipo: "erro", texto: "Digite seu e-mail." }); return; }
    setLoading(true);
    // Sem toast de "enviando": o próprio botão já troca o rótulo enquanto a chamada corre.
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setLoading(false);
    if (error) { setAviso({ tipo: "erro", texto: error.message }); return; }
    setResetMode(false);
    setStep("initial");
    setAviso({ tipo: "ok", texto: "Link de recuperação enviado. Confira seu e-mail." });
  };

  const handleEmailContinue = async () => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) { setAviso({ tipo: "erro", texto: "Digite um e-mail válido." }); return; }
    setCheckingEmail(true);
    const exists = await checkEmailExists(clean);
    setCheckingEmail(false);
    // Veio pela detecção de e-mail: o campo já está resolvido, então trava para não confundir.
    setEmailLocked(true);
    if (exists === null) {
      // Não deu para confirmar: seguimos para o cadastro. Se o e-mail já existir,
      // o próprio signUp devolve "User already registered" e leva para o login.
      setEmailLocked(false);
      setStep("signup");
      setAviso({ tipo: "info", texto: "Não consegui confirmar o cadastro agora. Se você já tem conta, use \"Já tenho conta\"." });
      return;
    }
    setStep(exists ? "login" : "signup");

  };

  /*
    E-mail digitado no hero da landing (15/12/2026): já faz a checagem sozinho e abre
    direto em "criar conta" (ou "entrar", se o e-mail já tem conta), sem pedir o
    "Continuar com e-mail" de novo. O ref evita checar duas vezes no StrictMode.
  */
  const emailDaLandingChecado = useRef(false);
  useEffect(() => {
    const daLanding = Boolean((location.state as { daLanding?: boolean } | null)?.daLanding);
    if (!daLanding || !emailDaUrl || emailDaLandingChecado.current) return;
    emailDaLandingChecado.current = true;
    void handleEmailContinue();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const voltarParaInicio = () => {
    setAviso(null);
    setEmailLocked(false);
    setPassword("");
    setNome("");
    setStep("initial");
  };

  // A landing (?novo=1) também começa pelo e-mail: a checagem decide entre entrar e criar conta.
  useEffect(() => {
    captureOrigin();
    trackSignup("signup_view");
    if (detectInAppBrowser()) trackSignup("signup_inapp_browser", detectInAppBrowser() ?? undefined);
  }, []);

  /*
    Fecha o funil da landing: sem este evento dá para saber quantas pessoas
    clicaram no botão, mas não quantas realmente chegaram à tela de cadastro.
  */
  useEffect(() => {
    if (entradaPeloCadastro) medirLanding(EVENTOS_LANDING.chegouNoCadastro, { origem_tela: "cadastro" });
  }, [entradaPeloCadastro]);

  useEffect(() => { if (step === "login")  setTimeout(() => passwordRef.current?.focus(), 320); }, [step]);


  if (!authLoading && user && !loading && !googleLoading) return <Navigate to={destinoPosLogin()} replace />;

  const copy = getCopy(step, resetMode);
  // Cadastro alcançado pelo link, e não pela detecção de e-mail.
  const cadastroDireto = step === "signup" && !emailLocked;
  const mostraSocial = !resetMode && (step === "initial" || cadastroDireto);

  /*
    Visual no molde da tela de cadastro da referência (15/12/2026): fundo escuro com um
    brilho em cima, título e subtítulo centralizados e um card branco estreito (375px,
    raio 20, respiro 16) com o campo de 56px e o botão preto em pílula de 48px.
  */
  // 16px no celular: abaixo disso o Safari do iPhone dá zoom na página ao focar o campo.
  const inputCls =
    "h-14 w-full rounded-[12px] border border-black/25 bg-white px-4 text-[16px] text-[#0B1314] outline-none transition placeholder:text-[#6B7374] focus:border-black focus:shadow-[inset_0_0_0_1px_#000]";
  const primaryBtnCls =
    "inline-flex h-12 w-full items-center justify-center rounded-full bg-[linear-gradient(180deg,#2B2B2B_0%,#000_55%)] text-[16px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_2px_4px_rgba(0,0,0,0.2)] transition hover:bg-[linear-gradient(180deg,#3A3A3A_0%,#111_55%)] active:scale-[0.99] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:cursor-not-allowed disabled:opacity-50";
  const linkCls = "font-semibold text-[#0B1314] underline underline-offset-[3px] transition hover:text-black/70";
  const transicao = reduceMotion ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : slideDown;
  const olho = (
    <button
      type="button"
      onClick={() => setShowPw((c) => !c)}
      className="absolute right-4 top-1/2 -translate-y-1/2 text-black/45 transition hover:text-black"
      aria-label={showPw ? "Ocultar senha" : "Mostrar senha"}
    >
      {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );

  return (
    <main
      // Desliga o relevo "Pilot" dos botões sólidos (index.css): aqui o botão é chapado.
      data-velo-flat-buttons
      className={`relative isolate flex min-h-[100dvh] flex-col bg-[#2A2420] text-white ${FONTE}`}
    >
      {/*
        Foto de fundo (pedido do dono, 15/12/2026): pessoa no sofá vendendo pelo celular.
        No celular a foto fica ancorada à esquerda, onde ela está. Por cima, uma camada
        escura mais forte no alto e no pé, onde ficam o título e o rodapé em branco.
        Fonte em public/login-fundo.webp (1920×1080, trocada pelo dono em 15/12); servidas as de 1280 e 1920 px.
      */}
      <img
        src="/landing/login-fundo-v2-1920.webp"
        srcSet="/landing/login-fundo-v2-1280.webp 1280w, /landing/login-fundo-v2-1920.webp 1920w"
        sizes="(max-width: 767px) 200vw, 100vw"
        alt=""
        aria-hidden="true"
        decoding="async"
        className="pointer-events-none absolute inset-0 -z-10 h-full w-full select-none object-cover object-[24%_center] md:object-center"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgba(18,14,12,0.55)_0%,rgba(18,14,12,0.22)_34%,rgba(18,14,12,0.12)_60%,rgba(18,14,12,0.55)_100%)]"
      />
      {/* ── Topo: só a marca ── */}
      <header className="px-5 pt-6 sm:px-7 sm:pt-7">
        <Link to="/" className="inline-flex items-center gap-2" aria-label="Voltar para a página inicial da Velo">
          <img src="/logo.png" alt="" className="h-7 w-7 object-contain" />
          <span className="text-[22px] font-semibold leading-none tracking-[-0.04em] text-white">Velo</span>
        </Link>
      </header>

      <div className="flex flex-1 flex-col items-center px-4 pb-10 pt-12 sm:pt-[60px]">
        {/* ── Título ── */}
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={copy.title}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease }}
            // Sombra suave no texto: a foto é clara (parede bege) e a camada escura é leve.
            className="text-center [text-shadow:0_1px_14px_rgba(0,0,0,0.45),0_1px_2px_rgba(0,0,0,0.3)]"
          >
            <h1 id="login-card-title" className={`${FONTE} text-[28px] font-normal leading-[1.15] tracking-[-0.01em] text-white sm:text-[32px] sm:leading-[32px]`}>
              {copy.title}
            </h1>
            <p className="mt-2 text-[16px] leading-[24px] text-white/85 sm:text-[18px]">{copy.subtitle}</p>
          </motion.div>
        </AnimatePresence>

        {/* ── Card ── */}
        <section aria-labelledby="login-card-title" className="mt-7 w-full max-w-[375px] rounded-[20px] bg-white p-4 text-[#0B1314]">
          {/* Avisos do formulário (erro, info, confirmação) — colapso em CSS puro. */}
          <div className={`overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${aviso ? "max-h-[240px] opacity-100" : "max-h-0 opacity-0"}`}>
            {avisoVisivel && (
              <div
                role="status"
                aria-live="polite"
                className={`mb-3 flex items-start gap-2.5 rounded-[12px] border px-3.5 py-3 text-[13px] font-medium leading-[1.5] ${AVISO_ESTILO[avisoVisivel.tipo]}`}
              >
                <AvisoIcone tipo={avisoVisivel.tipo} />
                <span>{avisoVisivel.texto}</span>
              </div>
            )}
          </div>

          {resetMode ? (
            <form onSubmit={handleReset} className="space-y-2">
              <input
                type="email"
                value={email}
                onChange={aoDigitar(setEmail)}
                required
                placeholder="Seu e-mail"
                aria-label="Seu e-mail"
                autoComplete="email"
                className={inputCls}
              />
              <button type="submit" disabled={loading} className={primaryBtnCls}>
                {loading ? "Enviando..." : "Enviar link de recuperação"}
              </button>
              <p className="pt-2 text-center text-[14px] text-[#545D5E]">
                <button type="button" onClick={() => { setAviso(null); setResetMode(false); }} className={linkCls}>
                  Voltar para o login
                </button>
              </p>
            </form>
          ) : (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (step === "initial") void handleEmailContinue();
                  // No cadastro direto o e-mail fica fora do <form> do cadastro:
                  // sem isto, dar Enter no campo não faria nada.
                  else if (cadastroDireto) void handleSignUp(e);
                }}
                className="space-y-2"
              >
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    if (!email) trackSignup("signup_start");
                    setEmailSugerido(null);
                    aoDigitar(setEmail)(e);
                  }}
                  onBlur={() => setEmailSugerido(sugerirEmail(email))}
                  placeholder="Seu e-mail"
                  aria-label="Seu e-mail"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  readOnly={emailLocked}
                  className={`${inputCls} ${emailLocked ? "cursor-default !border-black/10 !bg-[#F4F4F4] !text-black/60 focus:!shadow-none" : ""}`}
                />

                {/* Erro comum de digitação: oferecemos a correção. */}
                {emailSugerido && !emailLocked && (
                  <p className="px-1 text-[13px] leading-[1.5] text-[#545D5E]">
                    Você quis dizer{" "}
                    <button type="button" onClick={() => { setEmail(emailSugerido); setEmailSugerido(null); }} className={linkCls}>
                      {emailSugerido}
                    </button>
                    ?
                  </p>
                )}

                {step === "initial" && (
                  <button type="submit" disabled={checkingEmail} className={primaryBtnCls}>
                    {checkingEmail ? "Verificando..." : "Continuar com e-mail"}
                  </button>
                )}
              </form>

              <AnimatePresence mode="wait">
                {step === "login" && (
                  <motion.form key="login" {...transicao} onSubmit={handleSignIn} className="overflow-hidden">
                    <div className="space-y-2 pt-2">
                      <div className="relative">
                        <input
                          ref={passwordRef}
                          type={showPw ? "text" : "password"}
                          value={password}
                          onChange={aoDigitar(setPassword)}
                          required
                          placeholder="Sua senha"
                          aria-label="Sua senha"
                          autoComplete="current-password"
                          enterKeyHint="go"
                          className={`${inputCls} pr-12`}
                        />
                        {olho}
                      </div>
                      <button type="submit" disabled={loading} className={primaryBtnCls}>
                        {loading ? "Entrando..." : "Entrar"}
                      </button>
                      <p className="pt-1 text-center">
                        <button type="button" onClick={() => { setAviso(null); setResetMode(true); }} className="text-[14px] text-[#545D5E] underline underline-offset-[3px] transition hover:text-black">
                          Esqueceu a senha?
                        </button>
                      </p>
                    </div>
                  </motion.form>
                )}

                {step === "signup" && (
                  <motion.form key="signup" {...transicao} onSubmit={handleSignUp} className="overflow-hidden">
                    <div className="space-y-2 pt-2">
                      <div className="relative">
                        <input
                          ref={nomeRef}
                          type={showPw ? "text" : "password"}
                          value={password}
                          onChange={aoDigitar(setPassword)}
                          required
                          placeholder="Crie uma senha"
                          aria-label="Crie uma senha"
                          autoComplete="new-password"
                          enterKeyHint="go"
                          className={`${inputCls} pr-12`}
                        />
                        {olho}
                      </div>
                      <p className={`flex items-center gap-1.5 px-1 text-[13px] ${password.length >= 8 ? "text-[#16A34A]" : "text-[#545D5E]"}`}>
                        <span aria-hidden>{password.length >= 8 ? "✓" : "○"}</span>
                        8 caracteres ou mais
                      </p>
                      <button type="submit" disabled={loading || password.length < 8} className={primaryBtnCls}>
                        {loading ? "Criando conta..." : "Criar minha conta"}
                      </button>
                      {/* Aceite junto do botão; data e hora ficam gravadas no perfil ao criar a conta. */}
                      <p className="px-1 pt-1 text-center text-[12px] leading-[1.5] text-[#545D5E]">
                        Ao criar a conta, você aceita os{" "}
                        <Link to="/termos-de-servico" target="_blank" className="underline underline-offset-2 hover:text-black">Termos de Uso</Link> e a{" "}
                        <Link to="/politica-de-privacidade" target="_blank" className="underline underline-offset-2 hover:text-black">Política de Privacidade</Link>.
                      </p>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Google: botão inteiro (e não só um ícone) — como link pequeno, os cliques caíram de ~54% para ~15%. */}
              {mostraSocial && (
                <>
                  <p className="py-1 pt-3 text-center text-[16px] text-[#545D5E]">ou</p>
                  <button
                    type="button"
                    onClick={handleGoogleLogin}
                    disabled={googleLoading}
                    className="mt-2 inline-flex h-12 w-full items-center justify-center gap-2.5 rounded-full bg-white text-[16px] font-medium text-[#0B1314] shadow-[0_0_0_1px_rgba(0,0,0,0.12),0_3px_4px_-1.5px_rgba(0,0,0,0.04),0_2px_3px_-1px_rgba(0,0,0,0.04)] transition hover:bg-[#F7F7F7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-60"
                  >
                    <GoogleIcon />
                    {googleLoading ? "Conectando..." : cadastroDireto ? "Cadastrar com Google" : "Continuar com Google"}
                  </button>

                  {/* Navegador embutido de rede social: o Google não permite o login ali. */}
                  {avisoNavegador && (
                    <div className="mt-3 rounded-[12px] border border-[#FDE3C0] bg-[#FFF8EE] px-3.5 py-3 text-[13px] leading-[1.55] text-[#92400E]">
                      <p role="status">
                        O {navegadorInterno ?? "aplicativo"} abre a Velo numa janela própria, e o Google não
                        permite login por aqui. Toque nos três pontinhos e escolha
                        <strong> “Abrir no navegador”</strong>, ou continue com seu e-mail acima.
                      </p>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(urlComOrigem(window.location.href));
                            setLinkCopiado(true);
                            window.setTimeout(() => setLinkCopiado(false), 2500);
                          } catch {
                            setLinkCopiado(false);
                          }
                        }}
                        className="mt-2 inline-flex h-9 items-center rounded-full bg-[#92400E] px-4 text-[13px] font-semibold text-white"
                      >
                        {linkCopiado ? "Link copiado!" : "Copiar link da Velo"}
                      </button>
                      {linkAbrirNoChrome(urlComOrigem(window.location.href), navigator.userAgent) && (
                        <a
                          href={linkAbrirNoChrome(urlComOrigem(window.location.href), navigator.userAgent) ?? undefined}
                          className="ml-2 mt-2 inline-flex h-9 items-center rounded-full border border-[#92400E] px-4 text-[13px] font-semibold text-[#92400E]"
                        >
                          Abrir no Chrome
                        </a>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Linha de troca entre entrar e criar conta. */}
              <p className="pb-1 pt-4 text-center text-[14px] text-[#545D5E]">
                {step === "login" && (
                  <>
                    Não é você?{" "}
                    <button type="button" onClick={voltarParaInicio} className={linkCls}>Trocar e-mail</button>
                  </>
                )}
                {step === "signup" && (
                  <>
                    Já tem uma conta na Velo?{" "}
                    <button
                      type="button"
                      /* Veio de /cadastro: trocar só a etapa deixaria a pessoa numa
                         tela de login com o endereço /cadastro na barra. */
                      onClick={() => (entradaPeloCadastro ? navigate("/login") : voltarParaInicio())}
                      className={linkCls}
                    >
                      Entrar
                    </button>
                  </>
                )}
                {step === "initial" && "Entramos ou criamos sua conta pelo e-mail."}
              </p>
            </>
          )}
        </section>
      </div>

      {/* ── Rodapé ── */}
      <footer className="px-5 pb-6 text-center text-[12px] leading-[16px] text-white/70">
        <Link to="/docs" className="text-white transition hover:text-white/80">Precisa de ajuda?</Link>
        <p className="mx-auto mt-4 max-w-[640px]">
          Ao continuar, você aceita os{" "}
          <Link to="/termos-de-servico" className="text-white hover:underline">Termos</Link> e a{" "}
          <Link to="/politica-de-privacidade" className="text-white hover:underline">Política de Privacidade</Link> da Velo.
        </p>
      </footer>
    </main>
  );
};

export default LoginPage;
