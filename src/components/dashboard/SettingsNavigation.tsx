import { useEffect, useRef, useState } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowDown01Icon,
  ArrowLeft02Icon,
  CreditCardIcon,
  InboxIcon,
  Layers01Icon,
  Logout01Icon,
  Megaphone01Icon,
  Package01Icon,
  Search01Icon,
  Settings02Icon,
  UserIcon,
} from "hugeicons-react";
import { IconeSetasSeletor } from "@/components/dashboard/SidebarIconesReferencia";
import { useAuth } from "@/contexts/AuthContext";
import { useUnreadNotificationCount } from "@/hooks/useUnreadNotificationCount";
import { ROTA_DAS_CONFIGURACOES, type AbaDasConfiguracoes } from "@/lib/abasDasConfiguracoes";
import { isAdminEmail } from "@/lib/adminAccess";
import { nomeDeExibicao } from "@/lib/nomeDeExibicao";
import { useProfile } from "@/lib/profileContext";
import { useSandboxMode } from "@/lib/sandboxMode";

const atalhos = [
  { titulo: "Caixa de entrada", Icone: InboxIcon, rota: "/dashboard/notificacoes" },
  { titulo: "Publicações", Icone: Megaphone01Icon, rota: "/dashboard/publicacoes" },
  { titulo: "Projetos", Icone: Layers01Icon, rota: "/dashboard/projetos" },
  { titulo: "Pedidos", Icone: Package01Icon, rota: "/dashboard/pedidos" },
];

const grupos = [
  { id: "configuracoes", titulo: "Configurações", Icone: Settings02Icon, abas: ["Minhas Lojas", "Integrações", "Segurança"] },
  { id: "conta", titulo: "Conta", Icone: UserIcon, abas: ["Perfil", "Notificações", "Plano", "Uso", "Suporte"] },
] satisfies { id: string; titulo: string; Icone: typeof UserIcon; abas: AbaDasConfiguracoes[] }[];

const destinoDaAba = (aba: AbaDasConfiguracoes) => ({
  pathname: ROTA_DAS_CONFIGURACOES,
  search: new URLSearchParams({ tab: aba }).toString(),
});

const normalizar = (valor: string) =>
  valor.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500";
const controle =
  "h-8 rounded-[6px] border border-zinc-200 bg-zinc-50 text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-white/10 dark:bg-white/5 dark:text-zinc-200 dark:hover:bg-white/10";
const linha =
  "flex min-h-8 items-center gap-2 rounded-[5px] px-2 text-left text-[14.5px] leading-5 text-zinc-800 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10";
const itemDaConta =
  "flex cursor-pointer items-center gap-2 rounded-[5px] px-2 py-1.5 text-[13px] text-zinc-800 outline-none data-[highlighted]:bg-zinc-100 dark:text-zinc-200 dark:data-[highlighted]:bg-white/10";

type SettingsNavigationProps = {
  aba: AbaDasConfiguracoes;
  returnTo: string;
  aberto: boolean;
  alternar: () => void;
  fechar: () => void;
};

export const SettingsHeader = ({ returnTo, aberto, alternar }: Pick<SettingsNavigationProps, "returnTo" | "aberto" | "alternar">) => (
  <header className="velo-sidebar-font flex min-h-[52px] shrink-0 items-center justify-between gap-2 border-b border-zinc-200/80 px-3.5 dark:border-white/10 sm:pr-6">
    <div className="flex items-center gap-2">
      <Link
        to={returnTo}
        replace
        aria-label="Voltar ao painel"
        title="Voltar ao painel"
        className={`${foco} grid size-8 place-items-center rounded-[6px] text-zinc-700 transition-colors hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-white/10`}
      >
        <ArrowLeft02Icon size={20} strokeWidth={1.65} aria-hidden="true" />
      </Link>
      <Link to="/dashboard" className={`flex shrink-0 items-center gap-1.5 rounded-sm ${foco}`} aria-label="Velo, ir para o painel">
        <img src="/logo.png" alt="" width={18} height={18} className="size-[18px] object-contain" />
        <span className="text-[16px] font-semibold tracking-tight">Velo</span>
      </Link>
    </div>
    <button
      type="button"
      aria-expanded={aberto}
      aria-controls="settings-navigation"
      onClick={alternar}
      className={`${controle} ${foco} inline-flex items-center gap-1 px-2 text-[13px] md:hidden`}
    >
      Seções
      <ArrowDown01Icon size={15} strokeWidth={1.6} className={`transition-transform ${aberto ? "rotate-180" : ""}`} aria-hidden="true" />
    </button>
  </header>
);

