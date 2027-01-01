import { supabase } from "@/integrations/supabase/client";
import type { Aparelho } from "@/lib/lousa/fluxo";

/*
 * Quantas pessoas passam por cada tela da lousa, da página inicial ao pagamento.
 *
 * A conta é feita no banco (admin_fluxo_telas): acompanha quem abriu a página
 * inicial no período e até onde cada pessoa foi, junta os navegadores da mesma
 * conta e deixa de fora robô, teste da equipe e quem já era cliente. Chegar a uma
 * tela conta também as anteriores (o cadastro com Google pula "Criar conta").
 */

/** Telas que o banco sabe medir. As outras até o pagamento (quiz, catálogo, produto) aparecem na lousa sem números. */
export const TELAS_MEDIDAS = ["landing", "email", "conta", "planos", "pagamento"];

export type NumerosDaTela = {
  chegaram: number;
  /** Foram para a próxima tela; no pagamento, pagaram. */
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
  /** Ids das telas na ordem, da página inicial ao pagamento. */
  telas: string[],
): Promise<Record<string, NumerosDaTela>> => {
  const { data, error } = await supabase.rpc("admin_fluxo_telas", {
    p_from: new Date(from).toISOString(),
    p_to: new Date(to).toISOString(),
    p_device: aparelho === "computador" ? "desktop" : "mobile",
    p_telas: telas,
  });
  if (error) throw error;
  const contadas = (data as { telas?: TelaContada[] } | null)?.telas;
  if (!contadas?.length) throw new Error("admin_fluxo_telas respondeu sem telas");
  return marcarMaiorSaida(contadas);
};
