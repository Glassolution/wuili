import { type CSSProperties, FormEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { BookOpen, Headphones, Megaphone, Package, TrendingUp, Truck, Users } from "lucide-react";
import tiloPulando from "@/assets/mascote/pulando.webp";
import tiloTimido from "@/assets/mascote/timido.webp";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ImagemResponsiva } from "@/components/landing/ImagemResponsiva";
import LandingCelular from "@/components/landing/LandingCelular";
import { tiktokCliqueCadastro } from "@/lib/tiktokPixel";
import { metaVeloCliqueCadastro } from "@/lib/veloMetaPixel";
import { urlComOrigem } from "@/lib/origemVisitante";

/*
  Landing da Velo (rota "/"), 15/12/2026, pedido do dono.

  Estrutura no modelo da landing de dropshipping da Shopify (shopify.com/br/ppc/dropshipping):
  topo com logo + uma pílula escura, hero com título grande e leve, subtítulo curto,
  campo de e-mail em pílula com o botão embutido, linha legal e imagem à direita;
  logo abaixo a faixa de prova social; depois uma ideia por seção.
  Títulos em Inter leve, como na referência; texto em Inter. Fundo da
  landing anterior: a trama `textura-fundo.webp` só atrás do hero; o resto é branco liso (#FFFFFF), como a seção de cards; a trama some em degradê no branco.
  Nada de texto, imagem ou logo da Shopify. Celular primeiro.

  Regras que continuam valendo (CLAUDE.md §11):
  - nada de número, depoimento ou resultado inventado;
  - nenhuma promessa de ganho e nada de "grátis" (o plano grátis não publica);
  - sem preço no topo;
  - nada de dado pessoal na URL: o Pixel da Meta manda a URL inteira. O e-mail do
    hero vai para o cadastro pelo estado da navegação, nunca por query string.
*/

/* Números informados pela operação em 17/11/2026 (os mesmos da landing anterior). */
const LOJISTAS_ATIVOS_PISO = 1250;
const VENDAS_MES_LOJISTAS = "R$ 300 mil+";

/*
  Depoimentos reais, com autorização. Lista vazia esconde a seção.
  Rafaela: cliente real (confirmado pelo dono em 01/12/2026), frase tirada do áudio
  dela no /vender (src/components/vender/depoimentoEmAudio.ts), palavras dela.
*/
const DEPOIMENTOS: { frase: string; nome: string; detalhe: string; foto?: string }[] = [
  {
    frase: "Minha maior dificuldade foi ativar a conta do Mercado Livre. No fim deu tudo certo, minhas vendas começaram e não foi tão difícil assim. Eu recomendo.",
    nome: "Rafaela",
    detalhe: "Lojista da Velo no Mercado Livre",
    foto: "/vender/rafaela.jpg",
  },
];

/*
  Cards de "Do zero ao primeiro anúncio" (15/12/2026). Imagens mandadas pelo dono, feitas
  para fundo escuro; o fundo foi tirado (PNG transparente) para assentarem no card claro.
  Fonte: public/card-*.png (1280×720); servidas public/landing/card-*-v2.png, recortadas na arte (404px de altura ou 680 de largura).
*/
const CARDS_COMO_FUNCIONA = [
  {
    titulo: "Anúncio pronto com IA",
    texto: "A Velo monta título, descrição e fotos. Você revisa e publica no Mercado Livre com um clique.",
    imagem: "/landing/card-anuncio-ia-v2.png",
    alt: "Notebook com o catálogo e cartões de produto saindo da tela",
  },
  {
    titulo: "Produtos que já vendem",
    texto: "O Tilo, a IA da Velo, sugere produtos em alta do catálogo e explica por que vale a pena.",
    imagem: "/landing/card-produtos-v2.png",
    alt: "Fone, relógio e vaso de planta aprovados para vender",
  },
  {
    titulo: "Custo e margem antes",
    texto: "Cada produto mostra o custo no fornecedor, o preço sugerido e o que sobra por venda. Sem estoque.",
    imagem: "/landing/card-precos-v2.png",
    alt: "Tênis em um pedestal com etiquetas de preço",
  },
];

const FAQ = [
  {
    pergunta: "Preciso ter estoque?",
    resposta: "Não. Os produtos vêm de fornecedores brasileiros do catálogo da Velo. Quando sai uma venda, você confirma o pedido pelo painel e o fornecedor faz o envio.",
  },
  {
    pergunta: "Nunca vendi online. A Velo serve para mim?",
    resposta: "Serve. A Velo foi feita para quem está começando do zero: o Tilo, a IA da Velo, sugere o produto, o anúncio sai montado e cada etapa tem um passo a passo.",
  },
  {
    pergunta: "Preciso ter conta no Mercado Livre?",
    resposta: "Sim, uma conta de vendedor no Mercado Livre. Se ainda não tem, dá para criar no caminho. A Velo mostra a hora de conectar a conta e publicar.",
  },
  {
    pergunta: "Quanto custa?",
    resposta: "Criar a conta e conhecer o painel não tem custo. Para publicar, você escolhe um plano mensal, sem fidelidade, e vê o valor antes de qualquer pagamento. Se não gostar, tem 7 dias de garantia.",
  },
  {
    pergunta: "Quem cuida do envio?",
    resposta: "O fornecedor. Quando sai uma venda no Mercado Livre, o pedido aparece no seu painel; você confirma e o fornecedor embala e envia.",
  },
];

const APOIO = [
  { titulo: "Tilo, a IA da Velo", texto: "Tira dúvidas e diz o próximo passo, a qualquer hora.", Icone: IconeTilo },
  { titulo: "Central de Ajuda", texto: "Tutoriais do cadastro à primeira venda.", Icone: BookOpen },
  { titulo: "Suporte com a equipe", texto: "Atendimento com IA e com pessoas do time da Velo.", Icone: Headphones },
  { titulo: "Fornecedores brasileiros", texto: "Estoque conferido. Você só paga o fornecedor quando vende.", Icone: Package },
];

