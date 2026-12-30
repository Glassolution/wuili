import {
  IconeBrilho,
  IconeCasa,
  IconeCerto,
  IconeCiclo,
  IconeCone,
  IconeDocumento,
  IconeEnvelope,
  IconeFogo,
  IconeLapis,
  IconeLivro,
  IconeMegafone,
  IconeModulos,
  IconeOlho,
  IconePagina,
  IconePasta,
  IconePessoa,
  IconePilha,
  IconePizza,
  IconePorca,
  IconeXis,
  type SidebarIcon,
} from "@/components/admin/AdminSidebarIcons";

/** Números ao vivo que podem aparecer ao lado de um item. */
export type AdminContador = "naoLidos" | "reembolsos" | "contasNovas";

export type AdminItem = {
  label: string;
  path: string;
  /** Aba da tela (`?aba=`). Sem ela, o item vale para a tela inteira. */
  aba?: string;
  /** Aba que a tela abre sozinha: o link vai sem `?aba=`. */
  padrao?: boolean;
  icon: SidebarIcon;
  /** Cor do ícone: itens em árvore, como na referência, e os de "Para resolver". */
  cor?: "laranja" | "verde" | "rosa" | "azul";
  contador?: AdminContador;
  filhos?: AdminItem[];
  /** Tem seta: os filhos só aparecem com a tela dele (ou a de um filho) aberta. */
  dobra?: boolean;
  /** Atalho para outra área: leva até lá, não marca esta como aberta e some quando o contador zera. */
  atalho?: boolean;
};

export type AdminSecao = { id: string; titulo?: string; itens: AdminItem[] };

export type AdminArea = {
  id: string;
  label: string;
  icon: SidebarIcon;
  contador?: AdminContador;
  /** Abre só com a coluna de ícones: a tela já tem as próprias colunas. */
  recolhida?: boolean;
  secoes: AdminSecao[];
};

/**
 * O menu do admin: cada área é um ícone na coluna da esquerda, e as seções
 * dela aparecem na coluna da direita. As duas primeiras são as principais e
 * ficam acima do tracinho.
 */
