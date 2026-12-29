import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { veloToast as toast } from "@/components/ui/velo-toast";

type Simulacao = {
  contas: number; com_anuncio: number; anuncios: number; token_valido: number; token_renovavel: number; token_vencido: number;
  com_pedido_em_aberto: number; pedidos_em_aberto: number; desconectaria_agora: number; ja_desconectadas: number; liberada_em: string | null;
};

const chamar = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("assinatura-encerramento", { body });
  if (error) throw error;
  return data;
};

/** Contas que já estavam sem plano em 28/12/2026: simulação e o ok do dono para desconectar em lotes. */
export default function ContasSemPlanoCard() {
  const fila = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const { data: s, isFetching, isError, refetch } = useQuery<Simulacao>({
    queryKey: ["contas-sem-plano"],
    queryFn: () => chamar({ acao: "simular_antigas" }),
    retry: false,
  });
  const mudar = useMutation({
    mutationFn: (liberar: boolean) => chamar(liberar ? { acao: "liberar_antigas", confirmo: true } : { acao: "parar_antigas" }),
    onSuccess: (_r, liberar) => {
      setConfirmando(false);
      toast.success(liberar ? "Liberado. As contas são desconectadas em lotes de 50 a cada 10 minutos." : "Parado. Nenhuma conta antiga será desconectada.");
      void fila.invalidateQueries({ queryKey: ["contas-sem-plano"] });
    },
    onError: () => toast.error("Não foi possível salvar agora."),
  });

  const linhas: Array<[string, number]> = s ? [
    ["Contas sem plano com Mercado Livre ligado", s.contas],
    ["Com anúncio no ar", s.com_anuncio],
    ["Anúncios no ar (não serão tocados)", s.anuncios],
    ["Token ainda válido", s.token_valido],
    ["Token que dá para renovar", s.token_renovavel],
    ["Token vencido", s.token_vencido],
    ["Com pedido em aberto (esperam)", s.com_pedido_em_aberto],
    ["Desconectaria agora", s.desconectaria_agora],
    ["Já desconectadas", s.ja_desconectadas],
  ] : [];
  const botao = "h-10 rounded-xl px-4 text-[13px] font-medium disabled:opacity-50";

  return (
    <section className="mt-6 rounded-2xl border border-[#eeeeeb] bg-white p-5">
      <h2 className="text-[15px] font-semibold text-[#18181B]">Contas antigas sem plano</h2>
      <p className="mt-1 text-[13px] leading-[1.5] text-[#777772]">
        Só desconecta o Mercado Livre na Velo. Não pausa nem encerra anúncio, e quem tem pedido em aberto espera.
      </p>
      {isError ? (
        <p className="mt-4 text-[13px] text-[#B42318]">Não foi possível simular agora.</p>
      ) : !s ? (
        <Loader2 size={18} className="mt-4 animate-spin text-[#8c8f93]" aria-label="Simulando" />
      ) : (
        <dl className="mt-4 grid gap-x-8 sm:grid-cols-2">
          {linhas.map(([rotulo, valor]) => (
            <div key={rotulo} className="flex justify-between gap-4 border-b border-[#f1f1ee] py-2 text-[13px]">
              <dt className="text-[#777772]">{rotulo}</dt>
              <dd className="font-medium tabular-nums text-[#18181B]">{valor.toLocaleString("pt-BR")}</dd>
            </div>
          ))}
        </dl>
      )}
      {s && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void refetch()} disabled={isFetching} className={`${botao} border border-black/[0.08] bg-white text-[#18181B]`}>
            {isFetching ? "Simulando..." : "Simular de novo"}
          </button>
          {s.liberada_em ? (
            <button type="button" onClick={() => mudar.mutate(false)} disabled={mudar.isPending} className={`${botao} bg-[#111111] text-white`}>Parar a desconexão</button>
          ) : confirmando ? (
            <>
              <button type="button" onClick={() => mudar.mutate(true)} disabled={mudar.isPending} className={`${botao} bg-[#B42318] text-white`}>
                Sim, desconectar {s.desconectaria_agora.toLocaleString("pt-BR")} contas
              </button>
              <button type="button" onClick={() => setConfirmando(false)} className={`${botao} text-[#18181B]`}>Cancelar</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} disabled={s.contas === 0} className={`${botao} bg-[#111111] text-white`}>Desconectar em lotes</button>
          )}
        </div>
      )}
    </section>
  );
}
