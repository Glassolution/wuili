import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { usePlanLimits } from "@/hooks/usePlanLimits";
import { veloToast } from "@/components/ui/velo-toast";
import { startMercadoLivreOAuth } from "@/lib/mercadoLivreOAuth";
import { salvarRetornoMl } from "@/lib/mlOauthRetorno";

/*
  Marketplaces da conta (Mercado Livre e os que chegam em breve), com conectar e
  desconectar. Usado pela aba Integrações das Configurações e pela página
  própria de Integrações (`/dashboard/conexoes`, 29/11/2026): a regra fica num
  lugar só.
*/

export type IntegracaoMarketplace = {
  platform: string;
  label: string;
  connected: boolean;
  loading?: boolean;
  comingSoon?: boolean;
};

const INICIAIS: IntegracaoMarketplace[] = [
  { platform: "mercadolivre", label: "Mercado Livre", connected: false, loading: true },
  { platform: "shopee", label: "Shopee", connected: false, comingSoon: true },
  { platform: "amazon", label: "Amazon", connected: false, comingSoon: true },
  { platform: "shopify", label: "Shopify", connected: false, comingSoon: true },
];

export const useIntegracoesMarketplace = () => {
  const { user } = useAuth();
  const planLimits = usePlanLimits();
  // Integrações ficam liberadas em todos os planos, inclusive no gratuito.
  const [upgradeModalOpen, setUpgradeModalOpen] = useState(false);
  const [integrations, setIntegrations] = useState<IntegracaoMarketplace[]>(INICIAIS);

  const carregar = useCallback(() => {
    if (!user) return;
    supabase
      .from("user_integrations")
      .select("platform")
      .eq("user_id", user.id)
      .then(({ data }) => {
        const connected = new Set((data ?? []).map((r: { platform: string }) => r.platform));
        setIntegrations((prev) =>
          prev.map((i) => ({
            ...i,
            connected: i.platform === "mercadolivre" ? connected.has(i.platform) : false,
            loading: false,
          })),
        );
      });
  }, [user]);

  useEffect(() => {
    carregar();
  }, [carregar]);

  // A conexão termina em outra aba; o DashboardLayout avisa esta pelo evento.
  useEffect(() => {
    window.addEventListener("velo:ml-conectado", carregar);
    return () => window.removeEventListener("velo:ml-conectado", carregar);
  }, [carregar]);

  const handleConnect = async (platform: string) => {
    if (platform === "mercadolivre" && user) {
      const toastId = veloToast.loading("Conectando com o Mercado Livre...");
      try {
        // Nova aba: a pessoa autoriza no Mercado Livre e volta para esta tela.
        salvarRetornoMl({ origem: "config" });
        await startMercadoLivreOAuth({ novaAba: true });
        veloToast.dismiss(toastId);
      } catch {
        veloToast.error("Não foi possível iniciar a conexão com o Mercado Livre", { id: toastId });
      }
      return;
    }

    if (planLimits.loading) return;
    if (!planLimits.canConnectMarketplace) setUpgradeModalOpen(true);
  };

  const handleDisconnect = async (platform: string) => {
    if (platform !== "mercadolivre" || !user) return;

    setIntegrations((prev) => prev.map((item) => (item.platform === platform ? { ...item, loading: true } : item)));
    const toastId = veloToast.loading("Desconectando Mercado Livre...");
    const { error } = await supabase.from("user_integrations").delete().eq("user_id", user.id).eq("platform", platform);

    if (error) {
      veloToast.error("Não foi possível desconectar o Mercado Livre", { id: toastId });
      setIntegrations((prev) => prev.map((item) => (item.platform === platform ? { ...item, loading: false } : item)));
      return;
    }

    veloToast.success("Mercado Livre desconectado", { id: toastId });
    setIntegrations((prev) =>
      prev.map((item) => (item.platform === platform ? { ...item, connected: false, loading: false } : item)),
    );
  };

  const marketplaceUpgradeTargetPlan: "pro" | "business" = planLimits.plan === "pro" ? "business" : "pro";
  const marketplaceUpgradeBenefits =
    marketplaceUpgradeTargetPlan === "business"
      ? ["Marketplaces ilimitados", "Produtos ilimitados", "Analytics premium", "Processamento prioritário"]
      : ["Até 2 marketplaces", "Publicação automática", "Monitoramento básico 24h", "Suporte prioritário"];

  return {
    integrations,
    handleConnect,
    handleDisconnect,
    upgradeModalOpen,
    setUpgradeModalOpen,
    marketplaceUpgradeTargetPlan,
    marketplaceUpgradeBenefits,
  };
};
