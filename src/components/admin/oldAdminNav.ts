import {
  Activity,
  BadgeDollarSign,
  BriefcaseBusiness,
  FileSearch,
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
  Stethoscope,
  UsersRound,
  Wallet,
} from "lucide-react";
import type { SearchItem } from "@/components/dashboard/SearchPalette";

export type OldAdminNavItem = {
  label: string;
  icon: LucideIcon;
  to: string;
};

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
  { label: "Work", icon: BriefcaseBusiness, to: "/admin/work", keywords: ["equipe"] },
  { label: "Work · Tarefas", icon: BriefcaseBusiness, to: "/admin/work/tarefas" },
  { label: "Work · Reuniões", icon: BriefcaseBusiness, to: "/admin/work/reunioes" },
  { label: "Work · Atualizações", icon: BriefcaseBusiness, to: "/admin/work/atualizacoes" },
  { label: "Work · Notas", icon: BriefcaseBusiness, to: "/admin/work/notas" },
];

/** Tudo que a busca do painel antigo encontra no admin: o menu inteiro e o que ficou fora dele. */
export const OLD_ADMIN_SEARCH_ITEMS: SearchItem[] = [
  ...OLD_ADMIN_NAV_GROUPS.flatMap((group) => group.items.map((item) => ({ ...item, keywords: SEARCH_KEYWORDS[item.to] }))),
  ...PAGES_OUT_OF_MENU,
].map((item) => ({ ...item, label: `Admin · ${item.label}` }));

export const isOldAdminNavItemActive = (pathname: string, to: string) => pathname === to || pathname.startsWith(`${to}/`);
