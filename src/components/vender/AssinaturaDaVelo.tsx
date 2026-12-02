/*
  Etapa final do /vender: a assinatura (01/12/2026, pedido do dono, etapa 09
  "Compra e últimas informações essenciais" do roteiro, modelo da página de
  exemplo): tela escura, dois planos (só dois, como pede a nota do roteiro),
  selos de confiança, garantia, WhatsApp e perguntas frequentes.

  Preços: voucher do funil (cupom PRIMEIROACESSO) nos dois planos, só no 1º mês:
  Pro por R$ 49,90 (de R$ 89,90) e Base por R$ 34,93 (30% de R$ 49,90), calculados
  pela mesma regra do servidor; o voucher vencido volta o preço cheio sozinho.
  (Por um dia o Base ficou sem desconto e os dois cards mostravam R$ 49,90; o dono
  pediu a volta em 02/12/2026.)

  Fora da referência, pelas regras: "aplicável somente no dia do resgate",
  "oferta válida só hoje" (prazo inventado) e "garantia incondicional, sem
  perguntas" (o reembolso passa pela Central de Ajuda).
*/
import { useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Link } from "react-router-dom";
import { ArrowRight, Check, Headphones, Lock, Plus, ShieldCheck, Zap } from "lucide-react";
import { PLANOS_DA_VELO } from "@/components/planos/dadosDosPlanos";
import { baseComVoucher, primeiraMensalidadeComVoucher, proComVoucher, VOUCHER_DO_FUNIL } from "@/lib/funilVender";
import { formatPlanPriceBRL, VELO_PLAN_PRICES, type VeloPaidPlanId } from "@/lib/planPricing";
import { linkDoWhatsApp } from "./contatoDoFunil";

const SUAVE = [0.22, 1, 0.36, 1] as const;

const Entra = ({ ordem = 0, className, children }: { ordem?: number; className?: string; children: ReactNode }) => (
  <motion.div
    initial={{ opacity: 0, y: 14 }}
    whileInView={{ opacity: 1, y: 0 }}
    viewport={{ once: true, margin: "-30px" }}
    transition={{ duration: 0.5, ease: SUAVE, delay: 0.06 * ordem }}
    className={className}
  >
    {children}
  </motion.div>
);

/** Logo do WhatsApp (marca do próprio app, para o botão de contato). */
const IconeWhatsApp = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
    <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.08c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
    <path d="M12.04 2C6.5 2 2 6.48 2 12c0 1.77.47 3.5 1.36 5.02L2 22l5.1-1.33A10.04 10.04 0 0 0 12.04 22C17.58 22 22 17.52 22 12S17.58 2 12.04 2Zm0 18.2c-1.58 0-3.13-.42-4.48-1.22l-.32-.19-3.03.79.81-2.95-.21-.33A8.16 8.16 0 0 1 3.82 12c0-4.53 3.69-8.2 8.22-8.2 4.53 0 8.14 3.67 8.14 8.2 0 4.53-3.61 8.2-8.14 8.2Z" />
  </svg>
);

