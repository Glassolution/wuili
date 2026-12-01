/*
  Etapa "benefícios" do /vender (01/12/2026, pedido do dono, modelo "Lista de
  Benefício" da página de exemplo): sem × com a Velo, um cartão "na prática"
  com o caminho do anúncio, por que a Velo é paga e o voucher de primeiro acesso.

  Adaptado às regras da Velo: nada de promessa de ganho ("pronto para lucrar",
  "abundância", "múltiplas fontes de renda") nem de urgência falsa (preço
  "subindo toda semana"). O voucher é de verdade: cupom PRIMEIROACESSO
  (`src/lib/funilVender.ts`): só no Plano Pro, R$ 49,90 na 1ª mensalidade,
  aplicado pela validapay-checkout.
*/
import { useEffect, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CheckCircle2, CircleAlert, CircleX, Gift, Package, Sparkles, Store } from "lucide-react";
import { guardarVoucherDoFunil, proComVoucher, VOUCHER_DO_FUNIL } from "@/lib/funilVender";

const SUAVE = [0.22, 1, 0.36, 1] as const;

const SEM_A_VELO = [
  "Comprar estoque antes de vender",
  "Dinheiro parado em produto encalhado",
  "Sem saber qual produto anunciar",
  "Horas escrevendo anúncio do zero",
  "Ter que gravar vídeo e aparecer",
  "Fazer tudo sozinho, sem ajuda",
];

const COM_A_VELO = [
  "Catálogo de fornecedores brasileiros",
  "A IA monta o seu anúncio",
  "Só paga o fornecedor depois que vende",
  "Vende de casa, sem aparecer",
  "Trabalha no seu tempo",
  "Assistente com IA e suporte para dúvidas",
];

const Entra = ({ ordem = 0, className, children }: { ordem?: number; className?: string; children: ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 14 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: "-40px" }}
    transition={{ duration: 0.5, ease: SUAVE, delay: 0.06 * ordem }}
    className={className}
  >
    {children}
  </motion.div>
);

const Selo = ({ children, className }: { children: ReactNode; className: string }) => (
  <span className={`inline-block rounded-[6px] px-2 py-1 text-[10.5px] font-bold uppercase tracking-[0.06em] ${className}`}>{children}</span>
);

