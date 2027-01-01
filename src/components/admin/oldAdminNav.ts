import {
  Activity,
  BadgeDollarSign,
  BriefcaseBusiness,
  CalendarDays,
  FileSearch,
  FileText,
  LayoutDashboard,
  LifeBuoy,
  Link2,
  type LucideIcon,
  Megaphone,
  MessagesSquare,
  PackageSearch,
  RefreshCcw,
  ShoppingBag,
  Sparkles,
  SquareCheck,
  Stethoscope,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { SearchItem } from "@/components/dashboard/SearchPalette";

export type OldAdminNavItem = {
  label: string;
  icon: LucideIcon;
  to: string;
  /** Telas de dentro: só a gaveta do celular mostra, e só com uma delas aberta. */
  children?: OldAdminNavItem[];
};

/** No computador, o Work abre com o menu próprio dele; no celular esse menu não existe. */
const WORK_PAGES: OldAdminNavItem[] = [
  { label: "Tarefas", icon: SquareCheck, to: "/admin/work/tarefas" },
  { label: "Reuniões", icon: CalendarDays, to: "/admin/work/reunioes" },
  { label: "Atualizações", icon: Megaphone, to: "/admin/work/atualizacoes" },
  { label: "Notas", icon: FileText, to: "/admin/work/notas" },
];

export type OldAdminNavGroup = {
  id: "general" | "service" | "money" | "catalog";
  label: string;
  items: OldAdminNavItem[];
};

/** Menu do painel antigo: a mesma lista serve à barra do computador e à gaveta do celular. */
export const OLD_ADMIN_NAV_GROUPS: OldAdminNavGroup[] = [
  {
    id: "general",
    label: "Geral",
    items: [
      { label: "Painel", icon: LayoutDashboard, to: "/admin/painel" },
      { label: "Vendas", icon: ShoppingBag, to: "/admin/vendas" },
      { label: "Usuários & times", icon: UsersRound, to: "/admin/usuarios" },
      { label: "Work", icon: BriefcaseBusiness, to: "/admin/work", children: WORK_PAGES },
    ],
  },
  {
    id: "service",
    label: "Atendimento",
    items: [
      { label: "Suporte", icon: MessagesSquare, to: "/admin/suporte" },
      { label: "IA do suporte", icon: Sparkles, to: "/admin/ia-suporte" },
      { label: "Central de ajuda", icon: LifeBuoy, to: "/admin/central-de-ajuda" },
    ],
  },
  {
    id: "money",
    label: "Financeiro",
    items: [
      { label: "Reembolsos", icon: RefreshCcw, to: "/admin/reembolsos" },
      { label: "Evidências", icon: FileSearch, to: "/admin/evidencias" },
      { label: "Afiliados", icon: BadgeDollarSign, to: "/admin/comissoes" },
      { label: "Carteira C7", icon: Wallet, to: "/admin/carteira-c7" },
    ],
  },
  {
    id: "catalog",
    label: "Catálogo",
    items: [
      { label: "Ligação C7", icon: Link2, to: "/admin/catalogo-c7" },
      { label: "AliExpress", icon: PackageSearch, to: "/admin/aliexpress" },
    ],
  },
];

/** Outras palavras que levam à mesma tela na busca. */
const SEARCH_KEYWORDS: Record<string, string[]> = {
  "/admin/painel": ["inicio", "faturamento", "saldo", "receita", "churn"],
  "/admin/vendas": ["pedidos", "pix"],
  "/admin/usuarios": ["contas", "clientes", "equipe"],
  "/admin/work": ["equipe", "time"],
  "/admin/suporte": ["tickets", "chamados", "atendimento"],
  "/admin/ia-suporte": ["tilo", "gasto", "faq", "inteligencia artificial"],
  "/admin/central-de-ajuda": ["artigos", "faq", "duvidas"],
  "/admin/reembolsos": ["devolucao", "estorno", "cancelamento"],
  "/admin/evidencias": ["dossie", "chargeback", "disputa", "med"],
  "/admin/comissoes": ["comissoes", "indicacoes"],
  "/admin/carteira-c7": ["saldo velo", "saques", "fornecedor"],
  "/admin/catalogo-c7": ["produtos", "sku", "fornecedor"],
  "/admin/aliexpress": ["sincronizacao", "categorias"],
};

/** Telas do admin que abrem por endereço, mas não têm lugar no menu antigo. */
const PAGES_OUT_OF_MENU: SearchItem[] = [
  { label: "Rastreio", icon: Activity, to: "/admin/rastreio", keywords: ["acessos", "cadastros", "funil", "visitas"] },
  { label: "Trackeamento", icon: Megaphone, to: "/admin/trackeamento", keywords: ["anuncios", "campanhas", "pixel", "meta", "tiktok"] },
  { label: "Consulta", icon: Stethoscope, to: "/admin/consulta", keywords: ["diagnostico", "conta", "publicar"] },
  { label: "Pedidos de atendimento da IA", icon: Sparkles, to: "/admin/assistente-ia", keywords: ["assistente", "humano"] },
  ...WORK_PAGES.map((page) => ({ ...page, label: `Work · ${page.label}` })),
];

/** Tudo que a busca do painel antigo encontra no admin: o menu inteiro e o que ficou fora dele. */
export const OLD_ADMIN_SEARCH_ITEMS: SearchItem[] = [
  ...OLD_ADMIN_NAV_GROUPS.flatMap((group) => group.items.map((item) => ({ ...item, keywords: SEARCH_KEYWORDS[item.to] }))),
  ...PAGES_OUT_OF_MENU,
].map((item) => ({ ...item, label: `Admin · ${item.label}` }));

export const isOldAdminNavItemActive = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);