const MenuDaConta = ({ fechar }: { fechar: () => void }) => {
  const { user, role, signOut } = useAuth();
  const { nome, foto } = useProfile();
  const navigate = useNavigate();
  const [fotoComErro, setFotoComErro] = useState<string | null>(null);
  const [sandboxLigado] = useSandboxMode(user?.id ?? user?.email ?? null);
  const papelNoCadastro = user?.app_metadata?.role ?? user?.user_metadata?.role;
  const sandbox = sandboxLigado && (role === "admin" || papelNoCadastro === "admin" || isAdminEmail(user?.email));
  const nomeVisivel = sandbox ? "Conta Sandbox" : nomeDeExibicao(nome, user?.email);
  const emailVisivel = sandbox ? "sandbox@velo.test" : user?.email;
  const mostrarFoto = foto && foto !== fotoComErro && !sandbox;

  return (
    <Dropdown.Root>
      <Dropdown.Trigger
        className={`${controle} ${foco} flex min-w-0 flex-1 items-center gap-1.5 px-1.5 text-left text-[12.5px] font-semibold`}
        aria-label={`Abrir menu da conta de ${nomeVisivel}`}
      >
        <span aria-hidden="true" className="grid size-5 shrink-0 place-items-center overflow-hidden rounded-[5px] bg-blue-700 text-[10px] font-semibold text-white dark:bg-blue-600">
          {mostrarFoto ? (
            <img src={foto} alt="" className="size-full object-cover" onError={() => setFotoComErro(foto)} />
          ) : nomeVisivel.slice(0, 1).toUpperCase()}
        </span>
        <span className="min-w-0 flex-1 truncate">{nomeVisivel}</span>
        <IconeSetasSeletor size={13} className="shrink-0 text-zinc-500 dark:text-zinc-400" />
      </Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content align="start" sideOffset={5} collisionPadding={12} className="velo-sidebar-font z-50 w-max min-w-44 max-w-[calc(100vw-2rem)] rounded-lg border border-zinc-200 bg-white p-1 shadow-md dark:border-white/10 dark:bg-zinc-900">
          {emailVisivel && <Dropdown.Label className="truncate px-2 py-1.5 text-[12px] text-zinc-500 dark:text-zinc-400">{emailVisivel}</Dropdown.Label>}
          <Dropdown.Item asChild>
            <Link to={destinoDaAba("Perfil")} onClick={fechar} className={itemDaConta}>
              <UserIcon size={16} strokeWidth={1.65} aria-hidden="true" />
              Editar perfil
            </Link>
          </Dropdown.Item>
          <Dropdown.Item asChild>
            <Link to={destinoDaAba("Plano")} onClick={fechar} className={itemDaConta}>
              <CreditCardIcon size={16} strokeWidth={1.65} aria-hidden="true" />
              Meu plano
            </Link>
          </Dropdown.Item>
          <Dropdown.Separator className="my-1 border-t border-zinc-100 dark:border-white/10" />
          <Dropdown.Item
            className={itemDaConta}
            onSelect={async () => {
              await signOut();
              navigate("/login", { replace: true });
            }}
          >
            <Logout01Icon size={16} strokeWidth={1.65} aria-hidden="true" />
            Sair
          </Dropdown.Item>
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  );
};

