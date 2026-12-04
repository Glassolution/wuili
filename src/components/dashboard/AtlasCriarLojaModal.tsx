import { useEffect, useRef, useState, type FormEvent } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ImagePlus, ListPlus, Quote, Sparkles, Store, Type, Upload, X } from "lucide-react";

import { veloToast } from "@/components/ui/velo-toast";
import { recortarLogoDaImagem } from "@/lib/recorteDaLogo";
import {
  ROTULO_DO_TIPO,
  corPrincipal,
  descreverProdutos,
  exemploDeProdutos,
  type BriefingDaLoja,
  type PedidoDeLoja,
} from "@/lib/briefingDaLoja";

/**
 * Modal "Criar meu site": o que a conversa não pergunta (logo, nome, produtos).
 * Ao confirmar, o chat mostra a construção passo a passo (AtlasConstrucaoDaLoja).
 */

/** Campo de texto do modal (borda clara, anel suave no foco). */
const CAMPO =
  "block w-full rounded-[12px] border border-[#E4E7EC] bg-white text-[14px] text-[#101828] shadow-[0_1px_2px_rgba(16,24,40,0.04)] outline-none transition-[border-color,box-shadow] placeholder:text-[#98A2B3] hover:border-[#D0D5DD] focus:border-[#98A2B3] focus:shadow-[0_0_0_4px_rgba(152,162,179,0.18)]";

/** Reduz a logo para no máximo 256px (vai no metadata da loja). SVG fica como veio. */
async function lerLogo(arquivo: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const leitor = new FileReader();
    leitor.onload = () => resolve(String(leitor.result));
    leitor.onerror = () => reject(new Error("Não consegui ler a imagem"));
    leitor.readAsDataURL(arquivo);
  });
  if (arquivo.type === "image/svg+xml") return dataUrl;
  // Sem o quadrado de fundo e sem sobra em volta (recorteDaLogo.ts); 384px para a logo larga ficar nítida.
  const recortada = await recortarLogoDaImagem(dataUrl, 384);
  if (recortada.src === dataUrl) throw new Error("Imagem inválida");
  return recortada.src;
}

type Props = {
  briefing: BriefingDaLoja | null;
  onFechar: () => void;
  onCriar: (pedido: PedidoDeLoja) => void;
};

