import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import {
  BriefcaseBusiness,
  CircleArrowUp,
  ChevronRight,
  CreditCard,
  Ellipsis,
  Gauge,
  Gift,
  LogOut,
  MessageCircle,
  Search,
  Settings,
  ShieldCheck,
  Store,
  Users,
} from "lucide-react";
import { IconeSetasSeletor } from "@/components/dashboard/SidebarIconesReferencia";
import InviteFriendModal from "@/components/dashboard/InviteFriendModal";
import { useUpgradeModal } from "@/components/PlansUpgradeModal";
import { useAuth } from "@/contexts/AuthContext";
import { ABRIR_BUSCA_EVENT } from "@/lib/abrirBusca";
import { ROTA_DAS_CONFIGURACOES, ROTA_DO_USO } from "@/lib/abasDasConfiguracoes";
import { isAdminEmail } from "@/lib/adminAccess";
import { useContaNoPainel } from "@/lib/contaNoPainel";
import { nomeDeExibicao } from "@/lib/nomeDeExibicao";
import { formatarContagem, useFimDoTeste } from "@/lib/prazoDoTeste";
import { useProfile } from "@/lib/profileContext";
import { useSandboxMode } from "@/lib/sandboxMode";

/*
  Card da conta no pé da sidebar (02/01/2027, modelo "Fulcrum" que o dono mandou):
  ladrilho verde de 40px (foto ou inicial), nome e o selo com o plano de verdade;
  sem plano, aparecem as setas ⌃⌄ no lugar do selo. O menu abre para cima.
  Menu (29/11/2026, modelo do menu de conta do Claude que o dono mandou): só o
  e-mail em cinza no topo, lista simples com ícone de traço fino, atalho de
  teclado à direita quando existe, grupos separados por linha e "Sair" no fim,
  na mesma cor dos outros itens. "Seu plano" sempre aparece; "Subir de plano"
  só para quem ainda pode subir.
*/

const NOME_DO_PLANO: Record<string, string> = {
  business: "Business",
  pro: "Pro",
  plus: "Pro",
  base: "Base",
  go: "Go",
  gratis: "Sem plano",
};

const PLANOS_PAGOS = ["business", "pro", "plus", "base", "go"];

type SidebarAccountMenuProps = {
  recolhida: boolean;
  /** Mesma regra que a sidebar usava: admin ou quem já pediu/é afiliado. */
  mostrarAfiliados: boolean;
  /** Só admin. */
  mostrarLojas: boolean;
};

