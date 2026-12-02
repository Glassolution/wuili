/*
  Memória do Tilo (02/12/2026, pedido do dono): mostra o que o Tilo lembra do
  lojista entre conversas e deixa apagar tudo, como a memória do ChatGPT.
  Quem grava é o servidor (`supabase/functions/_shared/atlas-memoria.ts`); aqui
  a pessoa só lê e apaga a própria linha de `atlas_user_memory` (RLS).
*/
import { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";

type Props = {
  aberto: boolean;
  onFechar: () => void;
  userId: string | null | undefined;
};

type Estado =
  | { tipo: "carregando" }
  | { tipo: "pronto"; itens: string[] }
  | { tipo: "erro" };

const paraItens = (memoria: string | null | undefined) =>
  String(memoria ?? "")
    .split("\n")
    .map((l) => l.replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);

const MemoriaDoTilo = ({ aberto, onFechar, userId }: Props) => {
  const [estado, setEstado] = useState<Estado>({ tipo: "carregando" });
  const [confirmando, setConfirmando] = useState(false);
  const [apagando, setApagando] = useState(false);

  useEffect(() => {
    if (!aberto) return;
    setConfirmando(false);
    if (!userId) {
      setEstado({ tipo: "pronto", itens: [] });
      return;
    }
    let ativo = true;
    setEstado({ tipo: "carregando" });
    void supabase
      .from("atlas_user_memory")
      .select("memoria")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!ativo) return;
        setEstado(error ? { tipo: "erro" } : { tipo: "pronto", itens: paraItens(data?.memoria) });
      });
    return () => {
      ativo = false;
    };
  }, [aberto, userId]);

  const apagar = async () => {
    if (!userId) return;
    setApagando(true);
    const { error } = await supabase.from("atlas_user_memory").delete().eq("user_id", userId);
    setApagando(false);
    setConfirmando(false);
    setEstado(error ? { tipo: "erro" } : { tipo: "pronto", itens: [] });
  };

  return (
    <Dialog open={aberto} onOpenChange={(v) => !v && onFechar()}>
      <DialogContent className="max-w-[480px] rounded-[20px] p-6">
        <DialogHeader>
          <DialogTitle className="text-[18px] font-semibold tracking-[-0.01em] text-[#18181B]">Memória do Tilo</DialogTitle>
          <DialogDescription className="text-[14px] leading-[1.5] text-[#6B6B6B]">
            O que o Tilo lembra de você entre as conversas, para você não precisar repetir. Ele atualiza sozinho
            enquanto vocês conversam.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 max-h-[320px] overflow-y-auto rounded-[14px] bg-[#F7F7F5] px-4 py-3">
          {estado.tipo === "carregando" && <p className="text-[14px] text-[#8A8A8A]">Carregando…</p>}
          {estado.tipo === "erro" && (
            <p className="text-[14px] text-[#B42318]">Não consegui abrir a memória agora. Tente de novo daqui a pouco.</p>
          )}
          {estado.tipo === "pronto" && estado.itens.length === 0 && (
            <p className="text-[14px] text-[#6B6B6B]">
              O Tilo ainda não guardou nada sobre você. Conte o que você vende ou quer vender e ele lembra nas próximas conversas.
            </p>
          )}
          {estado.tipo === "pronto" && estado.itens.length > 0 && (
            <ul className="space-y-2">
              {estado.itens.map((item, i) => (
                <li key={`${i}-${item}`} className="flex gap-2.5 text-[14px] leading-[1.45] text-[#1F1F1F]">
                  <span aria-hidden className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB]" />
                  {item}
                </li>
              ))}
            </ul>
          )}
        </div>

        {estado.tipo === "pronto" && estado.itens.length > 0 && (
          <div className="mt-3 flex items-center justify-between gap-3">
            <p className="text-[12.5px] text-[#8A8A8A]">
              {confirmando ? "Apagar tudo? O Tilo começa do zero." : "Para corrigir algo, é só contar ao Tilo na conversa."}
            </p>
            {confirmando ? (
              <div className="flex shrink-0 gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmando(false)}
                  className="h-9 rounded-full px-3.5 text-[13.5px] font-medium text-[#1F1F1F] transition-colors hover:bg-black/[0.05]"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => void apagar()}
                  disabled={apagando}
                  className="h-9 rounded-full bg-[#B42318] px-3.5 text-[13.5px] font-medium text-white transition-colors hover:bg-[#912018] disabled:opacity-60"
                >
                  {apagando ? "Apagando…" : "Apagar"}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmando(true)}
                className="h-9 shrink-0 rounded-full border border-black/[0.1] px-3.5 text-[13.5px] font-medium text-[#B42318] transition-colors hover:bg-[#FEF3F2]"
              >
                Apagar memória
              </button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default MemoriaDoTilo;