const AtlasCriarLojaModal = ({ briefing, onFechar, onCriar }: Props) => {
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");
  const [produtos, setProdutos] = useState("");
  const [logo, setLogo] = useState<string | null>(null);
  const [lendoLogo, setLendoLogo] = useState(false);
  const arquivoRef = useRef<HTMLInputElement>(null);

  // Cada briefing novo começa com o formulário limpo.
  useEffect(() => {
    if (!briefing) return;
    setNome("");
    setDescricao("");
    setProdutos("");
    setLogo(null);
  }, [briefing]);

  const escolherLogo = async (arquivo: File | undefined) => {
    if (!arquivo) return;
    if (!arquivo.type.startsWith("image/")) {
      veloToast.error("Envie uma imagem (PNG, JPG, WEBP ou SVG)");
      return;
    }
    if (arquivo.size > 5 * 1024 * 1024) {
      veloToast.error("A logo pode ter até 5 MB");
      return;
    }
    setLendoLogo(true);
    try {
      setLogo(await lerLogo(arquivo));
    } catch (e) {
      veloToast.error(e instanceof Error ? e.message : "Não consegui usar essa imagem");
    } finally {
      setLendoLogo(false);
    }
  };

  const criar = (evento: FormEvent) => {
    evento.preventDefault();
    if (!briefing || !nome.trim()) return;
    onCriar({
      briefing,
      nome: nome.trim().slice(0, 60),
      logo,
      descricao: descricao.trim().slice(0, 160),
      produtosPlanejados: produtos
        .split("\n")
        .map((p) => p.trim())
        .filter(Boolean)
        .slice(0, 30),
    });
  };

  const cor = corPrincipal(briefing?.cores);
  const ehServico = briefing?.tipo === "servico";

  return (
    <DialogPrimitive.Root open={!!briefing} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-[#0B1220]/25 backdrop-blur-[6px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          // Desliga o relevo global dos botões escuros (index.css).
          data-velo-flat-buttons
          className="fixed left-1/2 top-1/2 z-[81] flex max-h-[calc(100svh-32px)] w-[calc(100vw-32px)] max-w-[520px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[24px] bg-white shadow-[0_0_0_1px_rgba(16,24,40,0.06),0_32px_80px_-24px_rgba(16,24,40,0.35)] focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.97]"
        >
          {briefing && (
            <form onSubmit={criar} className="flex min-h-0 flex-col">
              {/* Cabeçalho: faixa clara na cor da loja, com uma grade bem leve. */}
              <div
                className="relative shrink-0 overflow-hidden px-7 pb-5 pt-7"
                style={{
                  background: `linear-gradient(180deg, ${cor.hex}1F 0%, ${cor.hex}0A 55%, #FFFFFF 100%)`,
                }}
              >
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-0 opacity-[0.5]"
                  style={{
                    backgroundImage:
                      "linear-gradient(rgba(16,24,40,0.05) 1px, transparent 1px), linear-gradient(90deg, rgba(16,24,40,0.05) 1px, transparent 1px)",
                    backgroundSize: "44px 44px",
                    maskImage: "linear-gradient(180deg, #000 0%, transparent 90%)",
                    WebkitMaskImage: "linear-gradient(180deg, #000 0%, transparent 90%)",
                  }}
                />
                <div className="relative flex items-start gap-4">
                  <span
                    aria-hidden
                    className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] border border-white bg-white/80 shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_12px_-4px_rgba(16,24,40,0.12)]"
                    style={{ color: cor.hex }}
                  >
                    <Store className="h-[22px] w-[22px]" strokeWidth={1.7} />
                  </span>
                  <div className="min-w-0 flex-1 pt-0.5">
                    <DialogPrimitive.Title className="text-[20px] font-semibold leading-7 tracking-[-0.02em] text-[#101828]">
                      Criar meu site
                    </DialogPrimitive.Title>
                    <DialogPrimitive.Description className="mt-0.5 text-[14px] leading-5 text-[#667085]">
                      Últimos detalhes. Você muda tudo depois no editor.
                    </DialogPrimitive.Description>
                  </div>
                  <DialogPrimitive.Close
                    className="-mr-1 -mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-[10px] border border-[#E4E7EC] bg-white text-[#667085] shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors hover:bg-[#F9FAFB] hover:text-[#101828]"
                    aria-label="Fechar"
                  >
                    <X className="h-4 w-4" strokeWidth={2} />
                  </DialogPrimitive.Close>
                </div>

                {/* O que a conversa já decidiu. */}
                <div className="relative mt-5 flex flex-wrap gap-1.5">
                  {[
                    `Loja de ${briefing.nicho}`,
                    ROTULO_DO_TIPO[briefing.tipo],
                    briefing.estilo,
                    briefing.marca?.fonte ? `Fonte ${briefing.marca.fonte}` : null,
                  ]
                    .filter(Boolean)
                    .map((item) => (
                      <span
                        key={item}
                        className="inline-flex h-7 items-center rounded-full border border-[#E4E7EC] bg-white px-3 text-[12.5px] font-medium text-[#344054]"
                      >
                        {item}
                      </span>
                    ))}
                  {briefing.cores && (
                    <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-[#E4E7EC] bg-white pl-2 pr-3 text-[12.5px] font-medium text-[#344054]">
                      <span aria-hidden className="h-3.5 w-3.5 rounded-full ring-2 ring-white" style={{ background: cor.hex, boxShadow: `0 0 0 3px ${cor.hex}26` }} />
                      {briefing.cores}
                    </span>
                  )}
                </div>
              </div>

              <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-7 pb-2 pt-3">
                {/* Logo: cartão com a miniatura, o texto e o botão à direita. */}
                <div>
                  <span className="text-[13px] font-medium text-[#667085]">
                    {briefing.marca?.tem ? "Logo da sua marca" : "Logo da marca"}
                    <span className="ml-1.5 font-normal text-[#98A2B3]">{briefing.marca?.tem ? "· a loja usa a sua" : "· opcional"}</span>
                  </span>
                  <div className="mt-2 flex items-center gap-4 rounded-[14px] border border-[#E4E7EC] p-3 pr-3.5">
                    <button
                      type="button"
                      onClick={() => arquivoRef.current?.click()}
                      className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-[12px] border border-[#EAECF0] bg-[#F9FAFB] text-[#98A2B3] transition-colors hover:text-[#475467]"
                      aria-label={logo ? "Trocar a logo" : "Enviar a logo"}
                    >
                      {logo ? (
                        <img src={logo} alt="Logo enviada" className="h-full w-full object-contain p-1.5" />
                      ) : (
                        <ImagePlus className="h-5 w-5" strokeWidth={1.6} />
                      )}
                    </button>
                    <div className="min-w-0 flex-1 text-[13px] leading-5">
                      {lendoLogo ? (
                        <span className="text-[#667085]">Preparando a imagem...</span>
                      ) : logo ? (
                        <>
                          <span className="block font-medium text-[#101828]">Logo pronta</span>
                          <button type="button" onClick={() => setLogo(null)} className="text-[#667085] hover:text-[#101828] hover:underline">
                            Remover
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="block font-medium text-[#101828]">PNG, JPG ou SVG</span>
                          <span className="text-[#667085]">Até 5 MB. Sem logo, a loja usa o nome.</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => arquivoRef.current?.click()}
                      disabled={lendoLogo}
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-[#D0D5DD] bg-white px-3 text-[13px] font-medium text-[#344054] shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors hover:bg-[#F9FAFB] disabled:opacity-50"
                    >
                      <Upload className="h-3.5 w-3.5" strokeWidth={2} />
                      {logo ? "Trocar" : "Enviar"}
                    </button>
                    <input
                      ref={arquivoRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      onChange={(e) => {
                        void escolherLogo(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </div>
                </div>

                <label className="block">
                  <span className="text-[13px] font-medium text-[#667085]">Nome da loja ou marca</span>
                  <span className="relative mt-2 block">
                    <Type aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#98A2B3]" strokeWidth={1.8} />
                    <input
                      value={nome}
                      onChange={(e) => setNome(e.target.value)}
                      maxLength={60}
                      required
                      autoFocus
                      placeholder="Como sua loja vai se chamar?"
                      className={CAMPO + " h-11 pl-10 pr-3.5"}
                    />
                  </span>
                </label>

                <label className="block">
                  <span className="text-[13px] font-medium text-[#667085]">
                    Uma frase sobre a loja
                    <span className="ml-1.5 font-normal text-[#98A2B3]">· opcional</span>
                  </span>
                  <span className="relative mt-2 block">
                    <Quote aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-[16px] w-[16px] -translate-y-1/2 text-[#98A2B3]" strokeWidth={1.8} />
                    <input
                      value={descricao}
                      onChange={(e) => setDescricao(e.target.value)}
                      maxLength={160}
                      placeholder={`Ex.: ${briefing.nicho} com atendimento de verdade`}
                      className={CAMPO + " h-11 pl-10 pr-3.5"}
                    />
                  </span>
                </label>

                <label className="block">
                  <span className="text-[13px] font-medium text-[#667085]">
                    {ehServico ? "Serviços" : "Produtos"} que você quer na loja
                    <span className="ml-1.5 font-normal text-[#98A2B3]">· um por linha</span>
                  </span>
                  <span className="relative mt-2 block">
                    <ListPlus aria-hidden className="pointer-events-none absolute left-3.5 top-3 h-[18px] w-[18px] text-[#98A2B3]" strokeWidth={1.8} />
                    <textarea
                      value={produtos}
                      onChange={(e) => setProdutos(e.target.value)}
                      rows={3}
                      placeholder={exemploDeProdutos(briefing)}
                      className={CAMPO + " resize-none py-2.5 pl-10 pr-3.5 leading-[1.55]"}
                    />
                  </span>
                  <span className="mt-1.5 block text-[12.5px] text-[#98A2B3]">{descreverProdutos(briefing)}.</span>
                </label>
              </div>

              <div className="flex shrink-0 items-center justify-between gap-3 px-7 pb-6 pt-5">
                <DialogPrimitive.Close className="h-11 rounded-[12px] border border-[#D0D5DD] bg-white px-4 text-[14px] font-medium text-[#344054] shadow-[0_1px_2px_rgba(16,24,40,0.05)] transition-colors hover:bg-[#F9FAFB]">
                  Cancelar
                </DialogPrimitive.Close>
                <button
                  type="submit"
                  disabled={!nome.trim() || lendoLogo}
                  className="inline-flex h-11 items-center gap-2 rounded-[12px] bg-[#101828] px-5 text-[14px] font-semibold text-white shadow-[0_1px_2px_rgba(16,24,40,0.1),inset_0_1px_0_rgba(255,255,255,0.12)] transition-colors hover:bg-[#1D2939] disabled:bg-[#F2F4F7] disabled:text-[#98A2B3] disabled:shadow-none"
                >
                  <Sparkles className="h-4 w-4" strokeWidth={1.9} />
                  Criar meu site
                </button>
              </div>
            </form>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};

export default AtlasCriarLojaModal;
