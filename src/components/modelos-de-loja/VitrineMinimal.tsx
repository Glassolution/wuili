import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronLeft, ImageIcon, X } from "lucide-react";

import { produtosDaCapaMinimal, progressoDaTroca, textoDaTroca, textosDaVitrineMinimal, type Montagem, type SecaoDaVitrine } from "@/lib/montagemDaVitrine";
import { fotoDoItem, type DadosDoPalco } from "@/lib/palcoDoSite";
import { carregarFonteDoGoogle, pilhaDaFonte } from "@/lib/fonteDoGoogle";
import { ehLetreiro } from "@/lib/recorteDaLogo";
import { useLogoRecortada } from "@/hooks/useLogoRecortada";
import { categoriaDoItem, destinoDoMenu } from "@/lib/lojaModa";

/**
 * Modelo "Vitrine minimalista" (05/12/2026; catálogo em src/lib/modelosDeLoja.ts).
 *
 * Terceira vitrine das lojas de produtos (não moda), para marcas de personalidade
 * minimalista ou elegante (`dados.linha === "minimal"`, por `linhaDasVariedades`).
 * Estrutura de duas referências de loja de acessórios mandadas pelo dono (só a
 * estrutura; nada de foto, texto ou marca delas):
 *   topo branco com o menu num ícone à esquerda, a marca espaçada no centro e
 *   "Sacola (n)" à direita → capa clara de ponta a ponta com UM produto grande à
 *   direita e, à esquerda, "/ Nome", a frase da marca e o botão de contorno
 *   "Comprar R$ X"; embaixo, "Detalhes do produto" e o contador "01 —— 04 →"
 *   que troca o produto → categorias em caixa alta com "×" (filtram a grade) →
 *   grade de 3 colunas com cartões cinza altos (foto no meio, nome e preço
 *   embaixo, categoria em cinza) → rodapé com links na cor da marca.
 * Sem foto de IA: a capa é a foto do próprio produto no fundo claro.
 */

export const LARGURA_DA_VITRINE = 1200;

const SANS = 'Montserrat, "Helvetica Neue", Arial, sans-serif';
const FONTES: Record<string, string> = {
  Geist: "Geist, Inter, system-ui, sans-serif",
  Inter: "Inter, system-ui, sans-serif",
  "Plus Jakarta Sans": '"Plus Jakarta Sans", Inter, system-ui, sans-serif',
  "Helvetica Neue": '"Helvetica Neue", Helvetica, Arial, sans-serif',
  Georgia: 'Georgia, "Times New Roman", serif',
};
const COR_DO_MODELO = "#2F6FD6";
const CINZA_DO_CARTAO = "#EDEDED";
const preco = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function useFontesDoModelo() {
  useEffect(() => {
    const id = "velo-fontes-vitrine-minimal";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Montserrat:wght@400;500;600;700&family=Playfair+Display:wght@500;600;700&display=swap";
    document.head.appendChild(link);
  }, []);
}

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return Number.isNaN(n) ? [47, 111, 214] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const luz = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};
/** A cor da marca escurecida até ser legível sobre branco (links, "/", contorno do botão). */
export const tintaDaMarca = (hex: string) => {
  const [r, g, b] = rgb(hex);
  const k = luz(hex) > 0.55 ? 0.55 : 1;
  return `rgb(${Math.round(r * k)}, ${Math.round(g * k)}, ${Math.round(b * k)})`;
};

const Caret = () => <span className="ml-[2px] inline-block h-[0.9em] w-[2px] animate-pulse bg-[#2563EB] align-[-0.08em]" />;

/** Menu da loja num ícone de três traços (o do meio mais curto). */
const IconeDoMenu = () => (
  <span aria-hidden className="flex w-[18px] flex-col gap-[4px]">
    <span className="h-[1.5px] w-full bg-current" />
    <span className="h-[1.5px] w-[70%] bg-current" />
    <span className="h-[1.5px] w-full bg-current" />
  </span>
);

