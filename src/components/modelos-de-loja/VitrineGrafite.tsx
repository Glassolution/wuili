import type { ReactNode } from "react";
import { ArrowRight, Search, ShoppingBag, User } from "lucide-react";

import type { ItemDoPalco } from "@/lib/palcoDoSite";
import { fotoDaCategoria, fotoDoAtalho, type SecaoDaModa } from "@/lib/variacoesDaVitrine";
import { Foto, LINKS_DO_RODAPE, useBaseDaVitrine, useFolhaDeFontes, type PropsDaVitrine } from "./baseDaVitrine";
import { corLegivel, LETRA_DO_GRAFITE, preco, textoSobre, TITULO_DO_GRAFITE } from "./estiloDaVitrineModa";

/**
 * Loja de roupa comum minimalista, o modelo "grafite" (27/11/2026). Estrutura e desenho de uma
 * loja brasileira escura e monocromática que o dono mandou de referência; nada de nome, foto,
 * texto, depoimento, nota, frete, cupom ou parcelamento:
 * - faixa preta fina; topo escuro com a marca pequena, o menu espaçado em caixa alta e os ícones;
 * - capa escura de foto cheia com o título enorme em letra condensada;
 * - títulos finos espaçados à esquerda, uma linha embaixo e "Ver tudo" à direita;
 * - categorias em quatro fotos altas com o nome no canto; vitrines em grade com cartões cinza;
 * - banner largo escuro com o texto embaixo à esquerda; uma foto e a lista de três linhas;
 * - "Sobre a marca" com o texto grande; faixa cinza honesta no lugar das avaliações;
 * - newsletter cinza "Entre para a…" e rodapé escuro.
 */

type Peca = { item: ItemDoPalco; i: number };

const PRETO = "#0E0E0E";

