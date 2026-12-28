import { useEffect, useState } from "react";
import { supabase, withFreshSupabaseSession } from "@/integrations/supabase/client";

/**
 * Unidades vendidas de verdade pelos vendedores da Velo, por produto do catálogo
 * (função `vendas_reais_do_catalogo`, migration 0115). Produto sem venda não vem na lista.
 *
 * Se a consulta falhar, o mapa fica vazio e o cartão não mostra número nenhum:
 * sem dado, sem número. Uma busca só por sessão, compartilhada entre as telas.
 */
export type VendasReais = ReadonlyMap<string, number>;

const VAZIO: VendasReais = new Map();
let busca: Promise<VendasReais> | null = null;

const buscarVendasReais = async (): Promise<VendasReais> => {
  const { data, error } = await withFreshSupabaseSession(() => supabase.rpc("vendas_reais_do_catalogo"));
  if (error) throw error;
  return new Map((data ?? []).map((linha) => [linha.product_id, Number(linha.unidades)]));
};

export function useVendasReais(): VendasReais {
  const [vendas, setVendas] = useState<VendasReais>(VAZIO);
  useEffect(() => {
    let ativo = true;
    busca ??= buscarVendasReais().catch((erro) => {
      console.error("Erro ao buscar vendas reais do catálogo:", erro);
      busca = null; // a próxima tela tenta de novo
      return VAZIO;
    });
    void busca.then((mapa) => {
      if (ativo) setVendas(mapa);
    });
    return () => {
      ativo = false;
    };
  }, []);
  return vendas;
}
