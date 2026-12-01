/*
  Etapa "crescimento" do /vender (01/12/2026, pedido do dono, modelo da página de
  exemplo: "Validação institucional"). Tela escura com o crescimento das vendas
  dos lojistas da Velo mês a mês e o total desde o início, número completo.

  Tudo real: vem de `funil-numeros` (crescimento, brutoMes) ou dos retratos
  conferidos no banco em `retratosDasVendas.ts`. Sem o mês a mês, a etapa mostra
  só o que já existe (lojistas, média por dia, total do último mês), sem gráfico.
*/
import { useEffect, useState, type ReactNode } from "react";
import { animate, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, TrendingUp } from "lucide-react";
import type { CrescimentoDasVendas, NumerosDoFunil } from "@/hooks/useNumerosDoFunil";
import type { NumerosReais } from "./EtapasDoFunil";
import { RETRATO_DAS_VENDAS, RETRATO_DO_CRESCIMENTO } from "./retratosDasVendas";

// Tudo no azul da Velo (pedidos do dono, 01/12/2026: primeiro o gráfico, depois o resto).
const DESTAQUE = "#60A5FA";
const AZUL = "#3B82F6";
const AZUL_CLARO = "#60A5FA";
const SUAVE = [0.22, 1, 0.36, 1] as const;
const NOMES_DOS_MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];

const reais = (valor: number) => `R$ ${Math.floor(valor).toLocaleString("pt-BR")}`;
const nomeDoMes = (mes: string) => NOMES_DOS_MESES[Number(mes.slice(5, 7)) - 1] ?? mes;

/** Conta de 0 até o valor ao aparecer. */
const ContaAte = ({ valor, formato }: { valor: number; formato: (n: number) => string }) => {
  const semMovimento = useReducedMotion();
  const [atual, setAtual] = useState(semMovimento ? valor : 0);
  useEffect(() => {
    if (semMovimento) {
      setAtual(valor);
      return;
    }
    const controles = animate(0, valor, { duration: 1.8, ease: SUAVE, onUpdate: setAtual });
    return () => controles.stop();
  }, [valor, semMovimento]);
  return <span className="tabular-nums">{formato(atual)}</span>;
};