const GrupoDeAbas = ({ grupo, aba, filtro, fechar }: {
  grupo: (typeof grupos)[number];
  aba: AbaDasConfiguracoes;
  filtro: string;
  fechar: () => void;
}) => {
  const [aberto, setAberto] = useState(true);
  const { id, titulo, Icone, abas } = grupo;
  const visiveis = abas.filter((item) => normalizar(item).includes(filtro));
  const buscando = filtro.length > 0;
  const expandido = aberto || buscando;

  if (!visiveis.length) return null;

  return (
    <div>
      <button
        type="button"
        aria-expanded={expandido}
        aria-controls={`settings-grupo-${id}`}
        disabled={buscando}
        onClick={() => setAberto((anterior) => !anterior)}
        className={`${linha} ${foco} w-full font-medium disabled:hover:bg-transparent`}
      >
        <Icone size={16} strokeWidth={1.7} className="shrink-0" aria-hidden="true" />
        <span className="flex-1">{titulo}</span>
        <span className="grid size-4 shrink-0 place-items-center rounded-[4px] bg-zinc-100 text-zinc-600 dark:bg-white/10 dark:text-zinc-300">
          <ArrowDown01Icon size={11} strokeWidth={1.7} className={`transition-transform ${expandido ? "rotate-180" : ""}`} aria-hidden="true" />
        </span>
      </button>
      <ul
        id={`settings-grupo-${id}`}
        hidden={!expandido}
        className="ml-[15px] space-y-px border-l border-zinc-200/80 pl-2 dark:border-white/10"
      >
        {visiveis.map((item) => (
          <li key={item}>
            <Link
              to={destinoDaAba(item)}
              aria-current={aba === item ? "page" : undefined}
              onClick={() => {
                setAberto(true);
                fechar();
              }}
              className={`${foco} flex min-h-[30px] items-center rounded-[5px] border-l-2 border-transparent pl-2 pr-2.5 text-[13.5px] text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950 aria-[current=page]:border-blue-600 aria-[current=page]:bg-zinc-100 aria-[current=page]:font-medium aria-[current=page]:text-zinc-950 dark:text-zinc-400 dark:hover:bg-white/5 dark:hover:text-white dark:aria-[current=page]:border-blue-400 dark:aria-[current=page]:bg-white/10 dark:aria-[current=page]:text-white`}
            >
              {item}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
};

export const SettingsNavigation = ({ aba, aberto, fechar }: Pick<SettingsNavigationProps, "aba" | "aberto" | "fechar">) => {
  const { user } = useAuth();
  const naoLidas = useUnreadNotificationCount(user?.id);
  const [buscaAberta, setBuscaAberta] = useState(false);
  const [query, setQuery] = useState("");
  const buscaRef = useRef<HTMLInputElement>(null);
  const botaoBuscaRef = useRef<HTMLButtonElement>(null);
  const filtro = normalizar(query);
  const atalhosVisiveis = atalhos.filter(({ titulo }) => normalizar(titulo).includes(filtro));
  const semResultados = !atalhosVisiveis.length && !grupos.some(({ abas }) =>
    abas.some((item) => normalizar(item).includes(filtro)),
  );

  useEffect(() => {
    if (buscaAberta) buscaRef.current?.focus();
  }, [buscaAberta]);

  const fecharBusca = () => {
    setBuscaAberta(false);
    setQuery("");
  };
  const selecionar = () => {
    fecharBusca();
    fechar();
  };

  return (
    <aside
      id="settings-navigation"
      className={`${aberto ? "block" : "hidden"} velo-sidebar-font shrink-0 border-b border-zinc-200/80 bg-white px-3 py-3.5 dark:border-white/10 dark:bg-[#111113] md:block md:w-[236px] md:overflow-y-auto md:border-b-0 md:border-r`}
    >
      <div className="flex items-center gap-1.5">
        <MenuDaConta fechar={selecionar} />
        <button
          ref={botaoBuscaRef}
          type="button"
          aria-label="Buscar seção"
          aria-expanded={buscaAberta}
          aria-controls="settings-search"
          title="Buscar seção"
          onClick={() => buscaAberta ? fecharBusca() : setBuscaAberta(true)}
          className={`${controle} ${foco} grid w-8 shrink-0 place-items-center aria-expanded:border-zinc-300 aria-expanded:bg-zinc-100 dark:aria-expanded:border-white/20 dark:aria-expanded:bg-white/10`}
        >
          <Search01Icon size={16} strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
      <div id="settings-search" hidden={!buscaAberta} className="mt-2">
        <input
          ref={buscaRef}
          type="search"
          aria-label="Buscar seção de configurações"
          placeholder="Buscar seção"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            fecharBusca();
            botaoBuscaRef.current?.focus();
          }}
          className={`${controle} ${foco} w-full px-2 text-[13px] placeholder:text-zinc-500 dark:placeholder:text-zinc-400`}
        />
      </div>
      <nav aria-label="Seções de configurações" className="mt-3 space-y-2">
        {atalhosVisiveis.length > 0 && (
          <ul className="space-y-px">
            {atalhosVisiveis.map(({ titulo, Icone, rota }) => (
              <li key={rota}>
                <Link to={rota} onClick={selecionar} className={`${linha} ${foco}`}>
                  <Icone size={16} strokeWidth={1.7} className="shrink-0" aria-hidden="true" />
                  <span className="flex-1">{titulo}</span>
                  {rota === "/dashboard/notificacoes" && naoLidas > 0 && (
                    <span className="shrink-0 rounded-[4px] bg-zinc-100 px-1 text-[10px] leading-4 tabular-nums text-zinc-700 dark:bg-white/10 dark:text-zinc-200">
                      {naoLidas}<span className="sr-only"> não lidas</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        )}
        {grupos.map((grupo) => <GrupoDeAbas key={grupo.id} grupo={grupo} aba={aba} filtro={filtro} fechar={selecionar} />)}
        {semResultados && <p role="status" className="px-2 py-1 text-[13px] text-zinc-600 dark:text-zinc-400">Nenhuma seção encontrada.</p>}
      </nav>
    </aside>
  );
};
