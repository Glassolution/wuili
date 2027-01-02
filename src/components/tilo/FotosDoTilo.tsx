import { useRef, type ReactNode } from "react";
import { Loader2, X } from "lucide-react";
import { ImageAdd01Icon } from "hugeicons-react";
import SupportAttachment from "@/components/dashboard/SupportAttachment";
import type { FotoNaCaixa } from "@/hooks/useFotosDoTilo";
import { BUCKET_DO_TILO, FORMATOS_DA_FOTO, lerAnexos, previaDaFoto } from "@/lib/fotosDoTilo";

/** Abre a galeria, a câmera (no celular) ou os arquivos. */
export const BotaoDeFoto = ({
  aoEscolher,
  className,
  children,
}: {
  aoEscolher: (arquivos: File[]) => void;
  className: string;
  children?: ReactNode;
}) => {
  const campoRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <button
        type="button"
        aria-label="Enviar foto"
        title="Enviar foto ou print"
        className={className}
        onClick={(e) => {
          e.stopPropagation();
          campoRef.current?.click();
        }}
      >
        {children ?? <ImageAdd01Icon size={20} strokeWidth={1.6} aria-hidden="true" />}
      </button>
      <input
        ref={campoRef}
        type="file"
        accept={FORMATOS_DA_FOTO}
        multiple
        hidden
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          aoEscolher(Array.from(e.target.files ?? []));
          // Permite escolher o mesmo arquivo de novo.
          e.target.value = "";
        }}
      />
    </>
  );
};

/** Miniaturas dentro da caixa, antes de enviar. */
export const PreviasDasFotos = ({
  fotos,
  aoRemover,
  className = "",
}: {
  fotos: FotoNaCaixa[];
  aoRemover: (id: string) => void;
  className?: string;
}) =>
  fotos.length === 0 ? null : (
    <ul aria-label="Fotos para enviar" className={`flex flex-wrap gap-2 ${className}`}>
      {fotos.map((foto, i) => {
        const previa = foto.anexo && previaDaFoto(foto.anexo.caminho);
        return (
          <li key={foto.id} className="relative h-16 w-16">
            <span className="grid h-full w-full place-items-center overflow-hidden rounded-[12px] border border-black/10 bg-[#F4F4F5]">
              {previa ? (
                <img src={previa} alt={`Foto ${i + 1}`} className="h-full w-full object-cover" />
              ) : (
                <Loader2 role="status" aria-label="Enviando a foto" className="h-4 w-4 animate-spin text-[#71717A]" />
              )}
            </span>
            <button
              type="button"
              aria-label={`Tirar foto ${i + 1}`}
              onClick={(e) => {
                e.stopPropagation();
                aoRemover(foto.id);
              }}
              className="absolute -right-1.5 -top-1.5 grid h-6 w-6 place-items-center rounded-full border-2 border-white bg-[#18181B] text-white"
            >
              <X className="h-3 w-3" strokeWidth={2.6} aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );

/** Fotos dentro da conversa: clique amplia. */
export const FotosDaMensagem = ({ dados }: { dados: unknown }) => {
  const anexos = lerAnexos(dados);
  if (anexos.length === 0) return null;
  return (
    <div className="flex max-w-[85%] flex-wrap justify-end gap-2">
      {anexos.map((a) => (
        <SupportAttachment
          key={a.caminho}
          path={a.caminho}
          bucket={BUCKET_DO_TILO}
          urlInicial={previaDaFoto(a.caminho)}
          alt="Foto enviada ao Tilo"
        />
      ))}
    </div>
  );
};
