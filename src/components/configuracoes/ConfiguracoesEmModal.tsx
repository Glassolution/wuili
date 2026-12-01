/* Configurações em modal com moldura (30/11/2026, pedido do dono).
 *
 * Mesmo padrão da antiga aba de planos (`/dashboard/planos` só abria o
 * `PlansUpgradeModal` por cima do painel): aqui `/dashboard/configuracoes`
 * continua sendo um endereço de verdade (links com `?tab=` seguem valendo),
 * mas as rotas do app são desenhadas com a ÚLTIMA página do painel por trás
 * ("background location" do React Router). A página de trás nem desmonta, e o
 * modal fica por cima com fundo escurecido. Fechar volta para ela.
 *
 * - `RotasComConfiguracoesEmModal` (App.tsx) troca o `<Routes>` e guarda a
 *   página de trás.
 * - `ConfiguracoesEmModal` (montado no `DashboardShell`, dentro do
 *   ProfileProvider/AtlasChatProvider) desenha a moldura. Como as rotas por
 *   trás enxergam a página de trás, o modal recoloca o endereço real no
 *   contexto de localização: assim `useSearchParams` das abas (Suporte,
 *   Mercado Pago, Shopify) lê e escreve no endereço das Configurações.
 */
import {
  Suspense,
  createContext,
  lazy,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Link,
  Routes,
  UNSAFE_LocationContext as LocationContext,
  createPath,
  useLocation,
  useNavigate,
  useNavigationType,
  type Location,
  type NavigationType,
} from "react-router-dom";
import {
  Analytics01Icon,
  Cancel01Icon,
  CreditCardIcon,
  CustomerSupportIcon,
  LockKeyIcon,
  Notification03Icon,
  Plug01Icon,
  Store01Icon,
  UserIcon,
} from "hugeicons-react";
import {
  ABAS_DAS_CONFIGURACOES,
  GRUPOS_DAS_CONFIGURACOES,
  ROTA_DAS_CONFIGURACOES,
  abaAtualDasConfiguracoes,
  ehRotaDoModalDasConfiguracoes,
  type AbaDasConfiguracoes,
} from "@/lib/abasDasConfiguracoes";
import { FONTE_DAS_CONFIGURACOES, estiloDaSerifa } from "@/components/configuracoes/CamposDasConfiguracoes";
import { EsqueletoDasConfiguracoes } from "@/components/configuracoes/EsqueletoDasConfiguracoes";
import { TEMPO_DO_ESQUELETO_MS } from "@/components/Esqueleto";

const ConteudoDasConfiguracoes = lazy(() => import("@/pages/dashboard/SettingsPage"));

/* ── Rotas com a página de trás ─────────────────────────────────────────── */

type Contexto = { local: Location; tipo: NavigationType; fundo: string } | null;
const ContextoDasConfiguracoes = createContext<Contexto>(null);

/* Só páginas do painel ficam por trás (o modal é montado pelo DashboardShell). */
const podeFicarPorTras = (pathname: string) =>
  /^\/(dashboard|colecoes)(\/|$)/i.test(pathname) && !/^\/dashboard\/configuracoes(\/|$)/i.test(pathname);

const FUNDO_PADRAO: Location = { pathname: "/dashboard", search: "", hash: "", state: null, key: "fundo-das-configuracoes" };

export const RotasComConfiguracoesEmModal = ({ children }: { children: ReactNode }) => {
  const location = useLocation();
  const tipo = useNavigationType();
  const ultimaPagina = useRef<Location | null>(null);
  const aberto = ehRotaDoModalDasConfiguracoes(location.pathname);

  // Guarda a última página do painel; com o modal aberto, ela continua desenhada.
  if (!aberto && podeFicarPorTras(location.pathname)) ultimaPagina.current = location;
  const fundo = aberto ? ultimaPagina.current ?? FUNDO_PADRAO : location;

  return (
    <ContextoDasConfiguracoes.Provider value={aberto ? { local: location, tipo, fundo: createPath(fundo) } : null}>
      <Routes location={fundo}>{children}</Routes>
    </ContextoDasConfiguracoes.Provider>
  );
};

