/* Conteúdo da tela /planos. Os números vêm de PLAN_LIMITS e os preços de
   planPricing: mudou lá, muda aqui. Só entra o que o lojista usa hoje no painel. */
import { PLAN_LIMITS, type LimitValue, type OperationalPlanLimits } from "@/lib/planLimits";
import type { VeloPaidPlanId } from "@/lib/planPricing";

export const ORDEM: VeloPaidPlanId[] = ["base", "pro", "business"];
export const DESTAQUE: VeloPaidPlanId = "pro";

export const PLANOS: Record<VeloPaidPlanId, { nome: string; frase: string; tituloDaLista: string; itens: string[] }> = {
  base: {
    nome: "Base",
    frase: "Para começar a vender no Mercado Livre sem comprar estoque.",
    tituloDaLista: "Incluído",
    itens: [
      "Catálogo de fornecedores brasileiros",
      "Título e descrição dos anúncios feitos pela IA",
      "Pedidos com o envio acompanhado até a entrega",
    ],
  },
  pro: {
    nome: "Pro",
    frase: "Para quem já fez as primeiras vendas e quer mais produtos no ar.",
    tituloDaLista: "Tudo do Base, e mais",
    itens: [
      "Publicação de vários anúncios de uma vez",
      "Anúncios com variação de cor e tamanho",
      "Estoque atualizado sozinho e suporte prioritário",
    ],
  },
  business: {
    nome: "Business",
    frase: "Para quem vive de vender e não quer limite de anúncios.",
    tituloDaLista: "Tudo do Pro, e mais",
    itens: ["Anúncios e publicações sem limite", "O maior volume de imagens e mensagens com IA", "Suporte dedicado"],
  },
};

type CampoNumerico = "products" | "productsPerMonth" | "aiImagesPerMonth" | "atlasMessagesPerDay";
type CampoSimNao = "bulkPublish" | "mlVariations" | "mlAutoSync" | "prioritySupport" | "dedicatedSupport";

const numero = (valor: LimitValue) => (valor === null ? "Ilimitado" : valor.toLocaleString("pt-BR"));

export const valorDoLimite = (campo: CampoNumerico, id: VeloPaidPlanId, unidade = "") => {
  const valor = PLAN_LIMITS[id][campo];
  return valor === null ? "Ilimitado" : `${numero(valor)}${unidade}`;
};

/** Tamanho da barra (0 a 100). "Ilimitado" enche a barra e o Pro fica em 60% dela. */
export const preenchimento = (campo: CampoNumerico, id: VeloPaidPlanId): number => {
  const valor = PLAN_LIMITS[id][campo];
  if (valor === null) return 100;
  const maior = PLAN_LIMITS.business[campo];
  const escala = maior ?? (PLAN_LIMITS.pro[campo] ?? valor) / 0.6;
  return Math.min(100, Math.max(8, Math.round((valor / escala) * 100)));
};

export const MEDIDORES: { campo: CampoNumerico; rotulo: string; unidade: string }[] = [
  { campo: "products", rotulo: "Anúncios ativos", unidade: "" },
  { campo: "productsPerMonth", rotulo: "Publicações novas", unidade: " / mês" },
  { campo: "aiImagesPerMonth", rotulo: "Imagens com IA", unidade: " / mês" },
  { campo: "atlasMessagesPerDay", rotulo: "Mensagens com o Tilo", unidade: " / dia" },
];

export type LinhaDaTabela =
  | { tipo: "numero"; rotulo: string; campo: CampoNumerico; unidade: string }
  | { tipo: "sim_nao"; rotulo: string; campo: CampoSimNao }
  | { tipo: "todos"; rotulo: string };

export const GRUPOS_DA_TABELA: { titulo: string; linhas: LinhaDaTabela[] }[] = [
  {
    titulo: "Mercado Livre",
    linhas: [
      { tipo: "numero", rotulo: "Anúncios ativos", campo: "products", unidade: " anúncios" },
      { tipo: "numero", rotulo: "Publicações novas", campo: "productsPerMonth", unidade: " por mês" },
      { tipo: "sim_nao", rotulo: "Publicar vários anúncios de uma vez", campo: "bulkPublish" },
      { tipo: "sim_nao", rotulo: "Variações de cor e tamanho", campo: "mlVariations" },
      { tipo: "sim_nao", rotulo: "Estoque atualizado sozinho", campo: "mlAutoSync" },
    ],
  },
  {
    titulo: "Catálogo e pedidos",
    linhas: [
      { tipo: "todos", rotulo: "Catálogo de fornecedores brasileiros" },
      { tipo: "todos", rotulo: "Custo e margem de cada produto" },
      { tipo: "todos", rotulo: "Pedidos com acompanhamento do envio" },
    ],
  },
  {
    titulo: "Inteligência artificial",
    linhas: [
      { tipo: "todos", rotulo: "Título e descrição dos anúncios" },
      { tipo: "numero", rotulo: "Mensagens com o Tilo", campo: "atlasMessagesPerDay", unidade: " por dia" },
      { tipo: "numero", rotulo: "Imagens com IA", campo: "aiImagesPerMonth", unidade: " por mês" },
    ],
  },
  {
    titulo: "Suporte",
    linhas: [
      { tipo: "todos", rotulo: "Atendimento da equipe Velo" },
      { tipo: "sim_nao", rotulo: "Prioridade no atendimento", campo: "prioritySupport" },
      { tipo: "sim_nao", rotulo: "Atendimento dedicado", campo: "dedicatedSupport" },
    ],
  },
];

/** A linha muda de um plano para o outro? (filtro "Mostrar só as diferenças") */
export const temDiferenca = (linha: LinhaDaTabela): boolean => {
  if (linha.tipo === "todos") return false;
  const valores = ORDEM.map((id) => (PLAN_LIMITS[id] as OperationalPlanLimits)[linha.campo]);
  return new Set(valores).size > 1;
};

export const PERGUNTAS: { pergunta: string; resposta: string }[] = [
  {
    pergunta: "Qual plano é o certo para mim?",
    resposta: `Se você ainda não vendeu, comece pelo Base: são até ${PLAN_LIMITS.base.products} anúncios no ar, com o Tilo ajudando a escolher os produtos. O Pro é para quem já vende e quer até ${PLAN_LIMITS.pro.products} anúncios, variações e estoque atualizado sozinho. O Business não tem limite de anúncios.`,
  },
  {
    pergunta: "Dá para usar a Velo sem assinar?",
    resposta: "Não. O painel abre para quem tem um plano ativo. Se a Velo não for para você, dá para pedir o reembolso nos 7 primeiros dias.",
  },
  {
    pergunta: "Quais são as formas de pagamento?",
    resposta: "Pix ou cartão de crédito, na página segura da ValidaPay. A Velo não guarda os dados do seu cartão.",
  },
  {
    pergunta: "Quando o painel é liberado?",
    resposta: "Assim que a ValidaPay confirma o pagamento, o que costuma levar poucos segundos. Você volta para a Velo e o painel abre sozinho.",
  },
  {
    pergunta: "Posso cancelar quando quiser?",
    resposta: "Pode. Não há fidelidade. O cancelamento encerra a próxima renovação e você continua usando até o fim do período já pago.",
  },
  {
    pergunta: "Posso mudar de plano depois?",
    resposta: "Pode. Ao subir de plano, você paga só a diferença e a data de renovação continua a mesma.",
  },
  {
    pergunta: "Preciso ter conta no Mercado Livre?",
    resposta: "Você vai precisar de uma conta de vendedor para publicar, mas pode assinar antes. A Velo mostra a hora de conectar a conta.",
  },
];
