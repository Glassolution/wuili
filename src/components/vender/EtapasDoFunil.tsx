/*
  Etapas do funil de vendas /vender (01/12/2026, pedido do dono). Estrutura
  inspirada num funil interativo de tráfego pago (uma tela por vez):
  promessa → vídeo → "você não precisa de" → por que o Mercado Livre →
  como funciona → antes e depois → dois planos com garantia.

  Regras da Velo que valem aqui (Regras de comunicação): nenhum número,
  depoimento ou resultado inventado; nenhuma promessa de ganho; nada de
  "grátis"; não dizer que o envio é automático (o lojista paga o fornecedor
  por Pix no painel). Ficaram de fora, de propósito, o "voucher premiado" falso,
  o chat que finge ser uma pessoa e os prints de faturamento da referência.
*/
import { useEffect, useState, type ReactNode } from "react";
import { animate, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { VeloMark } from "@/components/VeloLogo";
import type { NumerosDoFunil } from "@/hooks/useNumerosDoFunil";
import { PlayerDaVsl } from "./PlayerDaVsl";
import { RETRATO_DAS_VENDAS } from "./retratosDasVendas";
import { VIDEO_DA_VSL, vslAcompanhaProgresso } from "./videoDaVsl";

export type NumerosReais = { lojistas: number; produtos: number | null };

const CURVA = [0.22, 1, 0.36, 1] as const;

/* ---------- Peças comuns ---------- */

const Titulo = ({ children, como = "h2" }: { children: ReactNode; como?: "h1" | "h2" }) => {
  const Tag = como;
  return (
    <Tag className="velo-titulo text-balance text-[36px] leading-[1.04] text-[#111111] sm:text-[48px]">{children}</Tag>
  );
};

const Texto = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <p className={`text-pretty text-[16px] leading-[1.55] text-[#55534E] ${className}`}>{children}</p>
);

export const BotaoPrincipal = ({
  children,
  onClick,
  azul = false,
}: {
  children: ReactNode;
  onClick: () => void;
  azul?: boolean;
}) => (
  <button
    type="button"
    onClick={onClick}
    className={`group flex h-14 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px] font-semibold text-white shadow-[0_14px_30px_-18px_rgba(17,17,17,0.7)] outline-none transition-[background-color,transform] duration-200 hover:-translate-y-px active:translate-y-0 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F3EF] ${
      azul ? "bg-[#1E3A8A] hover:bg-[#1A3278]" : "bg-[#111111] hover:bg-[#262626]"
    }`}
  >
    {children}
    <ArrowRight className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-0.5" strokeWidth={2.2} />
  </button>
);

const Rodape = ({ children }: { children: ReactNode }) => <div className="mt-auto w-full pt-8">{children}</div>;

/** Entrada em cascata dos itens de uma etapa (uma vez, ao abrir a etapa). */
const Entra = ({ children, ordem = 0, className = "" }: { children: ReactNode; ordem?: number; className?: string }) => {
  const semMovimento = useReducedMotion();
  return (
    <motion.div
      initial={semMovimento ? false : { opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: CURVA, delay: 0.06 * ordem }}
      className={className}
    >
      {children}
    </motion.div>
  );
};

const formatarNumero = (valor: number) => valor.toLocaleString("pt-BR");

/* ---------- 1. Abertura ----------
   Modelo da página de exemplo do dono (01/12/2026): selo verde, título grande
   em sans pesado, uma linha de apoio, aviso amarelo e botão de arrastar.
   Pedido do dono: o título usa o valor comercial fixo de R$ 3.500 por mês;
   o prazo até a 1ª venda continua vindo do funil-numeros. O aviso amarelo
   deixa claro que o faturamento não é garantia de ganho. */

