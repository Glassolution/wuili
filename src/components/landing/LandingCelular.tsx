import { FormEvent, type ReactNode, useId, useState } from "react";
import { Link } from "react-router-dom";
import "./landingCelular.css";

/*
  Landing do celular (rota "/", abaixo de 640px), 19/12/2026, pedido do dono.

  Estrutura, medidas e fontes da página de avaliação da Shopify no celular
  (shopify.com/br/avaliacao-gratuita, medida a 375px): topo de tela cheia com uma
  colagem de fotos em movimento e a logo no alto, cartão branco de raio 40 com o título,
  barra preta fixa no pé com o campo de e-mail em pílula, faixa de provas, cards cinza
  com etiqueta em pílula, depoimento grande, bloco preto com lista e botão branco,
  perguntas com linhas e "+" preto, rodapé centralizado.
  Nada de texto, imagem ou logo da Shopify: fotos, números e textos são da Velo.

  O desktop continua no `Index.tsx`, sem mudança (regra do dono: mexer no celular nunca
  altera o desktop). Regras que valem aqui também (CLAUDE.md §11): nada inventado, nenhuma
  promessa de ganho, nada de "grátis" (não existe plano gratuito), e-mail nunca na URL.
*/

type Pergunta = { pergunta: string; resposta: string };
type Depoimento = { frase: string; nome: string; detalhe: string };

type Props = {
  logado: boolean;
  /** Lojistas assinantes (piso da operação ou o número do banco, o que for maior). */
  lojistasAtivos: number;
  /** Vendido por mês pelos lojistas, informado pela operação (ex.: "R$ 300 mil+"). */
  vendasMes: string;
  perguntas: Pergunta[];
  depoimento?: Depoimento;
  /** Leva ao cadastro (ou ao painel, se logado) com o e-mail no estado da navegação. */
  aoEnviarEmail: (evento: string, email: string) => void;
  aoEntrar: () => void;
};

const FONTE = "[font-family:'Inter',ui-sans-serif,system-ui,sans-serif]";

/* ───────── Colagem do topo ───────── */

type Foto = { nome: string; formato: "retrato" | "quadrada" | "paisagem" };

/*
  Fotos da colagem (19/12/2026, 2ª rodada, pedido do dono: "sem cores, ficou neutra").
  No molde da referência: mistura de produtos em fundo de cor forte (tênis laranja no
  verde-petróleo, camisa no azul, fone no mostarda, perfume no terracota) com pessoas
  vendendo (etiqueta na caixa, loja de roupa, fotografando a bolsa, amigos embalando).
  Geradas pela API de imagens da Velo (`generate-store-banner`, capa em tela cheia →
  Gemini 3 Pro, 2752×1536), recortadas e servidas em WebP de 500px (~230 KB as 8).
  Sem texto nem marca (a dos amigos foi recortada para tirar caixas com logo da Nike).
*/
const COLUNAS: Foto[][] = [
  [
    { nome: "tenis", formato: "quadrada" },
    { nome: "etiqueta", formato: "paisagem" },
    { nome: "loja", formato: "retrato" },
    { nome: "perfume", formato: "retrato" },
  ],
  [
    { nome: "camisa", formato: "retrato" },
    { nome: "fone", formato: "quadrada" },
    { nome: "amigos", formato: "retrato" },
    { nome: "fotografando", formato: "paisagem" },
  ],
  [
    { nome: "fotografando", formato: "paisagem" },
    { nome: "perfume", formato: "retrato" },
    { nome: "tenis", formato: "quadrada" },
    { nome: "etiqueta", formato: "paisagem" },
  ],
];

/*
  Medidas em "u" (var --u do landingCelular.css): 1u = 1px na tela de 375×812 onde a
  composição foi desenhada; acompanha o espaço livre acima do cartão em cada celular.
  Assim um iPhone com o Safari aberto (~660px) mostra as mesmas fotos, só menores,
  em vez de blocos "ampliados".
*/
const u = (n: number) => `calc(var(--u) * ${n})`;

const LARGURA_DO_BLOCO = 250;
const ALTURA_POR_FORMATO = { retrato: 312, quadrada: 250, paisagem: 188 } as const;

