import { supabase } from "@/integrations/supabase/client";
import type { Aparelho } from "@/lib/lousa/fluxo";
import { QUESTIONS } from "@/lib/perguntasDoQuiz";

/*
 * Quantas pessoas passam por cada tela da lousa, da página inicial ao anúncio publicado.
 *
 * A conta é feita no banco (admin_fluxo_telas): acompanha quem abriu a página
 * inicial no período e até onde cada pessoa foi, junta os navegadores da mesma
 * conta e deixa de fora robô, teste da equipe e quem já era cliente.
 *
 * Nas telas que todo mundo atravessa (TELAS_OBRIGATORIAS), chegar a uma conta também
 * as anteriores (o cadastro com Google pula "Criar conta"). As outras dá para pular,
 * então só conta quem viu: por isso o catálogo pode ter mais gente que o quiz.
 * Depois do pagamento, só conta quem pagou.
 */

export const TELAS_OBRIGATORIAS = ["landing", "email", "conta", "planos", "pagamento"];

/** Telas que o banco sabe medir, na ordem da lousa. Tela nova entra aqui e na RPC (as perguntas do quiz entram sozinhas). */
export const TELAS_MEDIDAS = [
  "landing",
  "email",
  "conta",
  "boas-vindas",
  ...QUESTIONS.flatMap((pergunta) => [
    `quiz-${pergunta.id}`,
    ...(pergunta.id === "mercadoLivre" ? ["guia-mercado-livre"] : []),
  ]),
  "inicio",
  "catalogo",
  "produto",
  "publicar-detalhes",
  "publicar-revisao",
  "planos",
  "pagamento",
  "publicar-conexao",
  "publicar-final",
];

export type NumerosDaTela = {
  chegaram: number;
  /** Seguiram adiante; no pagamento, pagaram; na última, publicaram. */
  passaram: number;
  sairam: number;
  /** A tela em que mais gente saiu. */
  maiorSaida: boolean;
};

type TelaContada = { id: string; chegaram: number; passaram: number; sairam: number };

export const marcarMaiorSaida = (telas: TelaContada[]): Record<string, NumerosDaTela> => {
  const maior = Math.max(...telas.map((tela) => tela.sairam));
  return Object.fromEntries(
    telas.map(({ id, chegaram, passaram, sairam }) => [
      id,
      { chegaram, passaram, sairam, maiorSaida: sairam > 0 && sairam === maior },
    ]),
  );
};

export const buscarFluxo = async (
  from: number,
  to: number,
  aparelho: Aparelho,
  /** Ids das telas, na ordem da lousa. */
  telas: string[],
): Promise<Record<string, NumerosDaTela>> => {
  const contar = (lista: string[]) =>
    supabase.rpc("admin_fluxo_telas", {
      p_from: new Date(from).toISOString(),
      p_to: new Date(to).toISOString(),
      p_device: aparelho === "computador" ? "desktop" : "mobile",
      p_telas: lista,
    });
  let { data, error } = await contar(telas);
  // Banco ainda com a função antiga, que recusa as telas novas: mostra as que ela conhece.
  if (error?.message?.startsWith("Tela desconhecida")) {
    ({ data, error } = await contar(telas.filter((id) => TELAS_OBRIGATORIAS.includes(id))));
  }
  if (error) throw error;
  const contadas = (data as { telas?: TelaContada[] } | null)?.telas;
  if (!contadas?.length) throw new Error("admin_fluxo_telas respondeu sem telas");
  return marcarMaiorSaida(contadas);
};
