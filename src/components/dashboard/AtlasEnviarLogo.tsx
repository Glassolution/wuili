import { useRef, useState } from "react";
import { ImagePlus, Loader2, Upload } from "lucide-react";

import { veloToast } from "@/components/ui/velo-toast";
import { recortarLogoDaImagem } from "@/lib/recorteDaLogo";

/**
 * "Enviar logo" no próprio chat (04/12/2026, no lugar do modal do "Criar meu
 * site"): na etapa "logo" do roteiro de criar loja, a pessoa envia a imagem
 * aqui. A logo fica no navegador (não vai para o Tilo) e o chat recebe só
 * "Enviei a minha logo" ou "Não tenho logo" para seguir a conversa.
 */

/** Reduz a logo (sem fundo, sem sobra em volta; ver recorteDaLogo.ts). SVG fica como veio. */
async function lerLogo(arquivo: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(new Error("Não consegui ler a imagem"));
    leitor.readAsDataURL(arquivo);
  });
  if (arquivo.type === "image/svg+xml") return dataUrl;
  const recortada = await recortarLogoDaImagem(dataUrl, 384);
  if (recortada.src === dataUrl) throw new Error("Imagem inválida");
  return recortada.src;
}

type Props = {
  desativado: boolean;
  onEnviar: (logo: string) => void;
  onPular: () => void;
};

const AtlasEnviarLogo = ({ desativado, onEnviar, onPular }: Props) => {
  const arquivoRef = useRef<HTMLInputElement>(null);
  const [lendo, setLendo] = useState(false);
  const [previa, setPrevia] = useState<string | null>(null);

  const escolher = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    if (!arquivo.type.startsWith("image/")) {
      veloToast.error("Envie uma imagem (PNG, JPG, WEBP ou SVG)");
      return;
    }
    if (arquivo.size > 5 * 1024 * 1024) {
      veloToast.error("A logo pode ter até 5 MB");
      return;
    }
    setLendo(true);
    try {
      const logo = await lerLogo(arquivo);
      setPrevia(logo);
      onEnviar(logo);
    } catch (e) {
      veloToast.error(e instanceof Error ? e.message : "Não consegui usar essa imagem");
    } finally {
      setLendo(false);
    }
  };

  const ocupado = desativado || lendo || previa !== null;

  return (
    <div className="flex w-full max-w-[420px] items-center gap-3.5 rounded-[16px] border !border-[#E4E7EC] bg-white p-3.5 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
      <div className="grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-[14px] bg-[#EFF4FF]">
        {previa ? (
          <img src={previa} alt="Sua logo" className="h-full w-full object-contain p-1.5" />
        ) : (
          <ImagePlus className="h-5 w-5 text-[#2563EB]" strokeWidth={1.9} aria-hidden />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold text-[#101828]">{previa ? "Logo enviada" : "Logo da sua marca"}</p>
        <p className="mt-0.5 text-[12px] leading-[1.4] text-[#667085]">
          {previa ? "Ela vai no topo da sua loja." : "PNG, JPG, WEBP ou SVG, até 5 MB. Eu tiro o fundo."}
        </p>
        {!previa && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={ocupado}
              onClick={() => arquivoRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[10px] bg-[#2563EB] px-3 text-[12.5px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {lendo ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Upload className="h-3.5 w-3.5" strokeWidth={2.2} aria-hidden />}
              {lendo ? "Preparando…" : "Enviar logo"}
            </button>
            <button
              type="button"
              disabled={ocupado}
              onClick={onPular}
              className="inline-flex h-8 items-center rounded-[10px] px-2.5 text-[12.5px] font-medium text-[#475467] transition-colors hover:bg-[#F2F4F7] disabled:opacity-60"
            >
              Não tenho logo
            </button>
          </div>
        )}
      </div>
      <input
        ref={arquivoRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        className="hidden"
        onChange={(e) => {
          void escolher(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </div>
  );
};

export default AtlasEnviarLogo;