const VitrineGrafite = (props: PropsDaVitrine) => {
  const { dados, largura: L, conteudo, contagem, montagem, t } = props;
  useFolhaDeFontes(
    "velo-fontes-grafite",
    "https://fonts.googleapis.com/css2?family=Saira:wght@300;400;500;600;700&family=Saira+Condensed:wght@500;600;700;800&display=swap",
  );
  const { textos, p, comecou, txt, apareceu, naFonteDaMarca, marca, itens, tituloDaCapa } = useBaseDaVitrine(props);
  const LETRA = LETRA_DO_GRAFITE;
  const TITULO = naFonteDaMarca(TITULO_DO_GRAFITE);
  const margem = Math.round(L * 0.035);
  const comCor = p("cores") > 0.5;
  // Monocromático: a cor da pessoa só aparece nos detalhes (contador, botão da newsletter).
  const cor = comCor ? corLegivel(dados.destaque, true) : "#FFFFFF";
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

  /** Cabeçalho de seção: título fino espaçado, linha embaixo, "Ver tudo" à direita. */
  const cabecalho = (titulo: ReactNode, alvo?: string, escuro = false, destino = "catalogo") => (
    <div className={`flex items-end justify-between border-b pb-5 ${escuro ? "border-white/20 text-white" : "border-black/15 text-[#111]"}`}>
      <h2 data-alvo={alvo} className="text-[24px] font-medium uppercase leading-none tracking-[0.22em]">
        {titulo}
      </h2>
      <span data-ir={destino} className="flex items-center gap-2 text-[14px] font-medium uppercase tracking-[0.18em]">
        Ver tudo <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
      </span>
    </div>
  );

  /* ----- Topo ----- */
  const topo = (
    <div data-secao="topo" className="relative z-10 text-white" style={{ opacity: apareceu("topo"), fontFamily: LETRA, background: PRETO }}>
      <div className="flex h-[34px] items-center justify-center border-b border-white/10 bg-black text-[12px] uppercase tracking-[0.24em] text-white/75">
        <span data-alvo="aviso">{txt("aviso", "Escreva aqui um aviso da loja", textos.aviso)}</span>
      </div>
      <header data-alvo="topo" className="flex h-[86px] items-center gap-12" style={{ paddingLeft: margem, paddingRight: margem }}>
        {marca(
          "#FFFFFF",
          true,
          (nome) => (
            <span className="block max-w-[260px] truncate text-[30px] font-bold uppercase leading-none tracking-[0.08em]" style={{ fontFamily: TITULO }}>
              {nome}
            </span>
          ),
          40,
        )}
        <nav className="flex min-w-0 flex-1 flex-wrap items-center justify-center overflow-hidden text-[14px] font-medium uppercase tracking-[0.2em]" style={{ height: 22, columnGap: 40 }}>
          {dados.menu.slice(0, 7).map((item, i) => (
            <span key={i} data-alvo={`menu-${i}`} className="whitespace-nowrap">
              {txt(`menu.${i}`, i === 0 ? "Início" : "Categoria", item)}
            </span>
          ))}
        </nav>
        <div className="flex items-center gap-7">
          <Search data-ir="busca" className="h-[22px] w-[22px]" strokeWidth={1.6} />
          <User data-ir="conta" className="h-[22px] w-[22px]" strokeWidth={1.6} />
          <span data-ir="sacola" className="relative">
            <ShoppingBag className="h-[22px] w-[22px]" strokeWidth={1.6} />
            {(contagem?.sacola ?? 0) > 0 && (
              <span className="absolute -right-2 -top-2 grid h-[17px] min-w-[17px] place-items-center rounded-full px-1 text-[10px] font-semibold" style={{ background: cor, color: sobreCor }}>
                {contagem?.sacola}
              </span>
            )}
          </span>
        </div>
      </header>
    </div>
  );

  /* ----- Capa: foto escura cheia, título enorme condensado ----- */
  const capaDaLoja = () => {
    const { texto, digitando } = tituloDaCapa();
    const pronto = comecou("capa.titulo");
    const [l1, l2] = textos.capaLinhas;
    const linhas = pronto ? [texto.slice(0, l1.length), texto.slice(l1.length + 1)] : ["Título da", "coleção"];
    const tamanho = Math.round(Math.min(L * 0.1, (L * 0.46) / (Math.max(l1.length, l2.length, 4) * 0.44)));
    const cursor = <span className="ml-1 inline-block h-[0.8em] w-[4px] animate-pulse bg-white align-[-0.06em]" />;
    return (
      <section data-secao="capa" className="relative overflow-hidden" style={{ height: Math.round(Math.min(Math.max(L * 0.46, 620), 920)), opacity: apareceu("capa"), background: PRETO, fontFamily: LETRA }}>
        <div data-alvo="capa-foto" className="absolute inset-0">
          <Foto src={dados.capa} mostrar={capa} claro className="inset-0 h-full w-full object-cover" style={{ filter: "saturate(0.75) contrast(1.05)" }} />
          <div
            className="absolute inset-0"
            style={{ background: `linear-gradient(${pessoaAEsquerda ? 270 : 90}deg, rgba(0,0,0,0.7), rgba(0,0,0,0.05) 65%), linear-gradient(0deg, rgba(0,0,0,0.55), rgba(0,0,0,0) 45%)`, opacity: capa }}
          />
        </div>
        <div className={`absolute bottom-[10%] flex w-[52%] flex-col text-white ${pessoaAEsquerda ? "right-[4%] items-end text-right" : "left-[4%] items-start text-left"}`}>
          <span data-alvo="capa-etiqueta" className="text-[15px] font-medium uppercase tracking-[0.32em] text-white/80">
            {txt("capa.etiqueta", "Coleção", textos.capaEtiqueta)}
          </span>
          <h1 data-alvo="capa-titulo" className="mt-4 font-extrabold uppercase" style={{ fontFamily: TITULO, fontSize: tamanho, lineHeight: 0.88, letterSpacing: "-0.01em" }}>
            <span className="block whitespace-nowrap">
              {linhas[0]}
              {digitando && !linhas[1] && cursor}
            </span>
            <span className="block whitespace-nowrap text-white/55">
              {linhas[1] || " "}
              {digitando && linhas[1] && cursor}
            </span>
          </h1>
          <p data-alvo="capa-texto" className="mt-6 max-w-[80%] text-[19px] font-light leading-[1.5] text-white/80">
            {txt("capa.texto", "Uma frase curta sobre a loja.", textos.capaTexto)}
          </p>
          <span data-alvo="capa-botao" data-ir="catalogo" className="mt-9 inline-flex h-[58px] items-center gap-4 bg-white px-10 text-[15px] font-semibold uppercase tracking-[0.2em] text-[#111]">
            {txt("capa.botao", "Botão", textos.botao)}
            <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
          </span>
        </div>
      </section>
    );
  };

  /* ----- Categorias: quatro fotos altas com o nome no canto ----- */
  const categoriasDaLoja = () => {
    const nomes = textos.categorias.slice(0, 4);
    if (nomes.length === 0) return <div key="categorias" data-secao="categorias" />;
    return (
      <section key="categorias" data-secao="categorias" className="pt-[80px]" style={{ opacity: apareceu("categorias"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        {cabecalho("Categorias")}
        <div className="mt-8 grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.max(3, nomes.length)}, minmax(0, 1fr))` }}>
          {nomes.map((nome, i) => {
            const pronto = p(`categoria.${i}`);
            const foto = fotoDaCategoria(fotosDaLoja, nome);
            return (
              <div key={i} data-alvo={`categoria-${i}`} data-ir={`catalogo:${nome}`} className="group relative aspect-[3/4.4] overflow-hidden rounded-[6px] bg-[#1C1C1C]">
                <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.04]">
                  <Foto src={foto.src} mostrar={pronto} claro className={foto.gerada ? "inset-0 h-full w-full object-cover" : "left-[10%] top-[8%] h-[78%] w-[80%] object-contain"} />
                </span>
                <div className="absolute inset-0" style={{ background: "linear-gradient(0deg, rgba(0,0,0,0.7), rgba(0,0,0,0) 45%)" }} />
                <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between text-white">
                  <span className="text-[26px] font-bold uppercase leading-none tracking-[0.04em]" style={{ fontFamily: TITULO }}>
                    {pronto > 0.3 ? nome : "Categoria"}
                  </span>
                  <ArrowRight className="h-5 w-5" strokeWidth={1.6} />
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  /* ----- Peças: cartão cinza com o nome espaçado em caixa alta ----- */
  const cartao = ({ item, i }: Peca, comAlvo: boolean) => {
    const foto = p(`produto.${i}`);
    const valor = item.preco != null && p(`preco.${i}`) > 0 ? preco.format(item.preco) : "";
    return (
      <div key={i} data-ir={`produto:${i}`} className="group flex min-w-0 flex-col" style={{ fontFamily: LETRA }}>
        <div data-alvo={comAlvo ? `produto-${i}` : undefined} className="relative aspect-[3/4] overflow-hidden rounded-[6px] bg-[#F2F2F2]">
          {item.imagem ? (
            <span className="absolute inset-0 transition-transform duration-700 group-hover:scale-[1.03]">
              <Foto src={item.imagem} mostrar={foto} className="inset-0 h-full w-full object-cover" />
            </span>
          ) : (
            foto > 0.5 && (
              <span className="absolute inset-0 grid place-items-center text-black/20">
                <ShoppingBag className="h-10 w-10" strokeWidth={1.2} />
              </span>
            )
          )}
        </div>
        <p className="mt-4 line-clamp-1 text-[14px] font-medium uppercase tracking-[0.12em] text-[#111]">{foto > 0 ? item.titulo : "Nome do produto"}</p>
        <p data-alvo={comAlvo ? `preco-${i}` : undefined} className="mt-2 text-[16px] font-semibold text-[#111]">
          {valor || " "}
        </p>
      </div>
    );
  };

  const semPecas = <div className="mt-8 flex h-[120px] items-center justify-center rounded-[6px] bg-[#F2F2F2] text-[16px] text-[#7A7A7A]">As peças da loja aparecem aqui. Adicione no editor.</div>;

  const novidadesDaLoja = () => (
    <section key="novidades" data-secao="novidades" className="pt-[88px]" style={{ opacity: apareceu("novidades"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      {cabecalho(txt("secao.titulo", "Título da vitrine", textos.novidades), "secao-titulo")}
      {itens.length === 0 ? semPecas : <div className="mt-8 grid grid-cols-4 gap-4">{itens.slice(0, 4).map((item, i) => cartao({ item, i }, true))}</div>}
    </section>
  );
  const essenciaisDaLoja = () => {
    // Com mais de 4 peças, as próximas; com até 4, as mesmas de novo.
    const lista: Peca[] = itens.length > 4 ? itens.slice(4, 8).map((item, k) => ({ item, i: 4 + k })) : itens.map((item, i) => ({ item, i }));
    return (
      <section key="essenciais" data-secao="essenciais" className="pt-[88px]" style={{ opacity: apareceu("essenciais"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        {cabecalho(txt("secao2.titulo", "Título da vitrine", textos.essenciais), "secao2-titulo")}
        {lista.length === 0 ? semPecas : <div className="mt-8 grid grid-cols-4 gap-4">{lista.map((peca) => cartao(peca, peca.i >= 4))}</div>}
      </section>
    );
  };

  /* ----- Chamada: banner escuro largo com o texto embaixo à esquerda ----- */
  const chamadaDaLoja = () => {
    const doAtalho = fotoDoAtalho(fotosDaLoja, 1);
    const foto = doAtalho.src && !doAtalho.produto ? doAtalho.src : dados.capa;
    const mostrar = comecou("chamada.titulo") || terminou ? 1 : 0;
    return (
      <section key="chamada" data-secao="chamada" className="pt-[88px]" style={{ opacity: apareceu("chamada"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
        <div className="relative overflow-hidden rounded-[6px]" style={{ height: Math.round(Math.min(Math.max(L * 0.34, 460), 680)), background: PRETO }}>
          <Foto src={foto} mostrar={mostrar} claro className="inset-0 h-full w-full object-cover" style={{ filter: "saturate(0.7)" }} />
          <div className="absolute inset-0" style={{ background: "linear-gradient(90deg, rgba(0,0,0,0.55), rgba(0,0,0,0) 70%), linear-gradient(0deg, rgba(0,0,0,0.7), rgba(0,0,0,0.05) 65%)" }} />
          <div className="absolute bottom-[10%] left-[5%] max-w-[54%] text-white">
            <p className="text-[14px] font-medium uppercase tracking-[0.3em] text-white/70">{nomeDaLoja}</p>
            <p data-alvo="chamada-titulo" className="mt-4 text-[76px] font-extrabold uppercase leading-[0.9]" style={{ fontFamily: TITULO }}>
              {txt("chamada.titulo", "Título da chamada", textos.chamadaTitulo)}
            </p>
            <p data-alvo="chamada-texto" className="mt-5 max-w-[560px] text-[18px] font-light leading-[1.5] text-white/80">
              {txt("chamada.texto", "Uma frase curta sobre a loja.", textos.chamadaTexto)}
            </p>
            <span
              data-alvo="chamada-botao"
              data-ir={textos.categorias[0] ? `catalogo:${textos.categorias[0]}` : "catalogo"}
              className="mt-8 inline-flex h-[54px] items-center gap-4 border border-white px-9 text-[14px] font-semibold uppercase tracking-[0.22em]"
            >
              {txt("chamada.botao", "Botão", textos.chamadaBotao)}
              <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
            </span>
          </div>
        </div>
      </section>
    );
  };

  /* ----- Atalhos "lista": uma foto e três linhas com o nome e a legenda ----- */
  const atalhosDaLoja = () => {
    const pronto0 = p("destaque.0");
    const foto0 = fotoDoAtalho(fotosDaLoja, 0);
    return (
      <section key="atalhos" data-secao="atalhos" className="mt-[96px] grid grid-cols-[1.1fr_1fr] text-white" style={{ opacity: apareceu("atalhos"), background: PRETO, fontFamily: LETRA }}>
        <div className="relative min-h-[620px] overflow-hidden">
          <Foto
            src={foto0.src}
            mostrar={pronto0}
            claro
            className="inset-0 h-full w-full object-cover"
            style={{ filter: "saturate(0.7)", objectPosition: pessoaAEsquerda ? "15% 50%" : "85% 50%" }}
          />
        </div>
        <div className="flex flex-col justify-center px-[8%] py-[72px]">
          <p className="text-[14px] font-medium uppercase tracking-[0.3em] text-white/60">{nomeDaLoja}</p>
          <p className="mt-4 text-[52px] font-extrabold uppercase leading-[0.95]" style={{ fontFamily: TITULO }}>
            {textos.essenciaisSub}
          </p>
          <div className="mt-12 border-t border-white/20">
            {[0, 1, 2].map((i) => {
              const atalho = textos.atalhos[i];
              const pronto = p(`destaque.${i}`);
              return (
                <div key={i} data-alvo={`destaque-${i}`} data-ir={destinoDoAtalho(i)} className="group flex items-center justify-between border-b border-white/20 py-7" style={{ opacity: pronto > 0.3 ? 1 : 0.4 }}>
                  <div className="flex items-baseline gap-6">
                    <span className="text-[14px] text-white/45">0{i + 1}</span>
                    <span className="text-[34px] font-bold uppercase leading-none tracking-[0.02em]" style={{ fontFamily: TITULO }}>
                      {atalho.titulo}
                    </span>
                  </div>
                  <span className="flex items-center gap-3 text-[13px] font-medium uppercase tracking-[0.2em] text-white/70 transition group-hover:text-white">
                    {atalho.legenda} <ArrowRight className="h-4 w-4" strokeWidth={1.6} />
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    );
  };

  /* ----- Frase: "Sobre a marca" e o texto grande ----- */
  const fraseDaLoja = () => (
    <section key="frase" data-secao="frase" className="py-[110px]" style={{ opacity: apareceu("frase"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <div className="grid grid-cols-[1fr_2.2fr] gap-16">
        <p className="text-[16px] font-medium uppercase tracking-[0.28em] text-[#111]">Sobre a {nomeDaLoja}</p>
        <div>
          <p data-alvo="frase" className="text-[42px] font-medium uppercase leading-[1.1] text-[#111]" style={{ fontFamily: TITULO, textWrap: "balance" }}>
            {txt("frase", "Uma frase que diz quem é a sua marca e chama para a loja.", textos.frase)}
          </p>
          <span data-alvo="frase-botao" data-ir="sobre" className="mt-10 inline-flex h-[54px] items-center gap-4 bg-[#111] px-9 text-[14px] font-semibold uppercase tracking-[0.22em] text-white">
            {txt("frase.botao", "Botão", dados.botao)}
            <ArrowRight className="h-4 w-4" strokeWidth={1.8} />
          </span>
        </div>
      </div>
    </section>
  );

  /* ----- Avaliações: só um lugar honesto até existirem avaliações de verdade ----- */
  const avaliacoesDaLoja = () => (
    <section key="avaliacoes" data-secao="avaliacoes" className="bg-[#F2F2F2] py-[64px]" style={{ opacity: apareceu("avaliacoes"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <div className="flex items-end justify-between border-b border-black/15 pb-5 text-[#111]">
        <h2 className="text-[24px] font-medium uppercase leading-none tracking-[0.22em]">Quem veste</h2>
      </div>
      <p data-alvo="avaliacoes" className="mt-8 text-[17px] text-[#6A6A6A]">
        As avaliações dos clientes aparecem aqui quando chegarem.
      </p>
    </section>
  );

  /* ----- Newsletter cinza ----- */
  const newsletterDaLoja = () => (
    <section key="newsletter" data-secao="newsletter" className="border-t border-black/10 bg-[#F2F2F2] py-[72px]" style={{ opacity: apareceu("newsletter"), paddingLeft: margem, paddingRight: margem, fontFamily: LETRA }}>
      <div className="flex items-center justify-between gap-12">
        <div>
          <p className="text-[40px] font-extrabold uppercase leading-none text-[#111]" style={{ fontFamily: TITULO }}>
            Entre para a {nomeDaLoja}
          </p>
          <p data-alvo="newsletter" className="mt-3 text-[17px] text-[#6A6A6A]">
            {txt("newsletter", "Receba as novidades", textos.newsletter)}
          </p>
        </div>
        <div className="flex gap-3">
          <span className="flex h-[56px] w-[220px] items-center border border-black/20 bg-white px-5 text-[15px] text-[#8A8A8A]">Nome</span>
          <span className="flex h-[56px] w-[300px] items-center border border-black/20 bg-white px-5 text-[15px] text-[#8A8A8A]">E-mail</span>
          <span className="flex h-[56px] items-center bg-[#111] px-9 text-[14px] font-semibold uppercase tracking-[0.2em] text-white">Enviar</span>
        </div>
      </div>
    </section>
  );

  const secoes: Record<SecaoDaModa, () => ReactNode> = {
    categorias: categoriasDaLoja,
    novidades: novidadesDaLoja,
    chamada: chamadaDaLoja,
    essenciais: essenciaisDaLoja,
    atalhos: atalhosDaLoja,
    frase: fraseDaLoja,
    avaliacoes: avaliacoesDaLoja,
    newsletter: newsletterDaLoja,
  };

  return (
    <div className="bg-white" style={{ width: L, fontFamily: LETRA, color: "#111" }}>
      {topo}
      {conteudo ?? (
        <>
          {capaDaLoja()}
          {textos.variacoes.pagina.ordem.map((secao) => secoes[secao]())}
        </>
      )}
      <footer data-secao="rodape" className="text-white" style={{ opacity: apareceu("rodape"), background: PRETO, fontFamily: LETRA }}>
        <div className="grid grid-cols-[1.4fr_1fr_1fr_1fr] gap-12 py-[72px]" style={{ paddingLeft: margem, paddingRight: margem }}>
          <div>
            <p className="text-[34px] font-extrabold uppercase leading-none tracking-[0.06em]" style={{ fontFamily: TITULO }}>
              {nomeDaLoja}
            </p>
            <p className="mt-5 max-w-[320px] text-[15px] leading-[1.6] text-white/60">{dados.etiqueta}</p>
          </div>
          {LINKS_DO_RODAPE.map(([titulo, links]) => (
            <div key={titulo}>
              <p className="text-[13px] font-semibold uppercase tracking-[0.22em]">{titulo}</p>
              <ul className="mt-6 space-y-3.5 text-[14px] uppercase tracking-[0.1em] text-white/60">
                {links.map(([nome, destino]) => (
                  <li key={nome} data-ir={destino}>
                    {nome}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="border-t border-white/10 py-6 text-[12px] uppercase tracking-[0.2em] text-white/50" style={{ paddingLeft: margem, paddingRight: margem }}>
          <span data-alvo="rodape">{txt("rodape", "© Sua marca. Todos os direitos reservados.", textos.rodape)}</span>
        </div>
      </footer>
    </div>
  );
};

export default VitrineGrafite;
