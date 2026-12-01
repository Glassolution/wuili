import { useEffect, useState } from "react";
import { luzDaFaixa, luzDoTopo, tomDoLadoDoTexto, type TomDaFoto } from "@/lib/tomDaFoto";

const lidos = new Map<string, TomDaFoto | null>();

/**
 * Tom da foto no lado do texto (src/lib/tomDaFoto.ts), na faixa de cima com "topo" ou na do meio com "centro".
 * null enquanto lê ou se não der para ler (CORS).
 */
export function useTomDaFoto(src: string | null | undefined, pessoaAEsquerda: boolean | "topo" | "centro"): TomDaFoto | null {
  const chave = src ? `${pessoaAEsquerda === "topo" ? "t" : pessoaAEsquerda === "centro" ? "c" : pessoaAEsquerda ? "e" : "d"}|${src}` : "";
  const [tom, setTom] = useState<TomDaFoto | null>(() => (chave ? lidos.get(chave) ?? null : null));

  useEffect(() => {
    if (!src) {
      setTom(null);
      return;
    }
    if (lidos.has(chave)) {
      setTom(lidos.get(chave) ?? null);
      return;
    }
    let ativo = true;
    const img = new Image();
    if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
    img.onload = () => {
      let resultado: TomDaFoto | null = null;
      try {
        // Pequena basta para a média de luz.
        const tela = document.createElement("canvas");
        tela.width = 64;
        tela.height = 36;
        const ctx = tela.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, 64, 36);
          const px = ctx.getImageData(0, 0, 64, 36).data;
          resultado =
            pessoaAEsquerda === "topo"
              ? luzDoTopo(px, 64, 36) > 165 ? "clara" : "escura"
              : pessoaAEsquerda === "centro"
                ? luzDaFaixa(px, 64, 36, 0.3, 0.7) > 165 ? "clara" : "escura"
                : tomDoLadoDoTexto(px, 64, 36, pessoaAEsquerda);
        }
      } catch {
        resultado = null;
      }
      lidos.set(chave, resultado);
      if (ativo) setTom(resultado);
    };
    img.onerror = () => {
      lidos.set(chave, null);
      if (ativo) setTom(null);
    };
    img.src = src;
    return () => {
      ativo = false;
    };
  }, [src, chave, pessoaAEsquerda]);

  return tom;
}
