import { useEffect, type CSSProperties, type ReactNode } from "react";
import { ArrowRight, ArrowUpRight, ChevronDown, Heart, ImageIcon, Plus, Search, ShoppingBag, User } from "lucide-react";

import { progressoDaTroca, textoDaTroca, textosDaVitrineVariedades, type Montagem, type SecaoDaVitrine } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria } from "@/lib/variacoesDaVitrine";
import { carregarFonteDoGoogle, pilhaDaFonte } from "@/lib/fonteDoGoogle";
import { ehLetreiro } from "@/lib/recorteDaLogo";
import { useLogoRecortada } from "@/hooks/useLogoRecortada";
import { destinoDoMenu } from "@/lib/lojaModa";

/**
 * Modelo "Vitrine variedades" (05/12/2026; catálogo em src/lib/modelosDeLoja.ts).
 *
 * Para loja de produto físico que não é moda (eletrônicos, casa, acessórios,
 * utilidades), onde entram os produtos do catálogo da Velo. Estrutura de loja
 * de eletrônicos e lifestyle (só a estrutura de uma referência mandada pelo
 * dono; nada de foto, texto, número ou oferta dela):
 *   topo claro com botão em pílula → capa num cartão arredondado com o nome
 *   enorme embaixo, o produto principal recortado sobre um degradê na cor da
 *   marca e um mini cartão de produto num recorte do canto → categorias em
 *   cartões claros com seta num recorte → "Escolhidos para você" com abas e
 *   preço num recorte do cartão, mais um cartão de coleção → banner duplo
 *   (foto + frase da marca) → rodapé.
 *
 * Não pede imagem à IA: a capa usa os produtos (fotos reais do catálogo) sobre
 * um degradê feito em CSS. Nenhum número, avaliação ou desconto inventado.
 */

export const LARGURA_DA_VITRINE = 1200;

const SANS = '"Plus Jakarta Sans", Inter, "Helvetica Neue", Arial, sans-serif';
const FONTES: Record<string, string> = {
  Geist: "Geist, Inter, system-ui, sans-serif",
  Inter: "Inter, system-ui, sans-serif",
  "Plus Jakarta Sans": SANS,
  "Helvetica Neue": '"Helvetica Neue", Helvetica, Arial, sans-serif',
  Georgia: 'Georgia, "Times New Roman", serif',
};
/** Cor do modelo "puro", antes das cores da pessoa. */
const COR_DO_MODELO = "#8A8F98";
const preco = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function useFontesDoModelo() {
  useEffect(() => {
    const id = "velo-fontes-vitrine-variedades";
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = "https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap";
    document.head.appendChild(link);
  }, []);
}

const rgb = (hex: string): [number, number, number] => {
  const n = Number.parseInt(hex.replace("#", "").slice(0, 6), 16);
  return Number.isNaN(n) ? [138, 143, 152] : [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
/** Mistura a cor com branco: `quanto` 0 = a cor, 1 = branco. */
const clarear = (hex: string, quanto: number) => {
  const [r, g, b] = rgb(hex).map((c) => Math.round(c + (255 - c) * quanto));
  return `rgb(${r}, ${g}, ${b})`;
};
const comAlfa = (hex: string, a: number) => `rgba(${rgb(hex).join(", ")}, ${a})`;
const luz = (hex: string) => {
  const [r, g, b] = rgb(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
};

const Caret = () => <span className="ml-[2px] inline-block h-[0.9em] w-[2px] animate-pulse bg-[#2563EB] align-[-0.08em]" />;

/**
 * Foto de produto sobre o fundo claro do cartão. Fundo branco some com o
 * multiply; foto com cenário (algumas do catálogo) perde as bordas numa
 * máscara suave, para não virar um quadrado colado no cartão.
 */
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
        style={{ opacity: mostrar, transform: `scale(${1.06 - 0.06 * mostrar})`, maskImage: MASCARA, WebkitMaskImage: MASCARA, ...style }}
      />
    )}
  </>
);

