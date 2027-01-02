import { supabase } from "@/integrations/supabase/client";
import { atlasEmModoDemo } from "@/lib/atlasDemo";

/**
 * Fotos na conversa com o Tilo (02/01/2027, pedido do dono: mandar print ou foto
 * para ele ver e ir guiando). A foto é reduzida no navegador, vai para um bucket
 * privado e a mensagem guarda só o caminho, em `product_data.anexos`. Quem abre a
 * foto para o modelo é a função `atlas-chat`.
 */
export const BUCKET_DO_TILO = "tilo-fotos";
export const MAX_FOTOS = 4;
export const FORMATOS_DA_FOTO = "image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif";
/** Texto gravado quando a pessoa manda só a foto. Não aparece no balão. */
export const TEXTO_SO_FOTO = "Veja a foto que enviei e me ajude.";

// Lado maior da foto enviada: print de tela continua legível e o arquivo fica leve no 4G.
const LADO_MAXIMO = 2048;
const TAMANHO_MAXIMO = 20 * 1024 * 1024;

export type AnexoDoTilo = { caminho: string; largura: number; altura: number };

/** A prévia local aparece na hora no balão, sem esperar a URL assinada. */
const previas = new Map<string, string>();
export const previaDaFoto = (caminho: string) => previas.get(caminho) ?? null;

export const lerAnexos = (dados: unknown): AnexoDoTilo[] => {
  const lista = (dados as { anexos?: unknown } | null | undefined)?.anexos;
  if (!Array.isArray(lista)) return [];
  return lista.filter((a): a is AnexoDoTilo => typeof (a as AnexoDoTilo | null)?.caminho === "string").slice(0, MAX_FOTOS);
};

/** Arquivos de imagem de um colar ou arrastar. */
export const imagensDe = (dados: Pick<DataTransfer, "files"> | null | undefined) =>
  Array.from(dados?.files ?? []).filter((f) => f.type.startsWith("image/"));

const abrirImagem = (url: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Não consegui abrir essa foto. Tente em JPG ou PNG."));
    img.src = url;
  });

/** Reduz a foto e converte para JPEG, o que também tira a localização gravada pela câmera. */
async function reduzirFoto(arquivo: File) {
  const url = URL.createObjectURL(arquivo);
  try {
    const img = await abrirImagem(url);
    const escala = Math.min(1, LADO_MAXIMO / Math.max(img.naturalWidth, img.naturalHeight));
    const largura = Math.max(1, Math.round(img.naturalWidth * escala));
    const altura = Math.max(1, Math.round(img.naturalHeight * escala));
    const tela = document.createElement("canvas");
    tela.width = largura;
    tela.height = altura;
    const ctx = tela.getContext("2d");
    if (!ctx) throw new Error("Não consegui preparar essa foto. Tente de novo.");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, largura, altura);
    ctx.drawImage(img, 0, 0, largura, altura);
    const blob = await new Promise<Blob | null>((resolve) => tela.toBlob(resolve, "image/jpeg", 0.88));
    if (!blob) throw new Error("Não consegui preparar essa foto. Tente de novo.");
    return { blob, largura, altura };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function enviarFotoAoTilo(arquivo: File, userId: string): Promise<AnexoDoTilo> {
  if (!arquivo.type.startsWith("image/")) throw new Error("Envie só fotos ou prints de tela.");
  if (arquivo.size > TAMANHO_MAXIMO) throw new Error("A foto deve ter no máximo 20 MB.");
  const { blob, largura, altura } = await reduzirFoto(arquivo);
  const caminho = `${userId}/${crypto.randomUUID()}.jpg`;
  if (!atlasEmModoDemo()) {
    const { error } = await supabase.storage.from(BUCKET_DO_TILO).upload(caminho, blob, { contentType: "image/jpeg", upsert: false });
    if (error) throw new Error("Não consegui enviar a foto agora. Tente de novo em instantes.");
  }
  previas.set(caminho, URL.createObjectURL(blob));
  return { caminho, largura, altura };
}

/** A pessoa tirou a foto antes de mandar: apaga o arquivo, sem travar a tela se falhar. */
export const apagarFotoDoTilo = (caminho: string) => {
  const previa = previas.get(caminho);
  if (previa) URL.revokeObjectURL(previa);
  previas.delete(caminho);
  if (!atlasEmModoDemo()) void supabase.storage.from(BUCKET_DO_TILO).remove([caminho]).catch(() => undefined);
};
