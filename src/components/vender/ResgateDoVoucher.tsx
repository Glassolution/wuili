/*
  Etapa "resgate do voucher" do /vender (01/12/2026, pedido do dono, modelo
  "Resgate seu voucher" → "Voucher resgatado!" da página de exemplo), no azul da Velo.

  Duas fases na mesma tela: o ticket fechado com "Resgatar agora" e, depois do
  toque, o ticket aberto com "44% OFF no Plano Pro" e confete. O voucher é real
  (cupom PRIMEIROACESSO: só o Plano Pro, R$ 49,90 na 1ª mensalidade, `VOUCHER_DO_FUNIL` em `src/lib/funilVender.ts`): o resgate
  guarda o código na aba e o checkout aplica na 1ª mensalidade.

  Fora da referência, pelas regras da Velo: nada de "restam X vouchers" nem
  "garanta até hoje 23:59" (escassez e prazo inventados).
*/
import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Sparkle } from "lucide-react";
import { VeloMark } from "@/components/VeloLogo";
import { guardarVoucherDoFunil, proComVoucher, VOUCHER_DO_FUNIL } from "@/lib/funilVender";

const SUAVE = [0.22, 1, 0.36, 1] as const;
const AZUL = "#2563EB";

/** Código de barras desenhado a partir do código do cupom (sempre o mesmo desenho). */
const CodigoDeBarras = () => {
  const barras = VOUCHER_DO_FUNIL.codigo
    .split("")
    .flatMap((letra, i) => {
      const n = letra.charCodeAt(0) + i * 7;
      return [1 + (n % 3), 1 + ((n >> 2) % 2), 1 + ((n >> 1) % 3), 1 + ((n >> 3) % 2)];
    });
  return (
    <div aria-hidden="true" className="flex h-[52px] items-stretch justify-center gap-0">
      {barras.map((largura, i) => (
        <span key={i} style={{ width: largura * 1.6 }} className={i % 2 === 0 ? "bg-[#111111]" : "bg-transparent"} />
      ))}
    </div>
  );
};

/** Ticket do voucher: fechado ("Resgate seu voucher") ou resgatado (30% OFF). */
const Ticket = ({ resgatado }: { resgatado: boolean }) => (
  <div className="relative mx-auto w-[236px]">
    {/* Moldura inclinada atrás do ticket */}
    <div aria-hidden="true" className="absolute -inset-x-3 -inset-y-4 -rotate-[5deg] rounded-[22px] bg-[#1E40AF] ring-2 ring-[#0B1B4D]/70" />
    <div className="relative rounded-[18px] bg-white px-5 pb-4 pt-6 text-center shadow-[0_24px_40px_-20px_rgba(11,27,77,0.8)]">
      {/* Recortes do ticket */}
      <span aria-hidden="true" className="absolute -left-[10px] top-[62%] h-5 w-5 rounded-full bg-[#1E40AF]" />
      <span aria-hidden="true" className="absolute -right-[10px] top-[62%] h-5 w-5 rounded-full bg-[#1E40AF]" />
      <span className="mx-auto flex w-fit">
        <VeloMark size={52} />
      </span>
      <AnimatePresence mode="wait" initial={false}>
        {resgatado ? (
          <motion.div
            key="aberto"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.45, ease: SUAVE }}
          >
            <p className="mt-3 text-[13px] font-extrabold uppercase tracking-[0.12em] text-[#2563EB]">No Plano Pro</p>
            <p className="text-[40px] font-black leading-none tracking-[-0.03em] text-[#111111]">
              {VOUCHER_DO_FUNIL.porcento}% OFF
            </p>
            <p className="mt-1 text-[19px] font-extrabold leading-tight text-[#111111]">De desconto</p>
            <p className="mt-2.5 text-[12px] leading-[1.4] text-[#55534E]">
              Pelo seu primeiro acesso: Plano Pro por {proComVoucher()} no 1º mês, uma única vez.
            </p>
          </motion.div>
        ) : (
          <motion.p
            key="fechado"
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.2 }}
            className="mt-4 text-[22px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[#111111]"
          >
            Resgate seu voucher
          </motion.p>
        )}
      </AnimatePresence>
      <div className="mt-4 border-t-2 border-dashed border-[#D9DEEA] pt-3.5">
        <CodigoDeBarras />
        {resgatado && (
          <p className="mt-1.5 font-mono text-[12px] font-semibold tracking-[0.18em] text-[#111111]">{VOUCHER_DO_FUNIL.codigo}</p>
        )}
      </div>
    </div>
  </div>
);

