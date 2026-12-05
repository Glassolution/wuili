import { useEffect, type CSSProperties, type ReactNode } from "react";
import { ArrowUpRight, Facebook, Heart, ImageIcon, Instagram, Search, ShoppingBag, User, Youtube } from "lucide-react";

import { progressoDaTroca, textoDaTroca, textosDaVitrineLeve, type Montagem, type SecaoDaVitrine } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria } from "@/lib/variacoesDaVitrine";
import { carregarFonteDoGoogle, pilhaDaFonte } from "@/lib/fonteDoGoogle";
import { ehLetreiro } from "@/lib/recorteDaLogo";
import { useLogoRecortada } from "@/hooks/useLogoRecortada";
import { destinoDoMenu } from "@/lib/lojaModa";

/**
 * Modelo "Vitrine leve" (05/12/2026; catálogo em src/lib/modelosDeLoja.ts).
 *
 * Segunda vitrine das lojas de variedades, para beleza, cuidado pessoal, casa,
 * bem-estar, pet e bebê (a Vitrine variedades fica com eletrônicos e afins;
 * a escolha é `dados.linha`, por `ehLinhaLeve` em construcaoDaLoja.ts).
 * Estrutura de uma referência de marca de cuidado pessoal mandada pelo dono
 * (só a estrutura; nada de foto, texto, imprensa, desconto ou endereço dela):
 *   topo com o menu numa pílula no centro e botão preto → capa arredondada com
 *   foto de pessoa e produto, título em caixa alta à esquerda, cartão branco
 *   de categoria embaixo e, à direita, etiquetas e um cartão de vidro com o
 *   produto em destaque → faixa com as categorias → cartões de categoria
 *   "[nome]" com seta → missão da marca → produtos → produto em destaque numa
 *   faixa cinza com cartão flutuante → rodapé com redes.
 */

export const LARGURA_DA_VITRINE = 1200;

const SANS = 'Manrope, "Helvetica Neue", Arial, sans-serif';
const FONTES: Record<string, string> = {
  Geist: "Geist, Inter, system-ui, sans-serif",
  Inter: "Inter, system-ui, sans-serif",
  "Plus Jakarta Sans": '"Plus Jakarta Sans", Inter, system-ui, sans-serif',
  "Helvetica Neue": '"Helvetica Neue", Helvetica, Arial, sans-serif',
  Georgia: 'Georgia, "Times New Roman", serif',
};
const COR_DO_MODELO = "#9AA3AE";
const CINZA = "#F3F3F1";
const preco = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function useFontesDoModelo() {
  useEffect(() => {
    const id = "velo-fontes-vitrine-leve";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Manrope:wght@300;400;500;600;700&display=swap";
    document.head.appendChild(link);
  }, []);
}

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return Number.isNaN(n) ? [154, 163, 174] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const clarear = (hex: string, quanto: number) => {
  const [r, g, b] = rgb(hex).map((c) => Math.round(c + (255 - c) * quanto));
  return `rgb(${r}, ${g}, ${b})`;
};
const luz = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

const Caret = () => <span className="ml-[2px] inline-block h-[0.9em] w-[2px] animate-pulse bg-[#2563EB] align-[-0.08em]" />;

/** Máscara suave: foto de produto com cenário não vira um quadrado colado. */
const MASCARA = "radial-gradient(ellipse 50% 50% at 50% 50%, #000 62%, transparent 100%)";

const Produto = ({ src, mostrar, className = "", style }: { src: string | null; mostrar: number; className?: string; style?: CSSProperties }) => (
  <>
    <span className="absolute inset-0 grid place-items-center text-black/[0.14]" style={{ opacity: src ? 1 - mostrar : 1 }}>
      {src || mostrar < 0.5 ? <ImageIcon className="h-9 w-9" strokeWidth={1.2} /> : <ShoppingBag className="h-9 w-9" strokeWidth={1.2} />}
    </span>
    {src && mostrar > 0 && (
      <img
        src={src}
        alt=""
        className={`absolute object-contain mix-blend-multiply ${className}`}
        style={{ opacity: mostrar, transform: `scale(${1.05 - 0.05 * mostrar})`, maskImage: MASCARA, WebkitMaskImage: MASCARA, ...style }}
      />
    )}
  </>
);

