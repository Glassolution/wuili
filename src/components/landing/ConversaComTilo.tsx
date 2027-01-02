import { type CSSProperties, useEffect, useId, useRef, useState } from "react";
import { ArrowUp, BriefcaseBusiness, ChartColumn, Check, Flag, Info, Lightbulb, LoaderCircle, Search, ShoppingCart, Sparkles, Tag, TrendingUp } from "lucide-react";
import { Painel, seguirMouse } from "@/components/landing/PesquisaDeProdutos";
import { AvatarDoTilo } from "@/components/tilo/RostoDoTilo";

/*
  "Venda com IA e dados reais." 30/12/2026 (pedido do dono; celular em 31/12, classes `max-sm:`): o cartão da
  IA da tradelle.io/pt, com medidas, cores e ritmo da conversa lidos na página deles. Entrou no
  lugar das "Perguntas frequentes".

  O que muda em relação a eles, de propósito:
  - a IA é o Tilo e só responde o que já faz hoje (`supabase/functions/atlas-chat/agente`):
    procura no catálogo, consulta a ajuda e prepara o anúncio. Quem publica é a pessoa;
  - eles vendem um MCP para outras IAs; o da Velo é só para administradores, então o segundo item
    fala do anúncio com IA e a fileira de logos virou uma fileira de produtos do catálogo;
  - as respostas usam produtos e preços do catálogo em 30/12/2026 (os mesmos de
    `PesquisaDeProdutos`) e as informações da antiga lista de perguntas. Nada de venda inventada.
*/

const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";
const MARINHO = "text-[rgb(0,31,68)]";

type Cena = { pergunta: string; fonte: string; linhas: ReadonlyArray<{ forte: string; texto: string }> };

const CENAS: readonly Cena[] = [
  {
    pergunta: "Me mostra produtos de cozinha para vender.",
    fonte: "Catálogo",
    linhas: [
      { forte: "Bomboniere de vidro:", texto: "custo R$ 17,50 · preço sugerido R$ 35,00" },
      { forte: "Mini cesto:", texto: "custo R$ 20,00 · preço sugerido R$ 40,00" },
      { forte: "Moedor de café:", texto: "custo R$ 38,00 · preço sugerido R$ 76,00" },
    ],
  },
  {
    pergunta: "Preciso ter estoque?",
    fonte: "Central de Ajuda",
    linhas: [
      { forte: "Estoque:", texto: "não precisa, os produtos ficam com fornecedores brasileiros" },
      { forte: "Pagamento:", texto: "você só paga o fornecedor quando vende" },
      { forte: "Envio:", texto: "você confirma o pedido e o fornecedor embala e envia" },
    ],
  },
  {
    pergunta: "Quero anunciar o cubo mágico no Mercado Livre.",
    fonte: "Anúncio com IA",
    linhas: [
      { forte: "Título:", texto: "Cubo Mágico 3x3x3" },
      { forte: "Preço:", texto: "R$ 36,00, com custo de R$ 18,00" },
      { forte: "Falta você:", texto: "confira o anúncio e aperte Publicar" },
    ],
  },
  {
    pergunta: "Quanto custa usar a Velo?",
    fonte: "Planos",
    linhas: [
      { forte: "Conta:", texto: "criar e conhecer o painel não tem custo" },
      { forte: "Para publicar:", texto: "plano mensal, sem fidelidade, com o valor à vista antes de pagar" },
      { forte: "Garantia:", texto: "7 dias, se você não gostar" },
    ],
  },
];

const PRODUTOS = ["ventilador", "bomboniere", "caixa", "cubo", "moedor", "carregador", "lousa"];

/* Etapas de cada cena: 0 digitando · 1 buscando · 2 a 4 uma linha da resposta por vez · 5 pronta. */
const PRONTA = 5;
const ESPERA = { antesDeDigitar: 470, letra: 28, enviar: 270, buscar: 1020, linha: 370, ler: 3900 };

/** O ritmo da conversa. Parada, mostra a cena inteira: é assim fora da tela e com "reduzir movimento". */
function useConversa(anda: boolean, segura: boolean) {
  const [estado, setEstado] = useState({ cena: 0, letras: CENAS[0].pergunta.length, etapa: PRONTA });
  const { cena, letras, etapa } = estado;

  useEffect(() => {
    if (!anda || (segura && etapa === PRONTA)) return;
    const total = CENAS[cena].pergunta.length;
    const proxima = { cena: (cena + 1) % CENAS.length, letras: 0, etapa: 0 };
    const [ms, depois] =
      etapa === PRONTA ? [ESPERA.ler, proxima]
      : etapa > 0 ? [etapa === 1 ? ESPERA.buscar : ESPERA.linha, { cena, letras, etapa: etapa + 1 }]
      : letras < total ? [letras ? ESPERA.letra : ESPERA.antesDeDigitar, { cena, letras: letras + 1, etapa }]
      : [ESPERA.enviar, { cena, letras, etapa: 1 }];
    const relogio = window.setTimeout(() => setEstado(depois), ms);
    return () => window.clearTimeout(relogio);
  }, [anda, segura, cena, letras, etapa]);

  const irPara = (nova: number) =>
    setEstado(anda ? { cena: nova, letras: 0, etapa: 0 } : { cena: nova, letras: CENAS[nova].pergunta.length, etapa: PRONTA });
  return { cena, letras, etapa, irPara };
}