/** Mini tickets e brilhos boiando ao redor, como na referência. */
const Enfeites = () => {
  const semMovimento = useReducedMotion();
  const itens = [
    { tipo: "ticket", className: "left-[4%] top-[30%] -rotate-12" },
    { tipo: "ticket", className: "right-[3%] top-[56%] rotate-12" },
    { tipo: "brilho", className: "left-[12%] top-[62%]" },
    { tipo: "brilho", className: "right-[10%] top-[26%]" },
    { tipo: "ponto", className: "left-[22%] top-[20%]" },
    { tipo: "ponto", className: "right-[22%] top-[74%]" },
  ];
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {itens.map((item, i) => (
        <motion.span
          key={i}
          className={`absolute ${item.className}`}
          animate={semMovimento ? undefined : { y: [0, -8, 0] }}
          transition={{ duration: 3 + i * 0.4, repeat: Infinity, ease: "easeInOut", delay: i * 0.3 }}
        >
          {item.tipo === "ticket" ? (
            <span className="block h-7 w-11 rounded-[6px] bg-[#60A5FA]/70 ring-1 ring-white/30">
              <span className="ml-2 mt-2 block h-1 w-4 rounded-full bg-white/70" />
            </span>
          ) : item.tipo === "brilho" ? (
            <Sparkle className="h-5 w-5 fill-white text-white" />
          ) : (
            <span className="block h-2 w-2 rounded-full bg-white/60" />
          )}
        </motion.span>
      ))}
    </div>
  );
};

const CORES_DO_CONFETE = ["#FFFFFF", "#FFE600", "#60A5FA", "#F472B6", "#4ADE80", "#0B1B4D"];

/** Confete caindo depois do resgate (uma vez). */
const Confete = () => {
  const pedacos = Array.from({ length: 46 }, (_, i) => ({
    x: (i * 37) % 100,
    atraso: (i % 12) * 0.09,
    duracao: 2.2 + (i % 5) * 0.35,
    giro: (i % 2 === 0 ? 1 : -1) * (180 + (i % 4) * 90),
    deriva: ((i % 7) - 3) * 14,
    cor: CORES_DO_CONFETE[i % CORES_DO_CONFETE.length],
    largo: i % 3 === 0,
  }));
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {pedacos.map((p, i) => (
        <motion.span
          key={i}
          className={`absolute top-0 block rounded-[2px] ${p.largo ? "h-2 w-3.5" : "h-3 w-1.5"}`}
          style={{ left: `${p.x}%`, backgroundColor: p.cor }}
          initial={{ y: -30, x: 0, rotate: 0, opacity: 1 }}
          animate={{ y: "105vh", x: p.deriva, rotate: p.giro, opacity: [1, 1, 0.9, 0] }}
          transition={{ duration: p.duracao, delay: p.atraso, ease: "easeIn" }}
        />
      ))}
    </div>
  );
};

export const EtapaResgate = ({ aoAvancar }: { aoAvancar: () => void }) => {
  const semMovimento = useReducedMotion();
  const [resgatado, setResgatado] = useState(false);

  const resgatar = () => {
    guardarVoucherDoFunil();
    setResgatado(true);
  };

  return (
    <div className="relative flex flex-1 flex-col text-white">
      <Enfeites />
      {resgatado && !semMovimento && <Confete />}

      <div className="relative text-center">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={resgatado ? "resgatado" : "resgate"}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.35, ease: SUAVE }}
          >
            <h2 className="text-balance text-[34px] font-black leading-[1.05] tracking-[-0.03em]">
              {resgatado ? "Voucher resgatado! 🎉" : "Resgate seu voucher 🎁"}
            </h2>
            <p className="mx-auto mt-3 max-w-[300px] text-[15px] leading-[1.45] text-white/85">
              {resgatado
                ? "Pronto! O desconto já fica guardado e entra sozinho no pagamento do seu plano."
                : `${VOUCHER_DO_FUNIL.porcento}% de desconto no Plano Pro: ${proComVoucher()} no 1º mês. Toque em Resgatar agora.`}
            </p>
          </motion.div>
        </AnimatePresence>
      </div>

      <motion.div
        className="relative mt-10 flex flex-1 items-center justify-center"
        animate={resgatado && !semMovimento ? { scale: [1, 1.06, 1], rotate: [0, -2, 0] } : undefined}
        transition={{ duration: 0.6, ease: SUAVE }}
      >
        <motion.div
          animate={semMovimento || resgatado ? undefined : { y: [0, -6, 0] }}
          transition={{ duration: 2.8, repeat: Infinity, ease: "easeInOut" }}
        >
          <Ticket resgatado={resgatado} />
        </motion.div>
      </motion.div>

      <div className="relative mt-10 w-full">
        <motion.button
          type="button"
          onClick={resgatado ? aoAvancar : resgatar}
          whileTap={{ scale: 0.97 }}
          animate={
            semMovimento
              ? undefined
              : {
                  boxShadow: [
                    "0 0 0 0 rgba(255,255,255,0.45), 0 16px 30px -16px rgba(11,27,77,0.9)",
                    "0 0 0 10px rgba(255,255,255,0), 0 16px 30px -16px rgba(11,27,77,0.9)",
                  ],
                }
          }
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
          className="relative flex h-[60px] w-full items-center justify-center rounded-full bg-[#111111] pl-6 pr-[60px] text-[16.5px] font-extrabold text-white outline-none focus-visible:ring-4 focus-visible:ring-white/50"
        >
          {resgatado ? "Continuar com o desconto" : "Resgatar agora"}
          <span
            className="absolute right-2 top-1/2 flex h-[42px] w-[42px] -translate-y-1/2 items-center justify-center rounded-full bg-white"
            style={{ color: AZUL }}
          >
            <ArrowRight className="h-5 w-5" strokeWidth={2.6} />
          </span>
        </motion.button>
      </div>
    </div>
  );
};
