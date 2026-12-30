import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { isSupabaseEnabled } from "@/integrations/supabase/client";
import { entraSemPagar, temPlanoAtivo } from "@/lib/acessoPago";

export type AcessoPago = "conferindo" | "liberado" | "sem_plano" | "erro";

const CONFERIR_A_CADA_MS = 60_000;
const NOVAS_TENTATIVAS_MS = [800, 2500];

/**
 * Diz se a conta logada pode abrir o painel.
 *
 * Diferente do `usePlan`, separa "não deu para ler" de "sem plano": uma queda de
 * rede nunca manda um cliente que pagou para a tela de planos. O resultado fica
 * preso à conta (`userId`), então trocar de conta não aproveita a resposta anterior.
 */
export function useAcessoPago(): { acesso: AcessoPago; conferirDeNovo: () => void } {
  const { user, role, loading } = useAuth();
  const userId = user?.id ?? null;
  const [lido, setLido] = useState<{ userId: string; valor: Exclude<AcessoPago, "conferindo"> } | null>(null);
  const [rodada, setRodada] = useState(0);

  useEffect(() => {
    if (loading || !userId || !isSupabaseEnabled) return;
    let cancelado = false;
    let espera: number | undefined;

    const conferir = async (tentativa = 0) => {
      try {
        const pago = await temPlanoAtivo(userId);
        if (!cancelado) setLido({ userId, valor: pago ? "liberado" : "sem_plano" });
      } catch (erro) {
        if (cancelado) return;
        if (tentativa < NOVAS_TENTATIVAS_MS.length) {
          espera = window.setTimeout(() => void conferir(tentativa + 1), NOVAS_TENTATIVAS_MS[tentativa]);
          return;
        }
        console.warn("[useAcessoPago] não foi possível ler a assinatura", erro);
        // Quem já estava dentro continua; só a primeira leitura mostra o erro.
        setLido((atual) => (atual?.userId === userId && atual.valor !== "erro" ? atual : { userId, valor: "erro" }));
      }
    };

    void conferir();
    const intervalo = window.setInterval(() => void conferir(), CONFERIR_A_CADA_MS);
    return () => {
      cancelado = true;
      window.clearTimeout(espera);
      window.clearInterval(intervalo);
    };
  }, [loading, userId, rodada]);

  const conferirDeNovo = useCallback(() => {
    setLido(null);
    setRodada((n) => n + 1);
  }, []);

  const valor = lido && lido.userId === userId ? lido.valor : null;
  let acesso: AcessoPago = "conferindo";
  if (!isSupabaseEnabled || entraSemPagar(role, user?.email)) acesso = "liberado";
  else if (valor === "liberado") acesso = "liberado";
  // `role` chega depois da sessão: sem ele, um admin sem plano piscaria na tela de planos.
  else if (valor && role !== null) acesso = valor;

  return { acesso, conferirDeNovo };
}