/** Recorte branco no canto do cartão, com as curvas invertidas dos lados (o "encaixe" do modelo). */
const Recorte = ({ canto, raio = 18, children, className = "" }: { canto: "topo-direita" | "baixo-direita"; raio?: number; children: ReactNode; className?: string }) => {
  const curva = (pos: CSSProperties, gradiente: string) => (
    <span aria-hidden className="absolute" style={{ width: raio, height: raio, background: `radial-gradient(circle at ${gradiente}, transparent ${raio - 0.5}px, #FFFFFF ${raio}px)`, ...pos }} />
  );
  const emCima = canto === "topo-direita";
  return (
    <div
      className={`absolute right-0 bg-white ${emCima ? "top-0" : "bottom-0"} ${className}`}
      style={emCima ? { borderBottomLeftRadius: raio + 4 } : { borderTopLeftRadius: raio + 4 }}
    >
      {emCima
        ? <>{curva({ left: -raio, top: 0 }, "0 100%")}{curva({ right: 0, bottom: -raio }, "0 100%")}</>
        : <>{curva({ left: -raio, bottom: 0 }, "0 0")}{curva({ right: 0, top: -raio }, "0 0")}</>}
      {children}
    </div>
  );
};

/**
 * Fundo da capa quando ainda não há foto da IA: uma onda de seda translúcida na
 * cor da marca, desfocada, subindo do meio para a direita (no clima da
 * referência), com a parte de baixo mais forte para o nome branco aparecer.
 */
