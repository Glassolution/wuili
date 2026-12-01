import { useMemo, useState, type CSSProperties } from "react";
import { ArrowLeft, ExternalLink, Loader2, Search } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { isAdminEmail } from "@/lib/adminAccess";
import PlatformLogo from "@/components/dashboard/PlatformLogo";
import UpgradeLimitModal from "@/components/UpgradeLimitModal";
import MercadoPagoIntegrationCard from "@/components/dashboard/MercadoPagoIntegrationCard";
import ShopifyIntegrationCard from "@/components/dashboard/ShopifyIntegrationCard";
import { MlConnectedAccount, useMlAccountInfo } from "@/components/dashboard/MlConnectedAccount";
import { useIntegracoesMarketplace, type IntegracaoMarketplace } from "@/hooks/useIntegracoesMarketplace";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/*
  Integrações (`/dashboard/conexoes`, 29/11/2026): a mesma configuração da aba
  Integrações das Configurações, numa página própria dentro da moldura, no
  modelo "Integrations and connected apps" que o dono mandou: título, abas de
  filtro + busca, grade de cards com nome, site, texto, logo no canto com um
  degradê leve da cor da marca e, embaixo, "Ver integração" + interruptor.
  Só o Mercado Livre conecta de verdade; os outros aparecem como "em breve".
*/

type Detalhes = { dominio: string; site: string; texto: string; cor: string };

const DETALHES: Record<string, Detalhes> = {
  mercadolivre: {
    dominio: "mercadolivre.com.br",
    site: "https://www.mercadolivre.com.br",
    texto: "Publique os produtos do catálogo e acompanhe os pedidos direto pelo painel da Velo.",
    cor: "#FFE600",
  },
  shopee: {
    dominio: "shopee.com.br",
    site: "https://shopee.com.br",
    texto: "Publicar seus produtos na Shopee pela Velo. Disponível em breve.",
    cor: "#EE4D2D",
  },
  amazon: {
    dominio: "amazon.com.br",
    site: "https://www.amazon.com.br",
    texto: "Vender na Amazon com os produtos do catálogo da Velo. Disponível em breve.",
    cor: "#FF9900",
  },
  shopify: {
    dominio: "shopify.com",
    site: "https://www.shopify.com",
    texto: "Levar seus produtos para uma loja Shopify. Disponível em breve.",
    cor: "#95BF47",
  },
};

type Filtro = "todas" | "conectadas" | "disponiveis" | "em-breve" | "admin";

const FILTROS: { id: Filtro; rotulo: string; soAdmin?: boolean }[] = [
  { id: "todas", rotulo: "Todas as integrações" },
  { id: "conectadas", rotulo: "Conectadas" },
  { id: "disponiveis", rotulo: "Disponíveis" },
  { id: "em-breve", rotulo: "Em breve" },
  { id: "admin", rotulo: "Pagamentos e loja", soAdmin: true },
];

const passaNoFiltro = (item: IntegracaoMarketplace, filtro: Filtro) => {
  if (filtro === "conectadas") return item.connected;
  if (filtro === "disponiveis") return !item.comingSoon;
  if (filtro === "em-breve") return Boolean(item.comingSoon);
  return true;
};

