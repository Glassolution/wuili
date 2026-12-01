/*
  Nota de atualização da Velo v2 (01/12/2026, pedido do dono; modelo de modal
  "Your invite is created!" que o dono mandou): cabeçalho azul com uma prévia do
  painel novo, título, abas "O que mudou" / "Em breve" e botão preto.

  Conteúdo e regra de quem vê: `src/lib/novidadesDaV2.ts`. Montado no
  `DashboardLayout` (celular e desktop); espera o onboarding fechar.
*/
import { useEffect, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Compass,
  Images,
  LayoutDashboard,
  Layers,
  type LucideIcon,
  PackageSearch,
  Sparkles,
  Store,
  Tag,
  WalletCards,
  X,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { VeloMark } from "@/components/VeloLogo";
import {
  deveMostrarNovidades,
  EM_BREVE,
  marcarNovidadesVistasNoAparelho,
  type Novidade,
  O_QUE_MUDOU,
  VERSAO_DAS_NOVIDADES,
} from "@/lib/novidadesDaV2";

const SUAVE = [0.22, 1, 0.36, 1] as const;

const ICONES: Record<Novidade["icone"], LucideIcon> = {
  painel: LayoutDashboard,
  tilo: Sparkles,
  variacoes: Layers,
  preco: Tag,
  planos: WalletCards,
  loja: Store,
  imagens: Images,
  catalogo: PackageSearch,
};

/** Prévia do painel novo dentro do cabeçalho azul (desenho, sem dados), no lugar do convite da referência. */
const PreviaDoPainel = () => (
  <div className="absolute bottom-0 left-1/2 top-[56px] w-[214px] sm:top-[38px] sm:w-[236px] -translate-x-1/2 overflow-hidden rounded-t-[24px] bg-white px-3.5 pt-4 text-center shadow-[0_-4px_24px_rgba(8,70,160,0.18)]">
    <span className="mx-auto flex w-fit items-center gap-1.5 rounded-full bg-[#EAF4FF] px-3 py-1.5 ring-1 ring-[#CFE3FF]">
      <VeloMark size={16} />
      <span className="text-[10.5px] font-bold text-[#1D4ED8]">Versão 2</span>
    </span>
    <p className="mt-2.5 text-[12.5px] font-bold text-[#111111]">A nova Velo</p>
    <p className="text-[9.5px] text-[#9A9A9A]">Painel, Tilo e planos</p>
    <ul className="mt-2.5 space-y-1.5">
      {[
        { Icone: LayoutDashboard, texto: "Painel novo" },
        { Icone: Sparkles, texto: "Tilo no Início" },
        { Icone: Layers, texto: "Anúncio com variações" },
      ].map(({ Icone, texto }) => (
        <li key={texto} className="flex items-center justify-center gap-1.5 text-[9.5px] text-[#6B6B6B]">
          <Icone className="h-2.5 w-2.5" strokeWidth={2.2} />
          {texto}
        </li>
      ))}
    </ul>
    {/* "Tela" do painel embaixo, no lugar do mapa da referência */}
    <div className="mt-3 flex h-[90px] gap-1.5 rounded-t-[10px] bg-[#EEF4FF] p-1.5 ring-1 ring-[#DCE7FB]">
      <div className="w-[44px] space-y-1 rounded-[6px] bg-white p-1">
        {[1, 0.7, 0.85, 0.6, 0.75].map((largura, i) => (
          <span
            key={i}
            className={`block h-[4px] rounded-full ${i === 0 ? "bg-[#2563EB]" : "bg-[#D5DBE7]"}`}
            style={{ width: `${largura * 100}%` }}
          />
        ))}
      </div>
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex items-center gap-1 rounded-[6px] bg-white px-1.5 py-1">
          <Sparkles className="h-2 w-2 text-[#2563EB]" />
          <span className="text-[7.5px] text-[#8A8F9C]">Pergunte ao Tilo…</span>
        </div>
        <div className="grid flex-1 grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="rounded-[5px] bg-white" />
          ))}
        </div>
      </div>
    </div>
  </div>
);

/** Novidades em pílulas curtas (o detalhe de cada uma fica no `title`), para o modal não esticar. */
const ListaDeNovidades = ({ itens, emBreve }: { itens: Novidade[]; emBreve?: boolean }) => (
  <ul className="mx-auto flex max-w-[400px] flex-wrap justify-center gap-2">
    {itens.map((item, i) => {
      const Icone = ICONES[item.icone];
      return (
        <motion.li
          key={item.titulo}
          title={item.texto}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: SUAVE, delay: 0.04 * i }}
          className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[13px] font-medium text-[#3A3A3A] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-black/[0.07]"
        >
          <Icone className={`h-3.5 w-3.5 ${emBreve ? "text-[#9A9A9A]" : "text-[#1D7BFF]"}`} strokeWidth={2.2} />
          {item.titulo}
        </motion.li>
      );
    })}
  </ul>
);

export default function NovidadesDaV2({ bloqueado = false }: { bloqueado?: boolean }) {
  const { user } = useAuth();
  const [aberto, setAberto] = useState(false);

  useEffect(() => {
    if (bloqueado || !deveMostrarNovidades(user)) return;
    // Um respiro depois de abrir o painel, para não brigar com a entrada da página.
    const espera = window.setTimeout(() => setAberto(true), 700);
    return () => window.clearTimeout(espera);
  }, [user, bloqueado]);

  const fechar = () => {
    setAberto(false);
    if (!user?.id) return;
    marcarNovidadesVistasNoAparelho(user.id);
    void supabase.auth.updateUser({ data: { novidades_vistas: VERSAO_DAS_NOVIDADES } }).catch(() => {
      // Sem rede: o aparelho já lembra; a conta grava na próxima vez.
    });
  };

  return <ModalDasNovidades aberto={aberto} aoFechar={fechar} />;
}

