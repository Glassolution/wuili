import { useState, type MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, CircleHelp, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import HelpArticleContent from "@/components/help-center/HelpArticleContent";

/** Artigo de abertura do guia (Central de Ajuda, categoria pós-venda). */
const ARTIGO_INICIAL = "pos-venda-fluxo";

/**
 * Guia "O que fazer depois da venda" dentro de Pedidos.
 *
 * Regra do AGENTS.md: o app não tem botão nem link para a Central de Ajuda. Por isso o
 * texto do artigo é mostrado aqui mesmo, e os links dele para outros artigos
 * (/ajuda/<categoria>/<slug>) abrem o outro artigo nesta janela, sem sair de Pedidos.
 */
const GuiaPosVenda = ({ variante }: { variante: "desktop" | "mobile" }) => {
  const [aberto, setAberto] = useState(false);
  const [historico, setHistorico] = useState<string[]>([ARTIGO_INICIAL]);
  const slug = historico[historico.length - 1];

  const { data: artigo, isLoading, isError } = useQuery({
    queryKey: ["guia-pos-venda", slug],
    enabled: aberto,
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("help_articles")
        .select("title, summary, content")
        .eq("slug", slug)
        .eq("status", "published")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const abrir = () => {
    setHistorico([ARTIGO_INICIAL]);
    setAberto(true);
  };

  // Links internos do artigo: abre o artigo citado aqui dentro; nenhum leva para a Central.
  const interceptarLinks = (event: MouseEvent<HTMLDivElement>) => {
    const link = (event.target as HTMLElement).closest("a");
    const href = link?.getAttribute("href") ?? "";
    if (!href.startsWith("/")) return;
    event.preventDefault();
    const destino = href.match(/^\/(?:dashboard\/)?ajuda\/[^/]+\/([^/?#]+)/)?.[1];
    if (destino && destino !== slug) setHistorico((atual) => [...atual, destino]);
  };

  return (
    <>
      {variante === "desktop" ? (
        <button
          type="button"
          onClick={abrir}
          className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-black/[0.08] bg-white px-4 text-[12px] font-semibold text-[#111111] shadow-[0_8px_18px_rgba(17,17,17,0.035)] transition hover:border-black/15 hover:bg-[#F7F7F8]"
        >
          <CircleHelp size={14} strokeWidth={1.9} className="text-[#2563EB]" />
          O que fazer depois da venda
        </button>
      ) : (
        <button
          type="button"
          onClick={abrir}
          aria-label="O que fazer depois da venda"
          className="inline-flex h-9 items-center gap-1.5 rounded-[12px] border border-black/[0.08] bg-white px-3 text-[12px] font-semibold active:scale-95"
        >
          <CircleHelp size={15} strokeWidth={1.9} className="text-[#2563EB]" />
          Pós-venda
        </button>
      )}

      <Dialog open={aberto} onOpenChange={setAberto}>
        <DialogContent className="flex max-h-[85vh] max-w-lg flex-col gap-0 p-0">
          <DialogHeader className="border-b border-black/[0.06] px-5 pb-3 pt-5 text-left">
            {historico.length > 1 && (
              <button
                type="button"
                onClick={() => setHistorico((atual) => atual.slice(0, -1))}
                className="mb-2 inline-flex w-fit items-center gap-1 text-[12px] font-semibold text-[#2563EB]"
              >
                <ArrowLeft size={13} /> Voltar
              </button>
            )}
            <DialogTitle className="pr-6 text-[17px]">{artigo?.title ?? "O que fazer depois da venda"}</DialogTitle>
            <DialogDescription className={artigo?.summary ? "" : "sr-only"}>
              {artigo?.summary || "Passo a passo depois de uma venda."}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto px-5 py-4" onClickCapture={interceptarLinks}>
            {isLoading ? (
              <div className="flex justify-center py-10 text-[#8E8E93]">
                <Loader2 size={18} className="animate-spin" />
              </div>
            ) : isError || !artigo ? (
              <p className="py-6 text-center text-[13px] text-[#8E8E93]">
                Não foi possível carregar o guia agora. Tente de novo em instantes.
              </p>
            ) : (
              <HelpArticleContent markdown={artigo.content} />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
};

export default GuiaPosVenda;