/** Caminho do anúncio: produto do catálogo → IA monta → no ar no Mercado Livre, com um pulso correndo. */
const CaminhoDoAnuncio = () => {
  const semMovimento = useReducedMotion();
  const etapas = [
    { Icone: Package, texto: "Produto do catálogo", fundo: "bg-[#EEF2FF]", cor: "text-[#1E3A8A]" },
    { Icone: Sparkles, texto: "IA monta o anúncio", fundo: "bg-[#2563EB]", cor: "text-white" },
    { Icone: Store, texto: "No ar no Mercado Livre", fundo: "bg-[#FFE600]", cor: "text-[#2D3277]" },
  ];
  return (
    <div className="relative rounded-[14px] bg-[#F6F7FB] px-3 py-5 ring-1 ring-black/[0.04]">
      {/* Trilho com o pulso */}
      <div aria-hidden="true" className="absolute left-[16.6%] right-[16.6%] top-[42px] h-[2px] bg-[#D9DEEA]">
        {!semMovimento && (
          <motion.span
            className="absolute -top-[3px] h-2 w-2 rounded-full bg-[#2563EB] shadow-[0_0_10px_rgba(37,99,235,0.8)]"
            animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut", repeatDelay: 0.4 }}
          />
        )}
      </div>
      <ol className="relative grid grid-cols-3 gap-2">
        {etapas.map(({ Icone, texto, fundo, cor }) => (
          <li key={texto} className="flex flex-col items-center gap-2 text-center">
            <span className={`flex h-12 w-12 items-center justify-center rounded-[14px] shadow-[0_8px_18px_-12px_rgba(17,17,17,0.5)] ${fundo} ${cor}`}>
              <Icone className="h-6 w-6" strokeWidth={2} />
            </span>
            <span className="text-[12px] font-semibold leading-tight text-[#2A2925]">{texto}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

/** Voucher de primeiro acesso (modelo da página de exemplo), com o cupom real do funil. */
const CartaoDoVoucher = () => {
  const semMovimento = useReducedMotion();
  return (
    <article className="relative overflow-hidden rounded-[20px] bg-gradient-to-b from-[#1FAF5A] to-[#138A45] p-[18px] text-white shadow-[0_18px_40px_-22px_rgba(19,138,69,0.9)]">
      {/* Brilho passando */}
      {!semMovimento && (
        <motion.span
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 -skew-x-12 bg-gradient-to-r from-transparent via-white/20 to-transparent"
          animate={{ left: ["-50%", "150%"] }}
          transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 2.2, ease: "easeInOut" }}
        />
      )}
      <Selo className="bg-white text-[#138A45]">Oportunidade primeiro acesso</Selo>
      <h3 className="mt-3 text-[20px] font-extrabold leading-[1.22] tracking-[-0.02em]">
        Você recebeu um voucher de {VOUCHER_DO_FUNIL.porcento}% no Plano Pro da nossa equipe por chegar até aqui 💚
      </h3>

      {/* O cupom, com recorte de ticket */}
      <div className="relative mt-4 flex items-center gap-3 rounded-[14px] border-2 border-dashed border-white/55 bg-white/[0.12] px-4 py-3.5">
        <span aria-hidden="true" className="absolute -left-[11px] top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-[#189A4E]" />
        <span aria-hidden="true" className="absolute -right-[11px] top-1/2 h-5 w-5 -translate-y-1/2 rounded-full bg-[#189A4E]" />
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-[#138A45]">
          <Gift className="h-[22px] w-[22px]" strokeWidth={2.2} />
        </span>
        <div className="min-w-0">
          <p className="text-[26px] font-black leading-none tracking-[-0.02em]">
            {VOUCHER_DO_FUNIL.porcento}% OFF
          </p>
          <p className="mt-1 text-[13px] font-semibold leading-tight text-white/90">
            Plano Pro por {proComVoucher()} no 1º mês
          </p>
        </div>
      </div>

      <p className="mt-3.5 text-[14.5px] leading-[1.5] text-white/95">
        Continue até escolher o Plano Pro: o desconto já vai aplicado no pagamento, sem precisar digitar código.
      </p>
      <p className="mt-2 text-[12px] font-semibold uppercase tracking-[0.06em] text-white/70">
        Código {VOUCHER_DO_FUNIL.codigo} · garantia de 7 dias
      </p>
    </article>
  );
};

export const EtapaBeneficios = ({ aoAvancar }: { aoAvancar: () => void }) => {
  const semMovimento = useReducedMotion();
  // Guarda o voucher na aba: segue até o checkout mesmo se o cadastro perder o link.
  useEffect(() => guardarVoucherDoFunil(), []);
  return (
    <div className="flex flex-1 flex-col">
      <Entra>
        <p className="text-balance text-center text-[19px] font-semibold leading-[1.35] tracking-[-0.01em] text-[#2A2925]">
          A partir daqui a decisão fica simples. Compare os dois caminhos 👇
        </p>
      </Entra>

      <Entra ordem={1} className="mt-5">
        <section className="rounded-[18px] bg-[#FDEDED] p-4 ring-1 ring-[#F5C9C9]">
          <h3 className="flex items-center gap-2 text-[13.5px] font-extrabold uppercase tracking-[0.04em] text-[#C62828]">
            <CircleAlert className="h-[18px] w-[18px] fill-[#E53935] text-white" />
            Sem a Velo
          </h3>
          <ul className="mt-3 space-y-2.5">
            {SEM_A_VELO.map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-[14.5px] text-[#8E2B2B]">
                <CircleX className="h-4 w-4 shrink-0 text-[#E57373]" strokeWidth={2} />
                {item}
              </li>
            ))}
          </ul>
        </section>
      </Entra>

      <Entra ordem={2} className="mt-3">
        <section className="rounded-[18px] bg-[#E9F7EF] p-4 ring-1 ring-[#BFE6CD]">
          <h3 className="flex items-center gap-2 text-[13.5px] font-extrabold uppercase tracking-[0.04em] text-[#1B7A43]">
            <CheckCircle2 className="h-[18px] w-[18px] fill-[#22A35A] text-white" />
            Com a Velo
          </h3>
          <ul className="mt-3 space-y-2.5">
            {COM_A_VELO.map((item) => (
              <li key={item} className="flex items-center gap-2.5 text-[14.5px] font-medium text-[#1F5E3A]">
                <CheckCircle2 className="h-4 w-4 shrink-0 fill-[#22A35A] text-white" />
                {item}
              </li>
            ))}
          </ul>
        </section>
      </Entra>

      <Entra ordem={3} className="mt-5">
        <article className="rounded-[18px] bg-white p-4 shadow-[0_14px_34px_-24px_rgba(17,17,17,0.45)] ring-1 ring-black/[0.05]">
          <Selo className="bg-[#1E3A8A] text-white">Na prática</Selo>
          <h3 className="mt-2.5 text-[20px] font-extrabold leading-[1.2] tracking-[-0.02em] text-[#111111]">
            Com poucas informações, a IA da Velo deixa o seu anúncio pronto para publicar.
          </h3>
          <div className="mt-4">
            <CaminhoDoAnuncio />
          </div>
          <p className="mt-3.5 text-[14.5px] leading-[1.5] text-[#55534E]">
            Você escolhe o produto, a IA escreve o anúncio pensado para o Mercado Livre e você publica na sua loja. Sem
            conhecimento técnico.
          </p>
        </article>
      </Entra>

      <Entra ordem={4} className="mt-3">
        <article className="rounded-[18px] bg-[#FFF8E6] p-4 ring-1 ring-[#F2D58A]">
          <Selo className="bg-[#F5B400] text-[#3A2A00]">Por que a Velo é paga?</Selo>
          <h3 className="mt-2.5 text-[18px] font-extrabold leading-[1.25] tracking-[-0.02em] text-[#111111]">
            IA, catálogo e conexão com o Mercado Livre rodando todo dia.
          </h3>
          <p className="mt-2 text-[14.5px] leading-[1.5] text-[#5C4A1C]">
            A IA que monta os anúncios, o catálogo de fornecedores e a integração com a sua loja têm custo de servidor todo
            mês. A assinatura mantém tudo funcionando para você.
          </p>
        </article>
      </Entra>

      <Entra ordem={5} className="mt-3">
        <CartaoDoVoucher />
      </Entra>

      <div className="mt-auto w-full pt-6">
        <motion.button
          type="button"
          onClick={aoAvancar}
          whileTap={{ scale: 0.97 }}
          animate={
            semMovimento
              ? undefined
              : {
                  boxShadow: [
                    "0 0 0 0 rgba(37,99,235,0.45), 0 12px 28px -14px rgba(30,58,138,0.9)",
                    "0 0 0 10px rgba(37,99,235,0), 0 12px 28px -14px rgba(30,58,138,0.9)",
                  ],
                }
          }
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeOut" }}
          className="relative flex h-[60px] w-full items-center justify-center rounded-full bg-[#2563EB] pl-6 pr-[60px] text-[16.5px] font-extrabold text-white outline-none focus-visible:ring-4 focus-visible:ring-[#60A5FA]/50"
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
