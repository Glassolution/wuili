import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Check, ImagePlus, ListPlus, PenLine, Quote, Store, Upload, X, type LucideIcon } from "lucide-react";

import { veloToast } from "@/components/ui/velo-toast";
import { recortarLogoDaImagem } from "@/lib/recorteDaLogo";
import {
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
  "block w-full rounded-[12px] border border-[#E4E7EC] bg-white text-[14px] text-[#101828] outline-none transition-[border-color,box-shadow] placeholder:text-[#98A2B3] hover:border-[#D0D5DD] focus:border-[#2563EB] focus:shadow-[0_0_0_3px_rgba(37,99,235,0.12)]";

/** Azul da Velo (ícones, borda da escolhida, bolinha marcada e botão principal). */
const AZUL = "#2563EB";

/** Ícone do cartão: azul num quadrado azul bem claro. */
const Ilustracao = ({ icone: Icone }: { icone: LucideIcon }) => (
  <span aria-hidden className="grid h-12 w-12 shrink-0 place-items-center rounded-[14px] bg-[#EFF4FF]" style={{ color: AZUL }}>
    <Icone className="h-[22px] w-[22px]" strokeWidth={1.8} />
  </span>
);

type OpcaoProps = {
  icone: LucideIcon;
  titulo: string;
  selo?: string;
  descricao: string;
  valor: string;
  vazio: boolean;
  sufixo?: string;
  ativa: boolean;
  feita: boolean;
  /** O que o botão faz: abrir um arquivo ou abrir o campo para escrever. */
  acao: "enviar" | "escrever";
  rotulo: string;
  onEscolher: () => void;
  children?: ReactNode;
};

/** Cartão de uma pergunta, no estilo de lista de opções: abre o campo ao escolher. */
const Opcao = ({ icone, titulo, selo, descricao, valor, vazio, sufixo, ativa, feita, acao, rotulo, onEscolher, children }: OpcaoProps) => (
  <div
    className={`rounded-[16px] border bg-white transition-[border-color,box-shadow] duration-200 ${
      ativa ? "border-[#2563EB] shadow-[0_0_0_3px_rgba(37,99,235,0.10)]" : "border-[#EAECF0] hover:border-[#D0D5DD]"
    }`}
  >
    <div className="flex cursor-pointer items-center gap-4 px-4 py-4 sm:px-5" onClick={onEscolher}>
      <Ilustracao icone={icone} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[15.5px] font-semibold tracking-[-0.01em] text-[#101828]">{titulo}</span>
          {selo && (
            <span className="rounded-full bg-[#EFF4FF] px-2 py-[1px] text-[11.5px] font-medium text-[#2563EB]">
              {selo}
            </span>
          )}
        </div>
        <p className="mt-0.5 text-[13.5px] leading-5 text-[#667085]">{descricao}</p>
        {!ativa && (
          <p className="mt-1.5 truncate text-[14px] leading-5">
            <span className={vazio ? "text-[#98A2B3]" : "font-medium text-[#101828]"}>{valor}</span>
            {sufixo && <span className="ml-1.5 text-[13px] text-[#98A2B3]">{sufixo}</span>}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onEscolher();
        }}
        aria-expanded={ativa}
        className={`inline-flex h-10 shrink-0 items-center gap-2 rounded-[10px] border pl-2.5 pr-3.5 text-[14px] font-medium transition-colors ${feita ? "border-[#C7D7FE] bg-[#EFF4FF] text-[#1D4ED8]" : "border-[#E4E7EC] bg-white text-[#344054] hover:bg-[#F9FAFB]"}`}
      >
        {feita ? (
          <span className="grid h-[18px] w-[18px] place-items-center rounded-full" style={{ background: AZUL }}>
            <Check className="h-3 w-3 text-white" strokeWidth={3} />
          </span>
        ) : acao === "enviar" ? (
          <Upload className="h-4 w-4 text-[#2563EB]" strokeWidth={2} />
        ) : (
          <PenLine className="h-4 w-4 text-[#2563EB]" strokeWidth={2} />
        )}
        {rotulo}
      </button>
    </div>
    {ativa && children && <div className="px-4 pb-4 sm:px-5 sm:pb-5">{children}</div>}
  </div>
);

type Pergunta = "logo" | "nome" | "frase" | "produtos";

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
  const [aberta, setAberta] = useState<Pergunta | null>("nome");
  const arquivoRef = useRef<HTMLInputElement>(null);

  // Cada briefing novo começa com o formulário limpo.
  useEffect(() => {
    if (!briefing) return;
    setNome("");
    setDescricao("");
    setProdutos("");
    setLogo(null);
    setAberta("nome");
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

  const ehServico = briefing?.tipo === "servico";
  const itens = produtos.split("\n").map((p) => p.trim()).filter(Boolean).length;
  const alternar = (pergunta: Pergunta) => setAberta((atual) => (atual === pergunta ? null : pergunta));

  return (
    <DialogPrimitive.Root open={!!briefing} onOpenChange={(aberto) => !aberto && onFechar()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[80] bg-[#0B1220]/25 backdrop-blur-[4px] data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          // Desliga o relevo global dos botões escuros (index.css).
          data-velo-flat-buttons
          className="fixed left-1/2 top-1/2 z-[81] flex max-h-[calc(100svh-32px)] w-[calc(100vw-24px)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[24px] bg-white shadow-[0_0_0_1px_rgba(16,24,40,0.05),0_32px_80px_-32px_rgba(16,24,40,0.30)] focus:outline-none data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.97]"
        >
          {briefing && (
            <form onSubmit={criar} className="flex min-h-0 flex-col">
              <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-5 pt-6 sm:px-8 sm:pt-7">
                <div className="min-w-0">
                  <DialogPrimitive.Title className="text-[20px] font-semibold leading-7 tracking-[-0.02em] text-[#101828] sm:text-[22px]">
                    Como vai ser a sua loja de {briefing.nicho}?
                  </DialogPrimitive.Title>
                  <DialogPrimitive.Description className="mt-1 text-[14.5px] leading-6 text-[#667085]">
                    Escolha o que quer preencher agora. Você muda tudo depois no editor.
                  </DialogPrimitive.Description>
                </div>
                <DialogPrimitive.Close
                  className="grid h-9 w-9 shrink-0 place-items-center rounded-[10px] text-[#667085] transition-colors hover:bg-[#F2F4F7] hover:text-[#101828]"
                  aria-label="Fechar"
                >
                  <X className="h-[18px] w-[18px]" strokeWidth={2} />
                </DialogPrimitive.Close>
              </div>

              <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-5 pb-1 sm:px-8">
                <Opcao
                  icone={Store}
                  titulo="Nome da loja"
                  selo="Obrigatório"
                  descricao="Escreva o nome que aparece no topo da loja."
                  valor={nome.trim() || "Ainda sem nome"}
                  vazio={!nome.trim()}
                  ativa={aberta === "nome"}
                  feita={!!nome.trim()}
                  acao="escrever"
                  rotulo={nome.trim() ? "Pronto" : "Escrever"}
                  onEscolher={() => alternar("nome")}
                >
                  <input
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    maxLength={60}
                    autoFocus
                    placeholder="Como sua loja vai se chamar?"
                    aria-label="Nome da loja ou marca"
                    className={CAMPO + " h-11 px-3.5"}
                  />
                </Opcao>

                <Opcao
                  icone={ImagePlus}
                  titulo={briefing.marca?.tem ? "Logo da sua marca" : "Logo da marca"}
                  selo={briefing.marca?.tem ? "Recomendado" : undefined}
                  descricao="Envie a imagem da logo: PNG, JPG ou SVG, até 5 MB."
                  valor={lendoLogo ? "Preparando a imagem..." : logo ? "Logo enviada" : "Sem logo"}
                  vazio={!logo}
                  sufixo={logo ? undefined : "/ a loja usa o nome"}
                  ativa={aberta === "logo"}
                  feita={!!logo}
                  acao="enviar"
                  rotulo={logo ? "Enviada" : "Enviar imagem"}
                  onEscolher={() => {
                    setAberta("logo");
                    if (!logo) arquivoRef.current?.click();
                  }}
                >
                  {logo && (
                    <div className="flex items-center gap-3 rounded-[12px] border border-[#EAECF0] bg-[#F9FAFB] p-2.5">
                      <img src={logo} alt="Logo enviada" className="h-12 w-12 rounded-[10px] border border-[#EAECF0] bg-white object-contain p-1" />
                      <div className="flex-1 text-[13.5px] text-[#475467]">A loja vai usar esta logo.</div>
                      <button type="button" onClick={() => arquivoRef.current?.click()} className="h-9 rounded-[10px] px-3 text-[13.5px] font-medium text-[#344054] hover:bg-white">
                        Trocar
                      </button>
                      <button type="button" onClick={() => setLogo(null)} className="h-9 rounded-[10px] px-3 text-[13.5px] font-medium text-[#B42318] hover:bg-white">
                        Remover
                      </button>
                    </div>
                  )}
                </Opcao>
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

                <Opcao
                  icone={Quote}
                  titulo="Uma frase sobre a loja"
                  descricao="Escreva uma linha curta que apresenta a loja."
                  valor={descricao.trim() || "Sem frase"}
                  vazio={!descricao.trim()}
                  sufixo={descricao.trim() ? undefined : "/ opcional"}
                  ativa={aberta === "frase"}
                  feita={!!descricao.trim()}
                  acao="escrever"
                  rotulo={descricao.trim() ? "Pronto" : "Escrever"}
                  onEscolher={() => alternar("frase")}
                >
                  <input
                    value={descricao}
                    onChange={(e) => setDescricao(e.target.value)}
                    maxLength={160}
                    autoFocus
                    placeholder={`Ex.: ${briefing.nicho} com atendimento de verdade`}
                    aria-label="Uma frase sobre a loja"
                    className={CAMPO + " h-11 px-3.5"}
                  />
                </Opcao>

                <Opcao
                  icone={ListPlus}
                  titulo={`${ehServico ? "Serviços" : "Produtos"} da loja`}
                  descricao={`Escreva um por linha. ${descreverProdutos(briefing)}.`}
                  valor={itens ? `${itens} ${ehServico ? (itens === 1 ? "serviço" : "serviços") : itens === 1 ? "produto" : "produtos"}` : "Nenhum ainda"}
                  vazio={!itens}
                  sufixo={itens ? undefined : "/ opcional"}
                  ativa={aberta === "produtos"}
                  feita={itens > 0}
                  acao="escrever"
                  rotulo={itens ? "Pronto" : "Escrever"}
                  onEscolher={() => alternar("produtos")}
                >
                  <textarea
                    value={produtos}
                    onChange={(e) => setProdutos(e.target.value)}
                    rows={3}
                    autoFocus
                    placeholder={exemploDeProdutos(briefing)}
                    aria-label={`${ehServico ? "Serviços" : "Produtos"} que você quer na loja, um por linha`}
                    className={CAMPO + " resize-none px-3.5 py-2.5 leading-[1.55]"}
                  />
                                  </Opcao>
              </div>

              <div className="flex shrink-0 items-center justify-end gap-2.5 px-5 pb-6 pt-5 sm:px-8">
                <DialogPrimitive.Close className="h-11 rounded-[12px] px-4 text-[14.5px] font-medium text-[#344054] transition-colors hover:bg-[#F2F4F7]">
                  Cancelar
                </DialogPrimitive.Close>
                <button
                  type="submit"
                  disabled={!nome.trim() || lendoLogo}
                  className="h-11 rounded-[12px] bg-[#2563EB] px-5 text-[14.5px] font-semibold text-white transition-colors hover:bg-[#1D4ED8] disabled:bg-[#F2F4F7] disabled:text-[#98A2B3]"
                >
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
