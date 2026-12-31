import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { veloToast as toast } from "@/components/ui/velo-toast";

type Simulacao = {
  guardados: number; da_velo: number; de_fora: number; vendedores: number; protegidos: number; ja_limpos: number; parecidas: number;
  reembolso_ou_disputa: number; apagar_pedido: number; apagar_so_comprador: number; etiquetas: number;
};
type Apagado = { ok: boolean; pedidos: number; so_comprador: number; faltam: number };

const chamar = async <T,>(body: Record<string, unknown>): Promise<T> => {
  const { data, error } = await supabase.functions.invoke("pedidos-fora-velo", { body });
  if (error) throw error;
  return data as T;
};
const n = (v: number) => v.toLocaleString("pt-BR");

/** Vendas de outros negócios do vendedor já guardadas: simulação e o ok do dono para apagar. */
export default function PedidosForaVeloCard() {
  const fila = useQueryClient();
  const [confirmando, setConfirmando] = useState(false);
  const [comReembolso, setComReembolso] = useState(false);
  const { data: s, isFetching, isError, refetch } = useQuery<Simulacao>({
    queryKey: ["pedidos-fora-velo"],
    queryFn: () => chamar({ acao: "simular" }),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const apagar = useMutation({
    mutationFn: async () => {
      let total = 0;
      // Cada chamada apaga por até 90 s; continua até acabar, com teto para nunca ficar em laço.
      for (let i = 0; i < 40; i++) {
        const r = await chamar<Apagado>({ acao: "apagar", confirmo: true, incluir_reembolsadas: comReembolso });
        const feitos = r.pedidos + r.so_comprador;
        total += feitos;
        if (r.faltam === 0 || feitos === 0) break;
      }
      return total;
    },
    onSuccess: (total) => toast.success(`${n(total)} pedidos de fora limpos.`),
    onError: () => toast.error("A limpeza parou no meio. Simule de novo para ver o que falta."),
    onSettled: () => {
      setConfirmando(false);
      void fila.invalidateQueries({ queryKey: ["pedidos-fora-velo"] });
    },
  });

  const aApagar = s ? s.apagar_pedido + s.apagar_so_comprador + (comReembolso ? s.reembolso_ou_disputa : 0) : 0;
  const linhas: Array<[string, number]> = s ? [
    ["Pedidos do ML guardados", s.guardados],
    ["São da Velo", s.da_velo],
    ["Não são da Velo", s.de_fora],
    ["Vendedores com venda de fora", s.vendedores],
    ["Apaga o pedido inteiro", s.apagar_pedido],
    ["Apaga só os dados do comprador", s.apagar_so_comprador],
    ["Etiquetas em PDF apagadas junto", s.etiquetas],
    ["Reembolsadas ou em disputa no ML", s.reembolso_ou_disputa],
    ["Ligadas a dinheiro (nunca apaga)", s.protegidos],
    ["Nome parecido com a C7 (não apaga)", s.parecidas],
    ["Já limpos", s.ja_limpos],
  ] : [];
  const botao = "h-10 rounded-xl px-4 text-[13px] font-medium disabled:opacity-50";

  return (
    <section className="mt-6 rounded-2xl border border-[#eeeeeb] bg-white p-5">
      <h2 className="text-[15px] font-semibold text-[#18181B]">Pedidos que não são da Velo</h2>
      <p className="mt-1 text-[13px] leading-[1.5] text-[#777772]">
        Vendas de outros negócios dos vendedores, guardadas antes de 31/12/2026. Já não aparecem nas telas. Apagar não tem volta.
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
              <dd className="font-medium tabular-nums text-[#18181B]">{n(valor)}</dd>
            </div>
          ))}
        </dl>
      )}
      {s && s.reembolso_ou_disputa > 0 && (
        <label className="mt-4 flex items-start gap-2 text-[13px] leading-[1.5] text-[#18181B]">
          <input type="checkbox" checked={comReembolso} disabled={apagar.isPending} onChange={(e) => { setComReembolso(e.target.checked); setConfirmando(false); }} className="mt-0.5 h-4 w-4 accent-black" />
          Apagar também as {n(s.reembolso_ou_disputa)} reembolsadas ou em disputa no Mercado Livre
        </label>
      )}
      {(s || isError) && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void refetch()} disabled={isFetching || apagar.isPending} className={`${botao} border border-black/[0.08] bg-white text-[#18181B]`}>
            {isFetching ? "Simulando..." : "Simular de novo"}
          </button>
          {confirmando ? (
            <>
              <button type="button" onClick={() => apagar.mutate()} disabled={apagar.isPending} className={`${botao} bg-[#B42318] text-white`}>
                {apagar.isPending ? "Apagando..." : `Sim, apagar ${n(aApagar)}`}
              </button>
              <button type="button" onClick={() => setConfirmando(false)} disabled={apagar.isPending} className={`${botao} text-[#18181B]`}>Cancelar</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirmando(true)} disabled={isFetching || aApagar === 0} className={`${botao} bg-[#111111] text-white`}>Apagar</button>
          )}
        </div>
      )}
    </section>
  );
}
