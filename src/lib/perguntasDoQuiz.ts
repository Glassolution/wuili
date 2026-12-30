import { BadgeCheck, CircleDashed, Cpu, HeartPulse, Home, MoreHorizontal, Shirt, Sparkles, type LucideIcon } from "lucide-react";

/*
  Onboarding curto da Velo (3 perguntas).

  Antes eram 7 perguntas antes de ver qualquer produto. Ficaram só as que mudam
  a experiência agora:
    1. nome    — como a pessoa quer ser chamada (saudação no painel)
    2. mercadoLivre — única resposta que muda o caminho seguinte
    3. nicho   — opcional, personaliza o catálogo

  As outras perguntas do quiz antigo (perfil, produtos, dificuldade,
  metodoAtual) não sumiram do produto: passaram para um convite discreto no
  painel, depois da primeira publicação (src/components/dashboard/PerfilPerguntaCard.tsx).
  "Como conheceu a Velo" saiu de vez — a origem real já é capturada no cadastro.

  Os `id`/`value` são lidos por src/lib/perfilDoQuiz.ts: mude só textos e ícones
  sem revisar lá.
*/

type Option = {
  value: string;
  label: string;
  description?: string;
  icon: LucideIcon;
};

export type ChoiceQuestion = {
  kind: "choice";
  id: string;
  label: string;
  subtitle: string;
  optional?: boolean;
  options: Option[];
};

export type TextQuestion = {
  kind: "text";
  id: string;
  label: string;
  subtitle: string;
  placeholder: string;
};

export type Question = ChoiceQuestion | TextQuestion;

export const QUESTIONS: Question[] = [
  {
    kind: "text",
    id: "nome",
    label: "Como podemos te chamar?",
    subtitle: "Só o primeiro nome, para a Velo falar com você.",
    placeholder: "Seu primeiro nome",
  },
  {
    kind: "choice",
    id: "mercadoLivre",
    label: "Você já vende no Mercado Livre?",
    subtitle: "Isso muda o caminho que vamos te mostrar.",
    options: [
      { value: "sim", label: "Sim, já tenho conta", description: "Mesmo que ainda não tenha vendido", icon: BadgeCheck },
      { value: "nao", label: "Ainda não tenho", description: "Tudo bem, te mostro como criar", icon: CircleDashed },
    ],
  },
  {
    kind: "choice",
    id: "nicho",
    label: "O que você gostaria de vender?",
    subtitle: "Escolha uma categoria. Dá para mudar depois.",
    optional: true,
    options: [
      // "Ainda não sei" grava "geral", a resposta mais comum, tratada pela vitrine.
      { value: "geral", label: "Ainda não sei", icon: CircleDashed },
      { value: "beleza", label: "Beleza e cuidados", icon: Sparkles },
      { value: "moda", label: "Moda e acessórios", icon: Shirt },
      { value: "tech", label: "Eletrônicos", icon: Cpu },
      { value: "casa", label: "Casa e cozinha", icon: Home },
      { value: "saude", label: "Saúde e fitness", icon: HeartPulse },
      { value: "outro", label: "Outra coisa", icon: MoreHorizontal },
    ],
  },
];