/** Fundo da conversa: ícones de loja bem clarinhos, repetidos. */
function FundoDeIcones() {
  const id = useId();
  const icones = [
    [ShoppingCart, 24, 28, 27], [TrendingUp, 106, 14, 27], [Lightbulb, 192, 28, 23], [ChartColumn, 92, 98, 25], [Tag, 222, 100, 22],
    [Search, 6, 122, 21], [Flag, 164, 140, 23], [BriefcaseBusiness, 204, 214, 24], [Sparkles, 66, 200, 21],
  ] as const;
  return (
    <svg aria-hidden="true" className="absolute inset-0 size-full text-[rgb(226,240,254)]">
      <defs>
        <pattern id={id} width="262" height="262" patternUnits="userSpaceOnUse">
          {icones.map(([Icone, x, y, lado]) => <Icone key={`${x}-${y}`} x={x} y={y} width={lado} height={lado} strokeWidth={2.4} />)}
          {[[16, 86], [148, 66], [128, 184], [30, 246]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="3" fill="currentColor" />)}
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

const CESTA = "/landing/logo-96.webp";
const ENTRA = "velo-linha-do-catalogo";

function JanelaDoTilo({ naTela }: { naTela: boolean }) {
  const [calmo] = useState(() => typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches));
  const [segura, setSegura] = useState(false);
  const { cena, letras, etapa, irPara } = useConversa(naTela && !calmo, segura);
  const { pergunta, fonte, linhas } = CENAS[cena];
  const buscando = etapa > 0 && etapa < PRONTA;

  return (
    <div className="relative" onMouseEnter={() => setSegura(true)} onMouseLeave={() => setSegura(false)}>
      {/* A conversa é uma demonstração: quem usa leitor de tela recebe o texto parado, logo abaixo. */}
      <div aria-hidden="true" className="overflow-hidden rounded-[18px] border border-[rgba(196,214,238,.95)] bg-white shadow-[inset_0_0_0_1px_rgba(255,255,255,.75),0_28px_58px_-22px_rgba(0,31,68,.18),0_6px_18px_-6px_rgba(0,75,185,.1)]">
        <div className="flex h-[61px] items-center gap-[11px] px-[18px]">
          <AvatarDoTilo tamanho={34} expressao={buscando ? "pensando" : "contente"} />
          <span>
            <span className={`${POPPINS} block text-[15.2px] font-semibold leading-[1.2] ${MARINHO}`}>Tilo</span>
            <span className="mt-[1.5px] flex items-center gap-[5.5px] text-[12.2px] leading-[1.2] text-[rgb(77,98,124)]">
              <i className={`block size-[6.5px] rounded-full ${buscando ? "bg-[rgb(0,113,245)]" : "bg-[rgb(16,163,82)]"}`} />
              {buscando ? "Buscando..." : "Online"}
            </span>
          </span>
        </div>

        <div className="relative h-[287px] overflow-hidden border-y border-[rgb(237,242,248)] px-6 pt-[21.5px] max-sm:h-[350px] max-sm:px-4">
          <FundoDeIcones />
          <div key={cena} className="relative">
            {(letras > 0 || etapa === 0) && (
              <p className={`${ENTRA} relative ml-auto w-fit max-w-[83%] rounded-[14px_10px_0_14px] bg-[rgb(0,104,224)] px-[14.5px] py-[10px] text-[14.6px] leading-[1.45] text-white`}>
                {pergunta.slice(0, letras)}
                {etapa === 0 && <i className="ml-px inline-block h-[15px] w-[1.5px] translate-y-[2px] bg-white/90" />}
                <svg viewBox="0 0 8 17" className="absolute -right-[7px] bottom-0 h-[17px] w-2 text-[rgb(0,104,224)]"><path d="M0 0c.4 7.6 3 13 8 17H0Z" fill="currentColor" /></svg>
              </p>
            )}
            {etapa > 0 && (
              <p className={`${ENTRA} mt-[13px] flex h-[30px] w-fit items-center gap-[7px] rounded-full border border-[rgb(219,229,243)] bg-white/95 px-3 text-[12.8px] font-semibold text-[rgb(54,80,112)] shadow-[0_2px_8px_-4px_rgba(0,31,68,.1)]`}>
                <img src={CESTA} alt="" className="h-[15px] w-auto" />
                Velo · {fonte}
                {etapa === 1 ? <LoaderCircle className="size-[13px] animate-spin text-[rgb(0,113,245)]" strokeWidth={2.4} /> : <Check className="size-[13px] text-[rgb(16,163,82)]" strokeWidth={2.8} />}
              </p>
            )}
            {etapa > 1 && (
              <div className={`${ENTRA} relative mt-[13px] w-[95%] rounded-[10px_14px_14px_0] bg-[rgb(238,242,247)] px-[15.5px] py-3`}>
                <ul className="grid gap-[7px]">
                  {linhas.slice(0, etapa - 1).map(({ forte, texto }) => (
                    <li key={forte} className={`${ENTRA} text-[14.4px] leading-[1.48] text-[rgb(34,53,79)]`}>
                      <strong className={`font-semibold ${MARINHO}`}>{forte}</strong> {texto}
                    </li>
                  ))}
                </ul>
                <svg viewBox="0 0 8 17" className="absolute -left-[7px] bottom-0 h-[17px] w-2 text-[rgb(238,242,247)]"><path d="M8 0c-.4 7.6-3 13-8 17h8Z" fill="currentColor" /></svg>
              </div>
            )}
          </div>
        </div>

        <div className="px-3.5 py-[13px]">
          <div className="flex h-[49px] items-center justify-between rounded-[12px] border border-[rgb(220,229,242)] pl-[15px] pr-[9px] shadow-[0_1px_2px_rgba(0,31,68,.04)]">
            <span className="text-[14px] text-[rgb(86,107,133)]">Pergunte qualquer coisa ao Tilo...</span>
            <span className="grid size-[30px] place-items-center rounded-full bg-[rgb(0,113,245)] text-white"><ArrowUp className="size-3.5" strokeWidth={2.6} /></span>
          </div>
        </div>
      </div>

      <dl className="sr-only">
        {CENAS.map((c) => (
          <div key={c.pergunta}>
            <dt>{c.pergunta}</dt>
            <dd>{c.linhas.map((l) => `${l.forte} ${l.texto}.`).join(" ")}</dd>
          </div>
        ))}
      </dl>

      <div className="mx-auto mt-[13px] flex h-[30px] w-fit items-center rounded-full border border-[rgba(10,44,104,.09)] bg-white/85 px-[5px] shadow-[0_4px_12px_-4px_rgba(0,31,68,.12)]">
        {CENAS.map((c, i) => (
          <button key={c.pergunta} type="button" onClick={() => irPara(i)} aria-label={`Ver a conversa: ${c.pergunta}`} aria-current={i === cena} className="grid h-7 min-w-[26px] place-items-center rounded-full px-1">
            <span className={`block h-[7px] rounded-full transition-[width,background-color] duration-200 ${i === cena ? "w-[22px] bg-[rgb(0,113,245)]" : "w-[7px] bg-[rgb(142,168,202)]"}`} />
          </button>
        ))}
      </div>
    </div>
  );
}

const QUADRO = "grid size-[41px] shrink-0 place-items-center rounded-[8px] border border-[rgb(220,231,246)] bg-[rgb(247,250,255)] shadow-[0_1px_2px_rgba(0,31,68,.04)]";
const NOME = `block text-[16.5px] font-semibold leading-[1.3] tracking-normal ${MARINHO}`;
const TEXTO = "mt-[3px] text-[15px] leading-[1.52] text-[rgb(51,76,105)]";

export function ConversaComTilo({ revela }: { revela: (ms?: number) => { "data-revela": string; style: CSSProperties } }) {
  const secao = useRef<HTMLElement>(null);
  const [naTela, setNaTela] = useState(false);
  useEffect(() => {
    if (!secao.current || typeof IntersectionObserver === "undefined") return;
    const olho = new IntersectionObserver(([e]) => setNaTela(e.isIntersecting), { threshold: 0.25 });
    olho.observe(secao.current);
    return () => olho.disconnect();
  }, []);

  return (
    // `tilo-ia`: é para cá que o item "Tilo IA" do menu rola. `velo-pesquisa` pausa o brilho fora da tela.
    <section ref={secao} data-na-tela={naTela} id="tilo-ia" aria-labelledby="titulo-tilo-ia" className="velo-pesquisa scroll-mt-[72px] overflow-hidden bg-white py-12 lg:py-[68px]">
      <div className="mx-auto max-w-[1240px] px-6 max-sm:px-4">
        <div {...revela()}>
          <article onPointerMove={seguirMouse} className="group/cartao grid overflow-hidden max-sm:grid-cols-1 rounded-[16px] border border-[rgba(10,44,104,.11)] bg-white shadow-[0_1px_3px_rgba(0,31,68,.04),0_22px_48px_-30px_rgba(0,31,68,.14)] lg:grid-cols-[543.5fr_646.5fr]">
            <div className="p-6 max-sm:p-5 lg:flex lg:flex-col lg:justify-center lg:px-7 xl:px-[38px] xl:py-10">
              <h2 id="titulo-tilo-ia" className={`${POPPINS} text-[36px] font-semibold leading-[1.12] tracking-[-0.025em] max-sm:text-[30px] xl:text-[44px] ${MARINHO}`}>
                Venda com IA <br className="hidden lg:block" />e dados reais.
              </h2>
              <p className="mt-4 text-[16px] leading-[1.55] text-[rgb(51,76,105)] xl:text-[18px]">Escolha produtos, monte anúncios e tire dúvidas conversando, sem sair do painel.</p>

              <ul className="mt-6 grid gap-[17px]">
                <li className="flex gap-[13.5px]">
                  <span className={QUADRO}><AvatarDoTilo tamanho={27} /></span>
                  <div>
                    <h3 className={NOME}>Tilo</h3>
                    <p className={TEXTO}>
                      Uma{" "}
                      <span className="group/dica relative inline-block">
                        <button type="button" aria-describedby="dica-do-tilo" className={`inline-flex items-center gap-1 rounded-[3px] font-medium transition-colors group-hover/dica:text-[rgb(0,98,214)] ${MARINHO}`}>
                          <span className="border-b border-dotted border-[rgb(142,168,202)]">IA feita para vender</span>
                          <Info aria-hidden="true" className="size-3.5 text-[rgb(89,109,133)]" strokeWidth={1.8} />
                        </button>
                        <span id="dica-do-tilo" role="tooltip" className="pointer-events-none invisible absolute bottom-[calc(100%+9px)] left-0 z-20 w-[315px] max-sm:-left-10 max-sm:w-[256px] rounded-[8px] bg-[rgb(0,31,68)] px-[15px] py-3 text-[12.8px] leading-[1.5] text-white/85 opacity-0 shadow-[0_14px_30px_-12px_rgba(0,31,68,.5)] transition-opacity duration-150 group-focus-within/dica:visible group-focus-within/dica:opacity-100 group-hover/dica:visible group-hover/dica:opacity-100">
                          <strong className="mb-1 block text-[13.2px] font-semibold text-white">Ele conhece a sua conta</strong>
                          O Tilo consulta o catálogo, os seus anúncios e os seus pedidos, e lembra do que você vende. Nada muda no seu anúncio sem você confirmar.
                          <i aria-hidden="true" className="absolute -bottom-1 left-[72px] max-sm:left-28 block size-2.5 rotate-45 bg-[rgb(0,31,68)]" />
                        </span>
                      </span>{" "}
                      no Mercado Livre, dentro do seu painel, com acesso ao catálogo e aos seus pedidos.
                    </p>
                  </div>
                </li>
                <li className="flex gap-[13.5px]">
                  <span className={QUADRO}><Sparkles aria-hidden="true" className="size-[19px] text-[rgb(0,113,245)]" strokeWidth={1.8} /></span>
                  <div>
                    <h3 className={NOME}>Anúncio com IA</h3>
                    <p className={TEXTO}>Título, descrição e preço saem prontos para você conferir e publicar no Mercado Livre.</p>
                  </div>
                </li>
              </ul>

              <div className="mt-6 flex items-center gap-[11px] border-t border-[rgb(232,238,247)] pt-[18px] text-[13.8px] font-medium text-[rgb(77,98,124)]">
                <span className="whitespace-nowrap">No catálogo</span>
                <ul aria-hidden="true" className="flex">
                  {PRODUTOS.map((p) => (
                    <li key={p} className="-ml-[5.5px] max-sm:[&:nth-child(n+6)]:hidden size-[33.5px] shrink-0 overflow-hidden rounded-full border-2 border-white bg-white shadow-[0_2px_6px_-1px_rgba(0,31,68,.1),0_0_0_1px_rgba(10,44,104,.12)] first:ml-0">
                      <img src={`/landing/pesquisa-${p}-1.webp`} alt="" loading="lazy" decoding="async" className="size-full scale-[1.15] object-contain" />
                    </li>
                  ))}
                </ul>
                <span className="whitespace-nowrap">e mais</span>
              </div>
            </div>
            <Painel aoLado atraso={-1.4} className="px-4 pb-4 pt-6 max-sm:px-3 max-sm:pt-4 lg:px-5 lg:pb-7 lg:pt-8 xl:px-7"><JanelaDoTilo naTela={naTela} /></Painel>
          </article>
        </div>
      </div>
    </section>
  );
}