const Entra = ({ ordem = 0, className, children }: { ordem?: number; className?: string; children: ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 14 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ duration: 0.5, ease: SUAVE, delay: 0.08 * ordem }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Curva suave passando pelos pontos (Catmull-Rom convertida em Bézier). */
const caminhoSuave = (pontos: { x: number; y: number }[]) =>
  pontos.reduce((caminho, ponto, i) => {
    if (i === 0) return `M ${ponto.x} ${ponto.y}`;
    const p0 = pontos[i - 2] ?? pontos[i - 1];
    const p1 = pontos[i - 1];
    const p3 = pontos[i + 1] ?? ponto;
    const c1 = { x: p1.x + (ponto.x - p0.x) / 6, y: p1.y + (ponto.y - p0.y) / 6 };
    const c2 = { x: ponto.x - (p3.x - p1.x) / 6, y: ponto.y - (p3.y - p1.y) / 6 };
    return `${caminho} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${ponto.x} ${ponto.y}`;
  }, "");

const GraficoDoCrescimento = ({ crescimento }: { crescimento: CrescimentoDasVendas }) => {
  const semMovimento = useReducedMotion();
  const largura = 300;
  const altura = 140;
  const margem = { topo: 30, base: 8, lados: 10 };
  const maximo = Math.max(...crescimento.meses.map((mes) => mes.bruto)) * 1.08;
  const pontos = crescimento.meses.map((mes, i) => ({
    x: margem.lados + (i * (largura - margem.lados * 2)) / (crescimento.meses.length - 1),
    y: margem.topo + (1 - mes.bruto / maximo) * (altura - margem.topo - margem.base),
  }));
  const linha = caminhoSuave(pontos);
  const area = `${linha} L ${pontos[pontos.length - 1].x} ${altura} L ${pontos[0].x} ${altura} Z`;
  // Selo: alta do último mês sobre o anterior. Do 1º mês (que começou pequeno)
  // daria um percentual gigante que mais confunde do que mostra.
  const penultimo = crescimento.meses[crescimento.meses.length - 2].bruto;
  const ultimo = crescimento.meses[crescimento.meses.length - 1].bruto;
  const alta = Math.round((ultimo / penultimo - 1) * 100);
  const fim = pontos[pontos.length - 1];

  return (
    <div className="mt-4">
      <div className="relative">
        <svg viewBox={`0 0 ${largura} ${altura}`} className="block h-auto w-full overflow-visible" role="img" aria-label="Vendas dos lojistas no Mercado Livre por mês, subindo">
          <defs>
            <linearGradient id="area-do-crescimento" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={AZUL} stopOpacity="0.45" />
              <stop offset="100%" stopColor={AZUL} stopOpacity="0" />
            </linearGradient>
          </defs>
          <motion.path
            d={area}
            fill="url(#area-do-crescimento)"
            initial={semMovimento ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8, delay: 0.9 }}
          />
          <motion.path
            d={linha}
            fill="none"
            stroke={AZUL_CLARO}
            strokeWidth={3}
            strokeLinecap="round"
            initial={semMovimento ? false : { pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 1.4, ease: "easeInOut", delay: 0.3 }}
          />
          <motion.circle
            cx={fim.x}
            cy={fim.y}
            r={5}
            fill={AZUL_CLARO}
            stroke="#0E100D"
            strokeWidth={2}
            initial={semMovimento ? false : { scale: 0 }}
            animate={{ scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 16, delay: 1.6 }}
          />
        </svg>
        {alta > 0 && (
          // Posição num span comum: o framer-motion reescreve o transform de quem anima.
          <span
            className="pointer-events-none absolute -translate-x-[88%] -translate-y-full"
            style={{ left: `${(fim.x / largura) * 100}%`, top: `calc(${(fim.y / altura) * 100}% - 10px)` }}
          >
            <motion.span
              initial={semMovimento ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 1.7 }}
              className="block whitespace-nowrap rounded-full bg-white px-2 py-0.5 text-[12px] font-bold text-[#111111]"
            >
              +{alta}% no mês
            </motion.span>
          </span>
        )}
      </div>
      <div className="mt-2 flex justify-between px-1 text-[11.5px] font-medium text-white/45">
        {crescimento.meses.map((mes, i) => (
          <span key={mes.mes} className={i === crescimento.meses.length - 1 ? "font-bold text-white" : ""}>
            {nomeDoMes(mes.mes)}
          </span>
        ))}
      </div>
    </div>
  );
};

