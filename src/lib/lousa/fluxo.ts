import { FUNIL_VENDER_ATIVO } from "@/lib/entradaDoFunil";
import { ETAPAS_DO_VENDER } from "@/lib/fluxoDoVender";
import { cadastroComPlano } from "@/lib/funilVender";
import { QUESTIONS } from "@/lib/perguntasDoQuiz";

/*
 * O caminho da pessoa, na ordem, para a lousa do admin (/admin/trackeamento):
 * da página inicial ao painel, ao pagamento (na hora de publicar) e à publicação. Cada tela é a rota real, aberta ao vivo: mudou a tela
 * no código, muda na lousa.
 *
 * Esta é a única lista a mexer quando uma tela entra, sai ou troca de lugar. As
 * perguntas das boas-vindas e as etapas do /vender já vêm das listas que as
 * próprias telas usam. fluxo.test.ts falha se uma rota daqui deixar de existir.
 */

export type Aparelho = "celular" | "computador";

export const MEDIDAS: Record<Aparelho, { largura: number; altura: number }> = {
  celular: { largura: 390, altura: 844 },
  computador: { largura: 1440, altura: 900 },
};

/** O que a pessoa faz para chegar à tela, pelo texto do botão. */
export type Passo = { clicar: string } | { escrever: string };

export type TelaDoFluxo = {
  id: string;
  nome: string;
  /** Quem passa por ela, quando não é todo mundo. */
  quem?: string;
  /** Endereço real. Sem ele, a tela é de fora da Velo e não abre aqui dentro. */
  rota?: string;
  /** Tela de dentro do painel: abre com um cliente de demonstração. */
  logado?: boolean;
  /** Abre como quem já pagou; sem isto, como conta sem plano. */
  pago?: boolean;
  /** Mostra as boas-vindas (cadastro recente). */
  quiz?: boolean;
  mlConectado?: boolean;
  /** Mostra só a primeira dobra, o bastante para reconhecer a tela. */
  soTopo?: boolean;
  passos?: Passo[];
  sessao?: Record<string, string>;
};

export type Caminho = { id: string; nome: string; telas: TelaDoFluxo[] };

const PAGAMENTO: TelaDoFluxo = { id: "pagamento", nome: "Pagamento" };

/** Boas-vindas e uma tela por pergunta, com os cliques que levam até ela. */
const telasDoQuiz = (): TelaDoFluxo[] => {
  const base = { rota: "/dashboard", logado: true, quiz: true };
  const telas: TelaDoFluxo[] = [{ ...base, id: "boas-vindas", nome: "Boas-vindas" }];
  let passos: Passo[] = [{ clicar: "Começar" }];
  for (const pergunta of QUESTIONS) {
    telas.push({ ...base, id: `quiz-${pergunta.id}`, nome: pergunta.label, passos });
    if (pergunta.kind === "text") {
      passos = [...passos, { escrever: "Ana" }, { clicar: "Continuar" }];
      continue;
    }
    // Quem ainda não vende no Mercado Livre vê o guia antes de seguir.
    const semConta = pergunta.id === "mercadoLivre" ? pergunta.options.find((opcao) => opcao.value === "nao") : undefined;
    if (semConta) {
      telas.push({
        ...base,
        id: "guia-mercado-livre",
        nome: "Guia",
        quem: "sem conta no ML",
        passos: [...passos, { clicar: semConta.label }],
      });
    }
    passos = [...passos, { clicar: pergunta.options[0].label }];
  }
  return telas;
};

const telasDoFunil = (): TelaDoFluxo[] =>
  ETAPAS_DO_VENDER.map((etapa) => ({
    id: `vender-${etapa.id}`,
    nome: etapa.nome,
    rota: "/vender",
    sessao: { velo_vender_etapa: etapa.id },
  }));

type Opcoes = {
  aparelho: Aparelho;
  /** Produto real usado na ficha e na publicação. */
  produtoId: string;
  funilAtivo?: boolean;
};

export const caminhosDaVelo = ({ aparelho, produtoId, funilAtivo = FUNIL_VENDER_ATIVO }: Opcoes): Caminho[] => {
  const publicando = { rota: `/dashboard/catalogo/${produtoId}?publicar=1`, logado: true };
  const publicar = { ...publicando, pago: true };
  const principal: Caminho = {
    id: "principal",
    nome: "Página inicial",
    telas: [
      { id: "landing", nome: "Página inicial", rota: "/", soTopo: true },
      { id: "email", nome: "E-mail", rota: "/login?novo=1" },
      {
        id: "conta",
        nome: "Criar conta",
        rota: "/login?novo=1",
        passos: [{ escrever: "cliente@exemplo.com.br" }, { clicar: "Continuar" }],
      },
      // Conta nova entra no painel sem plano, e o quiz aparece no primeiro acesso.
      ...telasDoQuiz(),
      { id: "inicio", nome: aparelho === "celular" ? "Início" : "Novo chat", rota: "/dashboard", logado: true },
      { id: "catalogo", nome: "Catálogo", rota: "/dashboard/catalogo", logado: true },
      { id: "produto", nome: "Produto", rota: `/dashboard/catalogo/${produtoId}`, logado: true },
      // Sem plano dá para configurar o anúncio inteiro; os planos abrem ao publicar.
      { ...publicando, id: "publicar-detalhes", nome: "Publicar: detalhes" },
      { ...publicando, id: "publicar-revisao", nome: "Publicar: revisão", passos: [{ clicar: "Continuar para revisão" }] },
      {
        ...publicando,
        id: "planos",
        nome: "Planos",
        passos: [{ clicar: "Continuar para revisão" }, { clicar: "Publicar produto" }],
      },
      PAGAMENTO,
      {
        ...publicar,
        id: "publicar-conexao",
        nome: "Publicar: Mercado Livre",
        passos: [{ clicar: "Continuar para revisão" }, { clicar: "Continuar para conexão" }],
      },
      {
        ...publicar,
        id: "publicar-final",
        nome: "Publicar: pronto para publicar",
        mlConectado: true,
        passos: [{ clicar: "Continuar para revisão" }],
      },
    ],
  };
  if (!funilAtivo) return [principal];
  return [
    principal,
    {
      id: "vender",
      nome: "Anúncio da Meta",
      telas: [
        ...telasDoFunil(),
        { id: "vender-conta", nome: "Criar conta", rota: cadastroComPlano("base") },
        { ...PAGAMENTO, id: "vender-pagamento" },
      ],
    },
  ];
};

/** O que o quadro precisa saber para abrir a tela (lido por public/lousa-ambiente.js). */
export const nomeDoQuadro = (tela: TelaDoFluxo, banco: string) =>
  `velo-lousa:${JSON.stringify({
    id: tela.id,
    banco,
    logado: tela.logado,
    pago: tela.pago,
    quiz: tela.quiz,
    mlConectado: tela.mlConectado,
    passos: tela.passos,
    sessao: tela.sessao,
  })}`;
