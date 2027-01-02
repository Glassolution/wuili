import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";
import { ArrowRight, TrendingUp } from "lucide-react";
import { ImagemResponsiva } from "@/components/landing/ImagemResponsiva";

/*
  Topo da landing, 30/12/2026 (pedido do dono: "exatamente igual"
  à abertura da tradelle.io/pt). Medidas, cores, fontes e tempos foram lidos na página
  deles a 1440, 1024 e 820px (o celular, em 31/12/2026, a 375px: classes `max-sm:`). Logo, textos, números e telas são da Velo.

  Ficou de fora de propósito (CLAUDE.md §11): faixa de oferta com contagem, "grátis" no
  botão e avisos de "fulano fez a primeira venda".

  Rostos do selo (pedido do dono): o 1º é a Rafaela, cliente real; os outros três são
  recortes das fotos de campanha da Velo, só ilustração. Por isso sem nome nem alt.

  As telas são do painel de verdade, com produtos públicos do catálogo. Fonte em
  public/tela-*.png; servidas em public/landing/tela-*.webp (script de imagens).
  As animações ficam no index.css (`velo-faixa-de-luz`, `velo-rola-catalogo`).
*/

const POPPINS = "[font-family:'Poppins',ui-sans-serif,system-ui,sans-serif]";

/* ───────── Fundo: faixas de luz descendo em V + listras verticais ───────── */

const FAIXA_DE_LUZ =
  "linear-gradient(rgba(0,124,252,0) 0%, rgba(0,130,255,.043) 32.5%, rgba(0,115,248,.106) 60%, rgba(28,152,255,.05) 80%, rgba(0,113,245,0) 100%)";
const LISTRAS =
  "repeating-linear-gradient(90deg, rgba(255,255,255,.72) 0 1px, rgba(255,255,255,.14) 2px, rgba(255,255,255,0) 12px, rgba(255,255,255,0) 24px, rgba(255,255,255,.12) 34px, rgba(0,75,185,.047) 35px, rgba(0,75,185,.047) 36px)";

function FundoDoTopo() {
  const metade = (lado: "esquerda" | "direita") => (
    <div className={`absolute inset-y-0 w-1/2 overflow-hidden ${lado === "esquerda" ? "left-0" : "right-0"}`}>
      <div className={`absolute inset-0 ${lado === "esquerda" ? "skew-y-[5deg]" : "-skew-y-[5deg]"}`}>
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <span
            key={n}
            className="velo-faixa-de-luz absolute inset-x-0 -top-[448px] h-[448px]"
            style={{ backgroundImage: FAIXA_DE_LUZ, animationDelay: `${-0.3 - n * 8}s` }}
          />
        ))}
      </div>
    </div>
  );
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ background: "linear-gradient(rgb(250,252,255) 0%, rgb(244,248,255) 48%, rgb(235,242,255) 74%, rgb(247,250,255) 100%)" }}
    >
      {metade("esquerda")}
      {metade("direita")}
      <div className="absolute inset-0" style={{ backgroundImage: LISTRAS }} />
      <div className="absolute inset-x-0 top-0 h-[313px] bg-[linear-gradient(rgba(255,255,255,.88)_0%,rgba(255,255,255,.45)_50%,transparent_100%)]" />
      <div className="absolute inset-x-0 top-[72px] h-[380px] bg-[radial-gradient(closest-side,rgba(247,250,255,.88)_48%,transparent_100%)]" />
      <div className="absolute inset-x-0 bottom-0 h-[120px] bg-[linear-gradient(transparent,#fff)]" />
    </div>
  );
}

/* ───────── Telas em leque ───────── */

type Tela = { base: string; nome: string; alt: string; longa?: boolean };

/* Precisa de pelo menos 6: cinco aparecem e a que troca de ponta passa escondida no meio. */
const TELAS: Tela[] = [
  { base: "tela-catalogo", nome: "Catálogo", alt: "Catálogo da Velo com fotos e preços de fornecedor", longa: true },
  { base: "tela-produto", nome: "Produto", alt: "Ficha de uma garrafa térmica com o preço do fornecedor e o botão de publicar" },
  { base: "tela-publicar", nome: "Título e preço", alt: "Edição do título e do preço de venda antes de publicar" },
  { base: "tela-conexao", nome: "Mercado Livre", alt: "Conexão da conta do Mercado Livre" },
  { base: "tela-chat", nome: "Tilo", alt: "Conversa com o Tilo, a IA da Velo" },
  { base: "tela-caixa", nome: "Produto com opções", alt: "Ficha de uma caixa de som com preço por cor" },
];

const TEMPO_DA_TELA_MS = 5500;
const TEMPO_DA_LONGA_MS = 15000;