export const EtapaCrescimento = ({
  numeros,
  vendas,
  aoAvancar,
}: {
  numeros: NumerosReais;
  vendas: NumerosDoFunil;
  aoAvancar: () => void;
}) => {
  const semMovimento = useReducedMotion();
  const crescimento = vendas.crescimento ?? RETRATO_DO_CRESCIMENTO;
  const brutoDoMes = vendas.brutoMes ?? RETRATO_DAS_VENDAS.brutoNoPeriodo;
  const dias = vendas.brutoMes ? vendas.janelaDias : RETRATO_DAS_VENDAS.dias;
  const porDia = Math.floor(brutoDoMes / dias);

  return (
    <div className="flex flex-1 flex-col text-white">
      <Entra>
        <p className="text-[11.5px] font-bold uppercase tracking-[0.16em]" style={{ color: DESTAQUE }}>
          Informativo
        </p>
      </Entra>
      <Entra ordem={1} className="mt-2">
        <h2 className="text-balance text-[28px] font-extrabold leading-[1.12] tracking-[-0.03em] sm:text-[34px]">
          Veja o crescimento deste <span style={{ color: DESTAQUE }}>modelo de negócio</span> em 2026🔥
        </h2>
      </Entra>
      <Entra ordem={2} className="mt-2.5">
        <p className="text-pretty text-[15px] leading-[1.5] text-white/65">
          Vendas reais que os lojistas fizeram nas próprias lojas do Mercado Livre usando a Velo.
        </p>
      </Entra>

      <Entra ordem={3} className="mt-5 grid grid-cols-2 gap-2.5">
        <div className="rounded-[16px] bg-white/[0.06] p-3.5 ring-1 ring-white/[0.08]">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-white/55">Lojistas usando</p>
          <p className="mt-1 text-[22px] font-extrabold tracking-[-0.02em]">
            +<ContaAte valor={numeros.lojistas} formato={(n) => Math.floor(n).toLocaleString("pt-BR")} />
          </p>
          <p className="mt-0.5 text-[11.5px] font-semibold" style={{ color: DESTAQUE }}>
            Assinantes ativos
          </p>
        </div>
        <div className="rounded-[16px] bg-white/[0.06] p-3.5 ring-1 ring-white/[0.08]">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-white/55">Vendido por dia</p>
          <p className="mt-1 text-[22px] font-extrabold tracking-[-0.02em]">
            <ContaAte valor={porDia} formato={reais} />
          </p>
          <p className="mt-0.5 text-[11.5px] font-semibold" style={{ color: DESTAQUE }}>
            Média do último mês
          </p>
        </div>
      </Entra>

      <Entra ordem={4} className="mt-2.5">
        <div className="rounded-[20px] bg-white/[0.06] p-4 ring-1 ring-white/[0.08]">
          {crescimento ? (
            <>
              <p className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-white/70">Vendido no Mercado Livre com a Velo</p>
              <p className="text-[12px] text-white/45">Soma das lojas dos lojistas, desde {nomeDoMes(crescimento.meses[0].mes).toLowerCase()}/{crescimento.meses[0].mes.slice(0, 4)}</p>
              <p className="mt-1.5 text-[30px] font-extrabold tracking-[-0.03em] sm:text-[34px]">
                <ContaAte valor={crescimento.brutoTotal} formato={reais} />
              </p>
              <GraficoDoCrescimento crescimento={crescimento} />
            </>
          ) : (
            <>
              <p className="flex items-center gap-1.5 text-[11.5px] font-bold uppercase tracking-[0.1em] text-white/70">
                <TrendingUp className="h-4 w-4" style={{ color: DESTAQUE }} />
                Vendido no Mercado Livre com a Velo
              </p>
              <p className="text-[12px] text-white/45">
                {vendas.brutoMes ? `Últimos ${vendas.janelaDias} dias` : RETRATO_DAS_VENDAS.periodo}, somando as lojas de todos os lojistas
              </p>
              <p className="mt-1.5 text-[30px] font-extrabold tracking-[-0.03em] sm:text-[34px]">
                <ContaAte valor={brutoDoMes} formato={reais} />
              </p>
            </>
          )}
        </div>
      </Entra>

      <Entra ordem={5} className="mt-3">
        <p className="text-center text-[11.5px] leading-snug text-white/40">
          Soma das vendas dos lojistas nas lojas deles no Mercado Livre (valor bruto, inclui pedidos devolvidos depois). Não é faturamento da Velo nem garantia de ganho.
        </p>
      </Entra>

      <div className="mt-auto w-full pt-6">
        <motion.button
          type="button"
          onClick={aoAvancar}
          initial={semMovimento ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, ease: SUAVE, delay: 0.6 }}
          whileTap={{ scale: 0.97 }}
          className="relative flex h-[60px] w-full items-center justify-center rounded-full bg-[#2563EB] pl-6 pr-[60px] text-[16.5px] font-extrabold text-white shadow-[0_0_34px_-6px_rgba(37,99,235,0.75)] outline-none focus-visible:ring-4 focus-visible:ring-[#60A5FA]/50"
        >
          Continuar
          <span className="absolute right-2 top-1/2 flex h-[42px] w-[42px] -translate-y-1/2 items-center justify-center rounded-full bg-white text-[#2563EB]">
            <ArrowRight className="h-5 w-5" strokeWidth={2.6} />
          </span>
        </motion.button>
      </div>
    </div>
  );
};
