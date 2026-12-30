import { useEffect, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { Compass, CreditCard, Funnel, Storefront, UsersThree } from "@phosphor-icons/react";
import { AdminShell } from "@/components/admin/AdminShell";
import AcessosTab from "@/components/admin/rastreio/AcessosTab";
import FunilTab from "@/components/admin/rastreio/FunilTab";
import NavegacaoTab from "@/components/admin/rastreio/NavegacaoTab";
import PagouTab from "@/components/admin/rastreio/PagouTab";
import VenderFluxoTab from "@/components/admin/rastreio/VenderFluxoTab";
import "@/styles/admin-rastreio-abas.css";

/*
 * Rastreio do admin novo. O admin antigo usa AdminTrackingPageOld (a rota
 * escolhe em AdminTrackingRoutePage). A aba fica na URL (?aba=funil) para
 * sobreviver ao recarregar e poder ser compartilhada.
 *
 * Cada aba entrega título, período, números e corpo; quem põe os números
 * acima das abas (como na imagem do dono) é o grid de .ras, no CSS.
 */

const ABAS = [
  { id: "acessos", label: "Acessos e cadastros", Icone: UsersThree, Componente: AcessosTab },
  { id: "vender", label: "Página de vendas", Icone: Storefront, Componente: VenderFluxoTab },
  { id: "funil", label: "Funil até publicar", Icone: Funnel, Componente: FunilTab },
  { id: "navegacao", label: "Navegação", Icone: Compass, Componente: NavegacaoTab },
  { id: "pagou", label: "Pagou e não publicou", Icone: CreditCard, Componente: PagouTab },
] as const;

type AbaId = (typeof ABAS)[number]["id"];

const AdminTrackingPage = () => {
  const [params, setParams] = useSearchParams();
  const pedida = params.get("aba");
  const aba = ABAS.find((item) => item.id === pedida) ?? ABAS[0];
  const abasRef = useRef<HTMLDivElement>(null);

  // no celular as abas rolam de lado: a escolhida fica sempre à vista
  useEffect(() => {
    const lista = abasRef.current;
    const ativa = lista?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (lista && ativa) lista.scrollLeft = ativa.offsetLeft - (lista.clientWidth - ativa.offsetWidth) / 2;
  }, [aba.id]);

  const trocar = (id: AbaId) => {
    const next = new URLSearchParams(params);
    if (id === ABAS[0].id) next.delete("aba");
    else next.set("aba", id);
    setParams(next, { replace: true });
  };

  return (
    <AdminShell active="tracking" userId="admin" title="Rastreio" fullBleed>
      <div className="ras-fundo" data-admin-native>
        <div className="ras">
          <p className="ras-trilha">
            <span>Rastreio</span>
            <span>{aba.label}</span>
          </p>
          <div ref={abasRef} role="tablist" aria-label="Seções do rastreio" className="ras-abas">
            {ABAS.map(({ id, label, Icone }) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`ras-aba-${id}`}
                aria-selected={aba.id === id}
                aria-controls="ras-painel"
                onClick={() => trocar(id)}
              >
                <Icone aria-hidden="true" weight="fill" />
                {label}
              </button>
            ))}
          </div>
          <div id="ras-painel" role="tabpanel" aria-labelledby={`ras-aba-${aba.id}`} className="ras-painel">
            <aba.Componente />
          </div>
        </div>
      </div>
    </AdminShell>
  );
};

export default AdminTrackingPage;
