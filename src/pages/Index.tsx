import { tipoDeTrafegoAtual } from "@/lib/tipoDeTrafego";
import { type CSSProperties, FormEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import tiloPulando from "@/assets/mascote/pulando.webp";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ImagemResponsiva } from "@/components/landing/ImagemResponsiva";
import LandingCelular from "@/components/landing/LandingCelular";
import { CabecalhoVitrine } from "@/components/landing/CabecalhoVitrine";
import { ConversaComTilo } from "@/components/landing/ConversaComTilo";
import { TopoVitrine } from "@/components/landing/TopoVitrine";
import { Avaliacoes, type Avaliacao } from "@/components/landing/Avaliacoes";
import { PesquisaDeProdutos } from "@/components/landing/PesquisaDeProdutos";
import { FaixaDaVelo, TresPassos } from "@/components/landing/TresPassos";
import { DEPOIMENTO_EM_AUDIO } from "@/components/vender/depoimentoEmAudio";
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

  30/12/2026: o topo (tablet e desktop) passou para o desenho da tradelle.io/pt, com as
  telas do painel em leque (`TopoVitrine`), os três passos logo abaixo (`TresPassos`),
  a pesquisa de produtos (`PesquisaDeProdutos`) as avaliações (`Avaliacoes`) e a IA (`ConversaComTilo`). O dono vai trocar as outras seções aos poucos, na mesma linha.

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
  Depoimentos reais, com autorização. A landing do celular mostra o primeiro; o tablet e o
  desktop mostram todos em `Avaliacoes`: o primeiro em destaque, os outros em cartões.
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

/** Só a landing do celular mostra (30/12/2026): no tablet e no desktop entrou `ConversaComTilo`. */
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
    resposta: "Criar a conta não tem custo. Para abrir o painel, você escolhe um plano mensal, sem fidelidade, e vê o valor antes de qualquer pagamento. Se não gostar, tem 7 dias de garantia.",
  },
  {
    pergunta: "Quem cuida do envio?",
    resposta: "O fornecedor. Quando sai uma venda no Mercado Livre, o pedido aparece no seu painel; você confirma e o fornecedor embala e envia.",
  },
];

/** O setor de avaliações do desktop: as mesmas pessoas de `DEPOIMENTOS`, com o áudio de quem mandou. */
const AVALIACOES: Avaliacao[] = DEPOIMENTOS.map((d) =>
  d.nome === DEPOIMENTO_EM_AUDIO.nome ? { ...d, destaque: "minhas vendas começaram", audio: DEPOIMENTO_EM_AUDIO } : d,
);

/* ───────── Peças pequenas ───────── */

/*
  Títulos em Inter de peso leve, medidos na referência (15/12/2026): h1 56px/1.08 peso 330,
  h2 28px peso 360, letter-spacing -0.01em. A Instrument Serif saiu da landing.
*/
const FONTE_TITULO = "[font-family:'Inter',ui-sans-serif,system-ui,sans-serif]";
const TITULO = `${FONTE_TITULO} font-[360] text-black tracking-[-0.01em]`;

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
        p_trafego: tipoDeTrafegoAtual(),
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
    // overflow-x-clip (e não hidden): com hidden o cabeçalho não fica preso no alto.
    <main
      ref={mainRef}
      data-velo-flat-buttons
      className="relative min-h-screen overflow-x-clip bg-white text-[#16181D] [font-family:'Inter',ui-sans-serif,system-ui,sans-serif]"
    >
      {/* ───────── Faixa + cabeçalho com menus: ver `CabecalhoVitrine` ───────── */}
      <CabecalhoVitrine
        logo={<VeloLogo />}
        solido={headerSolido}
        logado={logado}
        aoComecar={() => comecar("cta_primary_click")}
        aoEntrar={() => {
          void registrarEvento("cta_header_login_click");
          navigate("/login");
        }}
        irPara={irPara}
      />

      <div className="relative">
        {/* ───────── Hero: ver `TopoVitrine` ───────── */}
        <TopoVitrine
          largo={ehDesktop}
          rotuloDoBotao={logado ? "Ir para o painel" : "Começar agora"}
          lojistasAtivos={lojistasAtivos}
          vendasMes={VENDAS_MES_LOJISTAS}
          aoComecar={() => comecar("cta_hero_signup_click")}
        />

        {/* ───────── Faixa fina + três passos + cartão com foto: ver `TresPassos` ───────── */}
        <FaixaDaVelo />
        <TresPassos
          revela={revela}
          rotuloDoBotao={logado ? "Ir para o painel" : "Começar agora"}
          aoComecar={() => comecar("cta_primary_click")}
        />

        {/* ───────── Pesquisa de produtos: ver `PesquisaDeProdutos` ───────── */}
        <PesquisaDeProdutos
          revela={revela}
          rotuloDoBotao={logado ? "Ir para o painel" : "Começar agora"}
          aoComecar={() => comecar("cta_primary_click")}
        />

        {/* ───────── Avaliações de clientes (ver `Avaliacoes`) ───────── */}
        <Avaliacoes revela={revela} avaliacoes={AVALIACOES} />

        {/* ───────── IA (ver `ConversaComTilo`) ───────── */}
        <ConversaComTilo revela={revela} />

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
              <Link to="/ajuda/primeiros-passos" className="inline-flex min-h-[36px] items-center hover:text-black/60">Primeiros passos</Link>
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
  Tilo, o mascote da Velo, nos pontos da landing que pedem um rosto (15/12/2026):
  pulando na chamada final (o rosto dele nos cartões é o `RostoDoTilo`). Só a imagem (WebP sem fundo, ~18 KB): o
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

/* Largura do desktop da landing (breakpoint `lg` do Tailwind). */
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