const Seta = ({ escura = false, className = "" }: { escura?: boolean; className?: string }) => (
  <span className={`grid h-7 w-7 place-items-center rounded-full ${escura ? "bg-[#141414] text-white" : "bg-white text-[#141414]"} ${className}`}>
    <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2.2} />
  </span>
);

const VitrineLeve = ({
  dados,
  montagem,
  t,
  largura = LARGURA_DA_VITRINE,
  conteudo,
  contagem,
}: {
  dados: DadosDoPalco;
  montagem: Montagem;
  t: number;
  largura?: number;
  /** Outra página da loja (catálogo, produto, sacola…) no lugar da capa e das seções, com topo e rodapé (PaginasDaLojaModa). */
  conteudo?: ReactNode;
  /** Produtos na sacola e nos favoritos. */
  contagem?: { sacola: number; favoritos: number };
}) => {
  useFontesDoModelo();
  const logo = useLogoRecortada(dados.logo);
  const m = montagem;
  const p = (campo: string) => progressoDaTroca(m, campo, t);
  const txt = (campo: string, doModelo: string, final: string): ReactNode => {
    const { texto, digitando } = textoDaTroca(m, campo, t, doModelo, final);
    return (
      <>
        {texto}
        {digitando && <Caret />}
      </>
    );
  };
  const apareceu = (secao: SecaoDaVitrine) => Math.min(1, Math.max(0, (t - (m.secoes[secao] ?? 0)) / 450));
  const textos = textosDaVitrineLeve(dados);

  useEffect(() => {
    if (dados.fonteDaMarca) carregarFonteDoGoogle(dados.fonteDaMarca);
  }, [dados.fonteDaMarca]);
  const fonteEscolhida = dados.fonteDaMarca ? pilhaDaFonte(dados.fonteDaMarca, SANS) : FONTES[dados.fonte] ?? SANS;
  const fonteDosTitulos = p("fonte") > 0.5 ? fonteEscolhida : SANS;
  const cor = p("cores") > 0.5 ? dados.destaque : COR_DO_MODELO;

  const L = largura;
  const borda = Math.round(L * 0.018);
  const margem = Math.round(L * 0.06);
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.44, 500), 680));

  const itens = dados.itens.slice(0, 8);
  const capa = p("capa.imagem");
  const comFoto = !!dados.capa && capa > 0;
  const textoNaCapa = comFoto || luz(cor) < 0.62 ? "#FFFFFF" : "#141414";

  // Categorias reais (2 a 4); sem categoria, os próprios produtos viram os cartões.
  const nomes = textos.categorias.length >= 2 ? textos.categorias : itens.slice(0, 4).map((i) => i.titulo);
  const cartoes = nomes.length >= 2 ? Math.min(4, nomes.length) : 4;
  const fotoDoCartao = (i: number) =>
    textos.categorias.length >= 2 ? fotoDaCategoria({ ...dados, itens }, nomes[i]).src : itens[i]?.imagem ?? null;

  const emDestaque = itens[1] ?? itens[0] ?? null;
  const daCategoria = itens[2] ?? itens[0] ?? null;
  const categoriaDoCartao = textos.categorias[0] ?? dados.etiqueta;
  const final = itens.find((i) => i.imagem && i.preco != null) ?? itens[0] ?? null;

  const ultimaTroca = itens.length > 0 ? m.trocas[`produto.${itens.length - 1}`] : m.trocas["secao.titulo"];
  const gradeFeita = ultimaTroca ? t >= ultimaTroca.t0 + ultimaTroca.dur : false;
  const vagas = gradeFeita ? (itens.length > 0 ? itens.length : 4) : 8;
  const abas = p("secao.abas") > 0.5 ? ["Todos", ...textos.categorias.slice(0, 3)] : ["Categoria", "Categoria", "Categoria"];
  const d0 = p("destaque.0");

  return (
    <div className="bg-white text-[#141414]" style={{ width: L, fontFamily: SANS }}>
      {/* Topo: marca, menu numa pílula no centro, ícones e botão preto */}
      <header data-secao="topo" className="relative flex h-[78px] items-center" style={{ opacity: apareceu("topo"), paddingLeft: borda + 16, paddingRight: borda + 16 }}>
        <div data-alvo="marca" data-ir="inicio" className="flex items-center gap-2">
          {logo && p("marca.logo") > 0 && (
            <img
              src={logo.src}
              alt={ehLetreiro(logo.proporcao) ? dados.nome : ""}
              className={`block w-auto object-contain ${ehLetreiro(logo.proporcao) ? "h-[26px] max-w-[160px]" : "h-[28px] max-w-[70px]"}`}
              style={{ opacity: p("marca.logo"), transform: `scale(${0.6 + 0.4 * p("marca.logo")})` }}
            />
          )}
          {!(logo && p("marca.logo") > 0 && ehLetreiro(logo.proporcao)) && (
            <span className="whitespace-nowrap text-[20px] font-medium uppercase tracking-[0.32em]" style={{ fontFamily: fonteDosTitulos }}>
              {txt("marca.nome", "Marca", dados.nome)}
            </span>
          )}
        </div>
        <nav className="absolute left-1/2 top-1/2 flex h-10 -translate-x-1/2 -translate-y-1/2 items-center gap-7 rounded-full px-7 text-[13px] text-[#2A2A2A]" style={{ background: CINZA }}>
          {dados.menu.map((item, i) => (
            <span key={i} data-alvo={`menu-${i}`} data-ir={destinoDoMenu(item, textos.categorias)}>
              {txt(`menu.${i}`, ["Catálogo", "Sobre nós", "Contato"][i] ?? "Página", item)}
            </span>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-4">
          <Search data-ir="busca" className="h-[17px] w-[17px]" strokeWidth={1.6} />
          <Heart data-ir="favoritos" className="h-[17px] w-[17px]" strokeWidth={1.6} />
          <span data-ir="sacola" className="relative">
            <ShoppingBag className="pointer-events-none h-[17px] w-[17px]" strokeWidth={1.6} />
            {(contagem?.sacola ?? 0) > 0 && (
              <span className="pointer-events-none absolute -right-2 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[#141414] text-[9px] font-semibold text-white">{contagem?.sacola}</span>
            )}
          </span>
          <User data-ir="entrar" className="h-[17px] w-[17px]" strokeWidth={1.6} />
          <span data-alvo="topo-botao" data-ir="contato" className="ml-2 inline-flex h-10 items-center rounded-full bg-[#141414] px-6 text-[13px] font-medium text-white">
            {txt("topo.botao", "Botão", textos.botaoDoTopo)}
          </span>
        </div>
      </header>

      {conteudo ?? (
        <>
      {/* Capa */}
      <section data-secao="capa" style={{ opacity: apareceu("capa"), paddingLeft: borda, paddingRight: borda }}>
        <div className="relative overflow-hidden rounded-[26px] transition-colors duration-500" style={{ height: alturaDaCapa, background: `linear-gradient(180deg, ${clarear(cor, 0.45)} 0%, ${clarear(cor, 0.82)} 100%)` }}>
          {comFoto ? (
            <img src={dados.capa ?? ""} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: capa, objectPosition: "55% 30%" }} />
          ) : (
            <div data-alvo="capa-foto" className="absolute" style={{ left: "34%", top: "8%", width: "32%", height: "84%" }}>
              {/* Sem a foto da IA: luz de sol suave no céu, nunca a foto de catálogo recortada (fica colada). */}
              <span className="absolute inset-0 grid place-items-center text-black/[0.14]" style={{ opacity: 1 - capa }}>
                <ImageIcon className="h-9 w-9" strokeWidth={1.2} />
              </span>
              <span
                aria-hidden
                className="absolute left-1/2 top-[38%] aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ opacity: capa, background: "radial-gradient(circle, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.35) 32%, rgba(255,255,255,0) 66%)" }}
              />
            </div>
          )}
          {comFoto && <div data-alvo="capa-foto" className="absolute" style={{ left: "34%", top: "8%", width: "32%", height: "84%" }} />}
          {comFoto && <div className="absolute inset-0 bg-gradient-to-r from-black/25 via-transparent to-black/10" style={{ opacity: capa }} />}

          {/* Título em caixa alta */}
          <h1
            data-alvo="capa-titulo"
            className="absolute max-w-[400px] text-[36px] font-semibold uppercase leading-[1.12] tracking-[-0.005em]"
            style={{ left: 40, top: alturaDaCapa * 0.36, color: textoNaCapa, fontFamily: fonteDosTitulos }}
          >
            {txt("capa.titulo", "Título da capa", textos.titulo)}
          </h1>

          {/* Cartão branco de categoria, embaixo à esquerda */}
          <div data-ir={textos.categorias[0] ? `catalogo:${textos.categorias[0]}` : "catalogo"} className="absolute bottom-7 left-7 flex w-[320px] items-center gap-3 rounded-[18px] bg-white p-2.5 shadow-[0_8px_30px_rgba(0,0,0,0.08)]">
            <div className="relative h-[74px] w-[74px] shrink-0 overflow-hidden rounded-[13px]" style={{ background: CINZA }}>
              <Produto src={daCategoria?.imagem ?? null} mostrar={daCategoria?.imagem ? capa : 0} className="inset-1 h-[calc(100%-8px)] w-[calc(100%-8px)]" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-semibold">{capa > 0.5 ? categoriaDoCartao : "Categoria"}</p>
              <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-[#8A8A8A]">
                {capa > 0.5 ? `Veja todos os produtos de ${categoriaDoCartao.toLowerCase()}.` : "Descrição curta da categoria."}
              </p>
            </div>
          </div>

          {/* À direita: etiquetas e cartão de vidro com o produto em destaque */}
          <div className="absolute right-7 top-7 flex w-[250px] flex-col items-end gap-2.5">
            <div className="flex flex-wrap justify-end gap-1.5">
              {(capa > 0.5 && textos.categorias.length > 0 ? textos.categorias.slice(0, 3) : ["Etiqueta", "Etiqueta"]).map((c, i) => (
                <span key={`${c}-${i}`} data-ir={textos.categorias.includes(c) ? `catalogo:${c}` : undefined} className="inline-flex h-7 max-w-[120px] items-center truncate rounded-full border border-white/55 bg-white/30 px-3 text-[11px] backdrop-blur-md" style={{ color: textoNaCapa }}>
                  {c}
                </span>
              ))}
            </div>
            <div data-ir={emDestaque ? `produto:${dados.itens.indexOf(emDestaque)}` : "catalogo"} className="w-full rounded-[20px] border border-white/45 bg-white/25 p-3 backdrop-blur-md">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0" style={{ color: textoNaCapa }}>
                  <p data-alvo="capa-etiqueta" className="text-[11px] opacity-85">{txt("capa.etiqueta", "[etiqueta]", textos.destaqueEtiqueta)}</p>
                  <p className="mt-1 line-clamp-2 text-[17px] font-semibold leading-tight" style={{ fontFamily: fonteDosTitulos }}>
                    {emDestaque && capa > 0.5 ? emDestaque.titulo : "Nome do produto"}
                  </p>
                </div>
                <span data-alvo="capa-botao"><Seta /></span>
              </div>
              <div className="relative mt-3 h-[150px] overflow-hidden rounded-[15px] bg-white">
                <Produto src={emDestaque?.imagem ?? null} mostrar={emDestaque?.imagem ? capa : 0} className="inset-3 h-[calc(100%-24px)] w-[calc(100%-24px)]" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Faixa de categorias + cartões de categoria */}
      <section data-secao="categorias" className="pt-10" style={{ opacity: apareceu("categorias"), paddingLeft: margem, paddingRight: margem }}>
        {textos.categorias.length > 0 && (
          <div className="flex items-center justify-center gap-10 text-[12px] uppercase tracking-[0.18em] text-[#6B6B6B]">
            {textos.categorias.map((c, i) => (
              <span key={c} data-ir={`catalogo:${c}`} className={i === 0 ? "border-b border-[#141414] pb-1 text-[#141414]" : "pb-1"}>{c}</span>
            ))}
          </div>
        )}
        <div className="mt-10 grid gap-5" style={{ gridTemplateColumns: `repeat(${cartoes}, minmax(0, 1fr))` }}>
          {Array.from({ length: cartoes }, (_, i) => {
            const pronto = p(`categoria.${i}`);
            const nome = nomes[i];
            return (
              <div key={i} data-alvo={`categoria-${i}`} className="rounded-[18px] bg-white p-3 shadow-[0_6px_26px_rgba(16,24,40,0.08)]">
                <div className="flex items-center justify-between px-1 pb-3 pt-0.5">
                  <span className="truncate text-[12px] italic text-[#555]">[{nome && pronto > 0.5 ? nome.toLowerCase() : "categoria"}]</span>
                  <ArrowUpRight className="h-4 w-4 shrink-0" strokeWidth={2} />
                </div>
                <div className="relative h-[200px] overflow-hidden rounded-[14px]" style={{ background: CINZA }}>
                  <Produto src={nome ? fotoDoCartao(i) : null} mostrar={nome ? pronto : 0} className="inset-[12%] h-[76%] w-[76%]" />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Missão da marca */}
      <section data-secao="missao" className="grid grid-cols-2 gap-10 py-20" style={{ opacity: apareceu("missao"), paddingLeft: margem, paddingRight: margem }}>
        <p className="text-[14px] italic text-[#3A3A3A]">{textos.missaoEtiqueta}</p>
        <div>
          <p className="max-w-[460px] text-[15px] leading-[1.45]">
            <span data-alvo="missao-forte" className="font-semibold">{txt("missao.forte", "Uma frase forte sobre a marca.", textos.missaoForte)}</span>{" "}
            <span data-alvo="missao-texto" className="text-[#6B6B6B]">{txt("missao.texto", "Um texto curto sobre o que a loja faz.", textos.missaoTexto)}</span>
          </p>
          <span data-ir="sobre" className="mt-6 inline-flex h-10 items-center rounded-full bg-[#141414] px-6 text-[13px] font-medium text-white">{textos.missaoBotao}</span>
        </div>
      </section>

      {/* Produtos */}
      <section data-secao="produtos" className="pb-20" style={{ opacity: apareceu("produtos"), paddingLeft: margem, paddingRight: margem }}>
        <div className="flex items-end justify-between">
          <h2 data-alvo="secao-titulo" className="text-[28px] font-semibold tracking-[-0.02em]" style={{ fontFamily: fonteDosTitulos }}>
            {txt("secao.titulo", "Título da seção", textos.produtosTitulo)}
          </h2>
          <div data-alvo="abas" className="flex h-9 items-center gap-1 rounded-full px-1 text-[12px]" style={{ background: CINZA }}>
            {abas.map((aba, i) => (
              <span key={`${aba}-${i}`} data-ir={i === 0 || !textos.categorias.includes(aba) ? "catalogo" : `catalogo:${aba}`} className={`rounded-full px-3.5 py-1.5 ${i === 0 ? "bg-white font-semibold shadow-sm" : "text-[#555]"}`}>{aba}</span>
            ))}
          </div>
        </div>
        <div className="mt-8 grid grid-cols-4 gap-5">
          {Array.from({ length: vagas }, (_, i) => {
            const item = itens[i];
            const foto = item ? p(`produto.${i}`) : 0;
            if (!item && gradeFeita)
              return (
                <div key={i} className="grid h-[290px] place-items-center rounded-[18px] border-[1.5px] border-dashed border-black/[0.14] text-center text-[13px] text-[#8A8A8A]">
                  <span>
                    <span className="mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-[20px] leading-none">+</span>
                    Adicionar no editor
                  </span>
                </div>
              );
            return (
              <div key={i} data-alvo={`produto-${i}`} className="rounded-[18px] bg-white p-3 shadow-[0_6px_26px_rgba(16,24,40,0.07)]">
                <div className="relative h-[190px] overflow-hidden rounded-[14px]" style={{ background: CINZA }}>
                  <Produto src={item?.imagem ?? null} mostrar={item?.imagem ? foto : item ? foto : 0} className="inset-[12%] h-[76%] w-[76%]" />
                </div>
                <p className="mt-3 line-clamp-2 px-1 text-[13px] font-medium leading-snug">{item && foto > 0 ? item.titulo : "Nome do produto"}</p>
                <div className="mt-1.5 flex items-center justify-between px-1">
                  <span data-alvo={`preco-${i}`} className="text-[14px] font-semibold">
                    {item?.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : item && foto > 0 ? "" : "R$ 00,00"}
                  </span>
                  <Seta escura />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Produto em destaque numa faixa cinza, com cartão flutuante */}
      <section data-secao="destaque" style={{ opacity: apareceu("destaque") }}>
        <div data-alvo="destaque-0" className="relative h-[440px] overflow-hidden" style={{ background: CINZA }}>
          <div className="absolute inset-y-[9%] left-1/2 aspect-square -translate-x-1/2 overflow-hidden rounded-[28px] bg-white shadow-[0_20px_50px_rgba(0,0,0,0.06)]">
            <Produto src={final?.imagem ?? null} mostrar={final?.imagem ? d0 : 0} className="inset-8 h-[calc(100%-64px)] w-[calc(100%-64px)]" />
          </div>
          <div className="absolute bottom-12 w-[300px] rounded-[18px] bg-white/90 p-5 shadow-[0_10px_40px_rgba(0,0,0,0.08)] backdrop-blur" style={{ left: L * 0.17 }}>
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] text-[#8A8A8A]">{textos.destaqueFinalEtiqueta}</p>
              <Seta escura />
            </div>
            <p className="mt-1 line-clamp-2 text-[22px] font-semibold leading-tight" style={{ fontFamily: fonteDosTitulos }}>
              {final && d0 > 0.5 ? final.titulo : "Nome do produto"}
            </p>
            <div className="mt-4 flex items-center gap-4">
              {final?.preco != null && d0 > 0.5 && <span className="text-[20px] font-bold">{preco.format(final.preco)}</span>}
              <span data-ir={final ? `produto:${dados.itens.indexOf(final)}` : "catalogo"} className="inline-flex h-9 items-center rounded-full border border-[#141414]/70 px-5 text-[12.5px] font-medium">Comprar</span>
            </div>
          </div>
        </div>
      </section>

        </>
      )}

      {/* Rodapé */}
      <footer data-secao="rodape" className="flex items-center gap-10 py-9" style={{ opacity: apareceu("rodape"), paddingLeft: margem, paddingRight: margem }}>
        <p data-ir="inicio" className="text-[19px] font-medium uppercase tracking-[0.3em]" style={{ fontFamily: fonteDosTitulos }}>{dados.nome}</p>
        <p className="text-[11.5px] text-[#8A8A8A]">© {new Date().getFullYear()} {dados.nome}</p>
        <div className="ml-auto flex items-center gap-7 text-[13px] text-[#2A2A2A]">
          {dados.menu.map((item, i) => <span key={i} data-ir={destinoDoMenu(item, textos.categorias)}>{item}</span>)}
        </div>
        <div className="flex gap-2">
          {[Instagram, Facebook, Youtube].map((Icone, i) => (
            <span key={i} className="grid h-8 w-8 place-items-center rounded-full border border-[#141414]">
              <Icone className="h-3.5 w-3.5" strokeWidth={1.8} />
            </span>
          ))}
        </div>
      </footer>
    </div>
  );
};

export default VitrineLeve;