export const EtapaAbertura = ({
  numeros,
  vendas,
  carregando,
  aoAvancar,
}: {
  numeros: NumerosReais;
  vendas: NumerosDoFunil;
  carregando: boolean;
  aoAvancar: () => void;
}) => {
  const faturamento = 3500;
  const prazo = vendas.diasAtePrimeiraVenda;

  return (
    <div className="flex flex-1 flex-col items-center text-center">
      <Entra className="mt-2">
        <span className="inline-flex items-center gap-2 rounded-full bg-[#ECFDF3] px-3.5 py-1.5 text-[13px] font-medium text-[#15803D] ring-1 ring-[#BBF7D0]">
          <span className="relative flex h-2 w-2">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#22C55E] opacity-60 motion-reduce:animate-none" />
            <span className="relative inline-flex h-2 w-2 rounded-full bg-[#22C55E]" />
          </span>
          Lojistas usando a Velo
          <strong className="font-bold tabular-nums">+{formatarNumero(numeros.lojistas)}</strong>
        </span>
      </Entra>

      <Entra ordem={1} className="mt-6 w-full">
        {carregando && !faturamento ? (
          <div aria-hidden="true" className="mx-auto max-w-[340px] space-y-3 py-1">
            {[100, 88, 94, 60].map((largura) => (
              <div key={largura} className="mx-auto h-8 animate-pulse rounded-[10px] bg-black/[0.07]" style={{ width: `${largura}%` }} />
            ))}
          </div>
        ) : faturamento ? (
          <h1 className="text-balance text-[31px] font-extrabold leading-[1.12] tracking-[-0.035em] text-[#111111] sm:text-[42px]">
            Loja faturando{" "}
            <span className="whitespace-nowrap text-[#2563EB]">
              <Contador valor={faturamento} formatar={reais} /> por mês
            </span>{" "}
            no Mercado Livre, sem sair de casa.
          </h1>
        ) : (
          <h1 className="text-balance text-[31px] font-extrabold leading-[1.12] tracking-[-0.035em] text-[#111111] sm:text-[42px]">
            Eu vou te mostrar como vender no Mercado Livre <span className="text-[#2563EB]">sem ter estoque</span> e sem sair
            de casa.
          </h1>
        )}
      </Entra>

      <Entra ordem={2} className="mt-4">
        <p className="text-pretty text-[16.5px] leading-[1.5] text-[#55534E]">
          {faturamento ? (
            <>
              {prazo ? (
                <>
                  A <strong className="font-semibold text-[#111111]">primeira venda costuma sair em {dias(prazo)}</strong>.{" "}
                </>
              ) : null}
              Sem estoque: você <strong className="font-semibold text-[#111111]">só paga o fornecedor depois que vende</strong>.
            </>
          ) : (
            <>
              Você escolhe o produto, a <strong className="font-semibold text-[#111111]">IA monta o anúncio</strong> e você só{" "}
              <strong className="font-semibold text-[#111111]">paga o fornecedor depois que vende</strong>.
            </>
          )}
        </p>
      </Entra>

      <Entra ordem={3} className="mt-6 w-full">
        <p className="rounded-[16px] bg-[#FFF8E6] px-4 py-3.5 text-[14px] font-medium leading-snug text-[#8A5A00] ring-1 ring-[#F7E3B0]">
          {faturamento
            ? "Não é garantia de ganho: o resultado depende do produto, do preço e do seu trabalho."
            : "Aqui você não vai ver atores pagos nem print de faturamento falso."}
        </p>
      </Entra>

      {/* Logo abaixo do aviso, como na referência: nada de botão perdido no pé da tela. */}
      <Entra ordem={4} className="mt-7 w-full">
        {/* Botão de toque no lugar do "deslize para iniciar" (pedido do dono, 03/12/2026): um gesto a menos na entrada. */}
        <button
          type="button"
          onClick={aoAvancar}
          className="group flex h-14 w-full items-center justify-center gap-3 rounded-full bg-[#2563EB] text-[15.5px] font-bold text-white shadow-[0_14px_30px_-18px_rgba(37,99,235,0.9)] outline-none transition-[background-color,transform] duration-200 hover:-translate-y-px hover:bg-[#1D4ED8] active:translate-y-0 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F3EF]"
        >
          Iniciar agora
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#2563EB] transition-transform duration-200 group-hover:translate-x-0.5">
            <ArrowRight className="h-4 w-4" strokeWidth={2.6} />
          </span>
        </button>
      </Entra>
    </div>
  );
};

/* ---------- Formatação dos números reais (funil-numeros e useLandingStats) ---------- */

