import { useSearchParams } from "react-router-dom";
import { Activity } from "lucide-react";
import { AdminShell } from "@/components/admin/AdminShell";
import { AtPageHead } from "@/components/admin/AdminAtelier";
import AcessosTab from "@/components/admin/rastreio/AcessosTab";
import FunilTab from "@/components/admin/rastreio/FunilTab";
import NavegacaoTab from "@/components/admin/rastreio/NavegacaoTab";
import PagouTab from "@/components/admin/rastreio/PagouTab";
import VenderFluxoTab from "@/components/admin/rastreio/VenderFluxoTab";
import "@/styles/admin-rastreio.css";

/*
 * Rastreio do admin novo. O admin antigo usa AdminTrackingPageOld (a rota
 * escolhe em AdminTrackingRoutePage). A aba fica na URL (?aba=funil) para
 * sobreviver ao recarregar e poder ser compartilhada.
 */

const ABAS = [
  { id: "acessos", label: "Acessos e cadastros", Componente: AcessosTab },
  { id: "vender", label: "Página de vendas", Componente: VenderFluxoTab },
  { id: "funil", label: "Funil até publicar", Componente: FunilTab },
  { id: "navegacao", label: "Navegação", Componente: NavegacaoTab },
  { id: "pagou", label: "Pagou e não publicou", Componente: PagouTab },
] as const;

type AbaId = (typeof ABAS)[number]["id"];

const AdminTrackingPage = () => {
  const [params, setParams] = useSearchParams();
  const pedida = params.get("aba");
  const aba = ABAS.find((item) => item.id === pedida) ?? ABAS[0];

  const trocar = (id: AbaId) => {
    const next = new URLSearchParams(params);
    if (id === ABAS[0].id) next.delete("aba");
    else next.set("aba", id);
    setParams(next, { replace: true });
  };

  return (
    <AdminShell active="tracking" userId="admin" title="Rastreio" fullBleed>
      <div className="min-h-full" data-admin-native>
        <AtPageHead icon={Activity} title="Rastreio" />
        <div className="trk-page">
          <div role="tablist" aria-label="Seções do rastreio" className="trk-tabs">
            {ABAS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`trk-tab-${item.id}`}
                aria-selected={aba.id === item.id}
                aria-controls="trk-painel"
                className="trk-tab"
                onClick={() => trocar(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div id="trk-painel" role="tabpanel" aria-labelledby={`trk-tab-${aba.id}`}>
            <aba.Componente />
          </div>
        </div>
      </div>
    </AdminShell>
  );
};

export default AdminTrackingPage;