/** Só a tela do modal (sem a regra de quem vê), para o painel e para conferir o visual. */
export function ModalDasNovidades({ aberto, aoFechar: fechar }: { aberto: boolean; aoFechar: () => void }) {
  const semMovimento = useReducedMotion();
  const [aba, setAba] = useState<"mudou" | "breve">("mudou");

  useEffect(() => {
    if (!aberto) return;
    const aoTeclar = (evento: KeyboardEvent) => {
      if (evento.key === "Escape") fechar();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
    }, [aberto, fechar]);

  return (
    <AnimatePresence>
      {aberto && (
        <motion.div
          key="novidades"
          className="fixed inset-0 z-[120] flex items-end justify-center bg-[#0B1020]/45 p-3 backdrop-blur-[3px] sm:items-center sm:p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          onClick={fechar}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="novidades-titulo"
            onClick={(evento) => evento.stopPropagation()}
            initial={semMovimento ? { opacity: 0 } : { opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={semMovimento ? { opacity: 0 } : { opacity: 0, y: 18, scale: 0.98 }}
            transition={{ duration: 0.45, ease: SUAVE }}
            className="relative flex max-h-[calc(100svh-24px)] w-full max-w-[500px] flex-col overflow-y-auto rounded-[32px] bg-[#FCFCFC] p-3 shadow-[0_30px_80px_-30px_rgba(11,16,32,0.55),0_0_0_1px_rgba(0,0,0,0.05)]"
          >
            {/* Cabeçalho azul com a prévia do painel novo */}
            <div className="relative h-[240px] shrink-0 overflow-hidden rounded-[24px] bg-[linear-gradient(180deg,#0A8DFF_0%,#3FA6FF_45%,#A9D7FF_80%,#EAF6FF_100%)] sm:h-[264px]">
              <motion.div
                className="absolute inset-0"
                initial={semMovimento ? false : { y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                transition={{ duration: 0.6, ease: SUAVE, delay: 0.15 }}
              >
                <PreviaDoPainel />
              </motion.div>
              <button
                type="button"
                onClick={fechar}
                aria-label="Fechar novidades"
                className="absolute right-3.5 top-3.5 flex h-11 w-11 items-center justify-center rounded-full bg-[#1E86F5]/70 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35)] ring-1 ring-white/45 backdrop-blur-md outline-none transition-colors hover:bg-[#1E86F5]/90 focus-visible:ring-2 focus-visible:ring-white"
              >
                <X className="h-5 w-5" strokeWidth={2.4} />
              </button>
            </div>

            <div className="px-4 pb-4 pt-7 text-center">
              <h2 id="novidades-titulo" className="text-[25px] font-semibold leading-tight tracking-[-0.02em] text-[#2A2A2A]">
                A Velo ganhou uma versão nova! 🎉
              </h2>
              <p className="mx-auto mt-2.5 max-w-[310px] text-[15px] leading-[1.45] text-[#8A8A8A]">
                Preparamos a Velo v2 para você vender com mais facilidade.
              </p>

              {/* Abas, no lugar da linha do link da referência */}
              <div className="mx-auto mt-5 flex w-full max-w-[276px] rounded-[14px] bg-[#F5F5F5] p-1 ring-1 ring-black/[0.05]">
                {(
                  [
                    { id: "mudou", rotulo: "O que mudou" },
                    { id: "breve", rotulo: "Em breve" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setAba(item.id)}
                    aria-pressed={aba === item.id}
                    className={`relative flex-1 rounded-[10px] py-1.5 text-[13.5px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#2563EB] ${
                      aba === item.id ? "text-white" : "text-[#7A7A7A] hover:text-[#2A2A2A]"
                    }`}
                  >
                    {aba === item.id && (
                      <motion.span
                        layoutId="aba-das-novidades"
                        className="absolute inset-0 rounded-[10px] bg-[linear-gradient(180deg,#6CBBFF_0%,#2E90FF_100%)] shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_3px_10px_-3px_rgba(29,123,255,0.7)]"
                        transition={{ duration: 0.3, ease: SUAVE }}
                      />
                    )}
                    <span className="relative">{item.rotulo}</span>
                  </button>
                ))}
              </div>

              <div className="mt-4 min-h-[76px]">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div
                    key={aba}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.16 }}
                  >
                    {aba === "mudou" ? <ListaDeNovidades itens={O_QUE_MUDOU} /> : <ListaDeNovidades itens={EM_BREVE} emBreve />}
                  </motion.div>
                </AnimatePresence>
              </div>

              {/* Botão no modelo da referência: pílula escura, ícone à esquerda */}
              <motion.button
                type="button"
                onClick={fechar}
                whileTap={{ scale: 0.97 }}
                className="mx-auto mt-6 flex h-[50px] w-full max-w-[276px] items-center justify-center gap-2.5 rounded-[18px] bg-[linear-gradient(180deg,#3A3A3A_0%,#1E1E1E_100%)] text-[15.5px] font-medium text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_0_0_1px_rgba(0,0,0,0.6),0_8px_18px_-8px_rgba(0,0,0,0.6)] outline-none transition-[filter] hover:brightness-110 focus-visible:ring-4 focus-visible:ring-black/20"
              >
                <Compass className="h-[18px] w-[18px]" strokeWidth={2} />
                Explorar a nova Velo
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
