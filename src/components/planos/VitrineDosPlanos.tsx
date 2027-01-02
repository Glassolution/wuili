/* Vitrine do modal de planos (02/01/2027, pedido do dono: mais profissional, sem
   mascotes, na estrutura da referência de modal de upgrade): fundo branco, título e
   X, faixa verde, três cartões iguais lado a lado com ícone, preço, botão e a lista
   (primeiro os limites, depois os recursos). Só a estrutura vem da referência: a
   faixa verde mostra a garantia, porque a Velo não tem desconto, e o seletor de
   ciclo só aparece quando existe mais de um ciclo à venda.

   Os limites vêm de PLAN_LIMITS, pelas mesmas peças da tela /planos. */
import type { ReactNode } from "react";
import { Check, Crown, Loader2, Lock, ShieldCheck, Star, Triangle, X, type LucideIcon } from "lucide-react";
import { usePlan } from "@/hooks/usePlan";
import { getPlanCardAction } from "@/lib/planCardAction";
import { PLAN_LIMITS } from "@/lib/planLimits";
import type { VeloPaidPlanId } from "@/lib/planPricing";
import { MEDIDORES, ORDEM, PLANOS, valorDoLimite, type CampoSimNao } from "./tela/dadosDaTela";
import "./VitrineDosPlanos.css";

export type CicloDaVitrine = "monthly" | "annual" | "lifetime";

export type PrecoNaVitrine = {
  /** Valor já formatado (ex.: "R$ 89,90"). */
  valor: string;
  /** "/mês", "/ano" ou "uma vez". */
  unidade: string;
  /** Linha pequena embaixo do preço (ex.: "Cobrança mensal"). */
  linha: string;
  /** Preço cheio riscado, quando houver desconto. */
  riscado?: string;
};

const ICONES: Record<VeloPaidPlanId, LucideIcon> = { base: Triangle, pro: Star, business: Crown };

/** Sem `campo`, vale para todos os planos. */
const RECURSOS: { rotulo: string; campo?: CampoSimNao }[] = [
  { rotulo: "Catálogo de fornecedores brasileiros" },
  { rotulo: "Custo e margem de cada produto" },
  { rotulo: "Título e descrição feitos pela IA" },
  { rotulo: "Pedidos com envio acompanhado" },
  { rotulo: "Atendimento da equipe Velo" },
  { rotulo: "Vários anúncios de uma vez", campo: "bulkPublish" },
  { rotulo: "Variações de cor e tamanho", campo: "mlVariations" },
  { rotulo: "Estoque atualizado sozinho", campo: "mlAutoSync" },
  { rotulo: "Atendimento prioritário", campo: "prioritySupport" },
  { rotulo: "Atendimento dedicado", campo: "dedicatedSupport" },
];

const limitesDe = (id: VeloPaidPlanId) =>
  MEDIDORES.map(({ campo, noCartao }) =>
    PLAN_LIMITS[id][campo] === null
      ? `${noCartao.charAt(0).toUpperCase()}${noCartao.slice(1).replace(" por mês", "")} sem limite`
      : `${valorDoLimite(campo, id)} ${noCartao}`,
  );

