/*
  Sequência "vender no Mercado Livre" do Tilo (28/11/2026). Espelho de
  src/lib/vendaNoMl.ts (usado no modo demonstração): mudou a regra lá, muda aqui.

  Três momentos, sem passar pelo modelo:
    1. "O que você quer vender?" com os nichos que têm estoque;
    2. vitrine do nicho (open_showcase);
    3. produto escolhido → `ml_listing`: o front monta o anúncio com a IA à vista
       e, no "Publicar", abre o modal de pagamento para quem não tem plano.
*/

import { VALIDATED_NICHES, type ValidatedNiche } from "../_shared/atlas-beginner-guide.ts";

export const PERGUNTA_DO_NICHO = "O que você quer vender?";

/** Abaixo disso a vitrine do nicho completa com produtos gerais (2 × 8 cards no front). */
export const MINIMO_DO_NICHO = 16;

/** Opções de reserva quando a contagem do catálogo não responde. */
const NICHOS_DE_RESERVA = ["Eletrônicos e acessórios", "Utilidades domésticas", "Decoração", "Beleza e cosméticos"];

const normalizar = (texto: string) => texto.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");

const GENERICAS = new Set(["acessorio", "acessorios", "casa"]);

/** Nicho citado na frase, por palavras inteiras. */
export const acharNicho = (texto: string): ValidatedNiche | null => {
  const t = ` ${normalizar(texto).replace(/[^a-z0-9]+/g, " ")} `;
  let melhor: { nicho: ValidatedNiche; pontos: number } | null = null;
  for (const nicho of VALIDATED_NICHES) {
    let pontos = 0;
    for (const termo of [nicho.label, ...nicho.aliases, ...nicho.catalogTerms]) {
      const limpo = normalizar(termo).replace(/[^a-z0-9]+/g, " ").trim();
      if (limpo && t.includes(` ${limpo} `)) pontos += GENERICAS.has(limpo) ? 1 : Math.max(2, limpo.length / 4);
    }
    if (pontos > 0 && (!melhor || pontos > melhor.pontos)) melhor = { nicho, pontos };
  }
  return melhor?.nicho ?? null;
};

export const querCriarLoja = (texto: string) => {
  const t = normalizar(texto);
  return /\b(loja|site|e-?commerce)\b/.test(t) && !/mercado ?livre|\bml\b/.test(t);
};

export const querVenderNoMl = (texto: string) => {
  const t = normalizar(texto);
  if (/\b(conectar|conecto|desconectar|integrar|vincular)\b/.test(t)) return false;
  if (querCriarLoja(texto)) return false;
  return (
    /\b(vender|anunciar|publicar|comecar)\b[^.?!]{0,40}\b(mercado ?livre|ml)\b/.test(t) ||
    /\b(achar|encontrar|buscar|procurar|escolher)\b[^.?!]{0,30}\bprodutos?\b/.test(t) ||
    /\bprodutos?\b[^.?!]{0,40}\bsem (ter )?estoque\b/.test(t) ||
    /\bvender outro tipo de produto\b/.test(t)
  );
};

export const querSurpresa = (texto: string) =>
  /surpreend|tanto faz|voce escolhe|escolhe (voce|pra mim|por mim)|nao sei/.test(normalizar(texto));

type Acao = Record<string, unknown> & { type: string };

export const perguntarNicho = (rotulos: string[], nome?: string | null, abertura?: string) => ({
  message:
    `${abertura ?? `Bora vender no Mercado Livre${nome ? `, ${nome}` : ""}! 🚀`}\n\n` +
    `${PERGUNTA_DO_NICHO}\n\n` +
    (rotulos.length > 0 ? `${rotulos.slice(0, 4).join("\n")}\n\n` : "") +
    "Escreva o que prefere ou diga que não sabe.",
  actions: [] as Acao[],
});

export const mostrarVitrine = (nicho: ValidatedNiche | null, _nome?: string | null, poucosNoNicho = false) => ({
  message: nicho && poucosNoNicho
    ? `Hoje tenho poucos produtos de ${nicho.label}. Separei eles e completei com outros que estão vendendo bem. Toque no que gostar.`
    : nicho
    ? `Separei produtos de ${nicho.label} com estoque. Toque no que gostar e eu monto o anúncio.`
    : "Separei produtos que combinam com o seu perfil. Toque no que gostar e eu monto o anúncio.",
  actions: [
    {
      type: "open_showcase",
      label: "Escolher meu produto",
      ...(nicho ? { niche: { id: nicho.id, label: nicho.label, catalogTerms: nicho.catalogTerms } } : {}),
    },
  ] as Acao[],
});

export const montarAnuncio = (produto: { id: string; nome: string }, _nome?: string | null) => ({
  message: `Vou montar o anúncio de **${produto.nome}** agora. Você confere tudo antes de publicar.`,
  actions: [{ type: "ml_listing", label: "Publicar no Mercado Livre", product_id: produto.id }],
});

/**
 * Decide se a mensagem entra na sequência. `contarNichos` (id do nicho →
 * produtos com estoque; vazio = não respondeu) só é chamado quando precisa,
 * porque é uma consulta ao catálogo.
 */
export const responderVendaNoMl = async (dados: {
  mensagem: string;
  ultimaDoAtlas: string;
  produto: { id: string; nome: string } | null;
  nome: string | null;
  contarNichos: () => Promise<Map<string, number>>;
}) => {
  const { mensagem, ultimaDoAtlas, produto, nome } = dados;
  if (querCriarLoja(mensagem)) return null;
  if (produto?.id) return montarAnuncio(produto, nome);

  const respondeuAPergunta = ultimaDoAtlas.includes(PERGUNTA_DO_NICHO);
  if (!respondeuAPergunta && !querVenderNoMl(mensagem)) return null;

  if (respondeuAPergunta && querSurpresa(mensagem)) return mostrarVitrine(null, nome);
  const contagem = await dados.contarNichos();
  const nicho = acharNicho(mensagem);
  if (nicho) {
    const quantos = contagem.get(nicho.id);
    return mostrarVitrine(nicho, nome, quantos !== undefined && quantos < MINIMO_DO_NICHO);
  }

  const comEstoque = VALIDATED_NICHES
    .filter((n) => (contagem.get(n.id) ?? 0) >= MINIMO_DO_NICHO)
    .sort((a, b) => (contagem.get(b.id) ?? 0) - (contagem.get(a.id) ?? 0))
    .map((n) => n.label);
  return perguntarNicho(
    comEstoque.length > 0 ? comEstoque : NICHOS_DE_RESERVA,
    nome,
    respondeuAPergunta ? "Ainda não tenho esse tipo de produto." : undefined,
  );
};
