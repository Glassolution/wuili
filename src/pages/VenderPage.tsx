/*
  Página de vendas /vender (01/12/2026, pedido do dono): funil em etapas para
  quem chega pelo Meta Ads ou pela bio do Instagram. Uma tela por vez, só logo e
  voltar no topo. Termina em dois planos (Base e Pro);
  o botão leva ao cadastro e, com a conta criada, direto ao checkout do plano.

  Etapas em `src/components/vender/EtapasDoFunil.tsx`; vídeo da VSL em
  `src/components/vender/videoDaVsl.ts`; medição em `src/lib/funilVender.ts`.
*/
import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { VeloLogo } from "@/components/VeloLogo";
import {
  EtapaAbertura,
  EtapaAntesDepois,
  EtapaCaminhos,
  EtapaComoFunciona,
  EtapaNaoPrecisa,
  EtapaVideo,
  type NumerosReais,
} from "@/components/vender/EtapasDoFunil";
import { EtapaConversa } from "@/components/vender/ConversaNoChat";
import { EtapaBeneficios } from "@/components/vender/BeneficiosDaVelo";
import { EtapaCrescimento } from "@/components/vender/CrescimentoDoModelo";
import { EtapaResgate } from "@/components/vender/ResgateDoVoucher";
import { EtapaRecebe } from "@/components/vender/OQueVoceRecebe";
import { EtapaAssinatura } from "@/components/vender/AssinaturaDaVelo";
import { temVideoDaVsl } from "@/components/vender/videoDaVsl";
import { useLandingStats } from "@/hooks/useLandingStats";
import { useNumerosDoFunil } from "@/hooks/useNumerosDoFunil";
import { cadastroComPlano, entrarComPlano, medirEscolhaDoPlano, medirEtapaDoFunil } from "@/lib/funilVender";
import { marcarFunilVisto } from "@/lib/entradaDoFunil";
import { marcarEscolhaNoFunil } from "@/lib/compraPeloFunil";
import type { VeloPaidPlanId } from "@/lib/planPricing";

type IdDaEtapa = "abertura" | "video" | "conversa" | "crescimento" | "beneficios" | "resgate" | "recebe" | "nao-precisa" | "caminhos" | "como-funciona" | "antes-depois" | "planos";

const CHAVE_DA_ETAPA = "velo_vender_etapa";

/* O mesmo piso da landing (Index.tsx, LOJISTAS_ATIVOS_PISO), informado pela operação em 17/11/2026. */
const LOJISTAS_ATIVOS_PISO = 1250;

/* Variantes com `custom`: quem está saindo usa a direção nova (avançar ou voltar). */
const VARIANTES = {
  entra: (direcao: number) => ({ opacity: 0, x: 24 * direcao }),
  centro: { opacity: 1, x: 0 },
  sai: (direcao: number) => ({ opacity: 0, x: -24 * direcao }),
};
const VARIANTES_PARADAS = { entra: { opacity: 0 }, centro: { opacity: 1 }, sai: { opacity: 0 } };

const lerEtapaGuardada = (): IdDaEtapa | null => {
  try {
    return (window.sessionStorage.getItem(CHAVE_DA_ETAPA) as IdDaEtapa | null) ?? null;
  } catch {
    return null;
  }
};

