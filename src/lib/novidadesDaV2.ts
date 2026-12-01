/*
  Nota de atualização da Velo v2 (01/12/2026, pedido do dono): quem já tinha conta
  antes da v2 vê, uma vez, o que mudou e o que vem por aí ao entrar no painel.

  - "O que mudou": só o que já está no ar na v2 (histórico do git e cofre).
  - "Em breve": o que está em construção. Confirmar com o dono antes de mudar; nada
    de data nem de promessa que o time não esteja fazendo.

  Quem vê: conta criada antes de `DATA_DA_V2` (ajuste para o dia da publicação).
  Visto: `user_metadata.novidades_vistas = "v2"` (vale em qualquer aparelho) e
  `localStorage` (para não piscar de novo enquanto a conta atualiza).
*/
import type { User } from "@supabase/supabase-js";

export const VERSAO_DAS_NOVIDADES = "v2";

/** Contas criadas antes disto são "da Velo antiga" e veem a nota. Ajustar para o dia da publicação. */
export const DATA_DA_V2 = "2026-12-02T00:00:00-03:00";

export type Novidade = { titulo: string; texto: string; icone: "painel" | "tilo" | "variacoes" | "preco" | "planos" | "loja" | "imagens" | "catalogo" };

export const O_QUE_MUDOU: Novidade[] = [
  {
    icone: "painel",
    titulo: "Painel novo",
    texto: "Menu lateral, barra do topo e Início redesenhados, mais simples de navegar.",
  },
  {
    icone: "tilo",
    titulo: "Tilo no Início",
    texto: "O assistente com IA encontra produtos do catálogo e te guia até publicar no Mercado Livre.",
  },
  {
    icone: "variacoes",
    titulo: "Anúncio com variações",
    texto: "Escolha cores e tamanhos da fornecedora, com preço por opção, num anúncio só ou um por opção.",
  },
  {
    icone: "preco",
    titulo: "Preço sugerido pronto",
    texto: "Cada produto já vem com um preço de venda sugerido, que você pode mudar.",
  },
  {
    icone: "planos",
    titulo: "Planos mais claros",
    texto: "Uma tela nova para ver, comparar e trocar de plano.",
  },
];

export const EM_BREVE: Novidade[] = [
  {
    icone: "loja",
    titulo: "Sua loja online pelo Tilo",
    texto: "Criar a sua própria loja conversando com o Tilo. Já está em teste com o time.",
  },
  {
    icone: "imagens",
    titulo: "Capas da loja com IA",
    texto: "Banners e imagens da sua loja criados com IA, no estilo da sua marca.",
  },
  {
    icone: "catalogo",
    titulo: "Mais nichos no catálogo",
    texto: "Mais produtos em categorias como pets, roupas e esportes.",
  },
];

const chaveLocal = (userId: string) => `velo_novidades_${VERSAO_DAS_NOVIDADES}:${userId}`;

/** Conta antiga, que ainda não viu a nota desta versão. */
export function deveMostrarNovidades(user: User | null | undefined): boolean {
  if (!user?.id || !user.created_at) return false;
  if (new Date(user.created_at).getTime() >= new Date(DATA_DA_V2).getTime()) return false;
  if (user.user_metadata?.novidades_vistas === VERSAO_DAS_NOVIDADES) return false;
  try {
    if (window.localStorage.getItem(chaveLocal(user.id))) return false;
  } catch {
    // Sem storage: decide só pela conta.
  }
  return true;
}

export function marcarNovidadesVistasNoAparelho(userId: string): void {
  try {
    window.localStorage.setItem(chaveLocal(userId), new Date().toISOString());
  } catch {
    // Sem storage: a conta guarda.
  }
}