/* ───────── Peças pequenas ───────── */

/*
  Títulos em Inter de peso leve, medidos na referência (15/12/2026): h1 56px/1.08 peso 330,
  h2 28px peso 360, letter-spacing -0.01em. A Instrument Serif saiu da landing.
*/
const FONTE_TITULO = "[font-family:'Inter',ui-sans-serif,system-ui,sans-serif]";
const TITULO = `${FONTE_TITULO} font-[360] text-black tracking-[-0.01em]`;
const PILULA_ESCURA =
  "relative isolate inline-flex h-11 items-center justify-center overflow-hidden rounded-full bg-black px-5 text-[16px] font-[550] text-white transition hover:bg-[#262626] active:scale-[0.98]";

function VeloLogo() {
  return (
    <span className="flex items-center gap-2">
      <ImagemResponsiva
        base="logo"
        larguras={[96]}
        original="/logo.png"
        sizes="30px"
        alt=""
        prioritaria
        width={30}
        height={30}
        className="block h-[30px] w-[30px] shrink-0 object-contain"
      />
      <span className={`${FONTE_TITULO} text-[23px] font-semibold leading-none tracking-[-0.06em] text-[#16181D]`}>
        Velo
      </span>
    </span>
  );
}

function IconeMais({ aberto }: { aberto: boolean }) {
  return (
    <span aria-hidden="true" className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F2F2F0] text-[#16181D]">
      <svg width="14" height="14" viewBox="0 0 14 14" fill="none" className={`transition-transform duration-200 ${aberto ? "rotate-45" : ""}`}>
        <path d="M7 1.5v11M1.5 7h11" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    </span>
  );
}

/* ───────── Página ───────── */

