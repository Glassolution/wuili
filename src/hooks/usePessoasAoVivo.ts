import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/*
  Quantas pessoas estão AGORA na etapa da VSL do /vender (01/12/2026).

  O dono pediu um número falso de "assistindo ao vivo"; ficou um número real:
  cada visitante na etapa entra num canal de presença do Supabase Realtime
  (sem tabela, sem dado pessoal: só uma chave aleatória por aba) e a contagem é
  quantas abas estão no canal. Sai do canal ao trocar de etapa ou fechar a aba.

  Devolve null enquanto conecta ou se o Realtime falhar. Quem mostra aplica o
  piso: "1 assistindo" (a própria pessoa) não convence ninguém.
*/

const CANAL = "vender-vsl-ao-vivo";
export const PISO_DE_PESSOAS_AO_VIVO = 5;

export function usePessoasAoVivo(): number | null {
  const [total, setTotal] = useState<number | null>(null);

  useEffect(() => {
    const chave = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : String(Math.random());
    const canal = supabase.channel(CANAL, { config: { presence: { key: chave } } });

    const contar = () => setTotal(Object.keys(canal.presenceState()).length);

    canal
      .on("presence", { event: "sync" }, contar)
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED") void canal.track({ desde: Date.now() });
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") setTotal(null);
      });

    return () => {
      void canal.untrack();
      void supabase.removeChannel(canal);
    };
  }, []);

  return total;
}