const CardDoPlano = ({ id, aoEscolher }: { id: "base" | "pro"; aoEscolher: (plano: VeloPaidPlanId) => void }) => {
  const plano = PLANOS_DA_VELO.find((item) => item.id === id)!;
  const destaque = id === "pro";
  const cheio = VELO_PLAN_PRICES[id].monthly;
  const comVoucher = primeiraMensalidadeComVoucher(id);
  const precoGrande = formatPlanPriceBRL(comVoucher ?? cheio).replace(/^R\$\s?/, "");

  return (
    <article
      className={`relative flex h-full flex-col overflow-hidden rounded-[22px] ${
        destaque
          ? "bg-[#2563EB] p-[3px] shadow-[0_0_44px_-10px_rgba(37,99,235,0.85)]"
          : "bg-white/10 p-[1px]"
      }`}
    >
      {destaque && (
        <p className="flex h-8 items-center justify-center text-[13px] font-extrabold text-white">
          🔥 Voucher de primeiro acesso aplicado 🔥
        </p>
      )}
      <div className={`flex flex-1 flex-col rounded-[20px] bg-white px-5 pb-5 ${destaque ? "pt-4" : "pt-5"}`}>
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-[21px] font-extrabold leading-tight tracking-[-0.02em] text-[#111111]">Plano {plano.nome}</h3>
          {comVoucher !== null && (
            <span className="rounded-full bg-[#E7EEFF] px-2.5 py-1 text-[11.5px] font-bold text-[#1E40AF]">
              −{Math.floor(((cheio - comVoucher) / cheio) * 100)}% no 1º mês
            </span>
          )}
        </div>
        <p className="mt-1 text-[13.5px] text-[#6B6963]">{plano.descricao}</p>

        {comVoucher !== null && (
          <p className="mt-3 text-[15px] font-semibold text-[#9A978F] line-through decoration-[#E53935] decoration-2">
            {formatPlanPriceBRL(cheio)}/mês
          </p>
        )}
        <p className={`flex items-end gap-1.5 ${comVoucher !== null ? "mt-0.5" : "mt-3"}`}>
          <span className="pb-1.5 text-[16px] font-bold text-[#111111]">R$</span>
          <span className="text-[46px] font-black leading-none tracking-[-0.04em] text-[#111111]">{precoGrande}</span>
          <span className="pb-1.5 text-[13.5px] font-medium text-[#6B6963]">{comVoucher !== null ? "no 1º mês" : "/mês"}</span>
        </p>
        {comVoucher !== null && (
          <p className="mt-1.5 text-[13px] text-[#6B6963]">Depois {formatPlanPriceBRL(cheio)}/mês · sem fidelidade</p>
        )}

        <p className="mt-4 text-[13px] font-bold text-[#111111]">{plano.tituloDaLista ?? "O que está incluso:"}</p>
        <ul className="mt-2.5 space-y-2">
          {plano.recursos.slice(0, 5).map((recurso) => (
            <li key={recurso.texto} className="flex gap-2.5 text-[13.5px] leading-snug text-[#3A3833]">
              <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#2563EB]">
                <Check className="h-2.5 w-2.5 text-white" strokeWidth={3.4} />
              </span>
              {recurso.texto}
            </li>
          ))}
        </ul>

        <div className="mt-auto pt-5">
          <motion.button
            type="button"
            onClick={() => aoEscolher(id)}
            whileTap={{ scale: 0.97 }}
            className={`relative flex h-[56px] w-full items-center justify-center rounded-full pl-5 pr-[54px] text-[16px] font-extrabold outline-none focus-visible:ring-4 ${
              destaque
                ? "bg-[#2563EB] text-white shadow-[0_12px_26px_-12px_rgba(37,99,235,0.95)] focus-visible:ring-[#60A5FA]/50"
                : "bg-[#111111] text-white focus-visible:ring-black/30"
            }`}
          >
            Quero o Plano {plano.nome}
            <span
              className={`absolute right-1.5 top-1/2 flex h-[42px] w-[42px] -translate-y-1/2 items-center justify-center rounded-full bg-white ${
                destaque ? "text-[#2563EB]" : "text-[#111111]"
              }`}
            >
              <ArrowRight className="h-5 w-5" strokeWidth={2.6} />
            </span>
          </motion.button>
        </div>
      </div>
    </article>
  );
};

const PERGUNTAS = (): { pergunta: string; resposta: string }[] => [
  {
    pergunta: "O desconto vale para sempre?",
    resposta: `Não. O voucher de primeiro acesso vale só na 1ª mensalidade: o Pro sai por ${proComVoucher()} e o Base por ${baseComVoucher()} no 1º mês. Depois, cada plano segue no preço normal: Pro ${formatPlanPriceBRL(
      VELO_PLAN_PRICES.pro.monthly,
    )} e Base ${formatPlanPriceBRL(VELO_PLAN_PRICES.base.monthly)} por mês.`,
  },
  {
    pergunta: "Tem fidelidade? Posso cancelar?",
    resposta: "Não tem fidelidade. A assinatura é mensal e você cancela a renovação quando quiser, pelo painel da Velo.",
  },
  {
    pergunta: "Preciso comprar estoque?",
    resposta: "Não. Você anuncia produtos do catálogo da Velo e só paga o fornecedor depois que a venda acontece.",
  },
  {
    pergunta: "Preciso ter conta no Mercado Livre?",
    resposta:
      "Sim: a Velo publica na sua própria loja do Mercado Livre. Se ainda não tem, você cria a sua conta de vendedor no Mercado Livre e conecta na Velo.",
  },
  {
    pergunta: "Qual a diferença entre o Base e o Pro?",
    resposta:
      "O Base é para começar a publicar e vender. O Pro tem mais anúncios por mês, publicação em lote, mais marketplaces e lojas com IA, e suporte prioritário.",
  },
  {
    pergunta: "E se não for para mim?",
    resposta: "Você tem 7 dias de garantia: se não for para você, peça o reembolso dentro desse prazo pela Central de Ajuda.",
  },
  {
    pergunta: "Como eu pago?",
    resposta: "Por Pix ou cartão de crédito em até 12x, no checkout seguro da ValidaPay.",
  },
];

const Pergunta = ({ pergunta, resposta }: { pergunta: string; resposta: string }) => {
  const [aberta, setAberta] = useState(false);
  return (
    <li className="overflow-hidden rounded-[14px] bg-white">
      <button
        type="button"
        onClick={() => setAberta((atual) => !atual)}
        aria-expanded={aberta}
        className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-3 text-left text-[15px] font-semibold text-[#111111] outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#2563EB]"
      >
        {pergunta}
        <Plus
          className={`h-5 w-5 shrink-0 text-[#2563EB] transition-transform duration-300 ${aberta ? "rotate-45" : ""}`}
          strokeWidth={2.4}
        />
      </button>
      <AnimatePresence initial={false}>
        {aberta && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3, ease: SUAVE }}
          >
            <p className="px-4 pb-4 text-[14px] leading-[1.55] text-[#55534E]">{resposta}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
};

export const EtapaAssinatura = ({
  aoEscolher,
  linkEntrar,
}: {
  aoEscolher: (plano: VeloPaidPlanId) => void;
  linkEntrar: string;
}) => {
  const semMovimento = useReducedMotion();
  const whatsapp = linkDoWhatsApp();

  return (
    <div className="flex flex-1 flex-col text-white">
      <Entra className="mx-auto w-full max-w-[560px]">
        <p className="flex items-center justify-center gap-2 rounded-[14px] bg-[#FFF4CC] px-4 py-2.5 text-center text-[13px] font-semibold leading-[1.35] text-[#6B4E00]">
          🎟️ Voucher de primeiro acesso aplicado nos dois planos: vale só na 1ª mensalidade
        </p>
      </Entra>

      <Entra ordem={1} className="mt-6 text-center">
        <h2 className="text-balance text-[30px] font-black leading-[1.1] tracking-[-0.03em]">
          Seu acesso está quase <span className="text-[#60A5FA]">liberado!</span>
        </h2>
        <p className="mx-auto mt-3 max-w-[380px] text-[15px] leading-[1.5] text-white/70">
          Escolha o seu plano e comece a vender no Mercado Livre com a Velo hoje mesmo.
        </p>
      </Entra>

      <div className="mt-7 grid gap-4 sm:grid-cols-2 sm:items-stretch">
        <Entra ordem={2}>
          <CardDoPlano id="pro" aoEscolher={aoEscolher} />
        </Entra>
        <Entra ordem={3}>
          <CardDoPlano id="base" aoEscolher={aoEscolher} />
        </Entra>
      </div>

      <div className="mx-auto mt-6 w-full max-w-[560px]">
        <Entra>
          <ul className="grid grid-cols-3 gap-2.5">
            {[
              { Icone: Zap, texto: "Acesso logo após o pagamento" },
              { Icone: Lock, texto: "Compra segura via ValidaPay" },
              { Icone: Headphones, texto: "Suporte com IA e equipe" },
            ].map(({ Icone, texto }) => (
              <li
                key={texto}
                className="flex flex-col items-center gap-2 rounded-[16px] bg-white px-2 py-4 text-center text-[11.5px] font-bold uppercase leading-tight tracking-[0.02em] text-[#2A2925]"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#2563EB] text-white">
                  <Icone className="h-[18px] w-[18px]" strokeWidth={2.2} />
                </span>
                {texto}
              </li>
            ))}
          </ul>
        </Entra>

        <Entra className="mt-3">
          <article className="flex gap-3.5 rounded-[18px] bg-white p-4">
            <ShieldCheck className="mt-0.5 h-7 w-7 shrink-0 text-[#2563EB]" strokeWidth={1.8} />
            <div>
              <h3 className="text-[17px] font-extrabold tracking-[-0.01em] text-[#111111]">Garantia de 7 dias</h3>
              <p className="mt-1 text-[14px] leading-[1.5] text-[#55534E]">
                Assine e teste a Velo com calma. Se não for para você, peça o reembolso nos primeiros 7 dias pela Central de
                Ajuda.
              </p>
            </div>
          </article>
        </Entra>

        {whatsapp ? (
          <Entra className="mt-3">
            <motion.a
              href={whatsapp}
              target="_blank"
              rel="noopener noreferrer"
              whileTap={{ scale: 0.97 }}
              animate={
                semMovimento
                  ? undefined
                  : {
                      boxShadow: [
                        "0 0 0 0 rgba(37,211,102,0.45)",
                        "0 0 0 10px rgba(37,211,102,0)",
                      ],
                    }
              }
              transition={{ duration: 1.8, repeat: Infinity, ease: "easeOut" }}
              className="flex h-[58px] w-full items-center justify-center gap-2.5 rounded-full bg-[#25D366] text-[16px] font-extrabold text-white outline-none focus-visible:ring-4 focus-visible:ring-[#25D366]/40"
            >
              <IconeWhatsApp className="h-6 w-6" />
              Tirar dúvidas no WhatsApp
            </motion.a>
          </Entra>
        ) : null}

        <Entra className="mt-8">
          <h3 className="text-[20px] font-extrabold tracking-[-0.02em]">Perguntas frequentes</h3>
          <ul className="mt-3 space-y-2.5">
            {PERGUNTAS().map((item) => (
              <Pergunta key={item.pergunta} {...item} />
            ))}
          </ul>
        </Entra>

        <p className="mt-6 text-center text-[12px] leading-[1.5] text-white/45">
          Voucher de primeiro acesso ({VOUCHER_DO_FUNIL.codigo}) só na 1ª mensalidade: Pro {proComVoucher()} e, depois,
          {" "}{formatPlanPriceBRL(VELO_PLAN_PRICES.pro.monthly)}/mês; Base {baseComVoucher()} e, depois, {formatPlanPriceBRL(VELO_PLAN_PRICES.base.monthly)}/mês.
          Renovação automática que você cancela quando quiser.
        </p>

        <p className="mt-4 text-center text-[14px] text-white/70">
          Já tem conta na Velo?{" "}
          <Link
            to={linkEntrar}
            className="inline-flex min-h-[44px] items-center font-semibold text-white underline decoration-white/30 underline-offset-4 transition-colors hover:decoration-white/70"
          >
            Entrar
          </Link>
        </p>
      </div>
    </div>
  );
};
