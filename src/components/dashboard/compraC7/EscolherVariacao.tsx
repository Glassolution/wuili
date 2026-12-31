// Passo "qual variação vai para o comprador" da janela de pagar. Vale só para este pedido.
import { Check, Package } from "lucide-react";
import { formatBRL, type ItemParaEscolher } from "./compraC7";

export default function EscolherVariacao({
  itens,
  escolhas,
  onEscolher,
}: {
  itens: ItemParaEscolher[];
  escolhas: Record<string, string>;
  onEscolher: (chave: string, opcao: string) => void;
}) {
  return (
    <div className="mt-4 space-y-5">
      {itens.map((i) => (
        <div key={i.chave} role="radiogroup" aria-label={i.titulo ?? "Produto"}>
          <p className="line-clamp-2 text-[14px] font-medium leading-snug text-[#0A0A0A]">{i.titulo ?? "Produto"}</p>
          <p className="mt-0.5 text-[12px] text-[#737373]">
            {i.quantidade} un.{i.vendida ? <> · o comprador pediu <span className="font-semibold text-[#0A0A0A]">{i.vendida}</span></> : null}
          </p>
          {i.opcoes.length === 0 && <p className="mt-2 rounded-xl bg-[#F5F5F5] p-3 text-[12px] text-[#525252]">A fornecedora não tem este produto agora.</p>}
          {i.opcoes.length === 1 && (
            <p className="mt-2 rounded-xl bg-[#F5F5F5] p-3 text-[12px] leading-relaxed text-[#525252]">
              A fornecedora tem um item só para este produto: a cor ou o modelo pode vir sortido. Confira se é o produto que você vendeu.
            </p>
          )}
          <div className="mt-2 space-y-2">
            {i.opcoes.map((o) => {
              const marcada = escolhas[i.chave] === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  role="radio"
                  aria-checked={marcada}
                  disabled={!o.disponivel}
                  onClick={() => onEscolher(i.chave, o.id)}
                  className={`flex min-h-[60px] w-full items-center gap-3 rounded-xl border p-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${marcada ? "!border-neutral-900 bg-[#FAFAFA]" : "border-black/[0.1] bg-white hover:border-black/25"}`}
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center overflow-hidden rounded-[10px] bg-[#F5F5F5]">
                    {o.imagem ? <img src={o.imagem} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Package size={16} strokeWidth={1.6} className="text-[#A3A3A3]" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[13px] leading-snug text-[#0A0A0A]">{o.nome}</span>
                    <span className="text-[12px] tabular-nums text-[#737373]">{o.disponivel ? (o.preco ? formatBRL(o.preco) : "Preço na próxima etapa") : "Sem estoque"}</span>
                  </span>
                  <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-[6px] border ${marcada ? "border-neutral-900 bg-neutral-900 text-white" : "border-black/20 bg-white"}`}>
                    {marcada && <Check size={13} strokeWidth={3} />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
