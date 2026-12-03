import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useNavigate } from "react-router-dom";
import {
  Gift,
  Link2,
  Mail,
  Package,
  Percent,
  Rocket,
  Search,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Tag,
  TrendingUp,
  Trophy,
  Truck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react";
import InviteFriendModal from "@/components/dashboard/InviteFriendModal";
import { useContaNoPainel } from "@/lib/contaNoPainel";
import agenteLua from "@/assets/agentes/lua.png";
import agenteCubo from "@/assets/agentes/cubo.png";
import agenteFolha from "@/assets/agentes/folha.png";
import agenteSino from "@/assets/agentes/sino.png";
import { PLAN_DISCOUNTS_ENABLED } from "../../../supabase/functions/_shared/planCatalog";

/*
  Cards no pé da sidebar (26/11/2026), no modelo da referência "Connect your
  apps" que o dono mandou: card branco com o topo em degradê pastel, uma fileira
  de cinco quadradinhos brancos (o do meio maior, com a etiqueta escura em cima
  e o cursor), e embaixo título, texto e dois botões: o preto faz a ação do card
  e "Fechar" esconde aquele card nesta visita (o próximo aparece; fechados todos,
  o bloco some). Passa sozinho a cada 7 s (para no hover, no foco e com
  "reduzir movimento"). Cada card leva a uma função real da Velo.
*/

type Icone = { tipo: "imagem"; src: string; ajuste?: number } | { tipo: "icone"; Icone: LucideIcon };

type Card = {
  id: string;
  titulo: string;
  texto: string;
  /** Texto do botão preto. */
  botao: string;
  /** Etiqueta escura em cima do ícone do meio. */
  dica: string;
  acao: () => void;
  /** Ícone do meio (maior). */
  centro: Icone;
  /** Dois ícones à esquerda e dois à direita do meio. */
  lados: [Icone, Icone, Icone, Icone];
};

const DURACAO_MS = 7000;
const FECHADOS_KEY = "velo:sidebar:cards-fechados";

const lerFechados = (): string[] => {
  try {
    const valor: unknown = JSON.parse(window.sessionStorage.getItem(FECHADOS_KEY) ?? "[]");
    return Array.isArray(valor) ? valor.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
};

const Quadradinho = ({ icone, grande }: { icone: Icone; grande?: boolean }) => (
  <span className={grande ? "velo-cards-tile velo-cards-tile-grande" : "velo-cards-tile"}>
    {icone.tipo === "imagem" ? (
      <img
        src={icone.src}
        alt=""
        draggable={false}
        className="select-none object-contain"
        style={{ width: `${icone.ajuste ?? 62}%`, height: `${icone.ajuste ?? 62}%` }}
      />
    ) : (
      <icone.Icone aria-hidden="true" size={grande ? 22 : 17} strokeWidth={2} />
    )}
  </span>
);

// Cursor preto com borda branca, apontando para o ícone do meio (como na referência).
const Cursor = () => (
  <svg className="velo-cards-cursor" width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
    <path
      d="M3.2 2.4l10.4 5.2c.5.25.45.98-.08 1.15l-4.07 1.32-1.32 4.07c-.17.53-.9.58-1.15.08z"
      fill="#111"
      stroke="#fff"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
  </svg>
);

type Props = {
  /** Card do plano (teste ativo ou sem plano), quando faz sentido mostrar. */
  cardDoPlano?: { titulo: string; texto: string; acao: () => void } | null;
};

const CardsDaSidebar = ({ cardDoPlano }: Props) => {
  const navigate = useNavigate();
  const { ehAdmin } = useContaNoPainel();
  const reduzir = !!useReducedMotion();
  const [atual, setAtual] = useState(0);
  const [parado, setParado] = useState(false);
  const [fechados, setFechados] = useState<string[]>(lerFechados);
  const [convidarAberto, setConvidarAberto] = useState(false);

  const todos: Card[] = [
    ...(cardDoPlano
      ? [
          {
            id: "plano",
            titulo: cardDoPlano.titulo,
            texto: cardDoPlano.texto,
            botao: "Ver planos",
            dica: "Escolher plano",
            acao: cardDoPlano.acao,
            centro: { tipo: "icone", Icone: Trophy },
            lados: [
              { tipo: "icone", Icone: Star },
              { tipo: "icone", Icone: Rocket },
              { tipo: "icone", Icone: Sparkles },
              { tipo: "icone", Icone: TrendingUp },
            ],
          } satisfies Card,
        ]
      : []),
    {
      id: "integracoes",
      titulo: "Conecte o Mercado Livre",
      texto: "Publique produtos e receba seus pedidos direto na Velo.",
      botao: "Conectar",
      dica: "Conectar Mercado Livre",
      acao: () => navigate("/dashboard/configuracoes?tab=Integrações"),
      centro: { tipo: "imagem", src: "/brand/mercado-livre.png", ajuste: 100 },
      lados: [
        { tipo: "imagem", src: "/logo.png", ajuste: 60 },
        { tipo: "icone", Icone: Link2 },
        { tipo: "icone", Icone: Package },
        { tipo: "icone", Icone: ShoppingCart },
      ],
    },
    {
      id: "agentes",
      titulo: "Conheça os agentes",
      texto: "Eles criam, editam e publicam o site da sua loja.",
      botao: "Conhecer",
      dica: "Ver os agentes",
      acao: () => navigate("/dashboard/projetos"),
      centro: { tipo: "imagem", src: agenteCubo, ajuste: 74 },
      lados: [
        { tipo: "imagem", src: agenteLua, ajuste: 74 },
        { tipo: "imagem", src: agenteSino, ajuste: 74 },
        { tipo: "imagem", src: agenteFolha, ajuste: 74 },
        { tipo: "icone", Icone: Sparkles },
      ],
    },
    {
      id: "catalogo",
      titulo: "Explore o catálogo",
      texto: "Produtos de fornecedores brasileiros, prontos para importar e publicar.",
      botao: "Explorar",
      dica: "Abrir o catálogo",
      acao: () => navigate("/dashboard/catalogo"),
      centro: { tipo: "icone", Icone: ShoppingBag },
      lados: [
        { tipo: "icone", Icone: Tag },
        { tipo: "icone", Icone: Search },
        { tipo: "icone", Icone: TrendingUp },
        { tipo: "icone", Icone: Truck },
      ],
    },
    {
      id: "indique",
      titulo: "Convide um amigo",
      texto: "Quando ele assinar um plano, vocês dois ganham 15% de desconto.",
      botao: "Convidar",
      dica: "Indique e ganhe",
      acao: () => setConvidarAberto(true),
      centro: { tipo: "icone", Icone: Gift },
      lados: [
        { tipo: "icone", Icone: UserPlus },
        { tipo: "icone", Icone: Mail },
        { tipo: "icone", Icone: Users },
        { tipo: "icone", Icone: Percent },
      ],
    },
  ];

  // "Conheça os agentes" leva à criação do site da loja, que está só para
  // admins enquanto é ajustada (28/11/2026).
  const cards = todos.filter((c) => !fechados.includes(c.id) && (ehAdmin || c.id !== "agentes") && (PLAN_DISCOUNTS_ENABLED || c.id !== "indique"));
  const total = cards.length;
  const indice = total ? atual % total : 0;
  const card = total ? cards[indice] : null;
  const rodando = total > 1 && !parado && !reduzir;

  // Passa para o próximo card; o tempo recomeça a cada troca.
  useEffect(() => {
    if (!rodando) return;
    const id = window.setTimeout(() => setAtual((n) => n + 1), DURACAO_MS);
    return () => window.clearTimeout(id);
  }, [indice, rodando]);

  const fechar = (id: string) => {
    const proximos = [...fechados, id];
    setFechados(proximos);
    try {
      window.sessionStorage.setItem(FECHADOS_KEY, JSON.stringify(proximos));
    } catch {
      // Sem armazenamento, o card só volta ao recarregar a página.
    }
  };

  // No body: dentro da sidebar (que anima com transform) o modal fixo ficaria preso.
  const convite = createPortal(<InviteFriendModal open={convidarAberto} onClose={() => setConvidarAberto(false)} />, document.body);

  if (!card) return convite;

  const [esquerda1, esquerda2, direita1, direita2] = card.lados;

  return (
    <section
      aria-roledescription="carrossel"
      aria-label="Novidades da Velo"
      className="velo-cards"
      onMouseEnter={() => setParado(true)}
      onMouseLeave={() => setParado(false)}
      onFocus={() => setParado(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setParado(false);
      }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.div
          key={card.id}
          initial={reduzir ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={reduzir ? { opacity: 0 } : { opacity: 0, y: -6 }}
          transition={{ duration: reduzir ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="velo-cards-arte" aria-hidden="true">
            <div className="velo-cards-fileira">
              <Quadradinho icone={esquerda1} />
              <Quadradinho icone={esquerda2} />
              <span className="velo-cards-meio">
                <span className="velo-cards-dica">{card.dica}</span>
                <Quadradinho icone={card.centro} grande />
                <Cursor />
              </span>
              <Quadradinho icone={direita1} />
              <Quadradinho icone={direita2} />
            </div>
          </div>
          <div className="velo-cards-corpo">
            <p className="velo-cards-titulo">{card.titulo}</p>
            <p className="velo-cards-texto">{card.texto}</p>
            <div className="velo-cards-botoes">
              <button type="button" className="velo-cards-botao velo-cards-botao-principal" onClick={card.acao}>
                {card.botao}
              </button>
              <button
                type="button"
                className="velo-cards-botao"
                aria-label={`Fechar o card ${card.titulo}`}
                onClick={() => fechar(card.id)}
              >
                Fechar
              </button>
            </div>
          </div>
        </motion.div>
      </AnimatePresence>
      {convite}
    </section>
  );
};

export default CardsDaSidebar;