export default function Index() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [headerSolido, setHeaderSolido] = useState(false);
  const [faqAberta, setFaqAberta] = useState(0);
  const [assinantesAtivos, setAssinantesAtivos] = useState<number | null>(null);

  const logado = !authLoading && Boolean(user);
  // Leva UTM, fbclid e vid adiante: se a pessoa trocar de navegador, a origem vai junto.
  const alvoCadastro = () => urlComOrigem("/login?novo=1");

  /*
    Funil da landing (só números agregados, nada de dado pessoal). Os nomes dos
    eventos são os mesmos das landings anteriores, para o painel do funil continuar
    comparando com o histórico.
  */
  const registrarEvento = async (evento: string) => {
    try {
      let visitor = window.localStorage.getItem("velo_visitor_id");
      if (!visitor) {
        visitor = crypto.randomUUID();
        window.localStorage.setItem("velo_visitor_id", visitor);
      }
      const params = new URLSearchParams(window.location.search);
      const ua = navigator.userAgent || "";
      const interno = /Instagram|FBAN|FBAV|FB_IAB|Messenger|musical_ly|Bytedance|TikTok|Trill/i.test(ua);
      let origem = params.get("utm_source") || params.get("ref") || null;
      if (!origem && document.referrer) {
        try { origem = new URL(document.referrer).hostname.replace(/^www\./, ""); } catch { origem = null; }
      }
      if (!origem && interno) origem = "rede-social";
      await supabase.rpc("rpc_landing_track", {
        p_event: evento,
        p_visitor_id: visitor,
        p_device: window.innerWidth < 640 ? "mobile" : "desktop",
        p_referrer: document.referrer || null,
        p_origem: origem ?? "direto",
        p_utm_medium: params.get("utm_medium"),
        p_utm_campaign: params.get("utm_campaign"),
        p_browser: interno ? "interno" : "normal",
      });
    } catch {
      /* medição nunca pode quebrar a página */
    }
  };

  // Logado, o botão só leva ao painel: contar como clique de cadastro inflaria o funil.
  const registrarCliqueCadastro = (evento: string) => {
    if (user) return;
    void registrarEvento(evento);
    tiktokCliqueCadastro(evento);
    metaVeloCliqueCadastro(evento);
  };

  useEffect(() => {
    void registrarEvento("landing_view");
    supabase.rpc("rpc_landing_stats").then(({ data }) => {
      const total = (data as { assinantes_ativos?: number } | null)?.assinantes_ativos;
      if (typeof total === "number") setAssinantesAtivos(total);
    });
  }, []);

  useEffect(() => {
    const aoRolar = () => setHeaderSolido(window.scrollY > 12);
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);

  /* index.css força `scroll-behavior: auto`; a landing liga o "smooth" enquanto está montada. */
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const anterior = root.style.scrollBehavior;
    root.style.scrollBehavior = "smooth";
    return () => {
      root.style.scrollBehavior = anterior;
    };
  }, []);

  const comecar = (evento: string) => {
    if (logado) {
      navigate("/dashboard");
      return;
    }
    registrarCliqueCadastro(evento);
    navigate(alvoCadastro());
  };

  /*
    E-mail do hero/chamada final → cadastro já preenchido. Vai pelo estado da
    navegação (o LoginPage lê `location.state.email`), nunca pela URL. Com
    `daLanding`, o LoginPage já faz a checagem do e-mail e abre direto em criar
    conta (ou em entrar, se o e-mail já tem conta). Campo vazio também segue.
  */
  const enviarEmail = (evento: string, email: string) => {
    if (logado) {
      navigate("/dashboard");
      return;
    }
    registrarCliqueCadastro(evento);
    const limpo = email.trim();
    navigate(alvoCadastro(), { state: limpo ? { email: limpo, daLanding: true } : undefined });
  };

  const mainRef = useRevelarAoRolar();
  const ehDesktop = useEhDesktop();
  const ehCelular = useEhCelular();

  const irPara = (id: string) => document.getElementById(id)?.scrollIntoView({ block: "start" });

  const lojistasAtivos = Math.max(LOJISTAS_ATIVOS_PISO, assinantesAtivos !== null ? Math.floor(assinantesAtivos / 50) * 50 : 0);

  const tituloDaProva = (
    <h2 id="prova-social" style={atraso(420)} className={`velo-entra ${FONTE_TITULO} text-[22px] font-normal leading-[26px] tracking-[-0.01em] text-black lg:text-[28px] lg:font-[360] lg:leading-[1.2]`}>
      Quem começou do zero já vende com a Velo
    </h2>
  );
  const esteiraDaProva = (
    <div style={atraso(520)} className="velo-entra">
      <EsteiraDeProvas
        itens={[
          { icone: <Users className="size-[22px]" strokeWidth={1.5} />, destaque: `${lojistasAtivos.toLocaleString("pt-BR")}+`, legenda: "lojistas assinantes", numero: true },
          { icone: <img src="/brand/mercado-livre-transparente.png" alt="" width={34} height={24} className="h-6 w-[34px] object-contain" />, destaque: "Mercado Livre", legenda: "integração direta" },
          { icone: <TrendingUp className="size-[22px]" strokeWidth={1.5} />, destaque: VENDAS_MES_LOJISTAS, legenda: "vendidos por mês", numero: true },
          { icone: <IconeTilo className="size-[26px]" strokeWidth={1.5} />, destaque: "Tilo", legenda: "IA que acha produtos em alta" },
          { icone: <BandeiraDoBrasil />, destaque: "100% Brasil", legenda: "fornecedores nacionais" },
          { icone: <Megaphone className="size-[22px]" strokeWidth={1.5} />, destaque: "Anúncio pronto", legenda: "título, fotos e descrição" },
          { icone: <Truck className="size-[22px]" strokeWidth={1.5} />, destaque: "Sem estoque", legenda: "o fornecedor envia" },
          { icone: <Headphones className="size-[22px]" strokeWidth={1.5} />, destaque: "Suporte humano", legenda: "ticket e WhatsApp" },
        ]}
      />
    </div>
  );

  /*
    Celular (< 640px), 19/12/2026: landing própria no molde da página de avaliação da
    Shopify no celular (`LandingCelular`). Tablet e desktop seguem com a página abaixo,
    sem mudança. Os eventos do funil são os mesmos (hero e chamada final).
  */
  if (ehCelular) {
    return (
      <LandingCelular
        logado={logado}
        lojistasAtivos={lojistasAtivos}
        vendasMes={VENDAS_MES_LOJISTAS}
        perguntas={FAQ}
        depoimento={DEPOIMENTOS[0]}
        aoEnviarEmail={enviarEmail}
        aoEntrar={() => {
          if (!logado) void registrarEvento("cta_header_login_click");
          navigate(logado ? "/dashboard" : "/login");
        }}
      />
    );
  }

  return (
    // data-velo-flat-buttons: botões chapados (sem o relevo global do index.css).
    <main
      ref={mainRef}
      data-velo-flat-buttons
      className="relative min-h-screen overflow-x-hidden bg-white text-[#16181D] [font-family:'Inter',ui-sans-serif,system-ui,sans-serif]"
    >
      {/* ───────── Topo: logo + uma pílula escura (72px, margem 90px no desktop) ───────── */}
      <header className="velo-entra-topo fixed inset-x-0 top-0 z-50">
        {/* Como na referência: ao rolar, entra uma faixa branca lisa de 72px (sem linha nem sombra). */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 bg-white transition-opacity duration-200 ease-[cubic-bezier(0.4,0,0.2,1)] ${
            headerSolido ? "opacity-100" : "opacity-0"
          }`}
        />
        <div className="relative mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-4 sm:px-8 lg:px-[90px]">
          <button type="button" onClick={() => window.scrollTo({ top: 0 })} aria-label="Velo, voltar ao topo" className="shrink-0">
            <VeloLogo />
          </button>
          <button
            type="button"
            onClick={(evento) => {
              const espera = espalharAgua(evento.currentTarget, evento);
              if (espera !== null) window.setTimeout(() => comecar("cta_primary_click"), espera);
            }}
            className={`${PILULA_ESCURA} h-10 px-4 text-[15px] sm:h-11 sm:px-5 sm:text-[16px]`}>
            {logado ? "Ir para o painel" : "Começar agora"}
          </button>
        </div>
      </header>

      <div className="relative">
        {/*
          ───────── Hero: medidas tiradas da referência a 1440px ─────────
          título em y=112 (72 do topo + 40), coluna de texto 618px, campo 464×56,
          imagem 511×397 colada na margem direita. Celular: margem 16px, título 36px.
        */}
        <section id="top" className="relative pb-10 pt-[104px] lg:pb-12 lg:pt-[112px]">
          {/* Trama de linho da landing anterior, só atrás do hero; some aos poucos no pé. */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 [mask-image:linear-gradient(to_bottom,black_80%,transparent)]"
            style={{ backgroundImage: "url(/landing/textura-fundo.webp?v=2)", backgroundSize: "238px 238px" }}
          />
          <div className="relative mx-auto max-w-[1440px] px-4 sm:px-8 lg:flex lg:items-start lg:justify-between lg:gap-10 lg:px-[90px]">
            <div className="lg:w-[618px] lg:shrink-0">
              <h1 style={atraso(80)} className={`velo-entra ${FONTE_TITULO} text-[36px] font-[330] leading-[1.12] tracking-[-0.01em] text-black sm:text-[48px] lg:text-[56px] lg:leading-[1.08]`}>
                Venda no Mercado Livre sem ter estoque
              </h1>
              <p style={atraso(200)} className="velo-entra pt-2 text-[18px] leading-[1.4] text-black/60 lg:pt-4 lg:text-[20px] lg:leading-[28px]">
                A Velo encontra produtos em alta e publica o anúncio no Mercado Livre para você. Feito para quem está começando do zero.
              </p>
              <div style={atraso(320)} className="velo-entra mt-6 lg:mt-8">
                <FormularioEmail rotulo="Começar" aoEnviar={(email) => enviarEmail("cta_hero_signup_click", email)} />
              </div>
            </div>

            {!ehDesktop ? (
              <section aria-labelledby="prova-social" className="mt-10">
                {tituloDaProva}
                <div className="-mx-4 sm:-mx-8">{esteiraDaProva}</div>
              </section>
            ) : null}

            <div style={atraso(260)} className="velo-entra-imagem mt-12 lg:mt-4 lg:w-[511px] lg:shrink">
              <ComposicaoDoHero />
            </div>
          </div>
        </section>

        {/*
          ───────── Prova social: frase + esteira em loop ─────────
          Sem o "revela ao rolar": a esteira já aparece e roda na abertura da página
          (pedido do dono, 15/12/2026). No desktop fica logo abaixo do hero; no celular
          e tablet ela sobe para dentro do hero, entre o campo de e-mail e a imagem,
          para caber na primeira tela.
        */}
        {ehDesktop ? (
          <section aria-labelledby="prova-social" className="pb-28 pt-4">
            <div className="mx-auto max-w-[1440px] px-[90px]">{tituloDaProva}</div>
            {esteiraDaProva}
          </section>
        ) : null}

        {/* ───────── Como funciona: três cards, no molde da seção de cards da referência (versão clara) ───────── */}
        <section id="como-funciona" className="scroll-mt-20 rounded-t-[24px] bg-white pb-20 pt-20 lg:rounded-t-[48px] lg:pb-32 lg:pt-32">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-[90px]">
            <h2 {...revela()} className={`${FONTE_TITULO} max-w-[832px] text-[36px] font-[330] leading-[1.12] tracking-[-0.01em] text-black lg:text-[56px] lg:leading-[1.08]`}>
              Do zero ao primeiro anúncio
            </h2>
            <ul className="mt-10 grid gap-8 lg:mt-16 lg:grid-cols-3 lg:gap-6">
              {CARDS_COMO_FUNCIONA.map((card, i) => (
                <li key={card.titulo} {...revela(i * 110)} className="group flex flex-col gap-4 rounded-[12px] bg-[#F3F3F1] p-6 lg:min-h-[474px] lg:gap-6 lg:rounded-[16px] lg:p-8">
                  <img
                    src={card.imagem}
                    alt={card.alt}
                    width={680}
                    height={404}
                    loading="lazy"
                    decoding="async"
                    className="block h-[175px] w-full object-contain transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] lg:h-[202px] [@media(hover:hover)]:group-hover:scale-[1.03]"
                  />
                  <div className="lg:mt-auto">
                    <h3 className={`${FONTE_TITULO} text-[22px] font-normal leading-[26px] tracking-[-0.01em] text-black lg:text-[28px] lg:font-[360] lg:leading-[1.2]`}>
                      {card.titulo}
                    </h3>
                    <p className="pt-2 text-[16px] leading-[1.4] text-black/60 lg:text-[18px]">{card.texto}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ───────── Depoimento real ───────── */}
        {DEPOIMENTOS.length > 0 && (
          <section className="px-5 py-16 sm:px-8 sm:py-24">
            {DEPOIMENTOS.slice(0, 1).map((dep) => (
              <figure key={dep.nome} {...revela()} className="mx-auto max-w-[980px]">
                <blockquote className={`${TITULO} text-[clamp(28px,3.6vw,48px)] leading-[1.15]`}>“{dep.frase}”</blockquote>
                <figcaption className="mt-8 flex items-center gap-3">
                  {dep.foto && <img src={dep.foto} alt="" width={48} height={48} loading="lazy" className="h-12 w-12 rounded-full object-cover" />}
                  <span>
                    <span className="block text-[15px] font-medium">{dep.nome}</span>
                    <span className="block text-[14px] text-[#5B5F68]">{dep.detalhe}</span>
                  </span>
                </figcaption>
              </figure>
            ))}
          </section>
        )}

        {/* ───────── Números + apoio: as duas seções brancas da referência (números em cards, ajuda com ícones) ───────── */}
        <section aria-labelledby="velo-em-numeros" className="rounded-t-[24px] bg-white pb-10 pt-20 lg:rounded-t-[48px] lg:pb-16 lg:pt-32">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-[90px]">
            <h2 id="velo-em-numeros" {...revela()} className={`${FONTE_TITULO} max-w-[832px] text-[36px] font-[330] leading-[1.12] tracking-[-0.01em] text-black lg:text-[56px] lg:leading-[1.08]`}>
              Feita para quem vende no Mercado Livre
            </h2>
            <ul className="mt-10 grid gap-8 lg:mt-16 lg:grid-cols-2 lg:gap-6">
              {[
                { numero: `${lojistasAtivos.toLocaleString("pt-BR")}+ lojistas`, texto: "Assinantes vendendo com a Velo." },
                { numero: `${VENDAS_MES_LOJISTAS} por mês`, texto: "Vendidos pelos lojistas no Mercado Livre." },
              ].map((item, i) => (
                <li key={item.texto} {...revela(i * 110)} className="rounded-[12px] bg-[#F2F2F0] p-6 lg:rounded-[16px] lg:p-8">
                  <p className={`${FONTE_TITULO} text-[30px] font-[330] leading-[1.14] tracking-[-0.01em] text-black lg:text-[44px] lg:leading-[1.1]`}>{item.numero}</p>
                  <p className="mt-2 text-[16px] leading-[1.4] text-black/60 lg:text-[18px]">{item.texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>
        <section aria-labelledby="apoio" className="bg-white pb-20 pt-10 lg:pb-32 lg:pt-16">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-8 lg:px-[90px]">
            <h2 id="apoio" {...revela()} className={`${FONTE_TITULO} max-w-[832px] text-[36px] font-[330] leading-[1.12] tracking-[-0.01em] text-black lg:text-[56px] lg:leading-[1.08]`}>
              Você não começa sozinho
            </h2>
            <ul className="mt-10 grid gap-8 lg:mt-16 lg:grid-cols-4 lg:gap-6">
              {APOIO.map(({ titulo, texto, Icone }, i) => (
                <li key={titulo} {...revela(i * 90)}>
                  <Icone aria-hidden="true" className="h-11 w-11 text-black" strokeWidth={1.25} />
                  <h3 className={`${FONTE_TITULO} mt-4 text-[22px] font-normal leading-[26px] tracking-[-0.01em] text-black lg:mt-6 lg:text-[28px] lg:font-[360] lg:leading-[1.2]`}>
                    {titulo}
                  </h3>
                  <p className="pt-2 text-[16px] leading-[1.4] text-black/60 lg:text-[18px]">{texto}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* ───────── Perguntas frequentes ───────── */}
        <section id="perguntas-frequentes" className="scroll-mt-20 px-5 py-16 sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-[1260px] gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
            <div {...revela()} className="flex items-end justify-between gap-6 lg:block">
              <h2 className={`${TITULO} text-[clamp(38px,4.6vw,64px)] leading-[1.02]`}>Perguntas frequentes</h2>
              <Tilo src={tiloTimido} largura={291} altura={440} sombra className="h-[88px] shrink-0 lg:mt-10 lg:h-[150px]" />
            </div>
            <ul {...revela(120)} className="border-t border-black/10">
              {FAQ.map((item, indice) => {
                const aberta = faqAberta === indice;
                return (
                  <li key={item.pergunta} className="border-b border-black/10">
                    <button
                      type="button"
                      aria-expanded={aberta}
                      onClick={() => setFaqAberta(aberta ? -1 : indice)}
                      className="flex w-full items-center justify-between gap-6 py-5 text-left"
                    >
                      <span className="text-[17px] font-medium leading-[1.35] tracking-[-0.01em] sm:text-[18px]">{item.pergunta}</span>
                      <IconeMais aberto={aberta} />
                    </button>
                    {aberta && <p className="velo-abre -mt-1 max-w-[640px] pb-6 pr-10 text-[15px] leading-[1.65] text-[#5B5F68] sm:text-[16px]">{item.resposta}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* ───────── Chamada final com o mesmo campo de e-mail ───────── */}
        <section className="px-5 pb-20 pt-16 sm:px-8 sm:pb-28 sm:pt-24">
          <div {...revela()} className="mx-auto max-w-[760px] text-center">
            <Tilo src={tiloPulando} largura={319} altura={440} sombra className="velo-pulinho mx-auto mb-6 h-[96px] lg:mb-8 lg:h-[128px]" />
            <h2 className={`${TITULO} text-[clamp(40px,5.4vw,76px)] leading-[1]`}>Sua primeira venda começa aqui</h2>
            <p className="mx-auto mt-5 max-w-[520px] text-[17px] leading-[1.55] text-[#5B5F68] sm:text-[18px]">
              Crie sua conta com o Google ou com o seu e-mail e veja o catálogo por dentro.
            </p>
            <div className="mx-auto mt-8 flex max-w-[464px] justify-center text-left">
              <FormularioEmail rotulo="Criar conta" aoEnviar={(email) => enviarEmail("cta_final_signup_click", email)} />
            </div>
          </div>
        </section>

        {/* ───────── Rodapé ───────── */}
        <footer className="border-t border-black/10 px-5 pb-10 pt-12 sm:px-8">
          <div className="mx-auto flex max-w-[1260px] flex-col gap-8 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <VeloLogo />
              <p className="mt-4 max-w-[360px] text-[14px] leading-[1.6] text-[#5B5F68]">
                Produtos de fornecedores brasileiros e anúncios prontos para vender no Mercado Livre, sem estoque.
              </p>
            </div>
            <nav aria-label="Rodapé" className="grid grid-cols-2 gap-x-10 gap-y-1 text-[14px]">
              <Link to="/ajuda" className="inline-flex min-h-[36px] items-center hover:text-black/60">Central de Ajuda</Link>
              <Link to="/termos-de-servico" className="inline-flex min-h-[36px] items-center hover:text-black/60">Termos de serviço</Link>
              <button type="button" onClick={() => irPara("perguntas-frequentes")} className="inline-flex min-h-[36px] items-center text-left hover:text-black/60">
                Perguntas frequentes
              </button>
              <Link to="/politica-de-privacidade" className="inline-flex min-h-[36px] items-center hover:text-black/60">Política de privacidade</Link>
              <button
                type="button"
                onClick={() => {
                  if (!logado) void registrarEvento("cta_header_login_click");
                  navigate(logado ? "/dashboard" : "/login");
                }}
                className="inline-flex min-h-[36px] items-center text-left hover:text-black/60"
              >
                {logado ? "Ir para o painel" : "Entrar"}
              </button>
              <Link to="/ajuda/reembolso" className="inline-flex min-h-[36px] items-center hover:text-black/60">Reembolso</Link>
            </nav>
          </div>
          <p className="mx-auto mt-10 max-w-[1260px] text-[13px] text-black/50">© {new Date().getFullYear()} Velo. Apenas venda.</p>
        </footer>
      </div>
    </main>
  );
}

/*
  Imagem do hero (15/12/2026, mandada pelo dono): cartão de produto + frasco saindo da
  caixa. PNG com fundo transparente (sombra mantida), pedido do dono, para a trama do
  hero aparecer por trás sem retângulo. Fonte em `public/hero-produto-caixa-transparente.png`
  (1152×864); servidas as versões de 1022 e 686 px em `public/landing/`.
*/
function ComposicaoDoHero() {
  return (
    <img
      src="/landing/hero-produto-caixa-v3-1022.png"
      srcSet="/landing/hero-produto-caixa-v3-686.png 686w, /landing/hero-produto-caixa-v3-1022.png 1022w"
      sizes="(min-width: 1024px) 511px, 100vw"
      alt="Produto do catálogo saindo da caixa, pronto para ser vendido"
      width={1022}
      height={766}
      loading="eager"
      decoding="async"
      className="mx-auto block h-auto w-full max-w-[511px]"
    />
  );
}

/*
  O Tilo (urso de boina) desenhado como ícone de traço, no mesmo estilo dos ícones
  lucide da fileira "Você não começa sozinho" (24×24, traço currentColor). O
  preenchimento branco das peças esconde as linhas que ficam por trás (orelha atrás
  da cabeça, cabeça atrás da boina).
*/
function IconeTilo({ className = "", strokeWidth = 1.25 }: { className?: string; strokeWidth?: number; "aria-hidden"?: "true" }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      <circle cx="5.4" cy="10.2" r="2.3" fill="#fff" />
      <ellipse cx="12" cy="14.6" rx="7.2" ry="6.6" fill="#fff" />
      <path d="M7 9.7C7.2 6.5 10.4 4.6 14.2 4.7c3.9.1 6.5 1.9 6.1 3.9-.4 1.8-3.8 2.6-7.6 2.4-2.9-.1-5.3-.5-5.7-1.3Z" fill="#fff" />
      <path d="M14.4 4.7l.4-1.5" />
      <circle cx="9.4" cy="13.6" r=".55" fill="currentColor" stroke="none" />
      <circle cx="14.6" cy="13.6" r=".55" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="16.6" rx="2.3" ry="1.7" />
      <ellipse cx="12" cy="16" rx=".75" ry=".5" fill="currentColor" stroke="none" />
    </svg>
  );
}

/*
  Tilo, o mascote da Velo, nos pontos da landing que pedem um rosto (15/12/2026):
  em ícone de traço (`IconeTilo`) em "Você não começa sozinho", tímido ao lado das
  perguntas e pulando na chamada final. Só a imagem (WebP sem fundo, ~18 KB): o
  `MascoteVelo` puxa o framer-motion, pesado demais para a landing no 4G.
*/
function Tilo({ src, largura, altura, className = "", sombra = false }: { src: string; largura: number; altura: number; className?: string; sombra?: boolean }) {
  return (
    <span aria-hidden="true" className={`relative block w-fit ${className}`}>
      <img src={src} alt="" width={largura} height={altura} loading="lazy" decoding="async" draggable={false} className="relative z-[1] block h-full w-auto select-none" />
      {sombra && (
        <span className="absolute -bottom-[4%] left-1/2 h-[8%] w-[70%] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(30,58,138,0.2),rgba(30,58,138,0.06)_60%,transparent)]" />
      )}
    </span>
  );
}

/*
  Esteira da prova social, no ritmo da faixa de logos da referência: caixas de 210×90
  (160×72 no celular), 24px entre elas, passando em loop a 29,4 s por volta. A lista é
  repetida até passar da largura da tela; a segunda metade é cópia (aria-hidden) para o
  loop não ter emenda. Para quem pede menos movimento, fica parada e quebra em linhas.
*/
type ItemDaEsteira = { icone: ReactNode; destaque: string; legenda: string; numero?: boolean };

/* Bandeira do Brasil pequena, para o item "100% Brasil" da esteira. */
function BandeiraDoBrasil() {
  return (
    <svg viewBox="0 0 28 20" width="28" height="20" aria-hidden="true" className="rounded-[3px]">
      <rect width="28" height="20" fill="#009C3B" />
      <path d="M14 2.6 25.4 10 14 17.4 2.6 10Z" fill="#FFDF00" />
      <circle cx="14" cy="10" r="4.6" fill="#002776" />
      <path d="M9.6 9.1c2.9-.5 6.1.1 8.7 1.6" stroke="#fff" strokeWidth="0.9" fill="none" />
    </svg>
  );
}

/*
  Esteira de provas (no lugar das logos da referência): cada item é um ícone num
  círculo cinza-claro + destaque + legenda, em linha. Roda sempre, da esquerda para
  a direita, a ~55px por segundo; para quando o mouse passa por cima e fica parada
  para quem pede menos movimento. As pontas somem num degradê branco.
  Só fatos reais da Velo: números do banco/da operação e o que a plataforma faz.
*/
function EsteiraDeProvas({ itens }: { itens: ItemDaEsteira[] }) {
  const volta = [...itens, ...itens];
  const lista = (copia: boolean) => (
    <ul
      aria-hidden={copia || undefined}
      className="flex shrink-0 items-center gap-10 pr-10 motion-reduce:flex-wrap motion-reduce:justify-center lg:gap-14 lg:pr-14"
    >
      {volta.map((item, i) => (
        <li
          key={i}
          aria-hidden={(!copia && i >= itens.length) || undefined}
          className={`flex shrink-0 items-center gap-3.5 text-black ${!copia && i >= itens.length ? "motion-reduce:hidden" : ""} ${
            copia ? "motion-reduce:hidden" : ""
          }`}
        >
          <span aria-hidden="true" className="grid size-12 shrink-0 place-items-center rounded-full bg-[#F3F3F1] text-black lg:size-14">
            {item.icone}
          </span>
          <span className="flex flex-col">
            <span
              className={
                item.numero
                  ? `${FONTE_TITULO} whitespace-nowrap text-[24px] font-[360] leading-none tracking-[-0.02em] lg:text-[30px]`
                  : "whitespace-nowrap text-[17px] font-semibold leading-none tracking-[-0.015em] lg:text-[20px]"
              }
            >
              {item.destaque}
            </span>
            <span className="mt-1.5 whitespace-nowrap text-[13px] leading-none text-black/55 lg:text-[14px]">{item.legenda}</span>
          </span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className="group relative mt-8 flex overflow-hidden py-2 [mask-image:linear-gradient(to_right,transparent,black_6%,black_94%,transparent)] lg:mt-12">
      <div className="flex shrink-0 animate-[velo-logo-marquee_70s_linear_infinite_reverse] group-hover:[animation-play-state:paused] motion-reduce:w-full motion-reduce:animate-none">
        {lista(false)}
        {lista(true)}
      </div>
    </div>
  );
}

/*
  Campo de e-mail em pílula com o botão embutido + linha legal (modelo da referência).
  Logado, vira só o botão para o painel.
*/
function FormularioEmail({ rotulo, aoEnviar }: { rotulo: string; aoEnviar: (email: string) => void }) {
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState(false);
  const id = useId();
  const botaoRef = useRef<HTMLButtonElement>(null);
  // Onde o dedo/mouse tocou o botão, para a água nascer ali (Enter no campo: nasce no meio).
  const toque = useRef<{ clientX: number; clientY: number } | null>(null);

  const enviar = (event: FormEvent) => {
    event.preventDefault();
    const limpo = email.trim();
    // Vazio segue para o cadastro; digitado errado pede para corrigir.
    if (limpo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpo)) {
      setErro(true);
      return;
    }
    const espera = botaoRef.current ? espalharAgua(botaoRef.current, toque.current) : 0;
    toque.current = null;
    if (espera !== null) window.setTimeout(() => aoEnviar(limpo), espera);
  };

  return (
    <form onSubmit={enviar} noValidate className="w-full max-w-[464px]">
      <label htmlFor={id} className="sr-only">Seu e-mail</label>
      <div
        className={`flex h-14 items-center rounded-full border bg-white p-1 transition focus-within:border-black/40 ${
          erro ? "border-[#DC2626]" : "border-black/15"
        }`}
      >
        <input
          id={id}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (erro) setErro(false);
          }}
          placeholder="Digite seu e-mail"
          aria-invalid={erro}
          aria-describedby={`${id}-nota`}
          className="h-full min-w-0 flex-1 bg-transparent pl-5 text-[16px] text-black outline-none placeholder:text-black"
        />
        <button
          ref={botaoRef}
          type="submit"
          onPointerDown={(evento) => {
            toque.current = { clientX: evento.clientX, clientY: evento.clientY };
          }}
          className="relative isolate inline-flex h-12 shrink-0 items-center overflow-hidden rounded-full bg-black px-5 text-[16px] font-[550] text-white transition hover:bg-[#262626] active:scale-[0.98] sm:px-6"
        >
          {rotulo}
        </button>
      </div>
      <p id={`${id}-nota`} className={`mt-4 text-[13px] leading-[1.45] sm:text-[14px] ${erro ? "text-[#DC2626]" : "text-black/60"}`}>
        {erro ? (
          "Confira o e-mail digitado."
        ) : (
          <>
            Ao continuar, você aceita os{" "}
            <Link to="/termos-de-servico" className="underline underline-offset-2 hover:text-black">Termos</Link> e a{" "}
            <Link to="/politica-de-privacidade" className="underline underline-offset-2 hover:text-black">Política de privacidade</Link>.
          </>
        )}
      </p>
    </form>
  );
}

/*
  Animação da landing (15/12/2026). As regras ficam no index.css (`velo-entra*`,
  `[data-revela]`); aqui só o atraso de cada peça e o observador que marca o que entrou
  na tela. Nada de biblioteca: o framer-motion é pesado demais para o 4G.
*/
const atraso = (ms: number) => ({ "--atraso": `${ms}ms` }) as CSSProperties;

const revela = (ms = 0) => ({ "data-revela": "", style: atraso(ms) });

function useRevelarAoRolar() {
  const ref = useRef<HTMLElement>(null);

  // Antes da 1ª pintura, para nada aparecer e sumir em seguida.
  useLayoutEffect(() => {
    const main = ref.current;
    if (!main || !("IntersectionObserver" in window)) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    main.setAttribute("data-anima", "");

    const observador = new IntersectionObserver(
      (entradas) => {
        for (const entrada of entradas) {
          if (!entrada.isIntersecting) continue;
          entrada.target.setAttribute("data-visivel", "");
          observador.unobserve(entrada.target);
        }
      },
      // Dispara um pouco antes do pé da tela, para a peça já estar subindo quando é lida.
      { rootMargin: "0px 0px -8% 0px", threshold: 0.12 },
    );
    main.querySelectorAll("[data-revela]").forEach((el) => observador.observe(el));
    return () => observador.disconnect();
  }, []);

  return ref;
}

/*
  Clique nos botões pretos (15/12/2026, 3ª versão): tinta branca derramada a partir do
  toque, até cobrir o botão. Um <svg class="velo-tinta"> com:
  - a poça: 4 círculos girando em volta do toque, que crescem devagar no começo, rápido
    no meio e assentam no fim (a borda ondula porque eles não ficam concêntricos);
  - 6 gotas que escorrem para fora com 2 gotinhas de rastro cada, como respingo;
  - o filtro "gooey" (desfoque + corte de opacidade), que funde tudo numa mancha só com
    borda líquida.
  Animado por requestAnimationFrame mexendo só em cx/cy/r (área pequena, leve no celular).
  No fim entra um retângulo cheio, para o botão ficar 100% branco. Devolve quantos ms
  esperar antes de navegar, ou `null` se o botão já está no meio do efeito.
*/
const DURACAO_TINTA_MS = 1050;
// Aos 950 ms a tinta já cobriu o botão: aí a página segue.
const ESPERA_AGUA_MS = 950;
const SVG_NS = "http://www.w3.org/2000/svg";

const suaveEntraSai = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const suaveSai = (t: number) => 1 - (1 - t) ** 3;
const limitar = (t: number) => Math.min(1, Math.max(0, t));

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, atributos: Record<string, string | number>) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [nome, valor] of Object.entries(atributos)) el.setAttribute(nome, String(valor));
  return el;
}

function espalharAgua(botao: HTMLElement, toque: { clientX: number; clientY: number } | null): number | null {
  if (botao.hasAttribute("data-agua")) return null;
  botao.setAttribute("data-agua", "");

  const caixa = botao.getBoundingClientRect();
  const w = caixa.width;
  const h = caixa.height;
  // Teclado (Enter/espaço) chega com coordenada 0,0 ou fora do botão: nasce no meio.
  const dentro =
    toque && toque.clientX >= caixa.left && toque.clientX <= caixa.right && toque.clientY >= caixa.top && toque.clientY <= caixa.bottom;
  const x = dentro ? toque.clientX - caixa.left : w / 2;
  const y = dentro ? toque.clientY - caixa.top : h / 2;
  // Até o canto mais distante, com folga pela borda que o filtro come.
  const raio = Math.hypot(Math.max(x, w - x), Math.max(y, h - y)) * 1.15;

  const id = `velo-tinta-${Math.random().toString(36).slice(2, 9)}`;
  const svg = svgEl("svg", { class: "velo-tinta", width: w, height: h, viewBox: `0 0 ${w} ${h}`, "aria-hidden": "true" });
  const filtro = svgEl("filter", { id, filterUnits: "userSpaceOnUse", x: -w, y: -h, width: w * 3, height: h * 3, "color-interpolation-filters": "sRGB" });
  filtro.append(
    svgEl("feGaussianBlur", { in: "SourceGraphic", stdDeviation: Math.max(3.5, h / 9) }),
    // Tudo branco; opacidade multiplicada e cortada: o desfoque vira borda líquida nítida.
    svgEl("feColorMatrix", { values: "0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 26 -11" }),
  );
  const defs = svgEl("defs", {});
  defs.append(filtro);
  const grupo = svgEl("g", { filter: `url(#${id})`, fill: "#fff" });
  svg.append(defs, grupo);
  botao.appendChild(svg);

  const encher = () => grupo.parentNode && svg.appendChild(svgEl("rect", { x: 0, y: 0, width: w, height: h, fill: "#fff" }));
  const limpar = () => {
    svg.remove();
    botao.removeAttribute("data-agua");
  };
  // Se a página não sair (ex.: navegação cancelada), o botão volta ao normal.
  window.setTimeout(limpar, DURACAO_TINTA_MS + 1500);

  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    encher();
    return 0;
  }

  const poca = Array.from({ length: 4 }, (_, k) => {
    const c = svgEl("circle", { cx: x, cy: y, r: 0 });
    grupo.appendChild(c);
    return { c, fase: (k * Math.PI) / 2 };
  });
  const gotas = Array.from({ length: 6 }, (_, k) => {
    const angulo = (k / 6) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
    const rastro = [0.45, 0.72].map(() => {
      const c = svgEl("circle", { cx: x, cy: y, r: 0 });
      grupo.appendChild(c);
      return c;
    });
    const c = svgEl("circle", { cx: x, cy: y, r: 0 });
    grupo.appendChild(c);
    return {
      c,
      rastro,
      angulo,
      alcance: raio * (0.5 + Math.random() * 0.4),
      rMax: h * (0.2 + Math.random() * 0.12),
      atraso: Math.random() * 0.12,
    };
  });

  const inicio = performance.now();
  const quadro = (agora: number) => {
    if (!svg.isConnected) return;
    const t = limitar((agora - inicio) / DURACAO_TINTA_MS);

    /*
      Poça: uma gota aparece já no toque (cresce até ~meia altura do botão em 0,2 s, para
      o clique responder na hora); depois a mancha se solta no meio e assenta no fim. Os
      centros giram em volta do toque e a borda ondula.
    */
    const R = Math.max(h * 0.55 * suaveSai(limitar(t / 0.18)), raio * suaveEntraSai(t));
    const desvio = R * 0.16 * (1 - t);
    poca.forEach(({ c, fase }, k) => {
      const giro = fase + t * 4.2;
      c.setAttribute("cx", String(x + Math.cos(giro) * desvio));
      c.setAttribute("cy", String(y + Math.sin(giro) * desvio * 0.8));
      c.setAttribute("r", String(R * (0.86 + 0.06 * Math.sin(t * 8 + k * 1.7))));
    });

    // Gotas: escorrem rápido para fora e param; o rastro liga cada gota à poça.
    gotas.forEach((g) => {
      const tg = limitar((t - g.atraso) / 0.7);
      const d = g.alcance * suaveSai(tg);
      const r = g.rMax * Math.min(1, tg * 2.5);
      const cos = Math.cos(g.angulo);
      const sen = Math.sin(g.angulo);
      g.c.setAttribute("cx", String(x + cos * d));
      g.c.setAttribute("cy", String(y + sen * d));
      g.c.setAttribute("r", String(r));
      g.rastro.forEach((c, k) => {
        const f = k === 0 ? 0.45 : 0.72;
        c.setAttribute("cx", String(x + cos * d * f));
        c.setAttribute("cy", String(y + sen * d * f));
        c.setAttribute("r", String(r * (k === 0 ? 0.62 : 0.78)));
      });
    });

    if (t < 1) window.requestAnimationFrame(quadro);
    else encher();
  };
  window.requestAnimationFrame(quadro);

  return ESPERA_AGUA_MS;
}

/* Celular (abaixo do `sm` do Tailwind): troca a página inteira pela `LandingCelular`. */
function useEhCelular() {
  const consulta = "(max-width: 639.98px)";
  const [ehCelular, setEhCelular] = useState(() => typeof window !== "undefined" && window.matchMedia(consulta).matches);
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const mudou = () => setEhCelular(mq.matches);
    mq.addEventListener("change", mudou);
    return () => mq.removeEventListener("change", mudou);
  }, []);
  return ehCelular;
}

/* Largura do desktop da landing (breakpoint `lg` do Tailwind). Decide onde a esteira fica. */
function useEhDesktop() {
  const consulta = "(min-width: 1024px)";
  const [ehDesktop, setEhDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia(consulta).matches);
  useEffect(() => {
    const mq = window.matchMedia(consulta);
    const mudou = () => setEhDesktop(mq.matches);
    mq.addEventListener("change", mudou);
    return () => mq.removeEventListener("change", mudou);
  }, []);
  return ehDesktop;
}
