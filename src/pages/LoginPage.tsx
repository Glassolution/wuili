import { type FormEvent, useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";
import { oauthReturnPath } from "@/lib/oauth-return-path";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";
import { markOnboardingPending } from "@/components/onboarding/OnboardingModal";
import { ROTA_DOS_PLANOS } from "@/lib/acessoPago";
import { ArrowRight, Check, Eye, EyeOff } from "lucide-react";
import PainelDoLogin from "@/components/auth/PainelDoLogin";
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

// Inter na tela e Poppins no título, como na landing do computador.
const FONTE = "[font-family:Inter,ui-sans-serif,system-ui,-apple-system,'Segoe_UI',sans-serif] [font-feature-settings:normal]";
const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";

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

const tituloDaTela = (step: "initial" | "login" | "signup", resetMode: boolean) =>
  resetMode ? "Recupere seu acesso" : step === "login" ? "Entrar na Velo" : "Crie sua conta";

/* ─── Page ────────────────────────────────────────────────────────────────── */
const LoginPage = () => {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();

  /*
    Quem chega por /cadastro (ou por ?modo=cadastro) veio do botão principal da
    landing, que é dirigido a quem ainda NÃO tem conta. A tela abre em "Crie sua conta"
    pedindo só o e-mail (31/12/2026, referência do dono); a senha vem depois do Continuar.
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
    // Criar conta (/cadastro e ?novo=1) começa pelo e-mail; /login abre com e-mail e senha juntos.
    entradaPeloCadastro || new URLSearchParams(location.search).get("novo") ? "initial" : "login",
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
  const emailRef    = useRef<HTMLInputElement>(null);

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
        // E-mail sem conta: abre o cadastro com o que a pessoa já digitou.
        if (tipoDeErro(error.message) === "senha_incorreta" && (await checkEmailExists(email)) === false) {
          setStep("signup");
          setAviso({ tipo: "info", texto: "Este e-mail ainda não tem conta na Velo. Confira a senha e crie a sua." });
          return;
        }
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
    setStep("login");
    setAviso({ tipo: "ok", texto: "Link de recuperação enviado. Confira seu e-mail." });
  };

  const handleEmailContinue = async () => {
    const clean = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) { setAviso({ tipo: "erro", texto: "Digite um e-mail válido." }); return; }
    setCheckingEmail(true);
    const exists = await checkEmailExists(clean);
    setCheckingEmail(false);
    if (exists === false && emailEhDescartavel(clean)) { setAviso({ tipo: "erro", texto: MENSAGEM_EMAIL_DESCARTAVEL }); return; }
    // Veio pela detecção de e-mail: o campo já está resolvido, então trava para não confundir.
    setEmailLocked(true);
    if (exists === null) {
      // Não deu para confirmar: seguimos para o cadastro. Se o e-mail já existir,
      // o próprio signUp devolve "User already registered" e leva para o login.
      setEmailLocked(false);
      setStep("signup");
      setAviso({ tipo: "info", texto: "Não consegui confirmar o cadastro agora. Se você já tem conta, toque em \"Entrar\"." });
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

  // Troca entre entrar e criar conta levando o e-mail e o resto do endereço (?next=, origem).
  const irPara = (etapa: "login" | "signup") => {
    const busca = new URLSearchParams(location.search);
    busca.delete("modo");
    busca.delete("novo");
    setAviso(null);
    setEmailLocked(false);
    setPassword("");
    setStep(etapa === "signup" ? "initial" : "login");
    navigate({ pathname: etapa === "signup" ? "/cadastro" : "/login", search: busca.toString() }, { state: { email } });
  };

  // Corrigir o e-mail já conferido: volta ao primeiro passo sem perder o que foi digitado.
  const trocarEmail = () => {
    setAviso(null);
    setEmailLocked(false);
    setPassword("");
    setStep(entradaPeloCadastro || step === "signup" ? "initial" : "login");
    window.setTimeout(() => emailRef.current?.focus(), 60);
  };

  // A landing (?novo=1) também começa pelo e-mail: a checagem decide entre entrar e criar conta.
  useEffect(() => {
    captureOrigin();
    trackSignup("signup_view");
    if (detectInAppBrowser()) trackSignup("signup_inapp_browser", detectInAppBrowser() ?? undefined);
  }, []);

  // Uma vez por visita à tela "Criar conta": em /cadastro já conta no e-mail, como quando os dois campos vinham juntos.
  const vendoCadastro = step === "signup" || (step === "initial" && entradaPeloCadastro);
  useEffect(() => {
    if (vendoCadastro) trackSignup("signup_form_view");
  }, [vendoCadastro]);

  /*
    Fecha o funil da landing: sem este evento dá para saber quantas pessoas
    clicaram no botão, mas não quantas realmente chegaram à tela de cadastro.
  */
  useEffect(() => {
    if (entradaPeloCadastro) medirLanding(EVENTOS_LANDING.chegouNoCadastro, { origem_tela: "cadastro" });
  }, [entradaPeloCadastro]);

  // Só quando o e-mail já veio resolvido: em /login a pessoa começa pelo e-mail.
  useEffect(() => {
    if (emailLocked) setTimeout(() => (step === "signup" ? nomeRef : passwordRef).current?.focus(), 320);
  }, [step, emailLocked]);

  if (!authLoading && user && !loading && !googleLoading) return <Navigate to={destinoPosLogin()} replace />;

  const titulo = tituloDaTela(step, resetMode);
  // E-mail já resolvido pela checagem: o Google só atrapalharia.
  const mostraSocial = !resetMode && !emailLocked;

  /*
    Visual no molde da referência do dono (31/12/2026): logo no meio do alto, título em
    Poppins, Google, "ou", campo com contorno e botão azul da landing. Abaixo de 1024px é
    uma coluna branca centralizada; no computador a foto (PainelDoLogin) segue ao lado.
  */
  // 16px no campo: abaixo disso o Safari do iPhone dá zoom na página ao focar.
  const inputCls =
    "h-11 w-full rounded-[8px] border border-[#7C90A8] bg-white px-3 text-[16px] text-[#001F44] caret-[#0071F5] shadow-[inset_0_1px_2px_rgba(0,31,68,0.05)] outline-none transition-[border-color,box-shadow] placeholder:text-[#526780] hover:border-[#526780] focus:border-[#0071F5] focus:shadow-[0_0_0_3px_rgba(0,113,245,0.18)] read-only:bg-[#F4F7FB] read-only:text-[#2E4561] [&:-webkit-autofill]:shadow-[inset_0_0_0_100px_#fff]";
  const rotuloCls = "text-[13.5px] font-semibold leading-[18px] text-[#001F44]";
  const primaryBtnCls =
    "velo-botao-azul pequeno mt-4 inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-[8px] text-[15px] font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0071F5] disabled:cursor-not-allowed disabled:opacity-60";
  const linkCls = "rounded-sm font-semibold text-[#0056CC] transition-colors hover:text-[#003F96] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0071F5]";
  const linkLegalCls = "whitespace-nowrap font-medium text-[#2E4561] underline underline-offset-2 hover:text-[#001F44]";
  const transicao = reduceMotion ? { initial: { opacity: 0 }, animate: { opacity: 1 }, exit: { opacity: 0 } } : slideDown;
  const caixaDeAviso = (
    <div className={`overflow-hidden transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${aviso ? "max-h-[240px] opacity-100" : "max-h-0 opacity-0"}`}>
      {avisoVisivel && (
        <div
          role="status"
          aria-live="polite"
          className={`mb-5 flex items-start gap-2.5 rounded-[8px] border px-3.5 py-3 text-[14px] font-medium leading-[1.5] ${AVISO_ESTILO[avisoVisivel.tipo]}`}
        >
          <AvisoIcone tipo={avisoVisivel.tipo} />
          <span>{avisoVisivel.texto}</span>
        </div>
      )}
    </div>
  );
  const campoSenha = (nova: boolean) => (
    <>
      <div className="mb-1.5 flex items-center justify-between">
        <label htmlFor="login-senha" className={rotuloCls}>{nova ? "Crie uma senha" : "Senha"}</label>
        {!nova && (
          <button type="button" onClick={() => { setAviso(null); setResetMode(true); }} className={`${linkCls} -my-2 py-2 text-[13.5px] leading-[18px]`}>
            Esqueceu a senha?
          </button>
        )}
      </div>
      <div className="relative">
        <input
          id="login-senha"
          ref={nova ? nomeRef : passwordRef}
          type={showPw ? "text" : "password"}
          value={password}
          onChange={aoDigitar(setPassword)}
          required
          placeholder="Sua senha"
          autoComplete={nova ? "new-password" : "current-password"}
          enterKeyHint="go"
          className={`${inputCls} pr-11`}
        />
        <button
          type="button"
          onClick={() => setShowPw((c) => !c)}
          className="absolute right-0 top-0 grid size-11 place-items-center rounded-[8px] text-[#526780] transition-colors hover:text-[#001F44] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB]"
          aria-label={showPw ? "Ocultar senha" : "Mostrar senha"}
        >
          {showPw ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </div>
    </>
  );
  const troca = (pergunta: string, acao: string, aoClicar: () => void) => (
    <p>
      {pergunta}{" "}
      <button type="button" onClick={aoClicar} className={`${linkCls} -my-2 py-2`}>{acao}</button>
    </p>
  );

  return (
    <main
      // Sem o pulinho e o relevo global dos botões (index.css).
      data-velo-flat-buttons
      className={`flex min-h-[100dvh] flex-col bg-white text-[#001F44] selection:bg-[#CFE0FF] lg:grid lg:grid-cols-2 ${FONTE}`}
    >
      <div className="flex flex-1 flex-col lg:min-h-[100dvh]">
        <header className="flex h-16 shrink-0 items-center justify-center lg:h-20">
          <Link to="/" className="inline-flex items-center gap-2 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0071F5]" aria-label="Voltar para a página inicial da Velo">
            <img src="/logo.png" alt="" className="h-8 w-8 object-contain" />
            <span className="text-[24px] font-semibold leading-none tracking-[-0.04em]">Velo</span>
          </Link>
        </header>

        {/* O pé do bloco tem a altura do cabeçalho: assim o centro é o da tela, e não o do espaço que sobra. */}
        <section aria-labelledby="login-titulo" className="mx-auto flex w-full max-w-[398px] flex-1 flex-col justify-center px-5 pb-16 pt-4 lg:pb-20">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={titulo}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease }}
              className="text-center"
            >
              <h1 id="login-titulo" className={`${POPPINS} text-balance text-[22px] font-semibold leading-[28px] tracking-[-0.02em]`}>
                {titulo}
              </h1>
              {resetMode && <p className="mt-2 text-[15px] leading-[22px] text-[#526780]">Enviamos um link para você criar uma nova senha.</p>}
            </motion.div>
          </AnimatePresence>

          <div className="mt-6">
            {caixaDeAviso}

            {/* Google: botão inteiro e no alto. Como link pequeno embaixo, os cliques caíram de ~54% para ~15%. */}
            {mostraSocial && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={googleLoading}
                  className="inline-flex h-11 w-full items-center justify-center gap-2.5 rounded-[8px] border !border-[#B4C2D4] bg-white text-[15px] font-medium text-[#001F44] shadow-[inset_0_-1.5px_0_rgba(0,31,68,0.06),0_1px_2px_rgba(0,31,68,0.08)] transition-colors hover:!border-[#7C90A8] hover:bg-[#F7FAFE] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0071F5] disabled:opacity-60"
                >
                  <GoogleIcon />
                  {googleLoading ? "Conectando..." : "Continuar com Google"}
                </button>
                {/* Navegador embutido de rede social: o Google não permite o login ali. */}
                {avisoNavegador && (
                  <div className="mt-3 rounded-[8px] border border-[#FDE3C0] bg-[#FFF8EE] px-3.5 py-3 text-[13px] leading-[1.55] text-[#92400E]">
                    <p role="status">
                      O {navegadorInterno ?? "aplicativo"} abre a Velo numa janela própria, e o Google não
                      permite login por aqui. Toque nos três pontinhos e escolha
                      <strong> “Abrir no navegador”</strong>, ou continue com seu e-mail abaixo.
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
                      className="mt-2 inline-flex h-9 items-center rounded-[8px] bg-[#92400E] px-4 text-[13px] font-semibold text-white"
                    >
                      {linkCopiado ? "Link copiado!" : "Copiar link da Velo"}
                    </button>
                    {linkAbrirNoChrome(urlComOrigem(window.location.href), navigator.userAgent) && (
                      <a
                        href={linkAbrirNoChrome(urlComOrigem(window.location.href), navigator.userAgent) ?? undefined}
                        className="ml-2 mt-2 inline-flex h-9 items-center rounded-[8px] border border-[#92400E] px-4 text-[13px] font-semibold text-[#92400E]"
                      >
                        Abrir no Chrome
                      </a>
                    )}
                  </div>
                )}
                <div className="my-5 flex items-center gap-2.5 text-[13.5px] text-[#526780]">
                  <span aria-hidden="true" className="h-px flex-1 bg-[#D3DCE8]" />
                  ou
                  <span aria-hidden="true" className="h-px flex-1 bg-[#D3DCE8]" />
                </div>
              </>
            )}

            <form
              onSubmit={(e) => {
                if (resetMode) return void handleReset(e);
                if (step === "login") return void handleSignIn(e);
                if (step === "signup") return void handleSignUp(e);
                e.preventDefault();
                void handleEmailContinue();
              }}
            >
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="login-email" className={rotuloCls}>E-mail</label>
                  {emailLocked && !resetMode && (
                    <button type="button" onClick={trocarEmail} className={`${linkCls} -my-2 py-2 text-[13.5px] leading-[18px]`}>Trocar e-mail</button>
                  )}
                </div>
                <input
                  id="login-email"
                  ref={emailRef}
                  type="email"
                  value={email}
                  onChange={(e) => {
                    if (!email) trackSignup("signup_start");
                    setEmailSugerido(null);
                    aoDigitar(setEmail)(e);
                  }}
                  onBlur={() => setEmailSugerido(sugerirEmail(email))}
                  required
                  placeholder="nome@exemplo.com"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="next"
                  readOnly={emailLocked && !resetMode}
                  className={inputCls}
                />
              </div>

              {/* Erro comum de digitação: oferecemos a correção. */}
              {emailSugerido && !emailLocked && (
                <p className="mt-2 text-[14px] leading-[1.5] text-[#475467]">
                  Você quis dizer{" "}
                  <button type="button" onClick={() => { setEmail(emailSugerido); setEmailSugerido(null); }} className={linkCls}>
                    {emailSugerido}
                  </button>
                  ?
                </p>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {!resetMode && step !== "initial" && (
                  // -mx/px: o overflow da animação não corta o contorno de foco do campo.
                  <motion.div key={step} {...transicao} className="-mx-1 overflow-hidden px-1 pb-1">
                    <div className="pt-4">{campoSenha(step === "signup")}</div>
                    {step === "signup" && (
                      <p className={`flex items-center gap-1.5 pt-2 text-[13.5px] leading-5 ${password.length >= 8 ? "text-[#067647]" : "text-[#526780]"}`}>
                        <Check size={15} strokeWidth={2.25} aria-hidden="true" className={password.length >= 8 ? "" : "opacity-40"} />
                        8 caracteres ou mais
                      </p>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="submit"
                disabled={loading || checkingEmail}
                className={primaryBtnCls}
              >
                {resetMode
                  ? loading ? "Enviando..." : "Enviar link de recuperação"
                  : step === "login"
                    ? loading ? "Entrando..." : "Entrar"
                    : step === "signup"
                      ? loading ? "Criando conta..." : "Criar minha conta"
                      : checkingEmail ? "Verificando..." : "Continuar"}
                {!resetMode && step === "initial" && !checkingEmail && <ArrowRight size={16} strokeWidth={2.5} aria-hidden="true" />}
              </button>

              {/* Aceite junto do botão (vale também para o Google); data e hora ficam gravadas no perfil ao criar a conta. */}
              {!resetMode && (
                <p className="mt-4 text-balance text-center text-[12px] leading-[18px] text-[#526780]">
                  Ao continuar, você concorda com os{" "}
                  <Link to="/termos-de-servico" target="_blank" className={linkLegalCls}>termos de uso</Link> e a{" "}
                  <Link to="/politica-de-privacidade" target="_blank" className={linkLegalCls}>política de privacidade</Link> da Velo.
                </p>
              )}
            </form>

            <div className="mt-6 space-y-2 border-t border-[#E6ECF3] pt-5 text-center text-[13.5px] leading-5 text-[#2E4561]">
              {resetMode
                ? troca("Lembrou a senha?", "Voltar", () => { setAviso(null); setResetMode(false); })
                : step === "login"
                  ? troca("Novo na Velo?", "Criar conta", () => irPara("signup"))
                  : troca("Já tem uma conta?", "Entrar", () => irPara("login"))}
              {(resetMode || step === "login") && (
                <p>Precisa de ajuda? <Link to="/docs" className={linkCls}>Abrir a central</Link></p>
              )}
            </div>
          </div>
        </section>
      </div>

      <PainelDoLogin />
    </main>
  );
};

export default LoginPage;