/** Interruptor azul do card (o toggle da referência). */
const Interruptor = ({
  ligado,
  desativado,
  rotulo,
  onAlternar,
}: {
  ligado: boolean;
  desativado?: boolean;
  rotulo: string;
  onAlternar: () => void;
}) => (
  <button
    type="button"
    role="switch"
    aria-checked={ligado}
    aria-label={rotulo}
    title={desativado ? "Disponível em breve" : rotulo}
    disabled={desativado}
    onClick={onAlternar}
    className={`relative h-[18px] w-[32px] shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 focus-visible:ring-offset-2 disabled:cursor-not-allowed ${
      ligado ? "bg-[#2563EB]" : "bg-[#E4E4E7]"
    } ${desativado ? "opacity-60" : ""}`}
  >
    <span
      aria-hidden
      className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-[0_1px_2px_rgba(0,0,0,0.2)] transition-[left] duration-200 ${
        ligado ? "left-[16px]" : "left-[2px]"
      }`}
    />
  </button>
);

const ConexoesPage = () => {
  const navigate = useNavigate();
  const { user, role } = useAuth();
  const ehAdmin = role === "admin" || isAdminEmail(user?.email);
  const {
    integrations,
    handleConnect,
    handleDisconnect,
    upgradeModalOpen,
    setUpgradeModalOpen,
    marketplaceUpgradeTargetPlan,
    marketplaceUpgradeBenefits,
  } = useIntegracoesMarketplace();
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [aberta, setAberta] = useState<string | null>(null);
  const [confirmarDesconexao, setConfirmarDesconexao] = useState(false);

  const mlConectado = integrations.some((i) => i.platform === "mercadolivre" && i.connected);
  const contaMl = useMlAccountInfo(!!user && mlConectado);

  const visiveis = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return integrations.filter(
      (item) =>
        passaNoFiltro(item, filtro) &&
        (!termo || item.label.toLowerCase().includes(termo) || DETALHES[item.platform]?.dominio.includes(termo)),
    );
  }, [integrations, filtro, busca]);

  const integracaoAberta = integrations.find((i) => i.platform === aberta) ?? null;

  const alternar = (item: IntegracaoMarketplace) => {
    if (item.comingSoon || item.loading) return;
    if (item.connected) setConfirmarDesconexao(true);
    else void handleConnect(item.platform);
  };

  return (
    <div className="velo-fonte-inter mx-auto w-full max-w-[1080px] pb-8">
      {/* Seta de voltar igual à das outras páginas do painel (Catálogo etc.). */}
      <header className="flex items-start gap-3">
        <button
          type="button"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/dashboard"))}
          className="-mt-[3px] flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#101114] transition hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/35"
          aria-label="Voltar"
        >
          <ArrowLeft size={20} strokeWidth={2.1} aria-hidden="true" />
        </button>
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-[22px] font-semibold leading-[1.2] tracking-[-0.02em] text-[#111113]">
            Integrações e apps conectados
          </h1>
          <p className="text-[13.5px] text-[#6B6B70]">
            Conecte os canais onde você vende e acompanhe tudo pelo painel da Velo.
          </p>
        </div>
      </header>

      <div className="mt-5 flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <div
          role="tablist"
          aria-label="Filtrar integrações"
          className="flex min-w-0 flex-1 gap-1 overflow-x-auto rounded-[10px] border border-[#EAEAEA] bg-white p-[3px] shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
        >
          {FILTROS.filter((f) => !f.soAdmin || ehAdmin).map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filtro === f.id}
              onClick={() => setFiltro(f.id)}
              className={`h-[30px] shrink-0 whitespace-nowrap rounded-[7px] px-3 text-[12.5px] transition-colors ${
                filtro === f.id
                  ? "bg-[#F4F4F5] font-semibold text-[#111113]"
                  : "font-medium text-[#6B6B70] hover:bg-[#FAFAFA] hover:text-[#111113]"
              }`}
            >
              {f.rotulo}
            </button>
          ))}
        </div>
        <label className="relative flex h-[38px] w-full items-center rounded-[10px] border border-[#EAEAEA] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)] focus-within:border-[#D4D4D8] lg:w-[240px]">
          <Search className="pointer-events-none absolute left-3 h-[15px] w-[15px] text-[#9A9AA0]" strokeWidth={1.8} aria-hidden />
          <input
            type="search"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar"
            aria-label="Buscar integração"
            className="h-full w-full rounded-[10px] bg-transparent pl-9 pr-3 text-[13px] text-[#111113] outline-none placeholder:text-[#9A9AA0]"
          />
        </label>
      </div>

      {filtro === "admin" ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <section>
            <h2 className="mb-2 text-[13px] font-semibold text-[#111113]">Pagamentos</h2>
            <MercadoPagoIntegrationCard />
          </section>
          <section>
            <h2 className="mb-2 text-[13px] font-semibold text-[#111113]">Loja</h2>
            <ShopifyIntegrationCard />
          </section>
        </div>
      ) : visiveis.length === 0 ? (
        <p className="mt-10 text-center text-[14px] text-[#8A8A8F]">
          {busca.trim() ? `Nenhuma integração encontrada para "${busca.trim()}".` : "Nenhuma integração aqui ainda."}
        </p>
      ) : (
        <ul className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visiveis.map((item) => {
            const d = DETALHES[item.platform];
            return (
              <li
                key={item.platform}
                className="relative flex flex-col overflow-hidden rounded-[12px] border border-[#EAEAEA] bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]"
                style={{ "--cor-da-marca": d?.cor ?? "#2563EB" } as CSSProperties}
              >
                {/* Degradê leve da cor da marca atrás do topo do card. */}
                <span
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 top-0 h-[120px] opacity-[0.16]"
                  style={{
                    background:
                      "radial-gradient(120% 90% at 100% 0%, var(--cor-da-marca) 0%, transparent 60%), radial-gradient(80% 70% at 30% 0%, #DBEAFE 0%, transparent 70%)",
                  }}
                />
                <span className="absolute right-0 top-0 grid h-[52px] w-[52px] place-items-center overflow-hidden rounded-[12px] border border-black/[0.06] bg-white shadow-[0_2px_6px_rgba(16,24,40,0.08)]">
                  <PlatformLogo platform={item.label} size={34} />
                </span>

                <div className="relative flex-1 px-4 pb-4 pt-4">
                  <h2 className="pr-16 text-[15px] font-semibold tracking-[-0.01em] text-[#111113]">{item.label}</h2>
                  {d && (
                    <a
                      href={d.site}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-0.5 inline-flex items-center gap-1 text-[12px] text-[#77777C] hover:text-[#111113]"
                    >
                      {d.dominio}
                      <ExternalLink className="h-[11px] w-[11px]" strokeWidth={1.8} aria-hidden />
                      <span className="sr-only">(abre em nova aba)</span>
                    </a>
                  )}
                  <p className="mt-3 text-[13px] leading-[1.5] text-[#55555A]">{d?.texto}</p>
                </div>

                <div className="relative flex items-center justify-between gap-3 border-t border-[#F0F0F0] px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setAberta(item.platform)}
                    className="h-8 rounded-[8px] border border-[#E4E4E7] bg-white px-3 text-[12.5px] font-medium text-[#111113] shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors hover:bg-[#FAFAFA]"
                  >
                    Ver integração
                  </button>
                  {item.loading ? (
                    <Loader2 className="h-4 w-4 animate-spin text-[#A3A3A3]" aria-label="Carregando" />
                  ) : (
                    <Interruptor
                      ligado={item.connected}
                      desativado={item.comingSoon}
                      rotulo={item.connected ? `Desconectar ${item.label}` : `Conectar ${item.label}`}
                      onAlternar={() => alternar(item)}
                    />
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {filtro !== "admin" && (
        <p className="mt-4 text-[12px] text-[#9A9AA0]">
          Mercado Livre é a única integração disponível agora. Shopee, Amazon e Shopify chegam em breve.
        </p>
      )}

      <Dialog open={integracaoAberta !== null} onOpenChange={(open) => !open && setAberta(null)}>
        <DialogContent className="velo-fonte-inter max-w-[440px] rounded-[16px] p-6">
          {integracaoAberta && (
            <>
              <div className="flex items-center gap-3">
                <span className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-[12px] border border-black/[0.06] bg-white">
                  <PlatformLogo platform={integracaoAberta.label} size={36} />
                </span>
                <div className="min-w-0">
                  <DialogTitle className="text-[17px] font-semibold text-[#111113]">{integracaoAberta.label}</DialogTitle>
                  <p className="mt-0.5 text-[13px] text-[#77777C]">
                    {integracaoAberta.comingSoon ? "Em breve" : integracaoAberta.connected ? "Conectado" : "Não conectado"}
                  </p>
                </div>
              </div>
              <DialogDescription className="mt-4 text-[14px] leading-[1.55] text-[#55555A]">
                {DETALHES[integracaoAberta.platform]?.texto}
              </DialogDescription>
              {integracaoAberta.platform === "mercadolivre" && integracaoAberta.connected && (
                <div className="mt-4 rounded-[12px] border border-[#EFEFEF] bg-[#FAFAFA] p-3">
                  <MlConnectedAccount info={contaMl.data} loading={contaMl.isLoading} failed={contaMl.isError} />
                </div>
              )}
              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAberta(null)}
                  className="h-9 rounded-[9px] border border-[#E4E4E7] bg-white px-3.5 text-[13.5px] font-medium text-[#111113] hover:bg-[#FAFAFA]"
                >
                  Fechar
                </button>
                {!integracaoAberta.comingSoon &&
                  (integracaoAberta.connected ? (
                    <button
                      type="button"
                      onClick={() => setConfirmarDesconexao(true)}
                      className="h-9 rounded-[9px] border border-[#FECACA] bg-white px-3.5 text-[13.5px] font-medium text-[#DC2626] hover:bg-[#FEF2F2]"
                    >
                      Desconectar
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleConnect(integracaoAberta.platform)}
                      className="h-9 rounded-[9px] bg-[#2563EB] px-3.5 text-[13.5px] font-medium text-white hover:bg-[#1D4ED8]"
                    >
                      Conectar
                    </button>
                  ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmarDesconexao} onOpenChange={setConfirmarDesconexao}>
        <AlertDialogContent className="velo-fonte-inter">
          <AlertDialogHeader>
            <AlertDialogTitle>Desconectar o Mercado Livre?</AlertDialogTitle>
            <AlertDialogDescription>
              A Velo deixa de acessar sua conta do Mercado Livre até você conectar de novo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-[#DC2626] hover:bg-[#B91C1C]"
              onClick={() => {
                setAberta(null);
                void handleDisconnect("mercadolivre");
              }}
            >
              Desconectar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <UpgradeLimitModal
        open={upgradeModalOpen}
        onClose={() => setUpgradeModalOpen(false)}
        title="Limite de marketplaces atingido"
        message="Seu plano atual não permite conectar outro marketplace. Faça upgrade para liberar mais integrações."
        cta={marketplaceUpgradeTargetPlan === "business" ? "Upgrade Business" : "Desbloquear operação completa"}
        targetPlan={marketplaceUpgradeTargetPlan}
        benefits={marketplaceUpgradeBenefits}
      />
    </div>
  );
};

export default ConexoesPage;
