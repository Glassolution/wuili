import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const upload = vi.fn();
const remove = vi.fn();
const erro = vi.fn();
const createSignedUrl = vi.fn();
vi.mock("@/integrations/supabase/client", () => ({ supabase: { storage: { from: () => ({ upload, remove, createSignedUrl }) } } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ user: { id: "pessoa-1" } }) }));
vi.mock("@/components/ui/velo-toast", () => ({ veloToast: { error: (m: string) => erro(m) } }));
vi.mock("@/lib/atlasDemo", () => ({ atlasEmModoDemo: () => false }));

import { useFotosDoTilo } from "@/hooks/useFotosDoTilo";
import { lerAnexos, MAX_FOTOS, TEXTO_SO_FOTO } from "@/lib/fotosDoTilo";
import { intencaoDeSuporte } from "@/lib/tiloSuporte";
import { BotaoDeFoto, FotosDaMensagem, PreviasDasFotos } from "./FotosDoTilo";

const enviado = vi.fn();
const Caixa = () => {
  const fotos = useFotosDoTilo();
  return (
    <div data-testid="caixa" {...fotos.eventos}>
      <PreviasDasFotos fotos={fotos.fotos} aoRemover={fotos.remover} />
      <BotaoDeFoto aoEscolher={fotos.adicionar} className="" />
      <button disabled={fotos.subindo} onClick={() => enviado(fotos.retirar())}>Mandar</button>
    </div>
  );
};
const foto = (nome = "print.png", type = "image/png") => new File(["x"], nome, { type });
const colar = (...files: File[]) => fireEvent.paste(screen.getByTestId("caixa"), { clipboardData: { files } });

beforeEach(() => {
  vi.clearAllMocks();
  upload.mockResolvedValue({ error: null });
  remove.mockResolvedValue({ error: null });
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:${(n += 1)}`);
  URL.revokeObjectURL = vi.fn();
  // jsdom não decodifica imagem nem desenha em canvas.
  vi.stubGlobal("Image", class {
    naturalWidth = 4096;
    naturalHeight = 2048;
    onload?: () => void;
    set src(_: string) { queueMicrotask(() => this.onload?.()); }
  });
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ fillRect: vi.fn(), drawImage: vi.fn() })) as never;
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback) { cb(new Blob(["jpg"], { type: "image/jpeg" })); };
});

describe("fotos na conversa com o Tilo", () => {
  it("foto colada sobe reduzida, na pasta da própria pessoa, e vai na mensagem", async () => {
    render(<Caixa />);
    colar(foto());
    expect(screen.getByText("Mandar")).toBeDisabled();
    await screen.findByAltText("Foto 1");
    expect(upload).toHaveBeenCalledWith(expect.stringMatching(/^pessoa-1\/[\w-]+\.jpg$/), expect.any(Blob), expect.objectContaining({ contentType: "image/jpeg" }));
    fireEvent.click(screen.getByText("Mandar"));
    expect(enviado).toHaveBeenCalledWith([{ caminho: upload.mock.calls[0][0], largura: 2048, altura: 1024 }]);
    expect(screen.queryByAltText("Foto 1")).toBeNull();
  });

  it("colar texto continua funcionando como antes", () => {
    render(<Caixa />);
    // fireEvent devolve false quando alguém chama preventDefault.
    expect(colar()).toBe(true);
    expect(upload).not.toHaveBeenCalled();
  });

  it("tirar a foto apaga o arquivo", async () => {
    render(<Caixa />);
    colar(foto());
    await screen.findByAltText("Foto 1");
    fireEvent.click(screen.getByLabelText("Tirar foto 1"));
    expect(remove).toHaveBeenCalledWith([upload.mock.calls[0][0]]);
  });

  it("avisa e limpa a caixa quando o envio falha", async () => {
    upload.mockResolvedValue({ error: { message: "Bucket not found" } });
    render(<Caixa />);
    colar(foto());
    await waitFor(() => expect(erro).toHaveBeenCalledWith("Não consegui enviar a foto agora. Tente de novo em instantes."));
    expect(screen.queryByLabelText("Fotos para enviar")).toBeNull();
  });

  it("respeita o limite de fotos por mensagem", async () => {
    render(<Caixa />);
    await act(async () => { colar(...Array.from({ length: MAX_FOTOS + 2 }, (_, i) => foto(`${i}.png`))); });
    await screen.findByAltText(`Foto ${MAX_FOTOS}`);
    expect(upload).toHaveBeenCalledTimes(MAX_FOTOS);
    expect(erro).toHaveBeenCalled();
  });

  it("conversa antiga abre a foto por URL assinada e amplia no clique", async () => {
    createSignedUrl.mockResolvedValue({ data: { signedUrl: "https://exemplo/foto.jpg" }, error: null });
    render(<FotosDaMensagem dados={{ anexos: [{ caminho: "pessoa-1/antiga.jpg", largura: 1, altura: 1 }] }} />);
    const imagem = await screen.findByAltText("Foto enviada ao Tilo");
    expect(imagem).toHaveAttribute("src", "https://exemplo/foto.jpg");
    fireEvent.click(screen.getByLabelText("Ampliar imagem"));
    expect(screen.getByLabelText("Fechar imagem")).toBeInTheDocument();
  });

  it("ignora anexos estranhos e o texto padrão não abre o suporte", () => {
    expect(lerAnexos(null)).toEqual([]);
    expect(lerAnexos({ anexos: [null, { caminho: 1 }, { caminho: "a/b.jpg", largura: 1, altura: 1 }] })).toHaveLength(1);
    expect(intencaoDeSuporte(TEXTO_SO_FOTO)).toBeNull();
  });
});
