import { type MouseEvent as CliqueReact, type PointerEvent as PonteiroReact, type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BadgeCheck,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Clock,
  FileText,
  Flame,
  GraduationCap,
  Headphones,
  Image,
  LayoutTemplate,
  Link2,
  Lightbulb,
  Menu,
  Newspaper,
  Package,
  Percent,
  Receipt,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Tag,
  Truck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { RostoDoTilo } from "@/components/tilo/RostoDoTilo";

/*
  Faixa e cabeçalho da landing, 30/12/2026 (celular em 31/12, classes `max-sm:`) (pedido do dono: "deixe
  como na imagem 2", o topo da tradelle.io/pt). Medidas e cores lidas na página deles.

  A faixa deles anuncia "-50%" com contagem. A Velo não tem oferta valendo (a de boas-vindas
  está com `ativa: false` em `ofertaBoasVindas.ts`), então a nossa traz o que vale sempre:
  7 dias de garantia, sem fidelidade. Quando houver oferta de verdade, é só trocar `FAIXA`.

  Todo item de menu leva a uma página pública que existe (artigos da Central de Ajuda).
*/

const FAIXA = {
  destaque: "Garantia Velo",
  selo: "7 dias",
  texto: "para conhecer a plataforma",
  rotulo: "Plano mensal",
  quadros: ["sem fidelidade", "cancele quando quiser"],
  botao: "Conheça os planos",
};
const CHAVE_FAIXA_FECHADA = "velo_faixa_topo_fechada";
const PAGINA_DE_PLANOS = "/ajuda/pagamentos-e-planos/planos-velo";

type Item = { titulo: string; texto: string; para: string; Icone: LucideIcon; cor?: keyof typeof CORES };
type Coluna = { titulo: string; itens: Item[] };
type MenuDoTopo = { id: string; rotulo: string; largura: number; colunas: Coluna[]; lateral?: Coluna };

const CORES = {
  rosa: "bg-[rgb(255,232,245)] text-[rgb(214,51,132)]",
  laranja: "bg-[rgb(255,240,222)] text-[rgb(217,119,6)]",
  verdeAgua: "bg-[rgb(221,246,243)] text-[rgb(13,148,136)]",
  amarelo: "bg-[rgb(255,247,214)] text-[rgb(180,130,0)]",
  azul: "bg-[rgb(226,240,255)] text-[rgb(0,113,245)]",
  vermelho: "bg-[rgb(255,236,232)] text-[rgb(220,80,60)]",
  lilas: "bg-[rgb(240,234,255)] text-[rgb(124,77,219)]",
  verde: "bg-[rgb(226,247,230)] text-[rgb(34,150,80)]",
} as const;

const MENUS: MenuDoTopo[] = [
  {
    id: "funcionalidades",
    rotulo: "Funcionalidades",
    largura: 1180,
    colunas: [
      {
        titulo: "Encontre produtos",
        itens: [
          { titulo: "Catálogo", texto: "Fornecedores brasileiros", para: "/ajuda/catalogo-e-produtos/como-escolher-produto", Icone: ShoppingBag, cor: "azul" },
          { titulo: "Produtos em alta", texto: "Por demanda e margem", para: "/ajuda/catalogo-e-produtos/produtos-em-alta", Icone: Flame, cor: "laranja" },
          { titulo: "Preço sugerido", texto: "Veja o custo e a sobra antes", para: "/ajuda/catalogo-e-produtos/preco-sugerido-e-sobra-bruta", Icone: Tag, cor: "verde" },
          { titulo: "Fotos conferidas", texto: "Como a Velo confere as imagens", para: "/ajuda/catalogo-e-produtos/validacao-de-fotos", Icone: Camera, cor: "rosa" },
        ],
      },
      {
        titulo: "Crie com IA",
        itens: [
          { titulo: "Anúncio pronto", texto: "Título e descrição feitos com IA", para: "/ajuda/aprenda-a-vender/como-fazer-um-bom-anuncio", Icone: Sparkles, cor: "lilas" },
          { titulo: "Imagens com IA", texto: "Fotos novas sem estúdio", para: "/ajuda/ferramentas-de-ia/imagens-com-ia", Icone: Image, cor: "verdeAgua" },
          { titulo: "Página de vendas", texto: "Uma página só do seu produto", para: "/ajuda/ferramentas-de-ia/paginas-de-venda-com-ia", Icone: LayoutTemplate, cor: "amarelo" },
          { titulo: "Influencer de IA", texto: "Um rosto para os seus produtos", para: "/ajuda/ferramentas-de-ia/influencers-de-ia", Icone: Users, cor: "vermelho" },
        ],
      },
      {
        titulo: "Venda e envie",
        itens: [
          { titulo: "Mercado Livre", texto: "Conecte a conta e publique", para: "/ajuda/mercado-livre/conectar-conta", Icone: Link2, cor: "amarelo" },
          { titulo: "Entrega", texto: "O fornecedor embala e envia", para: "/ajuda/primeiros-passos/quem-entrega", Icone: Truck, cor: "azul" },
          { titulo: "Depois da venda", texto: "O que fazer com cada pedido", para: "/ajuda/pos-venda/pos-venda-fluxo", Icone: Package, cor: "laranja" },
          { titulo: "Rastreio", texto: "Acompanhe o envio do pedido", para: "/ajuda/pos-venda/rastreio-atraso", Icone: Clock, cor: "lilas" },
        ],
      },
    ],
    lateral: {
      titulo: "Entenda antes",
      itens: [
        { titulo: "Como a Velo funciona", texto: "Do catálogo ao envio", para: "/ajuda/primeiros-passos/como-a-velo-funciona", Icone: Lightbulb },
        { titulo: "Quanto custa vender", texto: "Todos os custos na ponta", para: "/ajuda/pagamentos-e-planos/quanto-custa-vender", Icone: Wallet },
        { titulo: "Como calcular a margem", texto: "A conta de cada produto", para: "/ajuda/aprenda-a-vender/como-calcular-margem", Icone: Percent },
        { titulo: "Tarifas do Mercado Livre", texto: "O que o canal cobra", para: "/ajuda/mercado-livre/tarifas-mercado-livre", Icone: Receipt },
      ],
    },
  },
  {
    id: "solucoes",
    rotulo: "Soluções",
    largura: 1000,
    colunas: [
      {
        titulo: "Para quem está começando",
        itens: [
          { titulo: "Primeira venda", texto: "O passo a passo completo", para: "/ajuda/primeiros-passos/checklist-primeira-venda", Icone: BadgeCheck, cor: "verde" },
          { titulo: "O que é dropshipping", texto: "Vender sem ter estoque", para: "/ajuda/aprenda-a-vender/o-que-e-dropshipping", Icone: Lightbulb, cor: "amarelo" },
          { titulo: "CPF ou CNPJ", texto: "Como dá para vender", para: "/ajuda/primeiros-passos/vender-cpf-cnpj", Icone: FileText, cor: "azul" },
        ],
      },
      {
        titulo: "Para quem já vende",
        itens: [
          { titulo: "Já tenho loja no Mercado Livre", texto: "Use a Velo na conta que você tem", para: "/ajuda/primeiros-passos/ja-tenho-loja-ml", Icone: Store, cor: "laranja" },
          { titulo: "Mais de uma conta", texto: "Onde ficam os seus anúncios", para: "/ajuda/mercado-livre/varias-contas-ml", Icone: Users, cor: "lilas" },
          { titulo: "Reputação", texto: "Como funciona no Mercado Livre", para: "/ajuda/aprenda-a-vender/reputacao-mercado-livre", Icone: Star, cor: "rosa" },
        ],
      },
    ],
    lateral: {
      titulo: "Dúvidas comuns",
      itens: [
        { titulo: "Quando vou vender?", texto: "O que esperar no começo", para: "/ajuda/primeiros-passos/quando-vou-vender", Icone: Clock },
        { titulo: "Pago o fornecedor antes?", texto: "Quando sai o dinheiro", para: "/ajuda/pos-venda/pagar-fornecedor-antes", Icone: Wallet },
        { titulo: "De onde vêm os itens?", texto: "Origem e fotos", para: "/ajuda/primeiros-passos/origem-produtos-fotos", Icone: Package },
      ],
    },
  },
  {
    id: "recursos",
    rotulo: "Recursos",
    largura: 920,
    colunas: [
      {
        titulo: "Aprendizado e suporte",
        itens: [
          { titulo: "Aprenda a vender", texto: "Guias para quem começa", para: "/ajuda/aprenda-a-vender", Icone: GraduationCap, cor: "verdeAgua" },
          { titulo: "Glossário", texto: "Os termos explicados", para: "/ajuda/conta-e-suporte/glossario", Icone: BookOpen, cor: "azul" },
          { titulo: "Suporte humano", texto: "Como falar com a equipe", para: "/ajuda/conta-e-suporte/falar-com-suporte", Icone: Headphones, cor: "lilas" },
        ],
      },
      {
        titulo: "Velo",
        itens: [
          { titulo: "Novidades", texto: "O que mudou na plataforma", para: "/ajuda/conta-e-suporte/novidades-velo", Icone: Newspaper, cor: "verde" },
          { titulo: "Reembolso", texto: "Como pedir em até 7 dias", para: "/ajuda/pagamentos-e-planos/pedir-reembolso", Icone: RotateCcw, cor: "rosa" },
          { titulo: "Termos de serviço", texto: "As regras de uso", para: "/termos-de-servico", Icone: FileText, cor: "vermelho" },
        ],
      },
    ],
  },
];

/* ───────── Peças ───────── */

const BOTAO_DO_MENU =
  "h-10 rounded-[8px] px-3 text-[15px] font-medium transition-colors duration-150 hover:bg-[rgba(0,31,68,.06)] hover:text-[rgb(0,98,214)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[rgb(0,113,245)]";

export function BandeiraRedonda() {
  return (
    <span aria-hidden="true" className="block size-5 overflow-hidden rounded-full shadow-[0_0_0_1px_rgba(0,31,68,.12)]">
      <svg viewBox="0 0 20 20" width="20" height="20" className="block">
        <rect width="20" height="20" fill="#6DA544" />
        <path d="M10 3.6 18.2 10 10 16.4 1.8 10Z" fill="#FFDA44" />
        <circle cx="10" cy="10" r="3.4" fill="#F0F0F0" />
        <path d="M8.3 9.7c-.6 0-1.1.1-1.7.3a3.4 3.4 0 0 0 6.2 1.9 5.9 5.9 0 0 0-4.5-2.2Zm5 1.1a3.4 3.4 0 0 0-6.5-2 7.6 7.6 0 0 1 6.5 2Z" fill="#0052B4" />
      </svg>
    </span>
  );
}

const Seta = ({ aberta }: { aberta: boolean }) => (
  <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform duration-200 ${aberta ? "rotate-180" : "opacity-70"}`} strokeWidth={2} />
);

const TituloDaColuna = ({ children }: { children: ReactNode }) => (
  <p className="border-b border-[rgb(238,242,247)] pb-[9px] text-[11px] font-semibold uppercase leading-[15.4px] tracking-[0.77px] text-[rgb(89,109,133)]">{children}</p>
);

function LinkDoMenu({ item, aoEscolher }: { item: Item; aoEscolher: () => void }) {
  const naLateral = !item.cor;
  return (
    <Link
      to={item.para}
      onClick={aoEscolher}
      className={`flex items-center gap-[11px] rounded-[10px] px-2 py-[7px] text-left transition-colors duration-150 ${naLateral ? "hover:bg-[rgba(0,31,68,.05)]" : "hover:bg-[rgb(244,247,252)]"}`}
    >
      <span
        aria-hidden="true"
        className={
          naLateral
            ? "grid size-8 shrink-0 place-items-center rounded-[8.5px] border border-[rgba(0,31,68,.08)] bg-white text-[rgb(76,99,126)] shadow-[0_1px_2px_rgba(0,31,68,.04)]"
            : `grid size-[38px] shrink-0 place-items-center rounded-[10px] shadow-[inset_0_1px_0_rgba(255,255,255,.72),0_1px_2px_rgba(0,31,68,.05)] ${CORES[item.cor!]}`
        }
      >
        <item.Icone className={naLateral ? "size-[15px]" : "size-[19px]"} strokeWidth={1.9} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-semibold leading-[19px] text-[rgb(0,31,68)] xl:truncate">{item.titulo}</span>
        <span className="mt-px block truncate text-[12.5px] leading-[17px] text-[rgb(77,98,124)]">{item.texto}</span>
      </span>
      {naLateral ? <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-[rgb(89,109,133)]" strokeWidth={2} /> : null}
    </Link>
  );
}

function ListaDaColuna({ coluna, aoEscolher }: { coluna: Coluna; aoEscolher: () => void }) {
  return (
    <div className="min-w-0 flex-1">
      <TituloDaColuna>{coluna.titulo}</TituloDaColuna>
      <ul className="mt-1.5 space-y-0.5">
        {coluna.itens.map((item) => (
          <li key={item.para}><LinkDoMenu item={item} aoEscolher={aoEscolher} /></li>
        ))}
      </ul>
    </div>
  );
}

/* ───────── Faixa de cima ───────── */

function FaixaDoTopo() {
  const [fechada, setFechada] = useState(() => {
    try {
      return window.sessionStorage.getItem(CHAVE_FAIXA_FECHADA) === "1";
    } catch {
      return false;
    }
  });
  if (fechada) return null;
  return (
    <aside
      aria-label="Garantia da Velo"
      className="relative bg-[rgb(7,23,47)] text-white"
      style={{
        backgroundImage:
          "radial-gradient(circle at 6% 0, rgba(0,165,250,.28), transparent 40%), radial-gradient(circle at 92% 0, rgba(0,218,254,.34), transparent 36%), radial-gradient(circle at 76% 125%, rgba(0,113,245,.48), transparent 46%), linear-gradient(rgb(7,23,47), rgb(4,13,29))",
      }}
    >
      <div className="mx-auto flex h-[46px] max-w-[1240px] items-center justify-center gap-4 px-12 text-[14px] max-sm:h-auto max-sm:flex-col max-sm:items-stretch max-sm:gap-[7px] max-sm:px-3.5 max-sm:pb-[9px] max-sm:pt-[9px] max-sm:text-[13px] lg:gap-6">
        <p className="flex items-center gap-1.5 whitespace-nowrap font-medium max-sm:flex-wrap max-sm:gap-y-1 max-sm:pr-8">
          <span className="font-bold uppercase tracking-[1.12px] text-[rgb(126,232,255)]">{FAIXA.destaque}</span>
          <span className="inline-flex h-6 items-center rounded-full bg-[linear-gradient(90deg,rgb(0,165,250),rgb(0,218,254))] px-2 text-[13px] font-bold leading-none text-[rgb(0,31,68)]">{FAIXA.selo}</span>
          <span className="max-sm:w-full">{FAIXA.texto}</span>
        </p>
        <div className="flex items-center gap-[18px] whitespace-nowrap max-sm:justify-between max-sm:gap-2">
          <p className="hidden items-center gap-1 max-sm:flex lg:flex">
            <span className="mr-1 max-[359px]:hidden">{FAIXA.rotulo}</span>
            {FAIXA.quadros.map((quadro) => (
              <span key={quadro} className="inline-flex h-6 items-center rounded-[5px] bg-[rgba(0,165,250,.18)] px-[7px] text-[13px] font-semibold leading-none shadow-[inset_0_0_0_1px_rgba(0,218,254,.38)] max-sm:text-[12.2px] max-sm:last:hidden">{quadro}</span>
            ))}
          </p>
          <Link to={PAGINA_DE_PLANOS} className="inline-flex h-[31px] items-center rounded-[7px] bg-[rgb(0,218,254)] px-3.5 text-[13.5px] font-semibold leading-none text-[rgb(0,31,68)] transition-colors hover:bg-[rgb(92,232,255)] max-sm:px-3 max-sm:text-[12.8px]">
            {FAIXA.botao}
          </Link>
        </div>
      </div>
      <button
        type="button"
        aria-label="Fechar aviso"
        onClick={() => {
          setFechada(true);
          try {
            window.sessionStorage.setItem(CHAVE_FAIXA_FECHADA, "1");
          } catch {
            /* sem armazenamento, o aviso só volta no próximo carregamento */
          }
        }}
        className="absolute right-3 top-[7px] grid size-8 max-sm:right-1.5 max-sm:top-1 place-items-center rounded-[6px] text-white/85 transition-colors hover:bg-white/10 hover:text-white"
      >
        <X aria-hidden="true" className="size-3.5" strokeWidth={1.8} />
      </button>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-0.5 bg-[linear-gradient(90deg,rgba(0,113,245,.25)_0%,rgb(0,165,250)_28%,rgb(0,218,254)_50%,rgb(0,165,250)_72%,rgba(0,113,245,.25)_100%)]" />
    </aside>
  );
}

/* ───────── Cabeçalho ───────── */

type Props = {
  logo: ReactNode;
  solido: boolean;
  logado: boolean;
  aoComecar: () => void;
  aoEntrar: () => void;
  /** Rola até uma seção da página, pelo id. */
  irPara: (id: string) => void;
};

export function CabecalhoVitrine({ logo, solido, logado, aoComecar, aoEntrar, irPara }: Props) {
  // "funcionalidades" | "solucoes" | "recursos" | "pais" | "tudo" (gaveta do celular e do tablet) | null
  const [aberto, setAberto] = useState<string | null>(null);
  const [grupo, setGrupo] = useState<string | null>(null);
  const [alturaDaGaveta, setAlturaDaGaveta] = useState(0);
  const cabecalho = useRef<HTMLElement>(null);
  const espera = useRef(0);
  const fechar = () => setAberto(null);

  // Mouse abre ao passar e fecha com uma folga, para dar tempo de descer até o painel.
  const aoPassar = (id: string) => ({
    onPointerEnter: (evento: PonteiroReact) => {
      if (evento.pointerType !== "mouse") return;
      window.clearTimeout(espera.current);
      setAberto(id);
    },
    onPointerLeave: (evento: PonteiroReact) => {
      if (evento.pointerType !== "mouse") return;
      window.clearTimeout(espera.current);
      espera.current = window.setTimeout(fechar, 140);
    },
  });
  // Com o mouse o painel já abriu ao passar: o clique não pode fechar na cara da pessoa.
  const aoClicar = (id: string) => (evento: CliqueReact) => {
    const comMouse = (evento.nativeEvent as PointerEvent).pointerType === "mouse";
    setAberto((atual) => (atual === id && !comMouse ? null : id));
  };

  useEffect(() => {
    if (!aberto) return;
    const tecla = (evento: KeyboardEvent) => evento.key === "Escape" && setAberto(null);
    const fora = (evento: PointerEvent) => {
      if (!cabecalho.current?.contains(evento.target as Node)) setAberto(null);
    };
    document.addEventListener("keydown", tecla);
    document.addEventListener("pointerdown", fora);
    return () => {
      document.removeEventListener("keydown", tecla);
      document.removeEventListener("pointerdown", fora);
    };
  }, [aberto]);
  useEffect(() => () => window.clearTimeout(espera.current), []);

  // Gaveta do celular e do tablet: ocupa do cabeçalho até o pé da tela e trava a rolagem da página.
  const gaveta = aberto === "tudo";
  useEffect(() => {
    if (!gaveta) return;
    const medir = () => {
      setAlturaDaGaveta(window.innerHeight - (cabecalho.current?.getBoundingClientRect().bottom ?? 72));
      if (window.innerWidth >= 1024) setAberto(null);
    };
    medir();
    const raiz = document.documentElement;
    const anterior = raiz.style.overflow;
    raiz.style.overflow = "hidden";
    window.addEventListener("resize", medir);
    return () => {
      raiz.style.overflow = anterior;
      window.removeEventListener("resize", medir);
    };
  }, [gaveta]);

  const botaoAtivo = (id: string) => (aberto === id ? "bg-[rgba(0,31,68,.06)] text-[rgb(0,98,214)]" : "");
  const menuAberto = MENUS.find((menu) => menu.id === aberto);
  const painel = "velo-abre rounded-[16px] border border-[rgba(0,31,68,.09)] bg-white shadow-[0_4px_12px_rgba(0,31,68,.05),0_24px_56px_-12px_rgba(0,31,68,.16)]";
  const irParaSecao = (id: string) => {
    fechar();
    irPara(id);
  };

  return (
    <>
      <FaixaDoTopo />
      {/* Preso no alto ao rolar; a faixa de cima sobe com a página, como na referência. */}
      <header ref={cabecalho} className="velo-entra-topo sticky top-0 z-50 -mb-[72px] text-[15px] max-sm:-mb-14 text-[rgb(0,31,68)]">
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 border-b border-[rgb(227,232,239)] bg-white shadow-[0_1px_2px_rgba(0,31,68,.05),0_10px_28px_-12px_rgba(0,31,68,.14)] transition-opacity duration-200 ${
            solido || aberto ? "opacity-100" : "opacity-0"
          }`}
        />
        <div className="relative mx-auto flex h-[72px] max-w-[1240px] items-center px-4 max-sm:h-14 max-sm:px-3.5 sm:px-6">
          <button type="button" onClick={() => window.scrollTo({ top: 0 })} aria-label="Velo, voltar ao topo" className="shrink-0">
            {logo}
          </button>

          <nav aria-label="Principal" className="ml-6 hidden h-full items-center gap-0.5 lg:flex">
            {MENUS.map((menu) => (
              <div key={menu.id} className="flex h-full items-center" {...aoPassar(menu.id)}>
                <button type="button" aria-expanded={aberto === menu.id} aria-controls={`menu-${menu.id}`} onClick={aoClicar(menu.id)} className={`${BOTAO_DO_MENU} inline-flex items-center gap-1.5 ${botaoAtivo(menu.id)}`}>
                  {menu.rotulo}
                  <Seta aberta={aberto === menu.id} />
                </button>
              </div>
            ))}
            <button type="button" onClick={() => irParaSecao("tilo-ia")} className={BOTAO_DO_MENU}>Tilo IA</button>
            <Link to={PAGINA_DE_PLANOS} className={`${BOTAO_DO_MENU} inline-flex items-center`}>Preços</Link>
          </nav>

          <div className="ml-auto flex items-center gap-2 max-sm:gap-1.5">
            <div className="relative flex h-[72px] items-center max-sm:h-14 max-[349px]:hidden" {...aoPassar("pais")}>
              <button type="button" aria-label="Idioma: português do Brasil" aria-expanded={aberto === "pais"} onClick={aoClicar("pais")} className={`${BOTAO_DO_MENU} inline-flex items-center gap-1.5 !px-2.5 max-sm:h-9 max-sm:!px-1.5 ${botaoAtivo("pais")}`}>
                <BandeiraRedonda />
                <Seta aberta={aberto === "pais"} />
              </button>
              {aberto === "pais" ? (
                <div className={`${painel} absolute right-0 top-[76px] w-[260px] p-5 max-sm:left-1/2 max-sm:right-auto max-sm:top-[60px] max-sm:-ml-[110px] max-sm:w-[220px]`}>
                  <TituloDaColuna>Idioma</TituloDaColuna>
                  <p className="mt-2.5 flex h-10 items-center justify-between rounded-[8px] border border-[rgb(190,218,252)] bg-[rgb(238,245,255)] px-3 text-[14px] font-semibold text-[rgb(0,98,214)]">
                    Português (Brasil)
                    <Check aria-hidden="true" className="size-4" strokeWidth={2} />
                  </p>
                  <p className="mt-3 text-[12.5px] leading-[17px] text-[rgb(77,98,124)]">Preços em reais e fornecedores brasileiros.</p>
                </div>
              ) : null}
            </div>
            {!logado ? (
              <button type="button" onClick={aoEntrar} className={`${BOTAO_DO_MENU} font-semibold max-sm:hidden`}>Entrar</button>
            ) : null}
            <button type="button" onClick={aoComecar} className="velo-botao-azul pequeno h-10 whitespace-nowrap rounded-[8px] px-4 text-[15px] font-semibold text-white max-sm:h-9 max-sm:px-3 max-sm:text-[13.5px]">
              {logado ? "Ir para o painel" : "Começar agora"}
            </button>
            <button
              type="button"
              aria-label={gaveta ? "Fechar o menu" : "Abrir o menu"}
              aria-expanded={gaveta}
              onClick={() => setAberto(gaveta ? null : "tudo")}
              className="grid size-10 place-items-center rounded-[8px] border border-[rgba(0,31,68,.14)] bg-white max-sm:size-9 lg:hidden"
            >
              {gaveta ? <X aria-hidden="true" className="size-5" strokeWidth={1.8} /> : <Menu aria-hidden="true" className="size-5" strokeWidth={1.8} />}
            </button>
          </div>
        </div>

        {menuAberto ? (
          <>
            <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-full h-screen bg-[rgba(7,23,47,.14)]" />
            {/* O respiro de 4px em cima conta como parte do painel, para o mouse não "cair" no caminho. */}
            <div id={`menu-${menuAberto.id}`} className="absolute inset-x-4 top-full mx-auto pt-1" style={{ maxWidth: menuAberto.largura }} {...aoPassar(menuAberto.id)}>
              <div key={menuAberto.id} className={`${painel} overflow-hidden`}>
                <div className="flex">
                  {menuAberto.id === "recursos" ? (
                    <Link to="/ajuda" onClick={fechar} className="group/ajuda m-5 mr-0 w-[270px] shrink-0 overflow-hidden rounded-[12px] border border-[rgb(228,235,244)] xl:w-[310px]">
                      <span className="flex h-[126px] items-end justify-center pb-7 text-[#2563EB] bg-[linear-gradient(rgb(246,249,255),rgb(226,239,255))]">
                        <RostoDoTilo expressao="ideia" largura={82} className="transition-transform duration-300 group-hover/ajuda:-translate-y-1" />
                      </span>
                      <span className="block border-t border-[rgb(228,235,244)] px-4 py-3">
                        <span className="flex items-center justify-between text-[15px] font-semibold leading-5">Central de Ajuda <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.8} /></span>
                        <span className="mt-0.5 block truncate text-[12.5px] leading-[17px] text-[rgb(77,98,124)]">Tutoriais do cadastro ao envio</span>
                      </span>
                    </Link>
                  ) : null}
                  <div className="flex min-w-0 flex-1 gap-[18px] px-[22px] py-5">
                    {menuAberto.colunas.map((coluna) => <ListaDaColuna key={coluna.titulo} coluna={coluna} aoEscolher={fechar} />)}
                  </div>
                  {menuAberto.lateral ? (
                    <div className="flex w-[250px] shrink-0 border-l border-[rgb(228,235,244)] bg-[rgb(246,248,252)] px-5 py-5 xl:w-[300px]">
                      <ListaDaColuna coluna={menuAberto.lateral} aoEscolher={fechar} />
                    </div>
                  ) : null}
                </div>
                {menuAberto.id === "recursos" ? (
                  <Link to="/ajuda/primeiros-passos" onClick={fechar} className="flex w-full items-center gap-3 border-t border-[rgb(228,235,244)] bg-[rgb(246,248,252)] px-6 py-4 text-left">
                    <CircleHelp aria-hidden="true" className="size-6 shrink-0 text-[rgb(0,113,245)]" strokeWidth={1.7} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px] font-semibold leading-[19px]">Dúvidas de quem está começando</span>
                      <span className="block text-[12.5px] leading-[17px] text-[rgb(77,98,124)]">Estoque, conta no Mercado Livre, envio e valores</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[rgb(0,98,214)]">Ver respostas <ArrowRight aria-hidden="true" className="size-3.5" strokeWidth={2} /></span>
                  </Link>
                ) : null}
              </div>
            </div>
          </>
        ) : null}

        {gaveta ? (
          <div className="absolute inset-x-0 top-full flex flex-col bg-white" style={{ height: alturaDaGaveta || "calc(100vh - 72px)" }}>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pt-2 max-sm:px-4">
              {MENUS.map((menu) => {
                const expandido = grupo === menu.id;
                const colunas = menu.lateral ? [...menu.colunas, menu.lateral] : menu.colunas;
                return (
                  <div key={menu.id} className="border-b border-[rgb(227,232,239)]">
                    <button type="button" aria-expanded={expandido} onClick={() => setGrupo(expandido ? null : menu.id)} className="flex h-14 w-full items-center justify-between text-left text-[17px] font-semibold">
                      {menu.rotulo}
                      <Seta aberta={expandido} />
                    </button>
                    {expandido ? (
                      <div className="velo-abre grid grid-cols-2 gap-x-6 gap-y-5 pb-5 max-sm:grid-cols-1">
                        {colunas.map((coluna) => <ListaDaColuna key={coluna.titulo} coluna={coluna} aoEscolher={fechar} />)}
                      </div>
                    ) : null}
                  </div>
                );
              })}
              <button type="button" onClick={() => irParaSecao("tilo-ia")} className="flex h-14 w-full items-center border-b border-[rgb(227,232,239)] text-left text-[17px] font-semibold">Tilo IA</button>
              <Link to={PAGINA_DE_PLANOS} className="flex h-14 items-center border-b border-[rgb(227,232,239)] text-[17px] font-semibold">Preços</Link>
              <Link to="/ajuda" className="flex h-14 items-center text-[17px] font-semibold">Central de Ajuda</Link>
            </div>
            <div className="flex gap-3 border-t border-[rgb(227,232,239)] px-6 py-4 max-sm:px-4 max-sm:pb-[max(16px,env(safe-area-inset-bottom))]">
              {!logado ? (
                <button type="button" onClick={aoEntrar} className="h-[52px] flex-1 rounded-[8px] border border-[rgb(208,217,229)] bg-white text-[17px] font-semibold">Entrar</button>
              ) : null}
              <button type="button" onClick={aoComecar} className="velo-botao-azul h-[52px] flex-1 rounded-[8px] text-[17px] font-semibold text-white">
                {logado ? "Ir para o painel" : "Começar agora"}
              </button>
            </div>
          </div>
        ) : null}
      </header>
    </>
  );
}
