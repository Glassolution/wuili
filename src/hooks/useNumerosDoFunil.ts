import { useEffect, useState } from "react";
import { supabaseAnonKey, supabaseUrl } from "@/integrations/supabase/client";
import { createTimeoutSignal } from "@/lib/requestTimeout";

/*
  Números de vendas dos lojistas para o funil /vender (01/12/2026).
  Vêm da Edge Function `funil-numeros`, calculados do banco.

  Mesma regra de useLandingStats: número que aparece é número que veio do banco.
  Cada campo é null quando a function não está no ar, falhou ou quando a amostra
  ainda é pequena demais (decisão do servidor). A tela esconde o bloco do null.
*/

export type MesDeVendas = { mes: string; bruto: number };
export type CrescimentoDasVendas = { meses: MesDeVendas[]; brutoTotal: number; lojistasQueJaVenderam: number | null };

export type NumerosDoFunil = {
  movimentadoMes: number | null;
  /** Vendas brutas dos 30 dias: inclui os pedidos reembolsados depois. */
  brutoMes: number | null;
  faturamentoMediano: number | null;
  lojistasQueVenderam: number | null;
  diasAtePrimeiraVenda: number | null;
  amostraPrimeiraVenda: number | null;
  /** Vendas brutas mês a mês (meses fechados), total bruto desde o início. */
  crescimento: CrescimentoDasVendas | null;
  janelaDias: number;
};

const VAZIO: NumerosDoFunil = {
  movimentadoMes: null,
  brutoMes: null,
  faturamentoMediano: null,
  lojistasQueVenderam: null,
  diasAtePrimeiraVenda: null,
  amostraPrimeiraVenda: null,
  crescimento: null,
  janelaDias: 30,
};

const CHAVE_CACHE = "velo_funil_numeros";

const positivo = (valor: unknown): number | null => {
  const numero = typeof valor === "number" ? valor : Number(valor);
  return valor !== null && valor !== undefined && Number.isFinite(numero) && numero > 0 ? Math.floor(numero) : null;
};

function lerCrescimento(valor: unknown): CrescimentoDasVendas | null {
  if (!valor || typeof valor !== "object") return null;
  const dados = valor as Record<string, unknown>;
  const meses = Array.isArray(dados.meses)
    ? dados.meses
        .map((item) => {
          const linha = item as Record<string, unknown>;
          const bruto = positivo(linha.bruto);
          return typeof linha.mes === "string" && /^\d{4}-\d{2}$/.test(linha.mes) && bruto ? { mes: linha.mes, bruto } : null;
        })
        .filter((item): item is MesDeVendas => item !== null)
    : [];
  const brutoTotal = positivo(dados.brutoTotal);
  if (meses.length < 2 || !brutoTotal) return null;
  return { meses, brutoTotal, lojistasQueJaVenderam: positivo(dados.lojistasQueJaVenderam) };
}

function normalizar(dados: Record<string, unknown> | null): NumerosDoFunil {
  if (!dados) return VAZIO;
  return {
    movimentadoMes: positivo(dados.movimentadoMes),
    brutoMes: positivo(dados.brutoMes),
    faturamentoMediano: positivo(dados.faturamentoMediano),
    lojistasQueVenderam: positivo(dados.lojistasQueVenderam),
    diasAtePrimeiraVenda: positivo(dados.diasAtePrimeiraVenda),
    amostraPrimeiraVenda: positivo(dados.amostraPrimeiraVenda),
    crescimento: lerCrescimento(dados.crescimento),
    janelaDias: positivo(dados.janelaDias) ?? 30,
  };
}

function lerCache(): NumerosDoFunil | null {
  try {
    const bruto = window.sessionStorage.getItem(CHAVE_CACHE);
    return bruto ? normalizar(JSON.parse(bruto) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function useNumerosDoFunil(): { numeros: NumerosDoFunil; carregando: boolean } {
  const [estado, setEstado] = useState(() => {
    const guardado = typeof window === "undefined" ? null : lerCache();
    return { numeros: guardado ?? VAZIO, carregando: !guardado };
  });

  useEffect(() => {
    if (lerCache() || !supabaseUrl || !supabaseAnonKey) {
      setEstado((atual) => ({ ...atual, carregando: false }));
      return;
    }

    const controller = new AbortController();
    // A function varre pedidos quando o cache da borda expira: dá mais tempo que a landing.
    const timeout = createTimeoutSignal(12000, controller.signal);

    (async () => {
      let numeros = VAZIO;
      try {
        const resposta = await fetch(`${supabaseUrl}/functions/v1/funil-numeros`, {
          headers: { Authorization: `Bearer ${supabaseAnonKey}` },
          signal: timeout.signal,
        });
        if (resposta.ok) {
          numeros = normalizar((await resposta.json()) as Record<string, unknown>);
          try {
            window.sessionStorage.setItem(CHAVE_CACHE, JSON.stringify(numeros));
          } catch {
            // Storage bloqueado: seguir sem cache.
          }
        }
      } catch {
        // Rede falhou ou function fora do ar: os blocos somem, nada quebra.
      } finally {
        timeout.clear();
      }
      if (!controller.signal.aborted) setEstado({ numeros, carregando: false });
    })();

    return () => controller.abort();
  }, []);

  return estado;
}