/* Cor fixa por plano (pedido do dono): Base azul, Pro roxo, Business preto. */
const IconeDoPlano = ({ id }: { id: VeloPaidPlanId }) => {
  const Icone = ICONES[id];
  const tinta = `url(#vitrine-icone-${id})`;
  return (
    <span aria-hidden="true" data-plano={id} className="vitrine-icone grid size-11 shrink-0 place-items-center rounded-[12px]">
      <svg width="0" height="0" className="absolute">
        <linearGradient id={`vitrine-icone-${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#FFFFFF" />
          <stop offset="1" stopColor={{ base: "#CFDDFF", pro: "#E6D5FF", business: "#C4C4C8" }[id]} />
        </linearGradient>
      </svg>
      <Icone size={23} fill={tinta} stroke={tinta} strokeWidth={1.8} />
    </span>
  );
};

const Etiqueta = ({ children, azul = false }: { children: ReactNode; azul?: boolean }) => (
  <span
    className={`shrink-0 whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[12px] font-medium leading-4 ${
      azul ? "border-[#BFD3FE] bg-[#EFF5FF] text-[#1D4ED8]" : "border-[#A7E8C3] bg-[#EEFCF3] text-[#166534]"
    }`}
  >
    {children}
  </span>
);

const Lista = ({ itens }: { itens: string[] }) => (
  <ul className="space-y-[9px]">
    {itens.map((texto) => (
      <li key={texto} className="flex items-start gap-3 text-[14.5px] leading-5 text-[#111827] min-[860px]:max-lg:text-[13.5px]">
        <span aria-hidden="true" className="mt-[3px] grid size-[14px] shrink-0 place-items-center rounded-full bg-[#111827] text-white">
          <Check size={9} strokeWidth={4} />
        </span>
        {texto}
      </li>
    ))}
  </ul>
);

type Props = {
  ciclo: CicloDaVitrine;
  opcoesDeCiclo: { id: CicloDaVitrine; label: string }[];
  aoTrocarCiclo: (ciclo: CicloDaVitrine) => void;
  precoDe: (id: VeloPaidPlanId) => PrecoNaVitrine;
  aoEscolher: (id: VeloPaidPlanId) => void;
  escolhendo: VeloPaidPlanId | null;
  sandbox: boolean;
  /** Plano pedido por quem abriu o modal: fica destacado. */
  planoPedido?: VeloPaidPlanId;
  aoFechar: () => void;
  /** Texto à esquerda do rodapé (pagamento). */
  rodapeEsquerda: ReactNode;
  /** Texto à direita do rodapé (renovação). */
  rodapeDireita?: ReactNode;
  tituloId: string;
};

export const VitrineDosPlanos = ({
  ciclo,
  opcoesDeCiclo,
  aoTrocarCiclo,
  precoDe,
  aoEscolher,
  escolhendo,
  sandbox,
  planoPedido,
  aoFechar,
  rodapeEsquerda,
  rodapeDireita,
  tituloId,
}: Props) => {
  const { plan: planoAtual, loading } = usePlan();
  const planoComparado = (planoAtual === "go" ? "base" : planoAtual) as "gratis" | VeloPaidPlanId;
  const acaoDe = (id: VeloPaidPlanId) => getPlanCardAction(planoComparado, id, { loading, sandbox });
  // Destaca o plano pedido; sem pedido, o Pro. Quem já tem esse plano vê o próximo que pode assinar.
  const destaque = [planoPedido, "pro" as const, "business" as const].find((id) => id && !acaoDe(id).disabled) ?? "pro";

  return (
    <div className="velo-fonte-inter text-[#111827]" data-velo-flat-buttons="">
      {/* O X acompanha a rolagem: no celular os três planos ficam um embaixo do outro. */}
      <div className="sticky top-0 z-10 flex h-0 justify-end">
        <button
          type="button"
          onClick={aoFechar}
          aria-label="Fechar planos"
          title="Fechar (Esc)"
          className="-mr-2 -mt-2 grid size-10 shrink-0 place-items-center rounded-full bg-white/90 text-[#4B5563] transition-colors hover:bg-[#F3F4F6] hover:text-[#111827] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB]"
        >
          <X size={20} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>

      <header className="px-11 pt-1.5 text-center">
        <h2 id={tituloId} className="text-[26px] font-semibold leading-[1.15] tracking-[-0.03em] [text-wrap:balance]">
          Escolha o seu plano
        </h2>
        <p className="mt-2 text-[15px] leading-[1.45] text-[#6B7280] [text-wrap:balance]">
          Comece com o que a sua loja precisa hoje e suba de plano quando crescer.
        </p>
      </header>

      {!loading && planoComparado === "gratis" && (
        <p className="mx-auto mt-5 flex max-w-[690px] items-center justify-center gap-2.5 rounded-[10px] border-2 border-[#9AEDB8] bg-[#EFFDF4] px-4 py-3 text-[14.5px] font-semibold leading-5 text-[#14532D]">
          <ShieldCheck size={20} strokeWidth={2} aria-hidden="true" className="shrink-0 text-[#16A34A]" />
          <span>Garantia de 7 dias: se não for para você, peça o reembolso</span>
        </p>
      )}

      {opcoesDeCiclo.length > 1 && (
        <div className="mt-4 flex justify-center">
          <div className="inline-flex rounded-full bg-[#F3F4F6] p-[3px]" role="group" aria-label="Período de cobrança">
            {opcoesDeCiclo.map((opcao) => (
              <button
                key={opcao.id}
                type="button"
                aria-pressed={ciclo === opcao.id}
                onClick={() => aoTrocarCiclo(opcao.id)}
                className={`h-9 min-w-[100px] rounded-full px-4 text-[14px] font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                  ciclo === opcao.id ? "bg-white text-[#111827] shadow-[0_1px_3px_rgba(15,23,42,0.14)]" : "text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                {opcao.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="mx-auto mt-6 grid max-w-[480px] gap-4 min-[860px]:max-w-none min-[860px]:grid-cols-3 min-[860px]:gap-3 lg:gap-5">
        {ORDEM.map((id) => {
          const acao = acaoDe(id);
          const preco = precoDe(id);
          const emDestaque = destaque === id;
          const carregando = escolhendo === id;
          const atual = !loading && planoComparado === id;
          return (
            <article
              key={id}
              data-plan-card={id}
              aria-labelledby={`${tituloId}-${id}`}
              className={`rounded-[20px] bg-white ${emDestaque ? "shadow-[0_0_0_2px_#2563EB]" : "shadow-[0_0_0_1px_#E5E7EB]"}`}
            >
              <div className="border-b border-[#E5E7EB] px-5 pb-5 pt-5 min-[860px]:max-lg:px-4">
                <div className="flex items-center gap-3">
                  <IconeDoPlano id={id} />
                  <h3 id={`${tituloId}-${id}`} className="whitespace-nowrap text-[17px] font-medium leading-6 tracking-[-0.01em]">
                    {/* Em janela média, com os três lado a lado, sobra só o nome. */}
                    <span className="min-[860px]:max-lg:sr-only">Plano </span>
                    {PLANOS[id].nome}
                  </h3>
                  {atual ? <Etiqueta>Seu plano</Etiqueta> : id === "pro" && <Etiqueta azul>{PLANOS.pro.chamada}</Etiqueta>}
                </div>

                <p className="mt-4 flex flex-wrap items-baseline gap-x-2">
                  {preco.riscado && <s className="text-[18px] text-[#6B7280]">{preco.riscado}</s>}
                  <span className="text-[25px] font-semibold leading-[1.2] tracking-[-0.03em] tabular-nums">{preco.valor}</span>
                  <span className="text-[15px] text-[#6B7280]">{preco.unidade}</span>
                </p>
                {/* No mensal o "/mês" já diz tudo; a linha só aparece quando acrescenta algo. */}
                {(ciclo !== "monthly" || sandbox) && <p className="mt-1 text-[12.5px] leading-4 text-[#6B7280]">{preco.linha}</p>}

                <button
                  type="button"
                  disabled={acao.disabled || escolhendo !== null}
                  onClick={() => aoEscolher(id)}
                  aria-label={acao.kind === "subscribe" ? undefined : `${acao.label}: ${PLANOS[id].nome}`}
                  className={`vitrine-botao mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full text-[14.5px] font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2563EB] lg:h-10 ${
                    acao.disabled ? "vitrine-botao-parado" : escolhendo !== null && !carregando ? "opacity-50" : ""
                  }`}
                >
                  {carregando ? (
                    <>
                      <Loader2 size={17} className="animate-spin" aria-hidden="true" />
                      {sandbox ? "Ativando…" : "Abrindo pagamento…"}
                    </>
                  ) : (
                    acao.label
                  )}
                </button>
              </div>

              <div className="px-5 pb-6 pt-5 min-[860px]:max-lg:px-4">
                <Lista itens={limitesDe(id)} />
                <hr className="my-4 border-[#E5E7EB]" />
                <Lista itens={RECURSOS.filter(({ campo }) => !campo || PLAN_LIMITS[id][campo]).map(({ rotulo }) => rotulo)} />
              </div>
            </article>
          );
        })}
      </div>

      <footer className="mt-5 flex flex-col gap-2 text-[13px] leading-5 text-[#6B7280] lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        <p className="flex items-center gap-1.5">
          <Lock className="h-3.5 w-3.5 shrink-0" strokeWidth={1.8} aria-hidden="true" />
          {rodapeEsquerda}
        </p>
        {rodapeDireita && <div className="lg:max-w-[620px] lg:text-right">{rodapeDireita}</div>}
      </footer>
    </div>
  );
};
