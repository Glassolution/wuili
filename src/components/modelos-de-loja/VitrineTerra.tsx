import { useEffect, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, Heart, Search, ShoppingBag, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { categoriaDoProduto, fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { corLegivel, escuroComCor, LETRA_DO_TERRA, preco, textoSobre } from "./estiloDaVitrineModa";

/**
 * Loja de roupa comum acolhedora, o modelo "terra" (27/11/2026). Estrutura e desenho de uma loja
 * brasileira de tons quentes que o dono mandou de referência; nada de nome, foto, texto, frete,
 * cupom, parcelamento ou "kit" com desconto:
 * - faixa escura no alto; topo creme com a marca, a busca grande e redonda no meio e os ícones;
 *   menu centralizado embaixo;
 * - capa em banner com margem e cantos arredondados, setas pretas redondas;
 * - vitrine em carrossel com cartões em degradê cinza, bolinhas e "Ver todos" de contorno;
 * - três cartões altos com o nome da loja bem apagado em cima e a categoria em letra grossa
 *   embaixo; por categoria, um banner alto ao lado da vitrine dela;
 * - faixa marrom com a frase, newsletter creme e rodapé creme.
 */

type Peca = { item: ItemDoPalco; i: number };

const CREME = "#F7F5EF";

const VitrineTerra = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes("velo-fontes-terra", "https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600;700;800;900&display=swap");
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = LETRA_DO_TERRA;
  const TITULO = naFonteDaMarca(LETRA_DO_TERRA);
  const margem = Math.round(L * 0.04);
  const comCor = p("cores") > 0.5;
  // O marrom quente da referência vira o escuro da cor da pessoa depois da etapa de cores.
  const terra = comCor ? escuroComCor(dados.destaque, 0.45) : "#5B4636";
  const cor = comCor ? corLegivel(dados.destaque, false) : "#7A5A44";
  const sobreCor = textoSobre(cor);
  const nomeDaLoja = comecou("marca.nome") ? dados.nome : "Sua marca";
  const terminou = t >= montagem.duracao;
  const fotosDaLoja = { ...dados, itens };
  const capa = p("capa.imagem");
  const pessoaAEsquerda = textos.variacoes.lado === "esquerda";
  const destinoDoAtalho = (i: number) => {
    const atalho = textos.atalhos[i];
    return atalho.legenda === "Fale com a gente" ? "contato" : textos.categorias.includes(atalho.titulo) ? `catalogo:${atalho.titulo}` : "catalogo";
  };

  // Capa em carrossel: a capa e as fotos geradas dos atalhos (foto de peça não entra).
  const slides = [
    0,
    ...[1, 2].filter((i) => {
      const f = fotoDoAtalho(fotosDaLoja, i);
      return !!f.src && !f.produto;
    }),
  ];
  const [slide, setSlide] = useState(0);
  const atual = slide % slides.length;
  useEffect(() => {
    if (!terminou || slides.length < 2) return;
    const id = window.setInterval(() => setSlide((s) => s + 1), 6500);
    return () => window.clearInterval(id);
  }, [terminou, slides.length]);
  const [paginas, setPaginas] = useState<Record<string, number>>({});

  const setaRedonda = (lado: -1 | 1, aoClicar: () => void, rotulo: string, apagada = false) => (
    <button type="button" aria-label={rotulo} onClick={aoClicar} className={`grid h-[52px] w-[52px] place-items-center rounded-full bg-[#141414] text-white ${apagada ? "opacity-25" : ""}`}>
      {lado < 0 ? <ChevronLeft className="h-6 w-6" strokeWidth={2} /> : <ChevronRight className="h-6 w-6" strokeWidth={2} />}
    </button>
  );

  /* ----- Topo: faixa escura; creme com a busca redonda no meio; menu centralizado ----- */
  const topo = (
    <div data-secao="topo" className="relative z-10" style={{ opacity: apareceu("topo"), fontFamily: LETRA, background: CREME }}>
      <div className="flex h-[38px] items-center justify-center text-[14px] font-medium tracking-[0.02em] text-white transition-colors duration-500" style={{ background: terra }}>
        <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
      </div>
      <header data-alvo="topo" className="grid h-[100px] grid-cols-[1fr_1.6fr_1fr] items-center gap-10" style={{ paddingLeft: margem, paddingRight: margem }}>
        {marca(
          "#1E1E1E",
          false,
          (nome) => (
            <span className="block max-w-[320px] truncate text-[38px] font-extrabold leading-none tracking-[-0.03em]" style={{ fontFamily: TITULO }}>
              {nome}
            </span>
          ),
          52,
        )}
        <div data-ir="busca" className="flex h-[56px] items-center justify-between rounded-full bg-white px-7 text-[16px] text-[#8A8A8A] shadow-[0_1px_0_rgba(0,0,0,0.06)]">
          O que você está procurando?
          <Search className="h-5 w-5 text-[#1E1E1E]" strokeWidth={2} />
        </div>
        <div className="flex items-center justify-end gap-8 text-[#1E1E1E]">
          <User data-ir="conta" className="h-[26px] w-[26px]" strokeWidth={1.7} />
          <span data-ir="favoritos" className="relative">
            <Heart className="h-[26px] w-[26px]" strokeWidth={1.7} />
            {(contagem?.favoritos ?? 0) > 0 && <span className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#141414] px-1 text-[11px] font-semibold text-white">{contagem?.favoritos}</span>}
          </span>
          <span data-ir="sacola" className="relative">
            <ShoppingBag className="h-[26px] w-[26px]" strokeWidth={1.7} />
            <span className="absolute -right-2 -top-2 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[#141414] px-1 text-[11px] font-semibold text-white">{contagem?.sacola ?? 0}</span>
          </span>
        </div>
      </header>
      <nav className="flex h-[52px] items-center justify-center gap-12 text-[16px] font-medium text-[#1E1E1E]" style={{ paddingLeft: margem, paddingRight: margem }}>
        {dados.menu.slice(0, 7).map((item, i) => (
          <span key={i} data-alvo={`menu-${i}`} className="whitespace-nowrap">
            {txt(`menu.${i}`, i === 0 ? "Início" : "Categoria", item)}
          </span>
        ))}
      </nav>
    </div>
  );

  /* ----- Capa: banner com margem e cantos arredondados, setas redondas ----- */
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const qual = slides[atual];
    const tamanho = Math.round(Math.min(L * 0.062, (L * 0.38) / (Math.max(l1.length, l2.length, 4) * 0.55)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[3px] animate-pulse bg-white align-[-0.06em]" />;
    const ladoDoTexto = pessoaAEsquerda ? "right-[7%] items-end text-right" : "left-[7%] items-start text-left";
    return (
      <section data-secao="capa" className="pb-2 pt-6" style={{ opacity: apareceu("capa"), paddingLeft: margem, paddingRight: margem, background: CREME, fontFamily: LETRA }}>
        <div className="relative overflow-hidden rounded-[20px] transition-colors duration-500" style={{ height: Math.round(Math.min(Math.max(L * 0.36, 500), 760)), background: terra }}>
          <div data-alvo="capa-foto" className="absolute inset-0">
            {slides.map((q, k) => {
              const foto = q === 0 ? dados.capa : fotoDoAtalho(fotosDaLoja, q).src;
              return (
                <div key={q} className="absolute inset-0 transition-opacity duration-700" style={{ opacity: k === atual ? 1 : 0 }}>
                  <Foto src={foto} mostrar={q === 0 ? capa : 1} claro className="inset-0 h-full w-full object-cover" />
                </div>
              );
            })}
            <div className="absolute inset-0" style={{ background: `linear-gradient(${pessoaAEsquerda ? 270 : 90}deg, rgba(30,20,12,0.55), rgba(30,20,12,0) 62%)`, opacity: capa }} />
          </div>
          <div className={`absolute top-1/2 flex w-[44%] -translate-y-1/2 flex-col text-white ${ladoDoTexto}`} style={{ textShadow: "0 1px 18px rgba(0,0,0,0.2)" }}>
            {qual === 0 ? (
              <>
                <span data-alvo="capa-etiqueta" className="text-[18px] font-medium uppercase tracking-[0.18em]">
                  {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
                </span>
                <h1 data-alvo="capa-titulo" className="mt-5 font-black uppercase tracking-[-0.02em]" style={{ fontFamily: TITULO, fontSize: tamanho, lineHeight: 0.95 }}>
                  <span className="block whitespace-nowrap">
                    {linhas[0]}
                    {digitando && !linhas[1] && cursor}
                  </span>
                  <span className="block whitespace-nowrap font-light">
                    {linhas[1] || " "}
                    {digitando && linhas[1] && cursor}
                  </span>
                </h1>
                <p data-alvo="capa-texto" className="mt-6 max-w-[88%] text-[21px] leading-[1.4] text-white/90" style={{ textWrap: "balance" }}>
                  {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
                </p>
                <span data-alvo="capa-botao" data-ir="catalogo" className="mt-9 inline-flex h-[58px] items-center rounded-full bg-white px-10 text-[17px] font-semibold text-[#1E1E1E]" style={{ textShadow: "none" }}>
                  {txt("capa.botao", "Botão", textos.botao)}
                </span>
              </>
            ) : (
              <>
                <span className="text-[18px] font-medium uppercase tracking-[0.18em]">{nomeDaLoja}</span>
                <p className="mt-5 whitespace-nowrap font-black uppercase tracking-[-0.02em]" style={{ fontFamily: TITULO, fontSize: Math.round(Math.min(L * 0.062, (L * 0.38) / (Math.max(textos.atalhos[qual].titulo.length, 4) * 0.55))), lineHeight: 0.95 }}>
                  {textos.atalhos[qual].titulo}
                </p>
                <span data-ir={destinoDoAtalho(qual)} className="mt-9 inline-flex h-[58px] items-center rounded-full bg-white px-10 text-[17px] font-semibold text-[#1E1E1E]" style={{ textShadow: "none" }}>
                  {textos.atalhos[qual].legenda}
                </span>
              </>
            )}
          </div>
          {slides.length > 1 && (
            <>
              <div className="absolute left-6 top-1/2 -translate-y-1/2">{setaRedonda(-1, () => setSlide((s) => (s % slides.length) + slides.length - 1), "Foto anterior")}</div>
              <div className="absolute right-6 top-1/2 -translate-y-1/2">{setaRedonda(1, () => setSlide((s) => (s % slides.length) + slides.length + 1), "Próxima foto")}</div>
            </>
          )}
        </div>
      </section>
    );
  };

  /* ----- Cartão da peça: degradê cinza, nome, preço e o coração ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean) => {
    // Sem a vitrine "essenciais", a montagem só anima as 4 primeiras peças; as outras entram no fim.
    const foto = terminou ? 1 : p(`produto.${i}`);
    const valor = item.preco != null && (terminou || p(`preco.${i}`) > 0) ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group flex min-w-0 flex-col" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4] overflow-hidden rounded-[14px]" style={{ background: "linear-gradient(180deg, #F2F2F0 0%, #DCDCD8 100%)" }}>
          {item.imagem ? (
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
              <Foto src={item.imagem} mostrar={foto} className="inset-0 h-full w-full object-cover" />
            </span>
          ) : (
            foto > 0.5 && (
              <span className="absolute inset-0 grid place-items-center text-black/20">
                <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
              </span>
            )
          )}
          <span className="absolute right-3 top-3 grid h-[40px] w-[40px] place-items-center rounded-full bg-white/90 text-[#1E1E1E]">
            <Heart className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </span>
        </div>
        <p className="mt-4 line-clamp-1 text-[17px] text-[#1E1E1E]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-1 text-[19px] font-bold text-[#1E1E1E]">
          {valor || " "}
        </p>
      </div>
    );
  };

  const semPecas = <div className="flex h-[120px] items-center justify-center rounded-[14px] bg-white text-[17px] text-[#7A7A7A]">As peças da loja aparecem aqui. Adicione no editor.</div>;

  /** Carrossel de `porVez` peças com as bolinhas e o "Ver todos" de contorno. */
  const carrossel = (chave: string, lista: Peca[], porVez: number, comAlvo: (i: number) => boolean, destino: string) => {
    if (lista.length === 0) return semPecas;
    const total = Math.ceil(lista.length / porVez);
    const pagina = Math.min(paginas[chave] ?? 0, total - 1);
    const ir = (k: number) => setPaginas((x) => ({ ...x, [chave]: k }));
    return (
      <>
        <div className="relative">
          <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${porVez}, minmax(0, 1fr))` }}>
            {lista.slice(pagina * porVez, pagina * porVez + porVez).map((peca) => cartao(peca, comAlvo(peca.i)))}
          </div>
          {total > 1 && (
            <>
              <div className="absolute -left-6 top-[34%]">{setaRedonda(-1, () => ir((pagina - 1 + total) % total), "Peças anteriores", pagina === 0)}</div>
              <div className="absolute -right-6 top-[34%]">{setaRedonda(1, () => ir((pagina + 1) % total), "Próximas peças")}</div>
            </>
          )}
        </div>
        <div className="mt-9 flex flex-col items-center gap-7">
          {total > 1 && (
            <div className="flex gap-2.5">
              {Array.from({ length: total }, (_, k) => (
                <button key={k} type="button" aria-label={`Página ${k + 1}`} onClick={() => ir(k)} className="h-[10px] w-[10px] rounded-full" style={{ background: k === pagina ? "#1E1E1E" : "#CFCBC2" }} />
              ))}
            </div>
          )}
          <span data-ir={destino} className="inline-flex h-[52px] items-center rounded-full border-[1.5px] border-[#1E1E1E] px-12 text-[16px] font-semibold text-[#1E1E1E]">
            Ver todos
          </span>
        </div>
      </>
    );
  };

  const tituloCentral = (texto: ReactNode, alvo?: string, sub?: string) => (
    <div className="text-center">
      <h2 data-alvo={alvo} className="text-[40px] font-extrabold leading-none tracking-[-0.03em] text-[#1E1E1E]" style={{ fontFamily: TITULO }}>
        {texto}
      </h2>
      {sub && <p className="mt-4 text-[18px] text-[#6A6A6A]">{sub}</p>}
    </div>
  );

  /* ----- Novidades ----- */
  const novidadesDaLoja = () => (
    <section key="novidades" data-secao="novidades" className="pb-[24px] pt-[80px]" style={{ opacity: apareceu("novidades"), paddingLeft: margem, paddingRight: margem, background: CREME, fontFamily: LETRA }}>
      {tituloCentral(txt("secao.titulo", "Título da vitrine", textos.novidades), "secao-titulo", textos.novidadesSub)}
      <div className="mt-12">
        {carrossel(
          "novidades",
          itens.map((item, i) => ({ item, i })),
          4,
          (i) => i < 4,
          "catalogo",
        )}
      </div>
    </section>
  );

  /* ----- Atalhos "letreiro": nome da loja apagado em cima, categoria em letra grossa embaixo ----- */
  const atalhosDaLoja = () => (
    <section key="atalhos" data-secao="atalhos" className="grid grid-cols-3 gap-5 pt-[80px]" style={{ opacity: apareceu("atalhos"), paddingLeft: margem, paddingRight: margem, background: CREME, fontFamily: LETRA }}>
      {[0, 1, 2].map((i) => {
        const atalho = textos.atalhos[i];
        const pronto = p(`destaque.${i}`);
        const foto = fotoDoAtalho(fotosDaLoja, i);
        return (
          <div key={i} data-alvo={`destaque-${i}`} data-ir={destinoDoAtalho(i)} className="group relative aspect-[3/4.2] overflow-hidden rounded-[18px] transition-colors duration-500" style={{ background: terra }}>
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
              <Foto
                src={foto.src}
                mostrar={pronto}
                claro
                className={foto.produto ? "left-[12%] top-[16%] h-[66%] w-[76%] object-contain" : "inset-0 h-full w-full object-cover"}
                style={foto.src === dados.capa ? { objectPosition: pessoaAEsquerda ? "18% 50%" : "82% 50%" } : undefined}
              />
            </span>
            <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(30,20,12,0.35) 0%, rgba(30,20,12,0) 30%, rgba(30,20,12,0) 60%, rgba(30,20,12,0.55) 100%)" }} />
            <p className="absolute inset-x-0 top-6 truncate px-4 text-center text-[64px] font-black uppercase leading-none tracking-[-0.03em] text-white/30" style={{ fontFamily: TITULO }}>
              {nomeDaLoja}
            </p>
            <div className="absolute inset-x-0 bottom-8 flex flex-col items-center text-center" style={{ opacity: pronto > 0.3 ? 1 : 0.4 }}>
              <p className="max-w-[90%] truncate text-[46px] font-black uppercase leading-none tracking-[-0.02em]" style={{ fontFamily: TITULO, color: CREME }}>
                {atalho.titulo}
              </p>
              <span className="mt-4 text-[16px] font-medium text-white/85">{atalho.legenda}</span>
            </div>
          </div>
        );
      })}
    </section>
  );

  /* ----- Categorias: banner alto da categoria ao lado da vitrine dela ----- */
  const categoriasDaLoja = () => {
    const comPecas = textos.categorias
      .map((nome) => ({ nome, pecas: itens.map((item, i) => ({ item, i })).filter(({ item }) => (item.categoria || categoriaDoProduto(item.titulo)) === nome) }))
      .filter((c) => c.pecas.length > 0)
      .slice(0, 2);
    if (comPecas.length === 0) return <div key="categorias" data-secao="categorias" />;
    return (
      <section key="categorias" data-secao="categorias" className="pt-[56px]" style={{ opacity: apareceu("categorias"), background: CREME, fontFamily: LETRA }}>
        {comPecas.map(({ nome, pecas }, k) => {
          const i = textos.categorias.indexOf(nome);
          const pronto = p(`categoria.${i}`);
          const foto = fotoDaCategoria(fotosDaLoja, nome);
          // Banner: a foto gerada da categoria; sem ela, a do atalho (gerada) ou a de uma peça dela.
          const doAtalho = fotoDoAtalho(fotosDaLoja, k + 1);
          const fotoDoBanner = foto.gerada ? foto.src : doAtalho.src && !doAtalho.produto ? doAtalho.src : foto.src;
          return (
            <div key={nome} className="pt-[40px]" style={{ paddingLeft: margem, paddingRight: margem }}>
              {tituloCentral(pronto > 0.3 ? nome : "Categoria")}
              <div className="mt-10 grid grid-cols-[1fr_2fr] gap-5">
                <div data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="relative overflow-hidden rounded-[18px] transition-colors duration-500" style={{ background: terra }}>
                  <Foto src={fotoDoBanner} mostrar={pronto} claro className="inset-0 h-full w-full object-cover" />
                  <div className="absolute inset-0" style={{ background: "linear-gradient(180deg, rgba(30,20,12,0.3), rgba(30,20,12,0) 35%, rgba(30,20,12,0.5))" }} />
                  <p className="absolute inset-x-0 top-6 truncate px-4 text-center text-[56px] font-black uppercase leading-none text-white/30" style={{ fontFamily: TITULO }}>
                    {nomeDaLoja}
                  </p>
                  <p className="absolute inset-x-0 bottom-8 truncate px-4 text-center text-[44px] font-black uppercase leading-none" style={{ fontFamily: TITULO, color: CREME }}>
                    {pronto > 0.3 ? nome : "Categoria"}
                  </p>
                </div>
                <div>{carrossel(`categoria-${nome}`, pecas, 3, () => false, `catalogo:${nome}`)}</div>
              </div>
            </div>
          );
        })}
      </section>
    );
  };

  /* ----- Frase: faixa no marrom quente ----- */
  const fraseDaLoja = () => (
    <section
      key="frase"
      data-secao="frase"
      className="mt-[96px] py-[96px] text-center text-white transition-colors duration-500"
      style={{ opacity: apareceu("frase"), background: `linear-gradient(135deg, ${terra} 0%, ${escuroComCor(terra, 0.6)} 100%)`, paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}
    >
      <p className="text-[16px] font-medium uppercase tracking-[0.2em] text-white/70">{nomeDaLoja}</p>
      <p data-alvo="frase" className="mx-auto mt-6 max-w-[980px] text-[46px] font-bold leading-[1.12] tracking-[-0.02em]" style={{ fontFamily: TITULO, textWrap: "balance" }}>
        {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
      </p>
      <span data-alvo="frase-botao" data-ir="sobre" className="mt-10 inline-flex h-[58px] items-center rounded-full bg-white px-10 text-[17px] font-semibold text-[#1E1E1E]">
        {txt("frase.botao", "Botão", dados.botao)}
      </span>
    </section>
  );

  /* ----- Newsletter creme ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="py-[80px] text-center" style={{ opacity: apareceu("newsletter"), background: CREME, paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <p className="text-[36px] font-extrabold tracking-[-0.02em] text-[#1E1E1E]" style={{ fontFamily: TITULO }}>
        Fique por dentro
      </p>
      <p data-alvo="newsletter" className="mt-3 text-[18px] text-[#6A6A6A]">
        {txt("newsletter", "Receba as novidades", textos.newsletter)}
      </p>
      <div className="mx-auto mt-9 flex max-w-[620px] gap-3">
        <span className="flex h-[58px] flex-1 items-center rounded-full bg-white px-7 text-left text-[16px] text-[#8A8A8A]">Seu e-mail</span>
        <span className="flex h-[58px] items-center rounded-full px-10 text-[16px] font-semibold transition-colors duration-500" style={{ background: cor, color: sobreCor }}>
          Cadastrar
        </span>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    novidades: novidadesDaLoja,
    atalhos: atalhosDaLoja,
    categorias: categoriasDaLoja,
    frase: fraseDaLoja,
    newsletter: newsletterDaLoja,
    chamada: () => null,
    essenciais: () => null,
    avaliacoes: () => null,
  };

  return (
    <div style={{ width: L, fontFamily: LETRA, color: "#1E1E1E", background: CREME }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="border-t border-black/[0.08]" style={{ opacity: apareceu("rodape"), background: CREME, fontFamily: LETRA }}>
        <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-12 py-[72px]" style={{ paddingLeft: margem, paddingRight: margem }}>
          <div>
            <p className="text-[36px] font-extrabold leading-none tracking-[-0.03em] text-[#1E1E1E]" style={{ fontFamily: TITULO }}>
              {nomeDaLoja}
            </p>
            <p className="mt-5 max-w-[340px] text-[16px] leading-[1.6] text-[#6A6A6A]">{dados.etiqueta}</p>
          </div>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[16px] font-bold text-[#1E1E1E]">{titulo}</p>
              <ul className="mt-5 space-y-3.5 text-[15px] text-[#6A6A6A]">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="py-5 text-center text-[13px] text-white/80 transition-colors duration-500" style={{ background: terra }}>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineTerra;