const SidebarAccountMenu = ({ recolhida, mostrarAfiliados, mostrarLojas }: SidebarAccountMenuProps) => {
  const { user, signOut, role } = useAuth();
  const { nome, foto } = useProfile();
  const { plano, ehAdmin } = useContaNoPainel();
  const fimDoTeste = useFimDoTeste();
  const upgradeModal = useUpgradeModal();
  const navigate = useNavigate();
  const location = useLocation();
  const [sandboxLigado] = useSandboxMode(user?.id ?? user?.email ?? null);
  const [aberto, setAberto] = useState(false);
  const [conviteAberto, setConviteAberto] = useState(false);
  const [fotoComErro, setFotoComErro] = useState<string | null>(null);
  const [agora, setAgora] = useState(Date.now);

  const papelNoCadastro = user?.app_metadata?.role ?? user?.user_metadata?.role;
  const identidadeSandbox = sandboxLigado && (role === "admin" || papelNoCadastro === "admin" || isAdminEmail(user?.email));
  const nomeVisivel = identidadeSandbox ? "Conta Sandbox" : nomeDeExibicao(nome, user?.email);
  const emailVisivel = identidadeSandbox ? "sandbox@velo.test" : user?.email ?? "";
  const inicial = nomeVisivel.trim().charAt(0).toUpperCase();
  const mostrarFoto = foto && foto !== fotoComErro && !identidadeSandbox;
  const restanteDoTeste = fimDoTeste && !identidadeSandbox ? new Date(fimDoTeste).getTime() - agora : 0;
  const emTeste = restanteDoTeste > 0;
  const temPlanoPago = !emTeste && PLANOS_PAGOS.includes(plano);
  const nomeDoPlano = identidadeSandbox ? "Sandbox" : emTeste ? "Teste" : NOME_DO_PLANO[plano] ?? plano;

  // "Seu plano" fica sempre no menu e leva para a página do plano, com o nome
  // do plano atual em cinza à direita (30/11/2026, pedido do dono). Logo abaixo,
  // quem ainda pode subir de plano vê o item que abre o modal de planos.
  const noMaiorPlano = temPlanoPago && plano === "business";
  const detalheDoPlano = emTeste ? `Teste · ${formatarContagem(restanteDoTeste)}` : temPlanoPago || identidadeSandbox ? nomeDoPlano : null;
  const itemDeSubir = identidadeSandbox || noMaiorPlano
    ? null
    : temPlanoPago || emTeste
    ? "Subir de plano"
    : "Escolher um plano";

  const selo = identidadeSandbox || emTeste || temPlanoPago ? nomeDoPlano : null;

  useEffect(() => {
    setAberto(false);
  }, [location.pathname, location.search, recolhida]);

  useEffect(() => {
    if (!aberto || !fimDoTeste) return;
    const timer = window.setInterval(() => setAgora(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [aberto, fimDoTeste]);

  const atalhosSecundarios = [
    ...(mostrarAfiliados ? [{ rotulo: "Afiliados", Icone: Users, rota: "/dashboard/comissoes" }] : []),
    ...(mostrarLojas ? [{ rotulo: "Lojas", Icone: Store, rota: "/dashboard/integracoes" }] : []),
    { rotulo: "Enviar sugestão", Icone: MessageCircle, rota: "/dashboard/sugestoes" },
  ];

  return (
    <>
      <Dropdown.Root open={aberto} onOpenChange={(open) => {
        setAberto(open);
        if (open) setAgora(Date.now());
      }}>
        <Dropdown.Trigger
          className="velo-conta-card"
          aria-label={`Abrir menu da conta de ${nomeVisivel}`}
          title={recolhida ? nomeVisivel : undefined}
        >
          <span aria-hidden="true" className="velo-conta-ladrilho">
            {mostrarFoto ? (
              <img src={foto} alt="" onError={() => setFotoComErro(foto)} />
            ) : identidadeSandbox ? (
              <ShieldCheck className="size-5" strokeWidth={2} />
            ) : inicial}
          </span>
          {!recolhida && (
            <>
              <span className="velo-conta-nome">{nomeVisivel}</span>
              {selo ? <span className="velo-conta-selo">{selo}</span> : <IconeSetasSeletor size={18} className="velo-conta-seta" />}
            </>
          )}
        </Dropdown.Trigger>
        <Dropdown.Portal>
          <Dropdown.Content
            side={recolhida ? "right" : "top"}
            align={recolhida ? "end" : "start"}
            sideOffset={6}
            collisionPadding={12}
            className="velo-conta-menu velo-fonte-inter"
          >
            <Dropdown.Label className="velo-conta-email-topo" title={emailVisivel}>
              {emailVisivel}
            </Dropdown.Label>

            <Dropdown.Item asChild>
              <Link to={ROTA_DAS_CONFIGURACOES} className="velo-conta-item">
                <Settings aria-hidden="true" strokeWidth={1.5} />
                <span className="velo-conta-item-texto">Configurações</span>
              </Link>
            </Dropdown.Item>
            <Dropdown.Item asChild>
              <Link to={ROTA_DO_USO} className="velo-conta-item">
                <Gauge aria-hidden="true" strokeWidth={1.5} />
                <span className="velo-conta-item-texto">Uso</span>
              </Link>
            </Dropdown.Item>
            <Dropdown.Item asChild>
              <Link to="/dashboard/seu-plano" className="velo-conta-item">
                <CreditCard aria-hidden="true" strokeWidth={1.5} />
                <span className="velo-conta-item-texto">Seu plano</span>
                {detalheDoPlano ? (
                  <span className="velo-conta-item-detalhe tabular-nums">{detalheDoPlano}</span>
                ) : null}
              </Link>
            </Dropdown.Item>
            {itemDeSubir ? (
              <Dropdown.Item
                className="velo-conta-item"
                onSelect={() => upgradeModal.open({ origin: "sidebar-conta" })}
              >
                <CircleArrowUp aria-hidden="true" strokeWidth={1.5} />
                <span className="velo-conta-item-texto">{itemDeSubir}</span>
              </Dropdown.Item>
            ) : null}
            {ehAdmin && (
              <Dropdown.Item asChild>
                <Link to="/admin/painel" className="velo-conta-item">
                  <ShieldCheck aria-hidden="true" strokeWidth={1.5} />
                  <span className="velo-conta-item-texto">Painel Admin</span>
                </Link>
              </Dropdown.Item>
            )}
            {/* modo Work (reuniões, tarefas, atualizações e notas dos sócios), logo abaixo do Painel */}
            {ehAdmin && (
              <Dropdown.Item asChild>
                <Link to="/admin/work" className="velo-conta-item">
                  <BriefcaseBusiness aria-hidden="true" strokeWidth={1.5} />
                  <span className="velo-conta-item-texto">Work</span>
                </Link>
              </Dropdown.Item>
            )}
            <Dropdown.Sub>
              <Dropdown.SubTrigger className="velo-conta-item">
                <Ellipsis aria-hidden="true" strokeWidth={1.5} />
                <span className="velo-conta-item-texto">Mais opções</span>
                <ChevronRight aria-hidden="true" strokeWidth={1.5} />
              </Dropdown.SubTrigger>
              <Dropdown.Portal>
                <Dropdown.SubContent sideOffset={6} collisionPadding={12} className="velo-conta-menu velo-conta-submenu velo-fonte-inter">
                  {atalhosSecundarios.map(({ rotulo, Icone, rota }) => (
                    <Dropdown.Item asChild key={rota}>
                      <Link to={rota} className="velo-conta-item">
                        <Icone aria-hidden="true" strokeWidth={1.5} />
                        <span className="velo-conta-item-texto">{rotulo}</span>
                      </Link>
                    </Dropdown.Item>
                  ))}
                  <Dropdown.Item
                    className="velo-conta-item"
                    onSelect={() => window.dispatchEvent(new Event(ABRIR_BUSCA_EVENT))}
                  >
                    <Search aria-hidden="true" strokeWidth={1.5} />
                    <span className="velo-conta-item-texto">Busca rápida</span>
                    <kbd className="velo-conta-tecla">/</kbd>
                  </Dropdown.Item>
                  <Dropdown.Item className="velo-conta-item" onSelect={() => setConviteAberto(true)}>
                    <Gift aria-hidden="true" strokeWidth={1.5} />
                    <span className="velo-conta-item-texto">Indique e ganhe</span>
                  </Dropdown.Item>
                </Dropdown.SubContent>
              </Dropdown.Portal>
            </Dropdown.Sub>

            <Dropdown.Separator className="velo-conta-divisor" />
            <Dropdown.Item
              className="velo-conta-item"
              onSelect={async () => {
                await signOut();
                navigate("/login", { replace: true });
              }}
            >
              <LogOut aria-hidden="true" strokeWidth={1.5} />
              <span className="velo-conta-item-texto">Sair</span>
            </Dropdown.Item>
          </Dropdown.Content>
        </Dropdown.Portal>
      </Dropdown.Root>
      <InviteFriendModal open={conviteAberto} onClose={() => setConviteAberto(false)} />
    </>
  );
};

export default SidebarAccountMenu;