function ColagemDoTopo() {
  return (
    <div aria-hidden="true" className="velo-cel-colagem pointer-events-none absolute inset-0 overflow-hidden bg-[#1F2023]">
      {/* Posição medida do alto da tela (406u), não do meio da seção: o recorte é o mesmo em todo celular. */}
      <div
        className="absolute left-1/2 flex -translate-x-[48%] -translate-y-1/2 rotate-[12deg]"
        style={{ top: u(406), gap: u(16) }}
      >
        {COLUNAS.map((fotos, coluna) => (
          <div key={coluna} className="shrink-0" style={{ width: u(LARGURA_DO_BLOCO), height: u(1600) }}>
            <div className="velo-cel-coluna flex flex-col" style={{ gap: u(16) }} data-sentido={coluna % 2 ? "desce" : "sobe"}>
              {[...fotos, ...fotos, ...fotos, ...fotos].map((foto, i) => {
                const altura = ALTURA_POR_FORMATO[foto.formato];
                return (
                  <img
                    key={i}
                    src={`/landing/fundo-cel-${foto.nome}-500.webp`}
                    alt=""
                    width={LARGURA_DO_BLOCO}
                    height={altura}
                    loading={i < fotos.length ? "eager" : "lazy"}
                    decoding="async"
                    draggable={false}
                    style={{ height: u(altura), borderRadius: u(20) }}
                    className="block w-full select-none object-cover"
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>
      {/* Véu escuro, como na referência: as fotos recuam e o cartão branco salta. */}
      <div className="absolute inset-0 bg-black/40" />
    </div>
  );
}

function LogoBranca() {
  return (
    <span className="flex items-center gap-2.5">
      <img src="/landing/logo-96.webp" alt="" width={40} height={40} className="block size-10 object-contain drop-shadow-[0_1px_6px_rgba(0,0,0,0.25)]" />
      <span className={`${FONTE} text-[40px] font-semibold leading-none tracking-[-0.06em] text-white drop-shadow-[0_1px_8px_rgba(0,0,0,0.25)]`}>Velo</span>
    </span>
  );
}

/* ───────── Peças ───────── */

function Seta({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" width="28" height="28" fill="none" aria-hidden="true" className={className}>
      <path d="M4 12h15M13 5.5 19.5 12 13 18.5" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 14 14" width="13" height="13" fill="none" aria-hidden="true" className="mt-[6px] shrink-0 text-white">
      <path d="M1.5 7.5 5 11l7.5-8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MaisPreto({ aberto }: { aberto: boolean }) {
  return (
    <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true" className={`mt-[2px] shrink-0 transition-transform duration-200 ${aberto ? "rotate-45" : ""}`}>
      <circle cx="10" cy="10" r="10" fill="#000" />
      <path d="M10 5.5v9M5.5 10h9" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function LinhaLegal({ erro, className = "" }: { erro: boolean; className?: string }) {
  if (erro) return <p className={className} style={{ color: "#DC2626" }}>Confira o e-mail digitado.</p>;
  return (
    <p className={className}>
      Você aceita os{" "}
      <Link to="/termos-de-servico" className="underline underline-offset-2">Termos</Link> e a{" "}
      <Link to="/politica-de-privacidade" className="underline underline-offset-2">Política de privacidade</Link>.
    </p>
  );
}

const emailValido = (valor: string) => !valor || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);

/*
  Barra preta fixa no pé (molde da referência): título, campo em pílula de 68px com o
  rótulo que sobe ao digitar e o botão redondo de seta; a linha legal fica fora, sobre um
  degradê branco que esconde o que passa por trás.
*/
function BarraDoEmail({ logado, aoEnviar }: { logado: boolean; aoEnviar: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState(false);
  const id = useId();

  const enviar = (evento: FormEvent) => {
    evento.preventDefault();
    const limpo = email.trim();
    if (!emailValido(limpo)) {
      setErro(true);
      return;
    }
    aoEnviar(limpo);
  };

  return (
    <div className="fixed inset-x-0 bottom-4 z-40 px-2 before:absolute before:inset-x-0 before:-bottom-4 before:top-0 before:-z-10 before:bg-gradient-to-t before:from-white before:to-transparent">
      <div className="flex flex-col gap-y-1 rounded-[40px] bg-[#02090A] px-2.5 pb-[2px] pt-4">
        <h2 className={`${FONTE} px-5 text-[24px] font-normal leading-9 text-white`}>
          {logado ? "Continue de onde parou" : "Crie sua conta na Velo"}
        </h2>
        {logado ? (
          <button
            type="button"
            onClick={() => aoEnviar("")}
            className="relative flex h-[68px] w-full items-center rounded-full bg-[#171717] pl-5 pr-[72px] text-left text-[20px] leading-7 text-white shadow-[inset_0_0_0_2px_rgba(255,255,255,0.2)]"
          >
            Ir para o painel
            <span className="absolute right-1 top-1 grid size-[60px] place-items-center rounded-full bg-[#171717]">
              <Seta />
            </span>
          </button>
        ) : (
          <form onSubmit={enviar} noValidate className="relative">
            <input
              id={id}
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder=" "
              value={email}
              onChange={(evento) => {
                setEmail(evento.target.value);
                if (erro) setErro(false);
              }}
              aria-invalid={erro}
              className={`peer block h-[68px] w-full rounded-full bg-[#171717] pb-2 pl-6 pr-[72px] pt-7 text-[16px] text-white outline-none transition-shadow focus:shadow-[inset_0_0_0_2px_rgba(255,255,255,0.6)] ${
                erro ? "shadow-[inset_0_0_0_2px_#F87171]" : "shadow-[inset_0_0_0_2px_rgba(255,255,255,0.2)]"
              }`}
            />
            <label
              htmlFor={id}
              className="pointer-events-none absolute left-5 top-[20px] text-[20px] leading-7 text-white transition-all duration-150 peer-focus:top-[10px] peer-focus:text-[12px] peer-focus:leading-4 peer-focus:text-white/60 peer-[:not(:placeholder-shown)]:top-[10px] peer-[:not(:placeholder-shown)]:text-[12px] peer-[:not(:placeholder-shown)]:leading-4 peer-[:not(:placeholder-shown)]:text-white/60"
            >
              Digite seu e-mail
            </label>
            <button
              type="submit"
              aria-label="Criar conta"
              className="absolute right-1 top-1 grid size-[60px] place-items-center rounded-full bg-[#171717] text-white transition active:scale-95"
            >
              <Seta />
            </button>
            <span className="block pt-2" />
          </form>
        )}
      </div>
      <LinhaLegal erro={erro} className="px-2 pt-1 text-[12px] leading-[18px] text-black [&_a]:text-black" />
    </div>
  );
}

/* ───────── Conteúdo ───────── */

const CARDS = [
  {
    etiqueta: "Anúncio com IA",
    titulo: "Seu anúncio pronto com IA",
    texto: "Título, descrição e fotos montados em segundos. Você revisa e publica.",
    imagem: "/landing/card-anuncio-ia-v2.png",
  },
  {
    etiqueta: "Produtos em alta",
    titulo: "O Tilo acha o que vende",
    texto: "A IA da Velo sugere produtos em alta do catálogo e diz por que vale a pena.",
    imagem: "/landing/card-produtos-v2.png",
  },
  {
    etiqueta: "Custo e margem",
    titulo: "Veja a margem antes de anunciar",
    texto: "Custo no fornecedor, preço sugerido e o que sobra em cada venda.",
    imagem: "/landing/card-precos-v2.png",
  },
  {
    etiqueta: "Sem estoque",
    titulo: "O fornecedor envia por você",
    texto: "Saiu a venda, você confirma o pedido e o fornecedor brasileiro embala e envia.",
    imagem: "/landing/hero-produto-caixa-v3-686.png",
  },
];

export default function LandingCelular({ logado, lojistasAtivos, vendasMes, perguntas, depoimento, aoEnviarEmail, aoEntrar }: Props) {
  const [aberta, setAberta] = useState(0);
  const [emailFinal, setEmailFinal] = useState("");
  const [erroFinal, setErroFinal] = useState(false);
  const idFinal = useId();

  // "7 dias de garantia" do topo: abre a pergunta que fala da garantia e rola até ela.
  const irParaPerguntas = () => {
    const daGarantia = perguntas.findIndex((item) => item.resposta.includes("garantia"));
    if (daGarantia >= 0) setAberta(daGarantia);
    document.getElementById("perguntas-celular")?.scrollIntoView({ block: "start" });
  };

  const enviarFinal = (evento: FormEvent) => {
    evento.preventDefault();
    const limpo = emailFinal.trim();
    if (!emailValido(limpo)) {
      setErroFinal(true);
      return;
    }
    aoEnviarEmail("cta_final_signup_click", limpo);
  };

  const provas: ReactNode[] = [
    <span key="ml" className="flex items-center gap-2.5">
      <img src="/brand/mercado-livre-transparente.png" alt="" width={44} height={32} className="h-8 w-11 object-contain" />
      Mercado Livre
    </span>,
    `${lojistasAtivos.toLocaleString("pt-BR")}+ lojistas`,
    `${vendasMes} por mês`,
    "100% Brasil",
    "Tilo IA",
    "Sem estoque",
  ];

  return (
    // data-velo-flat-buttons: botões chapados (sem o relevo global do index.css).
    <main data-velo-flat-buttons className={`relative min-h-screen overflow-x-clip bg-white text-black ${FONTE}`}>
      {/* ───────── Topo de tela cheia: colagem + cartão branco ───────── */}
      <section className="relative min-h-[100svh]">
        <ColagemDoTopo />
        <div className="absolute inset-x-0 top-[19px] z-20 flex justify-center">
          <button type="button" onClick={() => window.scrollTo({ top: 0 })} aria-label="Velo, voltar ao topo">
            <LogoBranca />
          </button>
        </div>
        <div className="relative flex min-h-[100svh] w-full flex-col justify-end pb-6 pt-24">
          <div className="sticky bottom-[180px] z-30 mx-auto w-full px-2">
            <div className="rounded-[40px] bg-white px-6 py-[30px]">
              <h1 className="pb-3 text-[30px] font-medium leading-[30px] tracking-[-0.32px] text-black">
                Venda no Mercado Livre sem ter estoque
              </h1>
              <p className="text-[16px] leading-5 text-black/60">
                Anúncio pronto com IA e produtos de fornecedores brasileiros por <span className="whitespace-nowrap text-black">R$ 49,90/mês</span>.
                <br />
                Além disso, você tem{" "}
                <button
                  type="button"
                  onClick={irParaPerguntas}
                  className="text-black underline decoration-dotted decoration-1 underline-offset-[5px]"
                >
                  7 dias de garantia
                </button>{" "}
                para conhecer a Velo.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ───────── Faixa de provas (no lugar das logos de clientes) ───────── */}
      <section aria-label="A Velo em números" className="mt-[30px] flex h-[120px] items-center overflow-hidden">
        <div className="velo-cel-faixa flex shrink-0">
          {[0, 1].map((copia) => (
            <ul key={copia} aria-hidden={copia === 1 || undefined} className="flex shrink-0 items-center gap-12 pr-12">
              {provas.map((prova, i) => (
                <li key={i} className="flex h-20 shrink-0 items-center whitespace-nowrap text-[28px] font-semibold tracking-[-0.04em] text-black">
                  {prova}
                </li>
              ))}
            </ul>
          ))}
        </div>
      </section>

      {/* ───────── Cards com etiqueta ───────── */}
      <section className="pb-10 pt-8">
        <ul className="flex flex-col gap-16 px-4">
          {CARDS.map((card) => (
            <li key={card.titulo}>
              <div className="relative h-[257px] overflow-hidden rounded-[24px] bg-[#F5F5F5]">
                <img
                  src={card.imagem}
                  alt=""
                  width={680}
                  height={404}
                  loading="lazy"
                  decoding="async"
                  className="absolute inset-x-6 bottom-4 top-14 h-[calc(100%-72px)] w-[calc(100%-48px)] object-contain"
                />
                <p className="absolute left-4 top-4 rounded-full bg-white px-2.5 pb-[9px] pt-[11px] text-[9px] font-medium uppercase leading-[13.5px] tracking-[0.225px] text-black">
                  {card.etiqueta}
                </p>
              </div>
              <h2 className="px-2.5 pt-4 text-[22px] font-normal leading-[26px] tracking-[-0.11px] text-black">{card.titulo}</h2>
              <p className="px-2.5 text-[22px] leading-[26px] tracking-[-0.11px] text-black/50">{card.texto}</p>
            </li>
          ))}
        </ul>
      </section>

      {/* ───────── Depoimento real ───────── */}
      {depoimento && (
        <section className="px-4 pb-16 pt-8">
          <hr className="border-black/10" />
          <blockquote className="px-2 pt-14">
            <p className="-indent-[0.4em] text-[30px] font-medium leading-[34.2px] text-black">“{depoimento.frase}”</p>
            <cite className="mt-2.5 block text-[22px] not-italic leading-[26px] tracking-[-0.11px] text-black/50">
              {depoimento.nome}, {depoimento.detalhe.charAt(0).toLowerCase() + depoimento.detalhe.slice(1)}
            </cite>
          </blockquote>
        </section>
      )}

      {/* ───────── Bloco preto com lista e botão branco ───────── */}
      <section className="py-10">
        <div className="mx-2.5 rounded-[24px] bg-black px-4 py-10">
          <h2 className="px-2.5 text-[36px] font-[330] leading-[40.32px] text-[#A1A1AA]">
            <span className="text-white">Tudo pronto</span> para vender com a{" "}
            <span className="inline-flex items-center gap-2 align-bottom text-white">
              <img src="/landing/logo-96.webp" alt="" width={34} height={34} className="size-[34px] object-contain" />
              Velo
            </span>
          </h2>
          <ul className="mt-8 flex flex-col gap-4 px-2.5">
            {["Catálogo de fornecedores brasileiros", "Anúncio montado pela IA, você só revisa", "Sem fidelidade e com 7 dias de garantia"].map((item) => (
              <li key={item} className="flex gap-4 px-2 text-[16px] leading-6 text-white">
                <Check />
                {item}
              </li>
            ))}
          </ul>
          <form onSubmit={enviarFinal} noValidate className="mt-8 flex flex-col gap-4 px-2.5">
            {!logado && (
              <>
                <label htmlFor={idFinal} className="sr-only">Endereço de e-mail</label>
                <input
                  id={idFinal}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="Digite seu e-mail"
                  value={emailFinal}
                  onChange={(evento) => {
                    setEmailFinal(evento.target.value);
                    if (erroFinal) setErroFinal(false);
                  }}
                  aria-invalid={erroFinal}
                  className={`h-12 w-full rounded-[8px] border bg-[#18181B] px-4 text-[16px] text-white outline-none placeholder:text-white/80 focus:border-white/60 ${
                    erroFinal ? "border-[#F87171]" : "border-[#3F3F46]"
                  }`}
                />
              </>
            )}
            <div className="flex flex-col gap-1">
              <button type="submit" className="h-12 w-full rounded-full bg-white px-5 text-[16px] font-[550] text-black transition active:scale-[0.98]">
                {logado ? "Ir para o painel" : "Criar minha conta"}
              </button>
              {!logado && <LinhaLegal erro={erroFinal} className="text-[12px] leading-5 text-white/70 [&_a]:text-white/70" />}
            </div>
          </form>
        </div>
      </section>

      {/* ───────── Perguntas ───────── */}
      <section id="perguntas-celular" className="scroll-mt-4 px-4 pb-16 pt-8">
        <h2 className="text-[30px] font-medium leading-[34.2px] text-black">Alguma dúvida?</h2>
        <ul className="mt-8">
          {perguntas.map((item, i) => {
            const estaAberta = aberta === i;
            return (
              <li key={item.pergunta} className="border-b-2 border-[#E5E7EB] py-6">
                <button
                  type="button"
                  aria-expanded={estaAberta}
                  onClick={() => setAberta(estaAberta ? -1 : i)}
                  className="flex w-full items-start justify-between gap-5 text-left"
                >
                  <h3 className="text-[18px] font-[420] leading-[23.4px] text-black">{item.pergunta}</h3>
                  <MaisPreto aberto={estaAberta} />
                </button>
                {estaAberta && <p className="pr-8 pt-2 text-[16px] font-[420] leading-[22.4px] tracking-[-0.096px] text-black">{item.resposta}</p>}
              </li>
            );
          })}
        </ul>
      </section>

      {/* ───────── Rodapé centralizado (espaço no pé para a barra fixa) ───────── */}
      <footer className="flex flex-col items-center px-4 pb-[210px] pt-8">
        <img src="/landing/logo-96.webp" alt="Velo" width={40} height={40} className="size-10 object-contain" />
        <ul className="mt-12 flex flex-col items-center gap-4 text-center">
          {[
            { rotulo: "Central de Ajuda", para: "/ajuda" },
            { rotulo: "Termos de serviço", para: "/termos-de-servico" },
            { rotulo: "Política de privacidade", para: "/politica-de-privacidade" },
            { rotulo: "Reembolso", para: "/ajuda/reembolso" },
          ].map((link) => (
            <li key={link.para} className="leading-6">
              <Link to={link.para} className="text-[16px] font-[420] text-black">
                {link.rotulo}
              </Link>
            </li>
          ))}
          <li className="leading-6">
            <button type="button" onClick={aoEntrar} className="text-[16px] font-[420] text-black">
              {logado ? "Ir para o painel" : "Entrar"}
            </button>
          </li>
        </ul>
      </footer>

      <BarraDoEmail logado={logado} aoEnviar={(email) => aoEnviarEmail("cta_hero_signup_click", email)} />
    </main>
  );
}
