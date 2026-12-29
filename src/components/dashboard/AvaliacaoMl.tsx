import { Star } from "lucide-react";
import { textoDeAvaliacao, type Avaliacao } from "@/lib/numerosDoCatalogo";

/** "★ 4,6 (38 avaliações no Mercado Livre)". Sem avaliação suficiente, não desenha nada. */
export default function AvaliacaoMl({ avaliacao, className = "", estrela = 11 }: { avaliacao: Avaliacao | null | undefined; className?: string; estrela?: number }) {
  const texto = textoDeAvaliacao(avaliacao);
  if (!texto) return null;
  return (
    <p className={`flex items-start gap-1 text-[#3A3A3C] ${className}`}>
      <Star size={estrela} strokeWidth={0} className="mt-[0.15em] shrink-0 fill-[#111111]" aria-hidden="true" />
      <span>{texto}</span>
    </p>
  );
}