const reaisCompacto = (valor: number) => {
  if (valor >= 1_000_000) {
    const milhoes = Math.floor(valor / 100_000) / 10;
    return `R$ ${milhoes.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  }
  if (valor >= 10_000) return `R$ ${formatarNumero(Math.floor(valor / 1000))} mil`;
  return `R$ ${formatarNumero(Math.floor(valor))}`;
};
const reais = (valor: number) => `R$ ${formatarNumero(Math.floor(valor / 10) * 10)}`;
const dias = (valor: number) => `${Math.round(valor)} ${Math.round(valor) === 1 ? "dia" : "dias"}`;

/** Conta de 0 até o valor ao abrir a etapa (parado com movimento reduzido). */
const Contador = ({ valor, formatar }: { valor: number; formatar: (valor: number) => string }) => {
  const semMovimento = useReducedMotion();
  const [atual, setAtual] = useState(semMovimento ? valor : 0);

  useEffect(() => {
    if (semMovimento) {
      setAtual(valor);
      return;
    }
    const controle = animate(0, valor, { duration: 1.4, ease: CURVA, delay: 0.25, onUpdate: setAtual });
    return () => controle.stop();
  }, [valor, semMovimento]);

  return (
    <span className="tabular-nums">
      {/* Leitor de tela lê o valor final, não a contagem. */}
      <span aria-hidden="true">{formatar(atual)}</span>
      <span className="sr-only">{formatar(valor)}</span>
    </span>
  );
};

/* ---------- 2. Vídeo ----------
   Pedido do dono (01/12/2026): o "Continuar" fica travado e vai enchendo
   conforme o vídeo passa; só libera quando o vídeo termina. Quem já assistiu
   nesta aba (voltou uma etapa) encontra o botão liberado. */

const CHAVE_VSL_ASSISTIDA = "velo_vsl_assistida";

const vslJaAssistida = () => {
  try {
    return window.sessionStorage.getItem(CHAVE_VSL_ASSISTIDA) === "1";
  } catch {
    return false;
  }
};

const BotaoQueEnche = ({ progresso, onClick }: { progresso: number; onClick: () => void }) => {
  const liberado = progresso >= 1;
  const porcento = Math.round(Math.min(1, Math.max(0, progresso)) * 100);
  const conteudo = (comSeta: boolean) => (
    <span className="flex h-full w-full items-center justify-center gap-2 text-[15px] font-semibold">
      {liberado ? "Continuar" : "Assista até o fim para continuar"}
      {comSeta && liberado ? <ArrowRight className="h-[18px] w-[18px]" strokeWidth={2.2} /> : null}
    </span>
  );

  return (
    <motion.button
      type="button"
      onClick={liberado ? onClick : undefined}
      aria-disabled={!liberado}
      aria-label={liberado ? "Continuar" : `Assista até o fim para continuar, ${porcento}% assistido`}
      animate={liberado ? { scale: [1, 1.03, 1] } : undefined}
      transition={{ duration: 0.4 }}
      className={`relative h-14 w-full overflow-hidden rounded-full outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F3EF] ${
        liberado ? "cursor-pointer shadow-[0_14px_30px_-18px_rgba(17,17,17,0.7)]" : "cursor-not-allowed"
      }`}
    >
      {/* Fundo travado: cinza com texto escuro. */}
      <span className="absolute inset-0 bg-[#E2E1DC] text-[#8A8780]">{conteudo(false)}</span>
      {/* Parte já assistida: preta com texto branco, cortada na largura do progresso. */}
      <span
        className="absolute inset-0 bg-[#111111] text-white transition-[clip-path] duration-300 ease-linear"
        style={{ clipPath: `inset(0 ${100 - porcento}% 0 0 round 9999px)` }}
      >
        {conteudo(true)}
      </span>
    </motion.button>
  );
};

export const EtapaVideo = ({ aoAvancar }: { aoAvancar: () => void }) => {
  const [progresso, setProgresso] = useState(() => (vslAcompanhaProgresso() && !vslJaAssistida() ? 0 : 1));

  const aoProgredir = (fracao: number) => {
    setProgresso((atual) => Math.max(atual, fracao));
    if (fracao >= 1) {
      try {
        window.sessionStorage.setItem(CHAVE_VSL_ASSISTIDA, "1");
      } catch {
        // Sem storage: só não lembra ao voltar.
      }
    }
  };

  return (
    <div className="flex flex-1 flex-col">
      <Entra className="text-center">
        <h2 className="text-balance text-[26px] font-extrabold leading-[1.15] tracking-[-0.03em] text-[#111111] sm:text-[34px]">
          {VIDEO_DA_VSL.titulo}
        </h2>
      </Entra>
      <Entra ordem={1} className="mt-5">
        <PlayerDaVsl aoProgredir={aoProgredir} />
      </Entra>
      <Rodape>
        <BotaoQueEnche progresso={progresso} onClick={aoAvancar} />
      </Rodape>
    </div>
  );
};

/* ---------- 3. Quebra de crença ----------
   Modelo da página de exemplo do dono (01/12/2026): cartão escuro com o
   faturamento dos lojistas POR DIA (todos juntos, média dos 30 dias) rolando
   como placar, título com o valor do mês em azul, lista do que NÃO precisa
   e botão azul "Entender mais" (azul da Velo no lugar do verde da referência).
   Valores REAIS de funil-numeros; sem eles, o cartão mostra os produtos do
   catálogo (useLandingStats). */

const DIGITOS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

/** Número que gira como placar até o valor (uma volta inteira antes de parar). */
const NumeroRolando = ({ texto }: { texto: string }) => {
  const semMovimento = useReducedMotion();
  return (
    <span className="inline-flex tabular-nums" aria-label={texto} role="text">
      {texto.split("").map((caractere, indice) =>
        /\d/.test(caractere) ? (
          <span key={indice} aria-hidden="true" className="relative inline-block h-[1.1em] overflow-hidden">
            <motion.span
              className="flex flex-col"
              initial={semMovimento ? false : { y: "0em" }}
              animate={{ y: `${-(10 + Number(caractere)) * 1.1}em` }}
              transition={{ duration: 1.8, ease: CURVA, delay: 0.25 + indice * 0.07 }}
            >
              {[...DIGITOS, ...DIGITOS].map((digito, posicao) => (
                <span key={posicao} className="block h-[1.1em] leading-[1.1em]">
                  {digito}
                </span>
              ))}
            </motion.span>
          </span>
        ) : (
          <span key={indice} aria-hidden="true" className="leading-[1.1em]">
            {caractere === " " ? "\u00A0" : caractere}
          </span>
        ),
      )}
    </span>
  );
};


const SEM_PRECISAR = ["Sem precisar aparecer", "Sem comprar estoque", "Sem guardar produto em casa", "Sem escrever anúncio do zero"];

export const EtapaNaoPrecisa = ({
  numeros,
  vendas,
  aoAvancar,
}: {
  numeros: NumerosReais;
  vendas: NumerosDoFunil;
  aoAvancar: () => void;
}) => {
  // Pedido do dono (01/12/2026): quanto os lojistas vendem POR DIA, todos juntos,
  // pelo valor BRUTO (decisão do dono, 01/12/2026). É a média diária real dos
  // últimos 30 dias (funil-numeros). O rótulo diz "vendas brutas" porque parte
  // desse valor volta em reembolso. Sem a function, vale o retrato do mês fechado.
  const brutoAoVivo = vendas.brutoMes;
  const bruto = brutoAoVivo ?? RETRATO_DAS_VENDAS.brutoNoPeriodo;
  const dias = brutoAoVivo ? vendas.janelaDias : RETRATO_DAS_VENDAS.dias;
  const porDia = bruto ? Math.floor(bruto / dias) : null;
  // O título segue com o total pago do mês.
  const movimentado = vendas.movimentadoMes ?? RETRATO_DAS_VENDAS.pagoNoPeriodo;
  // Média diária bruta (decisão do dono, 01/12/2026: o "vendido hoje" ao vivo saiu,
  // porque de manhã mostrava um valor menor que a média).
  const cartao = porDia
    ? {
        rotulo: "Vendido por dia no Mercado Livre pelos lojistas da Velo",
        valor: `R$ ${formatarNumero(porDia)}`,
        selo: brutoAoVivo ? `Média dos últimos ${dias} dias, todos juntos` : `Média de ${RETRATO_DAS_VENDAS.periodo}, todos juntos`,
      }
    : numeros.produtos
      ? { rotulo: "Produtos prontos para anunciar", valor: formatarNumero(numeros.produtos), selo: "Fornecedores brasileiros" }
      : null;

  return (
    <div className="flex flex-1 flex-col items-center text-center">
      {cartao && (
        <Entra className="w-full">
          <div className="rounded-[22px] bg-[#111111] px-5 pb-5 pt-5 shadow-[0_24px_50px_-30px_rgba(17,17,17,0.8)]">
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-white/70">{cartao.rotulo}</p>
            {/* Verde, como placar de vendas (pedido do dono, 01/12/2026). */}
            <p className="mt-2 text-[38px] font-extrabold tracking-[-0.03em] text-[#4ADE80] sm:text-[48px]">
              <NumeroRolando texto={cartao.valor} />
            </p>
            {cartao.selo && (
              <span className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[12px] font-medium text-white/80">
                <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80]" />
                {cartao.selo}
              </span>
            )}
          </div>
        </Entra>
      )}

      <Entra ordem={2} className="mt-6">
        <h2 className="text-balance text-[28px] font-extrabold leading-[1.15] tracking-[-0.035em] text-[#111111] sm:text-[38px]">
          {movimentado ? (
            <>
              Os anúncios criados por pessoas comuns na Velo faturam mais de{" "}
              <span className="whitespace-nowrap text-[#2563EB]">{reaisCompacto(movimentado)} por mês</span> de forma anônima.
            </>
          ) : (
            <>
              Pessoas comuns estão vendendo no Mercado Livre com a Velo <span className="text-[#2563EB]">de forma anônima</span>,
              sem estoque.
            </>
          )}
        </h2>
      </Entra>
      <Entra ordem={3} className="mt-3">
        <p className="text-pretty text-[16px] leading-[1.5] text-[#55534E]">
          Montados pela IA da Velo a partir de um produto que você escolhe no catálogo.
        </p>
      </Entra>

      <ul className="mt-6 w-full space-y-2.5 text-left">
        {SEM_PRECISAR.map((item, indice) => (
          <Entra key={item} ordem={4 + indice}>
            <li className="flex items-center gap-3 rounded-[12px] border-l-[3px] border-[#DC2626] bg-white px-4 py-3.5 shadow-[0_8px_20px_-16px_rgba(17,17,17,0.35)] ring-1 ring-black/[0.04]">
              <X className="h-[18px] w-[18px] shrink-0 text-[#DC2626]" strokeWidth={3} />
              <span className="text-[15px] font-medium text-[#111111]">{item}</span>
            </li>
          </Entra>
        ))}
      </ul>

      <Rodape>
        <div className="w-full">
          <button
            type="button"
            onClick={aoAvancar}
            className="group flex h-14 w-full items-center justify-center gap-3 rounded-full bg-[#2563EB] text-[15.5px] font-bold text-white shadow-[0_14px_30px_-18px_rgba(37,99,235,0.9)] outline-none transition-[background-color,transform] duration-200 hover:-translate-y-px hover:bg-[#1D4ED8] active:translate-y-0 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F3EF]"
          >
            Entender mais
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#2563EB] transition-transform duration-200 group-hover:translate-x-0.5">
              <ArrowRight className="h-4 w-4" strokeWidth={2.6} />
            </span>
          </button>
        </div>
      </Rodape>
    </div>
  );
};

/* ---------- 4. Por que o Mercado Livre ---------- */

/* Modelo da página de exemplo do dono (01/12/2026): "comparação entre modelos"
   num cartão escuro, a Velo no meio em destaque azul, os outros com X, cada
   linha abre com a seta; depois um aviso "Atenção". É o "inimigo em comum":
   mostra por que os outros jeitos cansam e este não. */
const CAMINHOS = [
  {
    nome: "Montar estoque",
    marcas: "Dinheiro parado · Guardar produto · Risco de encalhe",
    texto: "Você paga os produtos antes, guarda em casa e torce para vender.",
    destaque: false,
  },
  {
    nome: "Mercado Livre com a Velo",
    marcas: "Sem estoque · Anúncio pela IA · Comprador já procurando",
    texto: "Você anuncia produtos de fornecedores brasileiros e só paga o produto depois que vende.",
    destaque: true,
  },
  {
    nome: "Vender com vídeos",
    marcas: "Precisa aparecer · Gravar todo dia · Depende de alcance",
    texto: "Você precisa gravar, aparecer e postar todo dia para alguém te ver.",
    destaque: false,
  },
];

export const EtapaCaminhos = ({ aoAvancar }: { aoAvancar: () => void }) => {
  const [aberto, setAberto] = useState("Mercado Livre com a Velo");

  return (
    <div className="flex flex-1 flex-col">
      <Entra className="text-center">
        <p className="text-balance text-[19px] font-medium leading-snug text-[#3A3833] sm:text-[22px]">
          E esse resultado vem de <strong className="font-extrabold text-[#111111]">um único modelo simples</strong>, sinalizado
          abaixo 👇
        </p>
      </Entra>

      <Entra ordem={1} className="mt-6">
        <div className="rounded-[24px] bg-[#111111] p-3 shadow-[0_24px_50px_-30px_rgba(17,17,17,0.8)]">
          <p className="px-2 pb-3 pt-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white/60">Comparação entre modelos</p>
          <ul className="space-y-2">
            {CAMINHOS.map((caminho) => {
              const estaAberto = aberto === caminho.nome;
              return (
                <li key={caminho.nome}>
                  <button
                    type="button"
                    onClick={() => setAberto(estaAberto ? "" : caminho.nome)}
                    aria-expanded={estaAberto}
                    className={`flex w-full items-start gap-3 rounded-[16px] text-left outline-none transition-colors focus-visible:ring-2 focus-visible:ring-[#60A5FA] ${
                      caminho.destaque
                        ? "-mx-1 w-[calc(100%+8px)] bg-[#2563EB] px-4 py-4 shadow-[0_18px_36px_-18px_rgba(37,99,235,0.9)]"
                        : "bg-white/[0.06] px-3.5 py-3 hover:bg-white/[0.09]"
                    }`}
                  >
                    {caminho.destaque ? (
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] bg-white">
                        <VeloMark size={30} />
                      </span>
                    ) : (
                      <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-white/10 text-white/80">
                        <X className="h-4 w-4" strokeWidth={2.8} />
                      </span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className={`block font-bold ${caminho.destaque ? "text-[16.5px] text-white" : "text-[15px] text-white/90"}`}>
                        {caminho.nome}
                      </span>
                      <span className={`mt-0.5 block text-[12.5px] leading-snug ${caminho.destaque ? "text-white/85" : "text-white/50"}`}>
                        {caminho.marcas}
                      </span>
                      {estaAberto && (
                        <motion.span
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          className={`block overflow-hidden pt-2 text-[14px] leading-snug ${caminho.destaque ? "text-white" : "text-white/75"}`}
                        >
                          {caminho.texto}
                        </motion.span>
                      )}
                    </span>
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[9px] transition-transform duration-200 ${
                        caminho.destaque ? "bg-white text-[#2563EB]" : "bg-white/10 text-white/80"
                      } ${estaAberto ? "rotate-180" : ""}`}
                    >
                      <ChevronDown className="h-4 w-4" strokeWidth={2.6} />
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </Entra>

      <Entra ordem={2} className="mt-5">
        <div className="rounded-[18px] bg-[#FFF8E6] px-4 py-3.5 ring-1 ring-[#F2C94C]">
          <span className="inline-flex rounded-[6px] bg-[#F2C94C] px-2 py-0.5 text-[11px] font-extrabold uppercase tracking-[0.08em] text-[#5C4300]">
            Atenção
          </span>
          <p className="mt-2 text-[14.5px] font-medium leading-snug text-[#5C4300]">
            🚨 No Mercado Livre você não força nada: o comprador já entra procurando o produto. Você só precisa estar lá com o
            anúncio certo, ao contrário dos outros modelos. 🚨
          </p>
        </div>
      </Entra>

      <Rodape>
        <button
          type="button"
          onClick={aoAvancar}
          className="group flex h-14 w-full items-center justify-center gap-3 rounded-full bg-[#2563EB] text-[15.5px] font-bold text-white shadow-[0_14px_30px_-18px_rgba(37,99,235,0.9)] outline-none transition-[background-color,transform] duration-200 hover:-translate-y-px hover:bg-[#1D4ED8] active:translate-y-0 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F4F3EF]"
        >
          Ver na prática
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white text-[#2563EB] transition-transform duration-200 group-hover:translate-x-0.5">
            <ArrowRight className="h-4 w-4" strokeWidth={2.6} />
          </span>
        </button>
      </Rodape>
    </div>
  );
};

// As etapas "Como funciona, em quatro passos" e "O que muda quando você vende com a Velo"
// saíram do funil a pedido do dono (01/12/2026).
// A etapa de planos foi para `AssinaturaDaVelo.tsx` (01/12/2026).