const VenderPage = () => {
  const navigate = useNavigate();
  const semMovimento = useReducedMotion();
  const { produtos, assinantesAtivos } = useLandingStats();
  const { numeros: vendas, carregando: carregandoVendas } = useNumerosDoFunil();

  // Sem vídeo configurado, a etapa da VSL só aparece no `npm run dev`.
  const etapas = useMemo<IdDaEtapa[]>(
    () =>
      [
        "abertura",
        // Clicou em Iniciar, cai na VSL; depois a quebra de crença com o resultado do mês (pedido do dono, 01/12/2026).
        ...(temVideoDaVsl() || import.meta.env.DEV ? (["video"] as const) : []),
        "nao-precisa",
        "caminhos",
        // Conversa com o Tilo antes do passo a passo: conexão (pedido do dono, 01/12/2026).
        "conversa",
        "crescimento",
        "beneficios",
        // Resgate do voucher de 30% (pedido do dono, 01/12/2026).
        "resgate",
        // O que a pessoa recebe ao assinar, com a foto do Fabio (pedido do dono, 01/12/2026).
        "recebe",
        "como-funciona",
        "antes-depois",
        "planos",
      ] as IdDaEtapa[],
    [],
  );

  const [indice, setIndice] = useState(() => {
    const guardada = typeof window === "undefined" ? null : lerEtapaGuardada();
    const posicao = guardada ? etapas.indexOf(guardada) : -1;
    return posicao > 0 ? posicao : 0;
  });
  const [direcao, setDirecao] = useState(1);
  const etapa = etapas[indice];

  const numeros: NumerosReais = {
    lojistas: Math.max(LOJISTAS_ATIVOS_PISO, assinantesAtivos !== null ? Math.floor(assinantesAtivos / 50) * 50 : 0),
    produtos,
  };

  // Viu o funil: nas próximas visitas, quem vem do Meta fica na landing (entradaDoFunil.ts).
  useEffect(() => marcarFunilVisto(), []);

  useEffect(() => {
    const tituloAnterior = document.title;
    document.title = "Velo | Venda no Mercado Livre sem ter estoque";
    return () => {
      document.title = tituloAnterior;
    };
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(CHAVE_DA_ETAPA, etapa);
    } catch {
      // Sem storage: o funil só não lembra a etapa num recarregamento.
    }
    medirEtapaDoFunil(indice + 1, etapa);
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [etapa, indice]);

  const avancar = () => {
    setDirecao(1);
    setIndice((atual) => Math.min(atual + 1, etapas.length - 1));
  };

  const voltar = () => {
    setDirecao(-1);
    setIndice((atual) => Math.max(atual - 1, 0));
  };

  const escolherPlano = (plano: VeloPaidPlanId) => {
    medirEscolhaDoPlano(plano);
    // Depois de pagar, quem veio do funil vai direto ao painel, sem o quiz do cadastro.
    marcarEscolhaNoFunil();
    navigate(cadastroComPlano(plano));
  };

  const largura = etapa === "planos" ? "max-w-[860px]" : "max-w-[520px]";
  // A conversa ocupa a tela toda, como um chat aberto no celular: sem voltar e sem logo (pedido do dono, 01/12/2026).
  const telaDeChat = etapa === "conversa";
  // Crescimento: tela escura, também sem o topo (modelo da página de exemplo, 01/12/2026).
  // A assinatura final também é escura (modelo da página de exemplo, 01/12/2026).
  const telaEscura = etapa === "crescimento" || etapa === "planos";
  // Resgate do voucher: tela azul cheia, sem o topo (modelo da página de exemplo, 01/12/2026).
  const telaDoVoucher = etapa === "resgate";
  const semTopo = telaDeChat || telaEscura || telaDoVoucher;

  const conteudo = (() => {
    switch (etapa) {
      case "abertura":
        return <EtapaAbertura numeros={numeros} vendas={vendas} carregando={carregandoVendas} aoAvancar={avancar} />;
      case "video":
        return <EtapaVideo aoAvancar={avancar} />;
      case "nao-precisa":
        return <EtapaNaoPrecisa numeros={numeros} vendas={vendas} aoAvancar={avancar} />;
      case "caminhos":
        return <EtapaCaminhos aoAvancar={avancar} />;
      case "conversa":
        return <EtapaConversa aoAvancar={avancar} />;
      case "crescimento":
        return <EtapaCrescimento numeros={numeros} vendas={vendas} aoAvancar={avancar} />;
      case "beneficios":
        return <EtapaBeneficios aoAvancar={avancar} />;
      case "resgate":
        return <EtapaResgate aoAvancar={avancar} />;
      case "recebe":
        return <EtapaRecebe aoAvancar={avancar} />;
      case "como-funciona":
        return <EtapaComoFunciona aoAvancar={avancar} />;
      case "antes-depois":
        return <EtapaAntesDepois aoAvancar={avancar} />;
      case "planos":
        return <EtapaAssinatura aoEscolher={escolherPlano} linkEntrar={entrarComPlano("pro")} />;
    }
  })();

  return (
    // data-velo-flat-buttons: botões chapados (sem o relevo global do index.css), como na landing.
    <main
      data-velo-flat-buttons
      className={`relative flex min-h-[100svh] flex-col text-[#111111] transition-colors duration-300 [font-family:'Inter',ui-sans-serif,system-ui,sans-serif] ${
        telaDeChat
          ? "bg-[#E4ECE2]"
          : telaEscura
            ? "bg-[#0E100D]"
            : telaDoVoucher
              ? "bg-[#2563EB] bg-[radial-gradient(120%_70%_at_50%_0%,#3B82F6_0%,#2563EB_55%,#1D4ED8_100%)]"
              : "bg-[#F4F3EF]"
      }`}
    >
      <header className={`sticky top-0 z-20 bg-[#F4F3EF]/90 backdrop-blur-md ${semTopo ? "hidden" : ""}`}>
        <div className={`mx-auto w-full ${largura} px-5 py-2 transition-[max-width] duration-300`}>
          <div className="flex h-11 items-center justify-between">
            {indice > 0 ? (
              <button
                type="button"
                onClick={voltar}
                aria-label="Voltar para a etapa anterior"
                className="-ml-2.5 flex h-11 w-11 items-center justify-center rounded-full text-[#111111] outline-none transition-colors hover:bg-black/[0.05] focus-visible:ring-2 focus-visible:ring-[#2563EB]"
              >
                <ArrowLeft className="h-5 w-5" strokeWidth={2} />
              </button>
            ) : (
              <span className="w-11" />
            )}
            <Link to="/" aria-label="Velo, página inicial" className="flex min-h-[44px] items-center">
              <VeloLogo size="sm" variant="dark" />
            </Link>
            <span className="w-11" />
          </div>
        </div>
      </header>

      <div
        className={`relative mx-auto flex w-full ${largura} flex-1 flex-col ${
          telaDeChat ? "sm:px-5 sm:py-8" : telaEscura || telaDoVoucher ? "px-5 pb-6 pt-8 sm:pt-12" : "px-5 pb-8 pt-6 sm:pt-10"
        }`}
      >
        <AnimatePresence mode="wait" initial={false} custom={direcao}>
          <motion.section
            key={etapa}
            custom={direcao}
            variants={semMovimento ? VARIANTES_PARADAS : VARIANTES}
            initial="entra"
            animate="centro"
            exit="sai"
            transition={{ duration: semMovimento ? 0.15 : 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-1 flex-col"
          >
            {conteudo}
          </motion.section>
        </AnimatePresence>
      </div>
    </main>
  );
};

export default VenderPage;