const VitrineMinimal = ({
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
  /** Outra página da loja (catálogo, produto, sacola…) no lugar da capa e da grade (PaginasDaLojaModa). */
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
  const textos = textosDaVitrineMinimal(dados);
  const [menuAberto, setMenuAberto] = useState(false);
  const [vez, setVez] = useState(0);
  // Categorias marcadas (com "×") filtram a grade; desmarcadas ficam cinza.
  const [desmarcadas, setDesmarcadas] = useState<string[]>([]);

  useEffect(() => {
    if (dados.fonteDaMarca) carregarFonteDoGoogle(dados.fonteDaMarca);
  }, [dados.fonteDaMarca]);
  const fonteEscolhida = dados.fonteDaMarca ? pilhaDaFonte(dados.fonteDaMarca, SANS) : dados.fonte === "Montserrat" ? SANS : FONTES[dados.fonte] ?? SANS;
  const fonte = p("fonte") > 0.5 ? fonteEscolhida : SANS;
  const cor = tintaDaMarca(p("cores") > 0.5 ? dados.destaque : COR_DO_MODELO);

  const L = largura;
  const margem = Math.round(L * 0.1);
  const lado = Math.round(L * 0.06);
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.48, 520), 700));

  const daCapa = produtosDaCapaMinimal(dados.itens);
  const atual = daCapa.length > 0 ? daCapa[vez % daCapa.length] : null;
  const capa = p("capa.imagem");
  const itens = dados.itens.slice(0, 9);
  const ultima = itens.length > 0 ? m.trocas[`produto.${itens.length - 1}`] : undefined;
  const gradeFeita = ultima ? t >= ultima.t0 + ultima.dur : true;
  const naGrade = itens
    .map((item, indice) => ({ item, indice }))
    .filter(({ item }) => {
      if (desmarcadas.length === 0 || desmarcadas.length >= textos.categorias.length) return true;
      return !desmarcadas.includes(categoriaDoItem(item) ?? "");
    });
  const vagas = gradeFeita ? naGrade.length : 9;

  const parar = (e: MouseEvent) => e.stopPropagation();
  const sacola = contagem?.sacola ?? 0;

  const topo = (
    <header data-secao="topo" className="relative flex h-[84px] items-center text-[#141414]" style={{ opacity: apareceu("topo"), paddingLeft: lado, paddingRight: lado }}>
      <div className="flex items-center gap-8">
        <button
          type="button"
          aria-label="Menu"
          onClick={(e) => {
            parar(e);
            setMenuAberto((x) => !x);
          }}
          className="grid h-8 w-8 place-items-center"
        >
          <IconeDoMenu />
        </button>
        {conteudo && (
          <span data-ir="inicio" className="inline-flex items-center gap-1 text-[11px] font-medium">
            <ChevronLeft className="pointer-events-none h-3 w-3" strokeWidth={2.2} /> Voltar
          </span>
        )}
      </div>
      <div data-alvo="marca" data-ir="inicio" className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 items-center gap-2">
        {logo && p("marca.logo") > 0 && (
          <img
            src={logo.src}
            alt={ehLetreiro(logo.proporcao) ? dados.nome : ""}
            className={`block w-auto object-contain ${ehLetreiro(logo.proporcao) ? "h-[22px] max-w-[160px]" : "h-[26px] max-w-[60px]"}`}
            style={{ opacity: p("marca.logo") }}
          />
        )}
        {!(logo && p("marca.logo") > 0 && ehLetreiro(logo.proporcao)) && (
          <span className="whitespace-nowrap text-[17px] font-semibold uppercase tracking-[0.42em]" style={{ fontFamily: fonte }}>
            {txt("marca.nome", "Marca", dados.nome)}
          </span>
        )}
      </div>
      <div className="ml-auto flex items-center gap-7 text-[11px] font-medium">
        <span data-ir="busca">Buscar</span>
        <span data-ir="entrar">Entrar</span>
        <span data-ir="sacola">
          {textos.sacola} <span style={{ color: cor }}>({sacola})</span>
        </span>
      </div>
      {menuAberto && (
        <nav className="absolute left-[calc(var(--lado)+0px)] top-[72px] z-20 w-[260px] border border-black/[0.08] bg-white py-3 shadow-[0_18px_40px_rgba(0,0,0,0.08)]" style={{ ["--lado" as string]: `${lado}px` }} onClick={() => setMenuAberto(false)}>
          {[["Início", "inicio"] as const, ...dados.menu.map((item) => [item, destinoDoMenu(item, textos.categorias)] as const), ...textos.categorias.map((c) => [c, `catalogo:${c}`] as const)].map(([nome, ir], i) => (
            <span key={`${nome}-${i}`} data-ir={ir} className="block px-6 py-2.5 text-[12px] font-medium uppercase tracking-[0.14em] hover:bg-black/[0.03]">
              {nome}
            </span>
          ))}
        </nav>
      )}
    </header>
  );

  const rodape = (
    <footer data-secao="rodape" className="flex items-center py-12 text-[10.5px] font-semibold uppercase tracking-[0.12em]" style={{ opacity: apareceu("rodape"), paddingLeft: margem, paddingRight: margem }}>
      <span className="text-[#8A8A8A]">© {new Date().getFullYear()} {dados.nome}</span>
      <span className="mx-auto flex gap-2" style={{ color: cor }}>
        {textos.rodape.map((link, i) => (
          <span key={link} className="flex gap-2">
            {i > 0 && <span>/</span>}
            <span data-ir={destinoDoMenu(link, [])}>{link}</span>
          </span>
        ))}
      </span>
      <span className="flex gap-5 normal-case tracking-normal" style={{ color: cor }}>
        <span>Ig</span>
        <span>Fb</span>
        <span>Yt</span>
      </span>
    </footer>
  );

  if (conteudo)
    return (
      <div className="bg-white text-[#141414]" style={{ width: L, fontFamily: SANS }}>
        <div className="border-b border-black/[0.06]">{topo}</div>
        {conteudo}
        {rodape}
      </div>
    );

  const titulo = atual && capa > 0.5 ? atual.item.titulo : null;
  return (
    <div className="bg-white text-[#141414]" style={{ width: L, fontFamily: SANS }}>
      {/* Capa clara de ponta a ponta, com o topo por cima */}
      <section data-secao="capa" className="relative overflow-hidden" style={{ height: alturaDaCapa, opacity: apareceu("capa"), background: "linear-gradient(180deg, #F6F6F6 0%, #ECECEC 100%)" }}>
        <div className="absolute inset-x-0 top-0 z-10">{topo}</div>

        {/* O produto grande, à direita, com uma sombra no chão */}
        <div data-alvo="capa-foto" data-ir={atual ? `produto:${atual.indice}` : undefined} className="absolute" style={{ left: "42%", top: "16%", width: "50%", height: "62%" }}>
          {atual && fotoDoItem(atual.item) ? (
            atual.item.estudio ? (
              // Foto de estúdio (fundo branco, sombra própria): o branco some no degradê e fica como um PNG.
              <img key={atual.indice} src={atual.item.estudio} alt={atual.item.titulo} className="absolute inset-0 h-full w-full scale-[1.22] object-contain mix-blend-multiply" style={{ opacity: capa }} />
            ) : (
              <>
                <span aria-hidden className="absolute bottom-[2%] left-[18%] h-[8%] w-[64%] rounded-[50%] bg-black/[0.10] blur-xl" style={{ opacity: capa }} />
                <img key={atual.indice} src={atual.item.imagem ?? undefined} alt={atual.item.titulo} className="absolute inset-0 h-full w-full object-contain mix-blend-multiply" style={{ opacity: capa }} />
              </>
            )
          ) : (
            <span className="absolute inset-0 grid place-items-center text-black/[0.13]" style={{ opacity: 1 - capa * 0.6 }}>
              <ImageIcon className="h-12 w-12" strokeWidth={1.1} />
            </span>
          )}
        </div>

        {/* À esquerda: "/ Nome", a frase e o botão de contorno */}
        <div className="absolute" style={{ left: margem, top: alturaDaCapa * 0.3, width: Math.round(L * 0.25) }}>
          <h1 data-alvo="capa-titulo" className="line-clamp-2 text-[22px] font-bold leading-[1.2] tracking-[0.01em]" style={{ fontFamily: fonte }}>
            <span style={{ color: cor }}>/ </span>
            {titulo ?? txt("capa.titulo", "Nome do produto", dados.nome)}
          </h1>
          <p data-alvo="capa-texto" className="mt-5 line-clamp-4 text-[13px] leading-[1.75] text-[#3A3A3A]">
            {txt("capa.texto", "Uma frase curta sobre o produto e a marca.", textos.frase)}
          </p>
          <span
            data-alvo="capa-botao"
            data-ir={atual ? `produto:${atual.indice}` : "catalogo"}
            className="mt-9 inline-flex h-[46px] items-center border px-8 text-[11px] font-semibold uppercase tracking-[0.18em]"
            style={{ borderColor: cor, color: cor, opacity: 0.4 + 0.6 * p("capa.botao") }}
          >
            {textos.botaoDaCapa}
            {atual?.item.preco != null && p("capa.botao") > 0.5 ? ` ${preco.format(atual.item.preco)}` : ""}
          </span>
        </div>

        {/* Embaixo: detalhes do produto e o contador que troca o produto da capa */}
        <span
          data-ir={atual ? `produto:${atual.indice}` : "catalogo"}
          className="absolute inline-flex items-center gap-1 text-[10.5px] font-semibold"
          style={{ left: margem, bottom: 54 }}
        >
          <ChevronDown className="pointer-events-none h-3 w-3" strokeWidth={2.4} /> {textos.detalhes}
        </span>
        {daCapa.length > 1 && (
          <div className="absolute flex items-center gap-4 text-[10.5px] font-semibold" style={{ right: margem, bottom: 50 }}>
            <span>{String((vez % daCapa.length) + 1).padStart(2, "0")}</span>
            <span className="h-px w-16 bg-[#141414]/60" />
            <span>{String(daCapa.length).padStart(2, "0")}</span>
            <button
              type="button"
              aria-label="Anterior"
              onClick={(e) => {
                parar(e);
                setVez((v) => (v + daCapa.length - 1) % daCapa.length);
              }}
              className="ml-3 grid h-7 w-7 place-items-center"
              style={{ color: cor }}
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.6} />
            </button>
            <button
              type="button"
              aria-label="Próximo"
              onClick={(e) => {
                parar(e);
                setVez((v) => (v + 1) % daCapa.length);
              }}
              className="grid h-7 w-7 place-items-center"
              style={{ color: cor }}
            >
              <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
            </button>
          </div>
        )}
      </section>

      {/* Categorias em caixa alta: marcadas com "×" filtram a grade */}
      <section data-secao="categorias" className="flex flex-wrap items-center justify-center gap-x-10 gap-y-3 pt-12" style={{ opacity: apareceu("categorias"), paddingLeft: margem, paddingRight: margem }}>
        {(textos.categorias.length > 0 ? textos.categorias : ["Categoria", "Categoria", "Categoria"]).map((c, i) => {
          const real = textos.categorias.length > 0 && p(`categoria.${i}`) > 0.5;
          const marcada = !desmarcadas.includes(c);
          return (
            <button
              key={`${c}-${i}`}
              type="button"
              data-alvo={`categoria-${i}`}
              onClick={(e) => {
                parar(e);
                if (!real) return;
                setDesmarcadas((d) => (d.includes(c) ? d.filter((x) => x !== c) : [...d, c]));
              }}
              className="inline-flex items-center gap-2 text-[10.5px] font-bold uppercase tracking-[0.2em]"
              style={{ color: real && marcada ? "#141414" : "#A8A8A8" }}
            >
              {real && marcada && <X className="h-2.5 w-2.5" strokeWidth={2.2} />}
              {real ? c : "Categoria"}
            </button>
          );
        })}
      </section>

      {/* Grade de 3 colunas com cartões cinza altos */}
      <section data-secao="produtos" className="grid grid-cols-3 gap-5 pb-8 pt-10" style={{ opacity: apareceu("produtos"), paddingLeft: margem, paddingRight: margem }}>
        {Array.from({ length: Math.max(vagas, gradeFeita ? 0 : 9) }, (_, n) => {
          const daVez = gradeFeita ? naGrade[n] : itens[n] ? { item: itens[n], indice: n } : undefined;
          const foto = daVez ? p(`produto.${daVez.indice}`) : 0;
          const valor = daVez?.item.preco != null && p(`preco.${daVez.indice}`) > 0 ? preco.format(daVez.item.preco) : daVez && foto > 0 ? "" : "R$ 00";
          return (
            <div
              key={daVez ? `p-${daVez.indice}` : `v-${n}`}
              data-alvo={daVez ? `produto-${daVez.indice}` : undefined}
              data-ir={daVez && foto > 0.5 ? `produto:${daVez.indice}` : undefined}
              className="relative flex aspect-[0.7] flex-col"
              style={{ background: CINZA_DO_CARTAO }}
            >
              <div className="relative mx-[16%] mt-[14%] h-[52%]">
                {daVez && fotoDoItem(daVez.item) ? (
                  <img src={fotoDoItem(daVez.item) ?? undefined} alt={daVez.item.titulo} className="absolute inset-0 h-full w-full object-contain mix-blend-multiply" style={{ opacity: foto }} />
                ) : (
                  <span className="absolute inset-0 grid place-items-center text-black/[0.13]">
                    <ImageIcon className="h-9 w-9" strokeWidth={1.1} />
                  </span>
                )}
              </div>
              <div className="mt-auto px-[15%] pb-[13%]">
                <div className="flex items-start justify-between gap-3 text-[12px] font-medium">
                  <span className="line-clamp-2">{daVez && foto > 0 ? daVez.item.titulo : "Nome do produto"}</span>
                  <span data-alvo={daVez ? `preco-${daVez.indice}` : undefined} className="shrink-0">{valor}</span>
                </div>
                <p className="mt-1 text-[10px] text-[#9A9A9A]">{daVez && foto > 0.5 ? categoriaDoItem(daVez.item) || dados.etiqueta : "Categoria"}</p>
              </div>
            </div>
          );
        })}
        {gradeFeita && itens.length === 0 && (
          <div className="col-span-3 grid min-h-[200px] place-items-center border-[1.5px] border-dashed border-black/[0.14] text-[13px] text-[#8A8A8A]">Adicione os produtos no editor</div>
        )}
      </section>

      {rodape}
    </div>
  );
};

export default VitrineMinimal;
