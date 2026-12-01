/*
  Vídeo da VSL da página de vendas /vender (01/12/2026).

  É o ÚNICO lugar para trocar o vídeo. Cole em `endereco`:
  - um link do YouTube (watch, youtu.be ou shorts) ou do Vimeo, que vira o
    player embutido sozinho;
  - um link de player embutido (Panda Video, Vturb, Bunny…: o `src` do iframe);
  - ou um arquivo .mp4/.webm (por exemplo em `public/vender/vsl.mp4` → "/vender/vsl.mp4").

  `capa` (opcional) é a imagem mostrada antes do play no caso de arquivo .mp4.

  Enquanto `endereco` estiver vazio, a etapa do vídeo some do funil em produção;
  no `npm run dev` aparece um quadro reservado para ver o lugar dela.
*/
export const VIDEO_DA_VSL = {
  // Vídeo do dono (Downloads/"video vsl.mp4", 01/12/2026), comprimido para 720p
  // com faststart: 88 MB → 5,7 MB, 48 s, vertical 9:16, legenda já no vídeo.
  endereco: "/vender/vsl.mp4",
  capa: "/vender/vsl-capa.jpg",
  /** "vertical" (9:16, gravado no celular) ou "horizontal" (16:9). */
  formato: "vertical" as "vertical" | "horizontal",
  /** Texto curto acima do player. */
  titulo: "A verdade sobre vender no Mercado Livre sem estoque",
};

export type FonteDoVideo =
  | { tipo: "iframe"; src: string }
  | { tipo: "arquivo"; src: string }
  | null;

/** Converte o link colado em algo que o player sabe tocar. */
export function fonteDoVideo(endereco: string): FonteDoVideo {
  const limpo = endereco.trim();
  if (!limpo) return null;
  if (/\.(mp4|webm|m3u8)(\?|#|$)/i.test(limpo)) return { tipo: "arquivo", src: limpo };

  try {
    const url = new URL(limpo, "https://velo.invalid");
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be" || host.endsWith("youtube.com")) {
      const id =
        host === "youtu.be"
          ? url.pathname.slice(1)
          : url.searchParams.get("v") ?? url.pathname.split("/").filter(Boolean).pop() ?? "";
      if (id) return { tipo: "iframe", src: `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1&playsinline=1` };
    }

    if (host === "vimeo.com") {
      const id = url.pathname.split("/").filter(Boolean)[0];
      if (id) return { tipo: "iframe", src: `https://player.vimeo.com/video/${id}?dnt=1` };
    }
  } catch {
    // Link estranho: tenta como iframe mesmo.
  }

  return { tipo: "iframe", src: limpo };
}

export const temVideoDaVsl = () => fonteDoVideo(VIDEO_DA_VSL.endereco) !== null;

/** Só o .mp4 dá para acompanhar; YouTube, Vimeo e iframes não travam o "Continuar". */
export const vslAcompanhaProgresso = () => fonteDoVideo(VIDEO_DA_VSL.endereco)?.tipo === "arquivo";