/* ── Moldura ─────────────────────────────────────────────────────────────── */

const ICONES: Record<AbaDasConfiguracoes, typeof UserIcon> = {
  Perfil: UserIcon,
  Notificações: Notification03Icon,
  Plano: CreditCardIcon,
  Uso: Analytics01Icon,
  Suporte: CustomerSupportIcon,
  "Minhas Lojas": Store01Icon,
  Integrações: Plug01Icon,
  Segurança: LockKeyIcon,
};

const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40";

const destino = (aba: AbaDasConfiguracoes) => ({
  pathname: ROTA_DAS_CONFIGURACOES,
  search: `?${new URLSearchParams({ tab: aba }).toString()}`,
});

/* Outra janela por cima (modal de planos, limite, alerta)? O Esc é dela. */
const temOutraJanelaPorCima = (painel: HTMLElement | null) =>
  Array.from(
    document.querySelectorAll<HTMLElement>('[role="dialog"], [role="alertdialog"], [class*="z-[70]"], [class*="z-[80]"]'),
  ).some((elemento) => !painel?.contains(elemento) && elemento !== painel);

const ItemDaNavegacao = ({ aba, ativa }: { aba: AbaDasConfiguracoes; ativa: boolean }) => {
  const Icone = ICONES[aba];
  return (
    <Link
      to={destino(aba)}
      replace
      aria-current={ativa ? "page" : undefined}
      className={`${foco} flex h-[44px] items-center gap-3 rounded-[11px] border px-3.5 text-[14px] font-medium transition-colors ${
        ativa
          ? "border-[#E4E4E1] bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#18181B] dark:text-white"
          : "border-transparent text-[#4A4A47] hover:bg-black/[0.035] hover:text-[#141414] dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white"
      }`}
    >
      <Icone size={19} strokeWidth={1.5} aria-hidden="true" className="shrink-0" />
      {aba}
    </Link>
  );
};

const ChipDaNavegacao = ({ aba, ativa }: { aba: AbaDasConfiguracoes; ativa: boolean }) => {
  const Icone = ICONES[aba];
  return (
    <Link
      to={destino(aba)}
      replace
      aria-current={ativa ? "page" : undefined}
      className={`${foco} inline-flex h-9 shrink-0 items-center gap-2 rounded-full border px-3.5 text-[13.5px] font-medium transition-colors ${
        ativa
          ? "border-[#E4E4E1] bg-white text-[#141414] shadow-[0_1px_2px_rgba(0,0,0,0.03)] dark:border-white/10 dark:bg-[#18181B] dark:text-white"
          : "border-transparent text-[#5E5E5B] dark:text-zinc-400"
      }`}
    >
      <Icone size={16} strokeWidth={1.5} aria-hidden="true" />
      {aba}
    </Link>
  );
};