type Lugar = { x: number; y: number; escala: number; opacidade: number; z: number };

/* Deslocamentos em % da própria tela, para o leque encolher junto com ela. */
function lugarDaTela(distancia: number, largo: boolean): Lugar {
  const passo = Math.abs(distancia);
  const lado = Math.sign(distancia);
  if (largo) {
    if (passo === 0) return { x: 0, y: 0, escala: 0.76, opacidade: 1, z: 30 };
    if (passo === 1) return { x: lado * 22.34, y: 4.9, escala: 0.675, opacidade: 1, z: 20 };
    if (passo === 2) return { x: lado * 39.9, y: 9.8, escala: 0.595, opacidade: 1, z: 10 };
    return { x: 0, y: 10.5, escala: 0.54, opacidade: 0, z: 5 };
  }
  if (passo === 0) return { x: 0, y: 0, escala: 1, opacidade: 1, z: 30 };
  if (passo === 1) return { x: lado * 30.4, y: 3.2, escala: 0.88, opacidade: 1, z: 20 };
  if (passo === 2) return { x: lado * 53.6, y: 6.4, escala: 0.76, opacidade: 0, z: 10 };
  return { x: 0, y: 7, escala: 0.72, opacidade: 0, z: 5 };
}

function TelaDoPainel({ tela, ativa, largo, prioritaria }: { tela: Tela; ativa: boolean; largo: boolean; prioritaria: boolean }) {
  const miolo = useRef<HTMLDivElement>(null);

  // Voltou para o centro: a rolagem do catálogo começa de novo.
  useEffect(() => {
    if (!ativa) return;
    miolo.current?.getAnimations?.().forEach((animacao) => {
      animacao.currentTime = 0;
      animacao.play();
    });
  }, [ativa]);

  return (
    <div className="relative aspect-[1200/714] w-full overflow-hidden rounded-[16px] max-sm:rounded-[10.5px] border border-[rgba(10,40,96,.11)] bg-[rgb(243,245,247)] shadow-[0_0_0_1px_rgba(255,255,255,.68),0_8px_22px_-10px_rgba(4,24,62,.16)]">
      <ImagemResponsiva
        base={tela.base}
        larguras={[800, 1440]}
        original={`/${tela.base}.png`}
        sizes={largo ? "690px" : "(max-width: 639px) 75vw, 560px"}
        alt={ativa ? tela.alt : ""}
        prioritaria={prioritaria}
        width={1200}
        height={714}
        className="block h-full w-full"
      />
      {tela.longa ? (
        // Só o miolo rola: o menu da esquerda é o da imagem de baixo, que também segura o
        // lugar enquanto a imagem comprida não chega.
        <div aria-hidden="true" className="absolute left-[22.03%] top-[1.57%] h-[96.85%] w-[77.03%] overflow-hidden rounded-[10px] max-sm:rounded-[5px]">
          <div ref={miolo} className={ativa ? "velo-rola-catalogo" : ""}>
            <ImagemResponsiva
              base="tela-catalogo-longo"
              larguras={[640, 1080]}
              original="/tela-catalogo-longo.png"
              sizes={largo ? "525px" : "(max-width: 639px) 57vw, 425px"}
              alt=""
              width={986}
              height={1335}
              className="block h-auto w-full"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function LequeDeTelas({ largo }: { largo: boolean }) {
  const [atual, setAtual] = useState(0);
  const [rodando, setRodando] = useState(false);
  const palco = useRef<HTMLDivElement>(null);
  const toque = useRef(0); // onde o dedo encostou, para trocar de tela arrastando

  // Só troca sozinho com a aba aberta, o topo na tela e sem "reduzir movimento".
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !palco.current) return;
    let naTela = true;
    const conferir = () => setRodando(naTela && !document.hidden);
    const observador = new IntersectionObserver(([entrada]) => {
      naTela = entrada.isIntersecting;
      conferir();
    });
    observador.observe(palco.current);
    document.addEventListener("visibilitychange", conferir);
    conferir();
    return () => {
      observador.disconnect();
      document.removeEventListener("visibilitychange", conferir);
    };
  }, []);

  useEffect(() => {
    if (!rodando) return;
    const espera = TELAS[atual].longa ? TEMPO_DA_LONGA_MS : TEMPO_DA_TELA_MS;
    const relogio = window.setTimeout(() => setAtual((n) => (n + 1) % TELAS.length), espera);
    return () => window.clearTimeout(relogio);
  }, [atual, rodando]);

  // Brilho azul da borda, que segue o mouse.
  const seguirMouse = (evento: PointerEvent<HTMLElement>) => {
    const alvo = evento.currentTarget;
    const caixa = alvo.getBoundingClientRect();
    const escala = caixa.width / alvo.offsetWidth || 1;
    alvo.style.setProperty("--mx", `${(evento.clientX - caixa.left) / escala}px`);
    alvo.style.setProperty("--my", `${(evento.clientY - caixa.top) / escala}px`);
  };

  return (
    <div role="group" aria-roledescription="carrossel" aria-label="Telas do painel da Velo">
      <div
        ref={palco}
        className="relative touch-pan-y overflow-hidden max-sm:!h-[calc(var(--tela)*0.63+50px)] max-sm:![--tela:80vw]"
        onTouchStart={(e) => { toque.current = e.touches[0].clientX; }}
        onTouchEnd={(e) => {
          const andou = e.changedTouches[0].clientX - toque.current;
          if (Math.abs(andou) > 40) setAtual((n) => (n + (andou < 0 ? 1 : TELAS.length - 1)) % TELAS.length);
        }}
        style={{ "--tela": largo ? "min(940px, 78vw)" : "min(560px, 78vw)", height: largo ? "calc(var(--tela) * 0.4415)" : "calc(var(--tela) * 0.63 + 90px)" } as CSSProperties}
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[1267px] -translate-x-1/2 max-sm:h-full max-sm:w-[640px] bg-[radial-gradient(52%_48%_at_50%_42%,rgba(0,145,255,.22)_0%,rgba(0,212,254,.14)_36%,rgba(16,82,196,.06)_60%,transparent_78%)]"
        />
        {TELAS.map((tela, i) => {
          let distancia = (i - atual + TELAS.length) % TELAS.length;
          if (distancia > TELAS.length / 2) distancia -= TELAS.length;
          const lugar = lugarDaTela(distancia, largo);
          const ativa = distancia === 0;
          const visivel = lugar.opacidade > 0;
          return (
            <div
              key={tela.base}
              onPointerMove={seguirMouse}
              aria-hidden={!visivel || undefined}
              className={`group absolute left-1/2 top-[14px] w-[var(--tela)] origin-top border transition-[transform,opacity] duration-[680ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
                ativa
                  ? "rounded-[28px] border-[rgba(10,44,104,.1)] bg-[rgba(244,250,255,.42)] p-[14.5px] max-sm:rounded-[20px] max-sm:p-[8.5px] shadow-[0_32px_64px_-18px_rgba(3,24,62,.22),0_8px_20px_-10px_rgba(0,82,196,.1)]"
                  : "rounded-[24px] border-[rgba(10,44,104,.08)] bg-[rgba(242,249,255,.36)] p-[11px] max-sm:rounded-[19px] max-sm:p-[7.5px] shadow-[0_20px_42px_-16px_rgba(3,24,62,.14)]"
              } ${visivel ? "" : "pointer-events-none"}`}
              style={{
                transform: `translate(calc(-50% + ${lugar.x}%), ${lugar.y}%) scale(${lugar.escala})`,
                opacity: lugar.opacidade,
                zIndex: lugar.z,
              }}
            >
              {/* Vidro da moldura: reflexo branco e um brilho azul em cada canto de cima. */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[inherit]"
                style={{
                  background:
                    "radial-gradient(34% 30% at 4% 2%, rgba(86,224,255,.28), transparent 100%), radial-gradient(34% 30% at 96% 2%, rgba(68,152,255,.24), transparent 100%), linear-gradient(rgba(255,255,255,.62), rgba(255,255,255,.18) 40%, rgba(255,255,255,.3))",
                }}
              />
              <TelaDoPainel tela={tela} ativa={ativa} largo={largo} prioritaria={i === 0} />
              <span aria-hidden="true" className="velo-borda-viva pointer-events-none absolute inset-0 rounded-[inherit] opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
              {!ativa && visivel ? (
                <button
                  type="button"
                  aria-label={`Ver tela: ${tela.nome}`}
                  onClick={() => setAtual(i)}
                  className={`absolute inset-0 rounded-[inherit] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[rgb(0,113,245)] ${
                    Math.abs(distancia) === 1 ? "bg-[rgba(238,246,255,.11)]" : "bg-[rgba(238,246,255,.24)]"
                  }`}
                />
              ) : null}
            </div>
          );
        })}
        {largo ? (
          <>
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-40 h-[140px] bg-[linear-gradient(transparent,rgba(255,255,255,.78)_68%,#fff)]" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 z-40 h-[80px] bg-[linear-gradient(transparent,rgba(255,255,255,.78)_68%,#fff)]" />
          </>
        ) : null}
      </div>
      {!largo ? (
        <div className="relative z-50 -mt-[62px] flex justify-center pb-3 max-sm:-mt-[30px] max-sm:pb-1">
          {TELAS.map((tela, i) => (
            <button key={tela.base} type="button" aria-label={`Ver tela: ${tela.nome}`} aria-current={i === atual || undefined} onClick={() => setAtual(i)} className="grid h-6 min-w-6 place-items-center px-1">
              <span className={`block h-1.5 rounded-full transition-all duration-300 ${i === atual ? "w-[22px] bg-[rgb(0,113,245)]" : "w-1.5 bg-[rgba(0,31,68,.18)]"}`} />
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/* ───────── Topo inteiro ───────── */

type Props = {
  largo: boolean;
  rotuloDoBotao: string;
  lojistasAtivos: number;
  vendasMes: string;
  aoComecar: () => void;
};

const atraso = (ms: number) => ({ "--atraso": `${ms}ms` }) as CSSProperties;

export function TopoVitrine({ largo, rotuloDoBotao, lojistasAtivos, vendasMes, aoComecar }: Props) {
  return (
    <section id="top" className="relative bg-[rgb(246,249,255)] pt-[72px] max-sm:pt-14">
      <FundoDoTopo />
      <div className="relative mx-auto flex max-w-[1160px] flex-col items-center px-4 pt-[18px] text-center max-sm:pt-4">
        <div
          style={atraso(0)}
          className="velo-entra flex h-8 items-center rounded-[8px] max-sm:h-[26px] max-sm:whitespace-nowrap max-sm:rounded-full max-sm:px-[9px] max-sm:text-[11.8px] bg-[rgba(255,255,255,.86)] px-3.5 text-[13.5px] font-medium text-[rgb(51,76,105)] shadow-[inset_0_0_0_1px_rgba(0,31,68,.08),0_1px_3px_rgba(0,31,68,.05)]"
        >
          <span aria-hidden="true" className="mr-2 flex max-sm:mr-1.5 max-[349px]:hidden">
            {[1, 2, 3, 4].map((n) => (
              <img
                key={n}
                src={`/landing/rosto-${n}.webp`}
                alt=""
                width={22}
                height={22}
                className={`size-[22px] max-sm:size-[18px] max-sm:last:hidden rounded-full border-[1.5px] border-white bg-white object-cover shadow-[0_1px_3px_rgba(0,31,68,.14)] ${n > 1 ? "-ml-[7px] max-sm:-ml-[5px]" : ""}`}
              />
            ))}
          </span>
          <span><strong className="font-semibold text-[rgb(0,31,68)]">{lojistasAtivos.toLocaleString("pt-BR")}+</strong> lojistas</span>
          <span aria-hidden="true" className="mx-3 h-3.5 w-px max-sm:mx-2 bg-[rgba(0,31,68,.15)]" />
          <TrendingUp aria-hidden="true" className="mr-1.5 size-[15px] text-[rgb(0,31,68)] max-sm:hidden" strokeWidth={2} />
          <span className="max-sm:hidden"><strong className="font-semibold text-[rgb(0,31,68)]">{vendasMes}</strong> vendidos por mês</span>
          <span className="sm:hidden"><strong className="font-semibold text-[rgb(0,31,68)]">{vendasMes}</strong> vendidos/mês</span>
        </div>

        <h1
          style={atraso(80)}
          className={`velo-entra ${POPPINS} mt-[18px] text-balance text-[clamp(44px,6.34vw,52px)] leading-[1.16] tracking-[-0.03em] max-sm:mt-3.5 max-sm:text-[clamp(26px,7.885vw,36px)] lg:text-[clamp(51px,4.98vw,60px)]`}
        >
          <span className="block font-semibold text-[rgb(0,31,68)]">Venda no Mercado Livre.</span>
          <span className="block font-medium text-[rgb(42,68,102)]">Sem comprar estoque.</span>
        </h1>

        <p style={atraso(160)} className="velo-entra mt-4 max-w-[640px] text-balance text-[17px] leading-[1.5] text-[rgb(51,76,105)] max-sm:mt-3 max-sm:text-[15.5px] max-sm:leading-[1.45] lg:text-[20px]">
          Produtos de fornecedores brasileiros, anúncio pronto com IA e envio feito pelo fornecedor.
        </p>

        <button
          type="button"
          onClick={aoComecar}
          style={atraso(240)}
          className="velo-entra velo-botao-azul mt-6 inline-flex h-[52px] min-w-[249px] items-center justify-center gap-2 rounded-[8px] px-7 text-[17px] font-semibold text-white max-sm:mt-5 max-sm:w-full"
        >
          {rotuloDoBotao}
          <ArrowRight aria-hidden="true" className="size-[17px]" strokeWidth={2.2} />
        </button>
      </div>

      <div style={atraso(320)} className="velo-entra relative mt-3 lg:mt-[22px]">
        <LequeDeTelas largo={largo} />
      </div>
    </section>
  );
}
