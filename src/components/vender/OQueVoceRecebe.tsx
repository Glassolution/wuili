/*
  Etapa "o que você recebe" do /vender (01/12/2026, pedido do dono, etapa 08
  "Finalização" do roteiro: de fato o que a pessoa recebe ao pagar, modelo da
  página de exemplo), com a foto do Fabio.

  Só o que a assinatura entrega de verdade (recursos de `dadosDosPlanos.tsx`,
  sem os números de cada plano, que mudam por plano). Fora da referência, pelas
  regras: "estes produtos mudaram a vida de diversas pessoas" e "fonte de renda".
  A foto veio com um card "Pagamento recebido R$ 57.987,80": o valor foi apagado
  da imagem (não é número do banco), o resto ficou.
*/
import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  ImageIcon,
  type LucideIcon,
  MessageSquare,
  Package,
  PanelsTopLeft,
  Sparkles,
  Store,
} from "lucide-react";
import fabioTrabalhando from "@/assets/vender/fabio-trabalhando.webp";

const SUAVE = [0.22, 1, 0.36, 1] as const;

const O_QUE_VEM: { Icone: LucideIcon; texto: string }[] = [
  { Icone: Package, texto: "Catálogo de fornecedores brasileiros" },
  { Icone: Sparkles, texto: "IA que monta o anúncio para o Mercado Livre" },
  { Icone: ImageIcon, texto: "Imagens e avatares criados com IA" },
  { Icone: Store, texto: "Conexão direta com a sua loja do Mercado Livre" },
  { Icone: PanelsTopLeft, texto: "Página de vendas gerada por IA" },
  { Icone: MessageSquare, texto: "Tilo, assistente com IA, e suporte da equipe" },
  { Icone: BookOpen, texto: "Central de Ajuda com o passo a passo" },
];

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

export const EtapaRecebe = ({ aoAvancar }: { aoAvancar: () => void }) => {
  const semMovimento = useReducedMotion();
  return (
    <div className="flex flex-1 flex-col">
      <Entra>
        <p className="rounded-[14px] bg-[#E7EEFF] px-4 py-3 text-center text-[14px] font-semibold leading-[1.4] text-[#1E3A8A] ring-1 ring-[#C7D7FE]">
          🚨 Ainda bem que você chegou até aqui! Agora veja tudo o que vem com a sua assinatura 🚨
        </p>
      </Entra>

      <Entra ordem={1} className="mt-4">
        <figure className="relative overflow-hidden rounded-[20px] shadow-[0_18px_40px_-24px_rgba(17,17,17,0.6)] ring-1 ring-black/[0.05]">
          <img
            src={fabioTrabalhando}
            alt="Fabio, do time da Velo, trabalhando no notebook"
            width={1200}
            height={800}
            className="aspect-[3/2] w-full object-cover"
          />
          <figcaption className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-4 pb-3 pt-10 text-center text-[13.5px] font-bold text-white underline decoration-white/60 underline-offset-4">
            Do catálogo à venda, tudo num lugar só
          </figcaption>
        </figure>
      </Entra>

      <Entra ordem={2} className="mt-6 text-center">
        <h2 className="text-balance text-[25px] font-extrabold leading-[1.15] tracking-[-0.02em] text-[#111111]">
          Tudo o que você recebe ao assinar a <span className="text-[#2563EB]">Velo</span>
        </h2>
        <p className="mx-auto mt-2.5 max-w-[400px] text-[15px] leading-[1.5] text-[#55534E]">
          Uma plataforma completa para vender no Mercado Livre sem estoque, sem aparecer e sem precisar de conhecimento técnico 🚀
        </p>
      </Entra>

      <ul className="mt-5 space-y-2.5">
        {O_QUE_VEM.map(({ Icone, texto }, i) => (
          <motion.li
            key={texto}
            initial={{ opacity: 0, x: -14 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-20px" }}
            transition={{ duration: 0.45, ease: SUAVE, delay: semMovimento ? 0 : 0.07 * i }}
            className="relative flex items-center gap-3 overflow-hidden rounded-[12px] bg-white py-3.5 pl-5 pr-4 text-[15px] font-semibold text-[#2A2925] shadow-[0_10px_24px_-20px_rgba(17,17,17,0.5)] ring-1 ring-black/[0.05]"
          >
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[5px] bg-[#2563EB]" />
            <Icone className="h-[18px] w-[18px] shrink-0 text-[#2563EB]" strokeWidth={2} />
            {texto}
          </motion.li>
        ))}
      </ul>
      <p className="mt-3 text-center text-[12.5px] text-[#8A877F]">Os limites de cada recurso variam conforme o plano.</p>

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
