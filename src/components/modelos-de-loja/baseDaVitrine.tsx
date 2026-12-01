import { useEffect, type CSSProperties, type ReactNode } from "react";
import { ImageIcon } from "lucide-react";

import { progressoDaTroca, textoDaTroca, textosDaVitrineModa, type Montagem } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";
import { carregarFonteDoGoogle, pilhaDaFonte } from "@/lib/fonteDoGoogle";
import { ehLetreiro, inverterNoTopo } from "@/lib/recorteDaLogo";
import { useLogoRecortada } from "@/hooks/useLogoRecortada";

/**
 * O que os modelos de loja de moda com desenho próprio (VitrineEsporte,
 * VitrinePremium) dividem com a VitrineModa: a montagem animada (campos que o
 * Tilo digita e troca), os textos da loja e a logo recortada. Cada modelo
 * desenha topo, capa, seções e rodapé do seu jeito; os campos, `data-alvo`,
 * `data-secao` e `data-ir` são os mesmos, então a montagem e a navegação valem
 * para todos.
 */

export type PropsDaVitrine = {
  dados: DadosDoPalco;
  montagem: Montagem;
  t: number;
  largura: number;
  conteudo?: ReactNode;
  contagem?: { sacola: number; favoritos: number };
};

/** Para onde vai cada link do rodapé (src/lib/lojaModa.ts). */
export const LINKS_DO_RODAPE: [string, [string, string][]][] = [
  ["Institucional", [["Sobre", "sobre"], ["Dúvidas frequentes", "contato"]]],
  ["Sua conta", [["Minha conta", "conta"], ["Meus pedidos", "conta"], ["Meu carrinho", "sacola"], ["Meus favoritos", "favoritos"]]],
  ["Atendimento", [["Fale conosco", "contato"]]],
];

/** Carrega uma folha do Google Fonts uma vez por página. */
export function useFolhaDeFontes(id: string, href: string) {
  useEffect(() => {
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = href;
    document.head.appendChild(link);
  }, [id, href]);
}

export const Caret = () => <span className="ml-[2px] inline-block h-[0.9em] w-[2px] animate-pulse bg-[#2563EB] align-[-0.08em]" />;

/** Foto que entra devagar; antes dela, um ícone de imagem no lugar. */
export const Foto = ({ src, mostrar, className = "", style, claro = false }: { src: string | null; mostrar: number; className?: string; style?: CSSProperties; claro?: boolean }) => (
  <>
    <span className={`absolute inset-0 grid place-items-center ${claro ? "text-white/20" : "text-black/[0.14]"}`} style={{ opacity: 1 - (src ? mostrar : 0) }}>
      <ImageIcon className="h-9 w-9" strokeWidth={1.2} />
    </span>
    {src && mostrar > 0 && <img src={src} alt="" className={`absolute ${className}`} style={{ opacity: mostrar, transform: `scale(${1.05 - 0.05 * mostrar})`, ...style }} />}
  </>
);

/** Lugar vazio que a pessoa preenche no editor (nada de peça inventada). */
export const Vaga = ({ texto, escura = false }: { texto: string; escura?: boolean }) => (
  <div className={`grid h-full w-full place-items-center border-[1.5px] border-dashed text-center text-[13px] ${escura ? "border-white/20 text-white/50" : "border-black/[0.15] text-[#8A8A8A]"}`}>
    <span>
      <span className={`mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-full text-[20px] leading-none ${escura ? "bg-white/10" : "bg-black/[0.05]"}`}>+</span>
      {texto}
    </span>
  </div>
);

export function useBaseDaVitrine({ dados, montagem: m, t }: PropsDaVitrine) {
  const logo = useLogoRecortada(dados.logo);
  useEffect(() => {
    if (dados.fonteDaMarca) carregarFonteDoGoogle(dados.fonteDaMarca);
  }, [dados.fonteDaMarca]);
  const textos = textosDaVitrineModa(dados);
  const p = (campo: string) => progressoDaTroca(m, campo, t);
  const comecou = (campo: string) => p(campo) > 0;
  // Marca da pessoa: a fonte dela entra nos títulos quando o cursor Estilo troca a fonte.
  const fonteDaMarca = dados.fonteDaMarca && p("fonte") > 0.5 ? dados.fonteDaMarca : null;
  const naFonteDaMarca = (doModelo: string) => (fonteDaMarca ? pilhaDaFonte(fonteDaMarca, doModelo) : doModelo);
  const txt = (campo: string, doModelo: string, final: string): ReactNode => {
    const { texto, digitando } = textoDaTroca(m, campo, t, doModelo, final);
    return (
      <>
        {texto}
        {digitando && <Caret />}
      </>
    );
  };
  const apareceu = (secao: string) => Math.min(1, Math.max(0, (t - (m.secoes[secao] ?? 0)) / 450));
  // As categorias se ajustam à quantidade real quando a etapa delas termina.
  const fimDasCategorias = m.etapas.find((e) => e.fase === "personalizacao" && e.secao === "categorias")?.t1 ?? m.fimDoModelo;

  /** Logo (se houver) e o nome; logo larga já traz o nome escrito e fica sozinha. */
  const marca = (cor: string, topoEscuro: boolean, nome: (texto: ReactNode) => ReactNode, altura = 38) => {
    const soALogo = !!logo && p("marca.logo") > 0 && ehLetreiro(logo.proporcao);
    return (
      <div data-alvo="marca" data-ir="inicio" className="flex shrink-0 items-center gap-3" style={{ color: cor }}>
        {logo && p("marca.logo") > 0 && (
          <img
            src={logo.src}
            alt={soALogo ? dados.nome : ""}
            className="block w-auto object-contain"
            style={{
              height: altura,
              maxWidth: soALogo ? 220 : 110,
              opacity: p("marca.logo"),
              transform: `scale(${0.7 + 0.3 * p("marca.logo")})`,
              filter: inverterNoTopo(logo.tom, topoEscuro) ? "invert(1)" : undefined,
            }}
          />
        )}
        {soALogo ? null : nome(txt("marca.nome", "Sua marca", dados.nome))}
      </div>
    );
  };

  return {
    /** Logo recortada (ou null), para quem mostra a logo fora do topo. */
    logo,
    textos,
    variacoes: textos.variacoes,
    p,
    comecou,
    txt,
    apareceu,
    naFonteDaMarca,
    marca,
    itens: dados.itens.slice(0, 8),
    categoriasProntas: t >= fimDasCategorias,
    /** Texto do título da capa como está agora (digitando ou pronto). */
    tituloDaCapa: () => textoDaTroca(m, "capa.titulo", t, "Título da coleção", textos.capaTitulo),
  };
}