const Moldura = ({ local, fundo }: { local: Location; fundo: string }) => {
  const navigate = useNavigate();
  const reduzir = useReducedMotion();
  const painelRef = useRef<HTMLDivElement>(null);
  const conteudoRef = useRef<HTMLDivElement>(null);
  const chipsRef = useRef<HTMLDivElement>(null);
  const aba = abaAtualDasConfiguracoes(new URLSearchParams(local.search).get("tab"));
  const subtitulo = ABAS_DAS_CONFIGURACOES.find((item) => item.id === aba)?.subtitulo ?? "";
  const fechar = () => navigate(fundo, { replace: true });
  const fecharRef = useRef(fechar);
  fecharRef.current = fechar;
  // Skeleton na abertura (01/12/2026): o conteúdo já monta (e busca os dados) por
  // baixo, invisível; depois de um instante o skeleton some e o conteúdo entra suave.
  const [esqueleto, setEsqueleto] = useState(true);
  useEffect(() => {
    const tempo = window.setTimeout(() => setEsqueleto(false), TEMPO_DO_ESQUELETO_MS);
    return () => window.clearTimeout(tempo);
  }, []);

  // Foco entra no painel ao abrir e volta para onde estava ao fechar. O menu da
  // conta (Radix) devolve o foco ao botão dele logo depois de fechar, então o
  // foco é recolocado no quadro seguinte e preso no painel enquanto ele está
  // aberto: tecla em elemento escondido atrás reabriria o menu por cima.
  useEffect(() => {
    let anterior = document.activeElement as HTMLElement | null;
    const focarPainel = () => painelRef.current?.focus({ preventScroll: true });
    focarPainel();
    const quadro = window.requestAnimationFrame(() => {
      if (!painelRef.current?.contains(document.activeElement)) {
        anterior = document.activeElement as HTMLElement | null;
        focarPainel();
      }
    });
    const aoFocar = (evento: FocusEvent) => {
      const alvo = evento.target as HTMLElement | null;
      if (!alvo || painelRef.current?.contains(alvo)) return;
      // Outras janelas por cima (planos, limite, menus e toasts) ficam com o foco.
      if (alvo.closest('[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper], [data-sonner-toaster], [class*="z-[70]"], [class*="z-[80]"]')) return;
      focarPainel();
    };
    document.addEventListener("focusin", aoFocar);
    return () => {
      window.cancelAnimationFrame(quadro);
      document.removeEventListener("focusin", aoFocar);
      anterior?.focus?.({ preventScroll: true });
    };
  }, []);

  useEffect(() => {
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key !== "Escape" || evento.defaultPrevented) return;
      if (temOutraJanelaPorCima(painelRef.current)) return;
      fecharRef.current();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, []);

  // Troca de seção: volta ao topo (ou à âncora do endereço) e mostra o chip ativo.
  useEffect(() => {
    const ancora = local.hash && document.getElementById(local.hash.slice(1));
    if (ancora) ancora.scrollIntoView();
    else conteudoRef.current?.scrollTo({ top: 0 });
    chipsRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [aba, local.hash]);

  return (
    <motion.div
      className="fixed inset-0 z-[65] flex items-stretch justify-center md:items-center md:p-6"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <button
        type="button"
        aria-label="Fechar configurações"
        tabIndex={-1}
        onClick={fechar}
        className="absolute inset-0 hidden cursor-default bg-black/55 backdrop-blur-[3px] md:block"
      />
      <motion.div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="configuracoes-titulo"
        tabIndex={-1}
        data-velo-configuracoes=""
        // Botões chapados (sem o relevo global "Pilot"); fonte Inter como a sidebar.
        data-velo-flat-buttons=""
        style={{ fontFamily: FONTE_DAS_CONFIGURACOES }}
        className="relative flex h-full w-full flex-col overflow-hidden bg-[#F6F6F4] text-[#141414] outline-none dark:bg-[#111113] dark:text-white md:h-[min(880px,calc(100svh-48px))] md:max-w-[1280px] md:flex-row md:rounded-[18px] md:shadow-[0_40px_120px_rgba(0,0,0,0.28)]"
        initial={reduzir ? false : { opacity: 0, y: 12, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={reduzir ? { opacity: 0 } : { opacity: 0, y: 8, scale: 0.99 }}
        transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
      >
        {/* Celular: barra do topo + seções em chips roláveis. */}
        <div className="shrink-0 border-b border-[#E8E8E5] pt-[env(safe-area-inset-top)] dark:border-white/10 md:hidden">
          <div className="flex h-14 items-center justify-between px-4">
            <span className="flex items-center gap-2">
              <img src="/logo.png" alt="" width={18} height={18} className="size-[18px] object-contain" />
              <span className="text-[16px] font-semibold tracking-tight">Configurações</span>
            </span>
            <button
              type="button"
              onClick={fechar}
              aria-label="Fechar configurações"
              className={`${foco} grid size-9 place-items-center rounded-full text-[#4A4A47] transition-colors hover:bg-black/5 dark:text-zinc-300`}
            >
              <Cancel01Icon size={20} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
          <nav aria-label="Seções das configurações">
            <div ref={chipsRef} className="flex gap-1.5 overflow-x-auto px-3 pb-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              {GRUPOS_DAS_CONFIGURACOES.flatMap((grupo) => grupo.abas).map((item) => (
                <ChipDaNavegacao key={item} aba={item} ativa={item === aba} />
              ))}
            </div>
          </nav>
        </div>

        {/* Computador: coluna da esquerda com as seções. */}
        <aside className="hidden w-[272px] shrink-0 flex-col overflow-y-auto px-5 pb-6 pt-7 md:flex">
          <div className="flex items-center gap-2 px-3.5">
            <img src="/logo.png" alt="" width={18} height={18} className="size-[18px] object-contain" />
            <span className="text-[15px] font-semibold tracking-tight">Configurações</span>
          </div>
          <nav aria-label="Seções das configurações" className="mt-7 space-y-6">
            {GRUPOS_DAS_CONFIGURACOES.map((grupo) => (
              <div key={grupo.titulo}>
                <p className="px-3.5 pb-2 text-[12px] font-medium text-[#9A9A96] dark:text-zinc-500">{grupo.titulo}</p>
                <div className="space-y-1">
                  {grupo.abas.map((item) => (
                    <ItemDaNavegacao key={item} aba={item} ativa={item === aba} />
                  ))}
                </div>
              </div>
            ))}
          </nav>
        </aside>

        <div ref={conteudoRef} className="relative min-h-0 min-w-0 flex-1 overflow-y-auto">
          <button
            type="button"
            onClick={fechar}
            aria-label="Fechar configurações"
            title="Fechar (Esc)"
            className={`${foco} absolute right-5 top-5 z-10 hidden size-9 place-items-center rounded-full text-[#6F6F6B] transition-colors hover:bg-black/5 hover:text-[#141414] dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-white md:grid`}
          >
            <Cancel01Icon size={19} strokeWidth={1.6} aria-hidden="true" />
          </button>
          <main className={`mx-auto w-full px-4 pb-[calc(40px+env(safe-area-inset-bottom))] pt-7 sm:px-8 md:px-12 md:pb-12 md:pt-14 ${aba === "Plano" ? "max-w-[1000px]" : "max-w-[760px]"}`}>
            <h1
              id="configuracoes-titulo"
              className="text-[34px] font-normal leading-[1.05] tracking-[-0.015em] text-[#141414] dark:text-white md:text-[40px]"
              style={estiloDaSerifa}
            >
              {aba}
            </h1>
            <p className="mt-2 text-[14px] leading-5 text-[#7A7A76] dark:text-zinc-400">{subtitulo}</p>
            <div className={`relative mt-8 ${esqueleto ? "min-h-[440px]" : ""}`}>
              <motion.div
                initial={false}
                animate={{ opacity: esqueleto ? 0 : 1, y: esqueleto && !reduzir ? 6 : 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                aria-hidden={esqueleto || undefined}
                className={esqueleto ? "pointer-events-none" : undefined}
              >
                <Suspense fallback={esqueleto ? null : <EsqueletoDasConfiguracoes />}>
                  <ConteudoDasConfiguracoes aba={aba} />
                </Suspense>
              </motion.div>
              <AnimatePresence>
                {esqueleto && (
                  <motion.div
                    key="esqueleto"
                    className="absolute inset-x-0 top-0 z-10"
                    initial={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.28, ease: "easeOut" }}
                  >
                    <EsqueletoDasConfiguracoes />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </main>
        </div>
      </motion.div>
    </motion.div>
  );
};

/* Montado no DashboardShell: aparece quando o endereço é o das Configurações. */
export const ConfiguracoesEmModal = () => {
  const contexto = useContext(ContextoDasConfiguracoes);
  if (typeof document === "undefined") return null;

  return createPortal(
    <AnimatePresence>
      {contexto && (
        <LocationContext.Provider key="configuracoes" value={{ location: contexto.local, navigationType: contexto.tipo }}>
          <Moldura local={contexto.local} fundo={contexto.fundo} />
        </LocationContext.Provider>
      )}
    </AnimatePresence>,
    document.body,
  );
};