export const ADMIN_AREAS: AdminArea[] = [
  {
    id: "inicio",
    label: "Início",
    icon: IconeCasa,
    secoes: [
      { id: "inicio", itens: [{ label: "Visão geral", path: "/admin/painel", icon: IconePizza }] },
      {
        id: "atencao",
        titulo: "Para resolver",
        itens: [
          { label: "Tickets sem resposta", path: "/admin/suporte", icon: IconeEnvelope, cor: "azul", contador: "naoLidos", atalho: true },
          { label: "Reembolsos a analisar", path: "/admin/reembolsos", icon: IconeCiclo, cor: "rosa", contador: "reembolsos", atalho: true },
          { label: "Contas novas hoje", path: "/admin/usuarios", aba: "todos", icon: IconePessoa, cor: "verde", contador: "contasNovas", atalho: true },
        ],
      },
    ],
  },
  {
    id: "suporte",
    label: "Suporte",
    icon: IconeEnvelope,
    contador: "naoLidos",
    recolhida: true,
    secoes: [
      {
        id: "tickets",
        itens: [
          { label: "Todos os tickets", path: "/admin/suporte", aba: "all", padrao: true, icon: IconeEnvelope, contador: "naoLidos" },
          { label: "Novos", path: "/admin/suporte", aba: "new", icon: IconeBrilho },
          { label: "Em andamento", path: "/admin/suporte", aba: "in_progress", icon: IconeCiclo },
          { label: "Precisa de humano", path: "/admin/suporte", aba: "human", icon: IconePessoa },
        ],
      },
      {
        id: "ajuda",
        titulo: "Autoatendimento",
        itens: [
          {
            label: "Central de ajuda",
            path: "/admin/central-de-ajuda",
            icon: IconeLivro,
            filhos: [
              { label: "Artigos", path: "/admin/central-de-ajuda", aba: "articles", padrao: true, icon: IconePagina, cor: "azul" },
              { label: "Categorias", path: "/admin/central-de-ajuda", aba: "categories", icon: IconePasta, cor: "laranja" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "vendas",
    label: "Vendas",
    icon: IconeFogo,
    secoes: [
      { id: "vendas", itens: [{ label: "Vendas", path: "/admin/vendas", icon: IconePilha }] },
      {
        id: "rastreio",
        titulo: "Medição",
        itens: [
          // as abas do Rastreio ficam só no topo da tela (pedido do dono)
          {
            label: "Rastreio",
            path: "/admin/rastreio",
            icon: IconeCone,
            cor: "laranja",
            dobra: true,
            filhos: [{ label: "Trackeamento", path: "/admin/trackeamento", icon: IconeMegafone, cor: "azul" }],
          },
        ],
      },
    ],
  },
  {
    id: "usuarios",
    label: "Usuários",
    icon: IconePessoa,
    secoes: [
      {
        id: "usuarios",
        itens: [
          { label: "Ativos", path: "/admin/usuarios", aba: "ativos", padrao: true, icon: IconeCerto },
          { label: "Em risco", path: "/admin/usuarios", aba: "risco", icon: IconeFogo },
          { label: "Assinatura vencida", path: "/admin/usuarios", aba: "vencida", icon: IconeCiclo },
          { label: "Sem plano", path: "/admin/usuarios", aba: "sem_plano", icon: IconePorca },
          { label: "Todos", path: "/admin/usuarios", aba: "todos", icon: IconePessoa, contador: "contasNovas" },
        ],
      },
      {
        id: "investigar",
        titulo: "Investigar conta",
        itens: [
          { label: "Consulta", path: "/admin/consulta", icon: IconeOlho },
          { label: "Evidências", path: "/admin/evidencias", icon: IconeDocumento },
        ],
      },
    ],
  },
  {
    id: "financeiro",
    label: "Financeiro",
    icon: IconePilha,
    contador: "reembolsos",
    secoes: [
      {
        id: "reembolsos",
        titulo: "Reembolsos",
        itens: [
          { label: "Pedidos recentes", path: "/admin/reembolsos", aba: "pending", padrao: true, icon: IconeEnvelope, contador: "reembolsos" },
          { label: "Em processo", path: "/admin/reembolsos", aba: "processing", icon: IconeCiclo },
          { label: "Ativos elegíveis", path: "/admin/reembolsos", aba: "eligible", icon: IconeBrilho },
          { label: "Reembolsados", path: "/admin/reembolsos", aba: "approved", icon: IconeCerto },
          { label: "Recusados", path: "/admin/reembolsos", aba: "rejected", icon: IconeXis },
        ],
      },
      {
        id: "afiliados",
        titulo: "Afiliados",
        itens: [
          { label: "Aprovados", path: "/admin/comissoes", aba: "approved", padrao: true, icon: IconePessoa },
          { label: "Solicitações", path: "/admin/comissoes", aba: "applications", icon: IconeDocumento },
          { label: "Saques", path: "/admin/comissoes", aba: "withdrawals", icon: IconePilha },
        ],
      },
      {
        id: "carteira",
        titulo: "Compra na C7",
        itens: [
          {
            label: "Carteira C7",
            path: "/admin/carteira-c7",
            icon: IconeCone,
            filhos: [
              { label: "Resumo", path: "/admin/carteira-c7", aba: "resumo", padrao: true, icon: IconePizza, cor: "laranja" },
              { label: "Reembolsos de pedidos", path: "/admin/carteira-c7", aba: "pedidos", icon: IconeCiclo, cor: "rosa" },
              { label: "Créditos da C7", path: "/admin/carteira-c7", aba: "creditos", icon: IconeCerto, cor: "verde" },
              { label: "Saques e PIX", path: "/admin/carteira-c7", aba: "reembolsos", icon: IconeModulos, cor: "azul" },
              { label: "Saldos", path: "/admin/carteira-c7", aba: "saldos", icon: IconeOlho, cor: "verde" },
              { label: "Livro-caixa", path: "/admin/carteira-c7", aba: "livro", icon: IconePagina, cor: "rosa" },
              { label: "Saques da C7", path: "/admin/carteira-c7", aba: "saques", icon: IconePilha, cor: "laranja" },
              { label: "Lançamento", path: "/admin/carteira-c7", aba: "lancamento", icon: IconeFogo, cor: "azul" },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "catalogo",
    label: "Catálogo",
    icon: IconeLivro,
    secoes: [
      {
        id: "ligacao",
        itens: [
          {
            label: "Ligação C7",
            path: "/admin/catalogo-c7",
            icon: IconeCone,
            filhos: [
              { label: "Em revisão", path: "/admin/catalogo-c7", aba: "revisao", padrao: true, icon: IconeLapis, cor: "laranja" },
              { label: "Por variação", path: "/admin/catalogo-c7", aba: "variacao", icon: IconeModulos, cor: "azul" },
              { label: "Ligados", path: "/admin/catalogo-c7", aba: "ligados", icon: IconeCerto, cor: "verde" },
            ],
          },
        ],
      },
      {
        id: "fornecedores",
        titulo: "Outros fornecedores",
        itens: [{ label: "AliExpress", path: "/admin/aliexpress", icon: IconePasta }],
      },
    ],
  },
  {
    id: "automacao",
    label: "Automação",
    icon: IconeBrilho,
    secoes: [
      {
        id: "assistente",
        itens: [
          {
            label: "Assistente IA",
            path: "/admin/assistente-ia",
            icon: IconeBrilho,
            filhos: [
              { label: "Pendentes", path: "/admin/assistente-ia", aba: "abertos", padrao: true, icon: IconeCiclo, cor: "laranja" },
              { label: "Resolvidos", path: "/admin/assistente-ia", aba: "resolvido", icon: IconeCerto, cor: "verde" },
            ],
          },
        ],
      },
      {
        id: "bot",
        titulo: "Pedidos",
        itens: [{ label: "Automação BOT", path: "/admin/automacao-bot", icon: IconePorca }],
      },
    ],
  },
];

/** Quantas áreas ficam acima do tracinho. */
export const AREAS_PRINCIPAIS = 2;

export const linkDoItem = (item: AdminItem) =>
  item.aba && !item.padrao ? `${item.path}?aba=${item.aba}` : item.path;

/** O item da tela e da aba abertas agora. */
export const itemAberto = (item: AdminItem, pathname: string, aba: string | null) => {
  if (item.atalho || pathname.replace(/\/$/, "") !== item.path) return false;
  if (!item.aba) return true;
  return aba === item.aba || (!!item.padrao && aba === null);
};

export const itensDaSecao = (secao: AdminSecao) => secao.itens.flatMap((item) => [item, ...(item.filhos ?? [])]);

/** Tira os atalhos sem nada pendente; seção que fica vazia não aparece. */
export const secoesVisiveis = (area: AdminArea, contadores: Record<AdminContador, number>) =>
  area.secoes
    .map((secao) => ({
      ...secao,
      itens: secao.itens.filter((item) => !item.atalho || !item.contador || contadores[item.contador] > 0),
    }))
    .filter((secao) => secao.itens.length > 0);

/** Área da página aberta; página fora do menu cai no Início. */
export const areaDaRota = (pathname: string) => {
  const path = pathname.replace(/\/$/, "");
  return (
    ADMIN_AREAS.find((area) => area.secoes.some((secao) => itensDaSecao(secao).some((item) => !item.atalho && item.path === path))) ??
    ADMIN_AREAS[0]
  );
};

/** Quanto do dia já passou em Belém, o fuso que o painel usa para "hoje". */
export const diaEmBelem = (now: number) => {
  const partes = new Intl.DateTimeFormat("en-GB", {
    timeZone: "America/Belem",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(now));
  const valor = (tipo: string) => Number(partes.find((parte) => parte.type === tipo)?.value ?? 0);
  const passados = valor("hour") * 60 + valor("minute");
  const faltam = 1440 - passados;
  return { porcento: (passados / 1440) * 100, faltam: faltam >= 60 ? `${Math.floor(faltam / 60)} h` : `${faltam} min` };
};