const OndaDaCapa = ({ cor }: { cor: string }) => {
  const id = `onda-${cor.replace(/[^a-z0-9]/gi, "")}`;
  return (
    <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox="0 0 1200 700" preserveAspectRatio="none">
      <defs>
        <linearGradient id={`${id}-a`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={cor} stopOpacity="0.95" />
          <stop offset="1" stopColor={cor} stopOpacity="0.35" />
        </linearGradient>
        <linearGradient id={`${id}-b`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor={cor} stopOpacity="0.15" />
          <stop offset="0.55" stopColor={cor} stopOpacity="0.55" />
          <stop offset="1" stopColor={cor} stopOpacity="0.2" />
        </linearGradient>
        <filter id={`${id}-f`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22" /></filter>
        <filter id={`${id}-g`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      <path d="M-40 520 C 180 470 300 330 470 300 C 600 280 650 120 760 90 C 860 60 920 210 1010 260 C 1090 300 1160 280 1240 300 L 1240 760 L -40 760 Z" fill={`url(#${id}-b)`} filter={`url(#${id}-f)`} />
      <path d="M-40 600 C 220 560 360 420 520 390 C 660 360 700 200 800 170 C 890 145 930 300 1030 340 C 1110 370 1170 350 1240 370 L 1240 760 L -40 760 Z" fill={`url(#${id}-a)`} filter={`url(#${id}-g)`} opacity="0.55" />
      <path d="M520 390 C 660 360 700 200 800 170" stroke="#FFFFFF" strokeOpacity="0.5" strokeWidth="3" fill="none" filter={`url(#${id}-g)`} />
    </svg>
  );
};

const VitrineVariedades = ({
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
  const textos = textosDaVitrineVariedades(dados);

  useEffect(() => {
    if (dados.fonteDaMarca) carregarFonteDoGoogle(dados.fonteDaMarca);
  }, [dados.fonteDaMarca]);
  const fonteEscolhida = dados.fonteDaMarca ? pilhaDaFonte(dados.fonteDaMarca, SANS) : FONTES[dados.fonte] ?? SANS;
  const fonteDosTitulos = p("fonte") > 0.5 ? fonteEscolhida : SANS;
  const cor = p("cores") > 0.5 ? dados.destaque : COR_DO_MODELO;
  const fundoDoCartao = clarear(cor, 0.93);
  const corSobreACor = luz(cor) > 0.62 ? "#111111" : "#FFFFFF";

  // Medidas.
  const L = largura;
  const borda = Math.round(L * 0.018);
  const margem = Math.round(L * 0.1);
  const alturaDaCapa = Math.round(Math.min(Math.max(L * 0.5, 560), 760));

  const itens = dados.itens.slice(0, 7);
  const mini = itens[1] ?? itens[0] ?? null;
  const capa = p("capa.imagem");
  const temFotoDeCapa = !!dados.capa;
  // Nome enorme na capa: branco sobre o degradê; escuro quando a cor da marca é clara.
  const corDoNome = capa > 0.5 && temFotoDeCapa ? "#FFFFFF" : luz(cor) > 0.62 ? "#141414" : "#FFFFFF";
  const tamanhoDoNome = Math.round(Math.min(L * 0.15, (L * 0.56) / Math.max(4, dados.nome.length * 0.5)));

  // Categorias: as reais dos produtos; sem categoria, os próprios produtos viram os cartões.
  const nomesDasCategorias = textos.categorias.length >= 2 ? textos.categorias : itens.slice(0, 4).map((i) => i.titulo);
  // Só as categorias que existem (2 a 4 cartões, mais largos quando são poucas); sem nada, 4 vagas do modelo.
  const cartoesDeCategoria = nomesDasCategorias.length >= 2 ? Math.min(4, nomesDasCategorias.length) : 4;
  const fotoDoCartao = (i: number) =>
    textos.categorias.length >= 2 ? fotoDaCategoria({ ...dados, itens }, nomesDasCategorias[i]).src : itens[i]?.imagem ?? null;
  const contarNaCategoria = (nome: string) => itens.filter((i) => i.categoria === nome).length;

  // Grade: 7 vagas + o cartão de coleção na 4ª posição.
  const ultimaTroca = itens.length > 0 ? m.trocas[`produto.${itens.length - 1}`] : m.trocas["secao.titulo"];
  const gradeFeita = ultimaTroca ? t >= ultimaTroca.t0 + ultimaTroca.dur : false;
  const vagas = gradeFeita ? (itens.length > 0 ? itens.length : 3) : 7;
  const abasFinais = ["Todos", ...textos.categorias.slice(0, 3)];
  const abas = p("secao.abas") > 0.5 ? abasFinais : ["Categoria", "Categoria", "Categoria"];
  const posicoes: (number | "colecao")[] = [];
  for (let i = 0; i < vagas; i++) {
    if (posicoes.length === 3) posicoes.push("colecao");
    posicoes.push(i);
  }
  if (!posicoes.includes("colecao")) posicoes.push("colecao");

  const d = (i: number) => p(`destaque.${i}`) > 0.5;
  // Banner: um produto (a foto da capa já está no topo); só sem produto usa a capa.
  const fotoDoBanner = itens[2]?.imagem ?? itens[0]?.imagem ?? dados.capa ?? null;
  const bannerComProduto = !!fotoDoBanner && fotoDoBanner !== dados.capa;

  const marcaEMenu = (
    <>
  <div data-alvo="marca" data-ir="inicio" className="flex items-center gap-2">
    {logo && p("marca.logo") > 0 && (
      <img
        src={logo.src}
        alt={ehLetreiro(logo.proporcao) ? dados.nome : ""}
        className={`block w-auto object-contain ${ehLetreiro(logo.proporcao) ? "h-[26px] max-w-[150px]" : "h-[26px] max-w-[70px]"}`}
        style={{ opacity: p("marca.logo"), transform: `scale(${0.6 + 0.4 * p("marca.logo")})` }}
      />
    )}
    {!(logo && p("marca.logo") > 0 && ehLetreiro(logo.proporcao)) && (
      <span className="whitespace-nowrap text-[19px] font-bold tracking-[-0.035em]" style={{ fontFamily: fonteDosTitulos }}>
        {txt("marca.nome", "Sua marca", dados.nome)}
      </span>
    )}
  </div>
  <nav className="ml-9 flex items-center gap-6 text-[13px] font-medium text-[#2A2A2A]">
    {dados.menu.map((item, i) => (
      <span key={i} data-alvo={`menu-${i}`} data-ir={destinoDoMenu(item, textos.categorias)} className="inline-flex items-center gap-1">
        {txt(`menu.${i}`, ["Loja", "Categorias", "Sobre", "Contato"][i] ?? "Página", item)}
        {i < 2 && <ChevronDown className="h-3 w-3 opacity-70" strokeWidth={2.2} />}
      </span>
    ))}
  </nav>
    </>
  );
  const acoesDoTopo = (
    <div className="flex items-center gap-5 text-[#141414]">
      <Search data-ir="busca" className="h-[19px] w-[19px]" strokeWidth={1.7} />
      <User data-ir="entrar" className="h-[19px] w-[19px]" strokeWidth={1.7} />
      {contagem && <Heart data-ir="favoritos" className="h-[19px] w-[19px]" strokeWidth={1.7} />}
      <span data-ir="sacola" className="relative">
        <ShoppingBag className="pointer-events-none h-[19px] w-[19px]" strokeWidth={1.7} />
        <span className="pointer-events-none absolute -right-2 -top-1.5 grid h-4 w-4 place-items-center rounded-full bg-[#141414] text-[9px] font-semibold text-white">{contagem?.sacola ?? 0}</span>
      </span>
      <span
        data-alvo="topo-botao"
        data-ir="catalogo"
        className="inline-flex h-10 items-center gap-1.5 rounded-full px-5 text-[13px] font-semibold transition-colors duration-500"
        style={{ background: cor, color: corSobreACor }}
      >
        <Plus className="h-3.5 w-3.5" strokeWidth={2.4} />
        {txt("topo.botao", "Botão", textos.botaoDoTopo)}
      </span>
    </div>
  );
  const rodape = (
    <footer data-secao="rodape" className="border-t border-black/[0.08] py-10" style={{ opacity: apareceu("rodape"), paddingLeft: margem, paddingRight: margem }}>
      <div className="flex items-center justify-between">
        <p data-ir="inicio" className="text-[19px] font-extrabold tracking-[-0.03em]" style={{ fontFamily: fonteDosTitulos }}>{dados.nome}</p>
        <div className="flex gap-7 text-[13px] text-[#3A3A3A]">
          {dados.menu.map((item, i) => <span key={i} data-ir={destinoDoMenu(item, textos.categorias)}>{item}</span>)}
        </div>
      </div>
      <p className="mt-6 text-[12px] text-[#8A8F98]">© {new Date().getFullYear()} {dados.nome}. Todos os direitos reservados.</p>
    </footer>
  );

  // Outras páginas da loja: topo branco com a marca, o menu e as ações; o conteúdo; o rodapé.
  if (conteudo)
    return (
      <div className="bg-white text-[#141414]" style={{ width: L, fontFamily: SANS }}>
        <header className="flex h-[76px] items-center justify-between border-b border-black/[0.07]" style={{ paddingLeft: borda + 24, paddingRight: borda + 24 }}>
          <div className="flex items-center">{marcaEMenu}</div>
          {acoesDoTopo}
        </header>
        {conteudo}
        {rodape}
      </div>
    );

  return (
    <div className="bg-white text-[#141414]" style={{ width: L, fontFamily: SANS }}>
      {/* Capa: cartão arredondado de ponta a ponta, com o topo num recorte branco do canto */}
      <section data-secao="capa" style={{ opacity: apareceu("capa"), padding: borda }}>
        <div className="relative overflow-hidden rounded-[30px]" style={{ height: alturaDaCapa, background: `linear-gradient(180deg, #F5F4F8 0%, ${clarear(cor, 0.9)} 100%)` }}>
          {/* Sem foto da IA: uma onda de seda em SVG na cor da marca (ver OndaDaCapa). */}
          <OndaDaCapa cor={cor} />
          {temFotoDeCapa && capa > 0 && (
            <img src={dados.capa ?? ""} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: capa, objectPosition: "50% 35%" }} />
          )}
          <div data-alvo="capa-foto" className="absolute" style={{ left: "30%", top: "10%", width: "40%", height: "60%" }} />

          {/* Topo: marca e menu num recorte branco; ícones e botão por cima da capa */}
          <div data-secao="topo" className="absolute inset-x-0 top-0" style={{ opacity: apareceu("topo") }}>
            <div className="absolute left-0 top-0 flex h-[66px] items-center bg-white pl-6 pr-8" style={{ borderBottomRightRadius: 26 }}>
              <span aria-hidden className="absolute -right-[22px] top-0 h-[22px] w-[22px]" style={{ background: "radial-gradient(circle at 100% 100%, transparent 21.5px, #FFFFFF 22px)" }} />
              <span aria-hidden className="absolute -bottom-[22px] left-0 h-[22px] w-[22px]" style={{ background: "radial-gradient(circle at 100% 100%, transparent 21.5px, #FFFFFF 22px)" }} />
              {marcaEMenu}
            </div>
            <div className="absolute right-6 top-[14px]">{acoesDoTopo}</div>
          </div>

          {/* Quantos produtos a loja tem (número real, dos itens; só a partir de 4) */}
          {itens.length >= 4 && capa > 0.5 && (
            <div className="absolute right-[42px] text-right" style={{ bottom: 250, opacity: capa, color: corDoNome, textShadow: corDoNome === "#FFFFFF" ? "0 1px 18px rgba(0,0,0,0.25)" : undefined }}>
              <p className="text-[46px] font-semibold leading-none tracking-[-0.04em]" style={{ fontFamily: fonteDosTitulos }}>{itens.length}</p>
              <p className="mt-1.5 text-[12.5px] font-medium">{itens.length === 1 ? "produto na loja" : "produtos na loja"}</p>
            </div>
          )}

          {/* Nome enorme, fino e justo, com o selo pequeno ao lado */}
          <div className="absolute flex items-end gap-4" style={{ left: 52, bottom: 34, color: corDoNome }}>
            <h1
              data-alvo="capa-titulo"
              className="whitespace-nowrap font-medium tracking-[-0.055em] transition-colors duration-500"
              style={{ fontFamily: fonteDosTitulos, fontSize: tamanhoDoNome, lineHeight: 0.9, textShadow: "0 2px 40px rgba(0,0,0,0.06)" }}
            >
              {txt("capa.titulo", "Sua marca", dados.nome)}
            </h1>
            <p data-alvo="capa-etiqueta" className="text-[30px] font-medium tracking-[-0.02em]" style={{ marginBottom: tamanhoDoNome * 0.1 }}>
              {txt("capa.etiqueta", "Loja", textos.selo)}
            </p>
          </div>

          {/* Mini cartão de produto no recorte do canto (some se a loja ainda não tem produto) */}
          {(mini || capa < 0.5) && (
            <Recorte canto="baixo-direita" raio={22} className="pl-3 pt-3">
              <div
                className="relative flex h-[200px] w-[172px] flex-col items-center overflow-hidden rounded-[20px] px-3 pb-3 pt-2"
                style={{ background: `linear-gradient(180deg, ${clarear(cor, 0.86)} 0%, ${clarear(cor, 0.45)} 58%, ${cor} 100%)` }}
              >
                <div className="relative h-[96px] w-full">
                  <Produto src={mini?.imagem ?? null} mostrar={mini?.imagem ? capa : 0} className="inset-0 h-full w-full" />
                </div>
                <p className="mt-2 line-clamp-2 text-center text-[11px] font-medium leading-[1.3]" style={{ color: corSobreACor }}>
                  {mini && capa > 0.5 ? mini.titulo : "Nome do produto"}
                </p>
                <span data-alvo="capa-botao" data-ir={mini ? `produto:${dados.itens.indexOf(mini)}` : "catalogo"} className="mt-auto inline-flex h-7 w-full items-center justify-center gap-1 rounded-full bg-white text-[11px] font-semibold text-[#141414]">
                  <Plus className="h-3 w-3" strokeWidth={2.4} />
                  {mini?.preco != null && capa > 0.5 ? preco.format(mini.preco) : txt("capa.botao", "Ver agora", dados.botao)}
                </span>
              </div>
            </Recorte>
          )}
        </div>
      </section>

      {/* Categorias */}
      <section data-secao="categorias" className="pt-[72px]" style={{ opacity: apareceu("categorias"), paddingLeft: margem, paddingRight: margem }}>
        <div className="flex items-end justify-between border-b border-black/[0.08] pb-5">
          <div>
            <h2 data-alvo="categorias-titulo" className="text-[28px] font-bold tracking-[-0.025em]" style={{ fontFamily: fonteDosTitulos }}>
              {txt("categorias.titulo", "Título da seção", textos.categoriasTitulo)}
            </h2>
            <p className="mt-1 text-[13.5px] text-[#5F6368]">{textos.categoriasSub}</p>
          </div>
          <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
            Ver todas <ArrowRight className="h-4 w-4" strokeWidth={2} />
          </span>
        </div>
        <div className="mt-7 grid gap-4" style={{ gridTemplateColumns: `repeat(${cartoesDeCategoria}, minmax(0, 1fr))` }}>
          {Array.from({ length: cartoesDeCategoria }, (_, i) => {
            const pronto = p(`categoria.${i}`);
            const nome = nomesDasCategorias[i];
            const ativo = i === 1;
            const qtd = nome ? contarNaCategoria(nome) : 0;
            return (
              <div key={i} data-alvo={`categoria-${i}`} className="relative h-[290px] overflow-hidden rounded-[22px] transition-colors duration-500" style={{ background: fundoDoCartao }}>
                <div className="absolute inset-x-[14%] top-[10%] h-[52%]">
                  <Produto src={nome ? fotoDoCartao(i) : null} mostrar={nome ? pronto : 0} className="inset-0 h-full w-full" />
                </div>
                <div className="absolute inset-x-4 bottom-5 text-center">
                  <p className="line-clamp-2 text-[19px] font-bold leading-tight tracking-[-0.02em]" style={{ fontFamily: fonteDosTitulos }}>
                    {nome && pronto > 0.5 ? nome : "Categoria"}
                  </p>
                  {ativo && nome && pronto > 0.5 && qtd > 0 && (
                    <p className="mt-1 text-[11.5px] text-[#5F6368]">{qtd === 1 ? "1 produto" : `${qtd} produtos`}</p>
                  )}
                </div>
                <Recorte canto="topo-direita" raio={14} className="pb-2 pl-2">
                  <span
                    className="grid h-9 w-9 place-items-center rounded-full transition-colors duration-500"
                    style={ativo ? { background: cor, color: corSobreACor } : { background: fundoDoCartao, color: "#141414" }}
                  >
                    <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                  </span>
                </Recorte>
              </div>
            );
          })}
        </div>
      </section>

      {/* Escolhidos para você */}
      <section data-secao="escolhidos" className="pt-[72px]" style={{ opacity: apareceu("escolhidos"), paddingLeft: margem, paddingRight: margem }}>
        <div className="flex items-end justify-between border-b border-black/[0.08]">
          <div className="pb-5">
            <h2 data-alvo="secao-titulo" className="text-[28px] font-bold tracking-[-0.025em]" style={{ fontFamily: fonteDosTitulos }}>
              {txt("secao.titulo", "Título da seção", textos.escolhidosTitulo)}
            </h2>
            <p className="mt-1 text-[13.5px] text-[#5F6368]">{textos.escolhidosSub}</p>
          </div>
          <div data-alvo="abas" className="flex gap-6 text-[13px] font-semibold">
            {abas.map((aba, i) => (
              <span
                key={`${aba}-${i}`}
                data-ir={i === 0 || !textos.categorias.includes(aba) ? "catalogo" : `catalogo:${aba}`}
                className="border-b-2 pb-4 transition-colors duration-500"
                style={i === 0 ? { borderColor: cor, color: luz(cor) > 0.62 ? "#141414" : cor } : { borderColor: "transparent", color: "#3A3A3A" }}
              >
                {aba}
              </span>
            ))}
          </div>
        </div>
        <div className="mt-7 grid grid-cols-4 gap-x-4 gap-y-9">
          {posicoes.map((pos) => {
            if (pos === "colecao") {
              const foto = dados.capa ?? itens[3]?.imagem ?? itens[0]?.imagem ?? null;
              const pronto = gradeFeita;
              return (
                <div key="colecao" data-ir={textos.categorias[0] ? `catalogo:${textos.categorias[0]}` : "catalogo"} className="relative aspect-[0.82] overflow-hidden rounded-[22px] transition-colors duration-500" style={{ background: pronto ? cor : clarear(COR_DO_MODELO, 0.6) }}>
                  {foto && pronto && (
                    dados.capa
                      ? <img src={foto} alt="" className="absolute inset-0 h-full w-full object-cover" />
                      : <img src={foto} alt="" className="absolute inset-x-[10%] top-[8%] h-[52%] w-[80%] object-contain mix-blend-multiply" style={{ filter: "saturate(0.9)" }} />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-transparent" />
                  <div className="absolute inset-x-5 bottom-5 text-white">
                    <p className="text-[15px] font-semibold leading-snug">
                      {pronto ? `Veja tudo de ${(textos.categorias[0] ?? dados.etiqueta).toLowerCase()}` : "Título do cartão"}
                    </p>
                    <span className="mt-3 flex h-8 items-center justify-center gap-1 rounded-full bg-white text-[11.5px] font-semibold text-[#141414]">
                      <Plus className="pointer-events-none h-3 w-3" strokeWidth={2.4} /> Ver coleção
                    </span>
                  </div>
                </div>
              );
            }
            const i = pos;
            const item = itens[i];
            const foto = item ? p(`produto.${i}`) : 0;
            if (!item && gradeFeita)
              return (
                <div key={i} className="grid aspect-[0.82] place-items-center rounded-[22px] border-[1.5px] border-dashed border-black/[0.14] text-center text-[13px] text-[#8A8A8A]">
                  <span>
                    <span className="mx-auto mb-1.5 grid h-8 w-8 place-items-center rounded-full bg-black/[0.05] text-[20px] leading-none">+</span>
                    Adicionar no editor
                  </span>
                </div>
              );
            const valor = item?.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : item && foto > 0 ? "" : "R$ 00";
            return (
              <div key={i}>
                <div data-alvo={`produto-${i}`} className="relative aspect-square overflow-hidden rounded-[22px] transition-colors duration-500" style={{ background: fundoDoCartao }}>
                  <div className="absolute inset-[13%]">
                    <Produto src={item?.imagem ?? null} mostrar={item?.imagem ? foto : item ? foto : 0} className="inset-0 h-full w-full" />
                  </div>
                  {valor && (
                    <Recorte canto="topo-direita" raio={14} className="pb-1.5 pl-3 pr-2.5 pt-1">
                      <span data-alvo={`preco-${i}`} className="text-[14px] font-bold tracking-[-0.01em]">{valor}</span>
                    </Recorte>
                  )}
                  {i === 0 && item && foto > 0.5 && (
                    <span
                      className="absolute inset-x-4 bottom-4 flex h-8 items-center justify-center gap-1 rounded-full bg-white text-[11.5px] font-semibold shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                    >
                      <Plus className="h-3 w-3" strokeWidth={2.4} /> Comprar
                    </span>
                  )}
                </div>
                <p className="mt-3 line-clamp-2 text-[13.5px] font-semibold leading-snug">{item && foto > 0 ? item.titulo : "Nome do produto"}</p>
                <p className="mt-0.5 text-[11.5px] text-[#8A8F98]">{item && foto > 0.5 ? item.categoria ?? dados.etiqueta : "Categoria"}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Banner duplo: foto + frase da marca */}
      <section data-secao="banner" className="pb-20 pt-[72px]" style={{ opacity: apareceu("banner"), paddingLeft: margem, paddingRight: margem }}>
        <div className="grid h-[330px] gap-4" style={{ gridTemplateColumns: "1.75fr 1fr" }}>
          <div data-alvo="destaque-0" className="relative overflow-hidden rounded-[22px] transition-colors duration-500" style={{ background: d(0) ? clarear(cor, 0.86) : "#EEF0F2" }}>
            {fotoDoBanner && d(0) && (
              bannerComProduto ? (
                <img src={fotoDoBanner} alt="" className="absolute inset-y-[8%] left-[20%] h-[84%] w-[60%] object-contain mix-blend-multiply" style={{ opacity: p("destaque.0") }} />
              ) : (
                <img src={fotoDoBanner} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ opacity: p("destaque.0") }} />
              )
            )}
            {!d(0) && (
              <span className="absolute inset-0 grid place-items-center text-black/[0.13]">
                <ImageIcon className="h-12 w-12" strokeWidth={1.1} />
              </span>
            )}
          </div>
          <div
            data-alvo="destaque-1"
            className="relative flex flex-col justify-center overflow-hidden rounded-[22px] px-9 transition-colors duration-500"
            style={{ background: d(1) ? `linear-gradient(150deg, ${clarear(cor, 0.94)} 0%, ${clarear(cor, 0.72)} 100%)` : "#F3F4F6" }}
          >
            <p className="text-[12px] font-semibold" style={{ color: d(1) && luz(cor) < 0.62 ? cor : "#5F6368" }}>
              {d(1) ? textos.bannerEtiqueta : "Etiqueta"}
            </p>
            <p className="mt-2 line-clamp-4 text-[27px] font-bold leading-[1.15] tracking-[-0.025em]" style={{ fontFamily: fonteDosTitulos }}>
              {d(1) ? textos.bannerTitulo : "Título do banner"}
            </p>
            <span data-ir="catalogo" className="mt-6 inline-flex h-10 w-fit items-center gap-1.5 rounded-full bg-[#141414] px-5 text-[12.5px] font-semibold text-white">
              {d(1) ? dados.botao : "Ver agora"} <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} />
            </span>
          </div>
        </div>
      </section>

      {/* Rodapé */}
      {rodape}
    </div>
  );
};

export default VitrineVariedades;
