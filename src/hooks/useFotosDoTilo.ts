import { useRef, useState, type ClipboardEvent, type DragEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { veloToast } from "@/components/ui/velo-toast";
import { apagarFotoDoTilo, enviarFotoAoTilo, imagensDe, MAX_FOTOS, type AnexoDoTilo } from "@/lib/fotosDoTilo";

/** `anexo` fica null enquanto a foto sobe. */
export type FotoNaCaixa = { id: string; anexo: AnexoDoTilo | null };

/** Fotos da caixa de mensagem do Tilo: escolher, colar (Ctrl/Cmd+V) e arrastar. */
export function useFotosDoTilo() {
  const { user } = useAuth();
  const [fotos, setFotos] = useState<FotoNaCaixa[]>([]);
  const [arrastando, setArrastando] = useState(false);
  const atuais = useRef<FotoNaCaixa[]>([]);

  const mudar = (fazer: (lista: FotoNaCaixa[]) => FotoNaCaixa[]) => {
    atuais.current = fazer(atuais.current);
    setFotos(atuais.current);
  };

  const adicionar = (arquivos: File[]) => {
    if (arquivos.length === 0) return;
    if (!user?.id) {
      veloToast.error("Entre na sua conta para enviar fotos ao Tilo");
      return;
    }
    const vagas = MAX_FOTOS - atuais.current.length;
    if (arquivos.length > vagas) veloToast.error(`Você pode enviar até ${MAX_FOTOS} fotos por mensagem`);
    for (const arquivo of arquivos.slice(0, Math.max(0, vagas))) {
      const id = crypto.randomUUID();
      mudar((lista) => [...lista, { id, anexo: null }]);
      enviarFotoAoTilo(arquivo, user.id)
        .then((anexo) => {
          // Tirada da caixa enquanto subia: não pode sobrar arquivo guardado.
          if (!atuais.current.some((f) => f.id === id)) return apagarFotoDoTilo(anexo.caminho);
          mudar((lista) => lista.map((f) => (f.id === id ? { id, anexo } : f)));
        })
        .catch((e) => {
          mudar((lista) => lista.filter((f) => f.id !== id));
          veloToast.error(e instanceof Error ? e.message : "Não consegui enviar a foto agora");
        });
    }
  };

  const remover = (id: string) => {
    const foto = atuais.current.find((f) => f.id === id);
    mudar((lista) => lista.filter((f) => f.id !== id));
    if (foto?.anexo) apagarFotoDoTilo(foto.anexo.caminho);
  };

  /** Esvazia a caixa e devolve o que vai na mensagem. */
  const retirar = (): AnexoDoTilo[] => {
    const prontas = atuais.current.flatMap((f) => (f.anexo ? [f.anexo] : []));
    mudar(() => []);
    return prontas;
  };

  const temArquivo = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

  return {
    fotos,
    arrastando,
    subindo: fotos.some((f) => !f.anexo),
    adicionar,
    remover,
    retirar,
    /** Vão na caixa de mensagem. */
    eventos: {
      onPaste: (e: ClipboardEvent) => {
        const imagens = imagensDe(e.clipboardData);
        if (imagens.length === 0) return;
        e.preventDefault();
        adicionar(imagens);
      },
      onDragOver: (e: DragEvent) => {
        if (!temArquivo(e)) return;
        e.preventDefault();
        setArrastando(true);
      },
      onDragLeave: (e: DragEvent) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setArrastando(false);
      },
      onDrop: (e: DragEvent) => {
        if (!temArquivo(e)) return;
        e.preventDefault();
        setArrastando(false);
        const imagens = imagensDe(e.dataTransfer);
        if (imagens.length === 0) veloToast.error("Envie só fotos ou prints de tela");
        adicionar(imagens);
      },
    },
  };
}
