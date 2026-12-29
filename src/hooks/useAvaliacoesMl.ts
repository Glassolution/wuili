import { useEffect, useState } from "react";
import { supabase, withFreshSupabaseSession } from "@/integrations/supabase/client";
import type { Avaliacao } from "@/lib/numerosDoCatalogo";

/**
 * Avaliações reais dos anúncios da Velo no Mercado Livre, por produto do catálogo (função
 * `avaliacoes_do_catalogo`, migration 0117; refeita 1x por dia, só produto com 5 ou mais).
 *
 * Se a consulta falhar, o mapa fica vazio e nenhuma estrela aparece. Uma busca só por
 * sessão, compartilhada entre as telas (igual ao useVendasReais).
 */
export type AvaliacoesMl = ReadonlyMap<string, Avaliacao>;

const VAZIO: AvaliacoesMl = new Map();
let busca: Promise<AvaliacoesMl> | null = null;

const buscarAvaliacoes = async (): Promise<AvaliacoesMl> => {
  const { data, error } = await withFreshSupabaseSession(() => supabase.rpc("avaliacoes_do_catalogo"));
  if (error) throw error;
  return new Map((data ?? []).map((l) => [l.product_id, { media: Number(l.media), total: Number(l.total) }]));
};

export function useAvaliacoesMl(): AvaliacoesMl {
  const [avaliacoes, setAvaliacoes] = useState<AvaliacoesMl>(VAZIO);
  useEffect(() => {
    let ativo = true;
    busca ??= buscarAvaliacoes().catch((erro) => {
      console.error("Erro ao buscar avaliações do Mercado Livre:", erro);
      busca = null; // a próxima tela tenta de novo
      return VAZIO;
    });
    void busca.then((mapa) => {
      if (ativo) setAvaliacoes(mapa);
    });
    return () => {
      ativo = false;
    };
  }, []);
  return avaliacoes;
}
