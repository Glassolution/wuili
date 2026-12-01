import { useEffect, useState } from "react";
import { recortarLogoDaImagem, type LogoRecortada } from "@/lib/recorteDaLogo";

// O modelo redesenha a cada quadro: o recorte é feito uma vez por logo.
const prontas = new Map<string, LogoRecortada>();
const emAndamento = new Map<string, Promise<LogoRecortada>>();

/** Logo sem fundo e já aparada (src/lib/recorteDaLogo.ts). `undefined` enquanto prepara. */
export function useLogoRecortada(src: string | null | undefined): LogoRecortada | undefined {
  const [logo, setLogo] = useState<LogoRecortada | undefined>(() => (src ? prontas.get(src) : undefined));

  useEffect(() => {
    if (!src) {
      setLogo(undefined);
      return;
    }
    const pronta = prontas.get(src);
    if (pronta) {
      setLogo(pronta);
      return;
    }
    setLogo(undefined);
    let ativo = true;
    let pedido = emAndamento.get(src);
    if (!pedido) {
      pedido = recortarLogoDaImagem(src).then((r) => {
        prontas.set(src, r);
        emAndamento.delete(src);
        return r;
      });
      emAndamento.set(src, pedido);
    }
    void pedido.then((r) => {
      if (ativo) setLogo(r);
    });
    return () => {
      ativo = false;
    };
  }, [src]);

  return logo;
}
