/* Peças do visual das Configurações (30/11/2026, referência de tela de conta
   que o dono mandou): campos em cartões brancos com borda fina, rótulo em
   negrito à esquerda, valor em cinza e lápis à direita; campos curtos lado a
   lado; avisos em cartões cinza com ícone num quadradinho branco; nota pequena
   com "i"; botão preto no canto inferior direito. Só a estrutura e o estilo
   vêm da referência. */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { InformationCircleIcon, PencilEdit02Icon, type UserIcon } from "hugeicons-react";

/* Mesma fonte da variável `--velo-fonte-titulo` (index.css), a fonte de títulos da Velo. */
export const SERIFA_DAS_CONFIGURACOES = "var(--velo-fonte-titulo)";
export const FONTE_DAS_CONFIGURACOES = '"Inter", ui-sans-serif, system-ui, sans-serif';
/* Inline de propósito: a regra global de h1/h2 (Inter 550) vence as classes. Apesar do nome, desde 15/12/2026 é a Inter leve. */
export const estiloDaSerifa = { fontFamily: SERIFA_DAS_CONFIGURACOES, fontWeight: 400, letterSpacing: "-0.01em" } as const;

const foco = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40";

/* Cartão branco base de todos os campos. */
export const cartaoBranco =
  "rounded-[12px] border border-[#E6E6E3] bg-white dark:border-white/10 dark:bg-[#18181B]";

export const TituloDaSecao = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <h2
    className={`text-[27px] font-normal leading-[1.1] tracking-[-0.01em] text-[#141414] dark:text-white ${className}`}
    style={estiloDaSerifa}
  >
    {children}
  </h2>
);

/* Linha de campo: rótulo, valor (ou controle) e ação à direita. */
export const CampoEmLinha = ({
  rotulo,
  children,
  acao,
  className = "",
}: {
  rotulo: string;
  children?: ReactNode;
  acao?: ReactNode;
  className?: string;
}) => (
  <div className={`${cartaoBranco} flex min-h-[54px] flex-col gap-1.5 px-5 py-3 sm:flex-row sm:items-center sm:gap-4 sm:px-7 ${className}`}>
    <span className="shrink-0 text-[14px] font-semibold text-[#141414] dark:text-white sm:w-[150px]">{rotulo}</span>
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <div className="min-w-0 flex-1 text-[14px] text-[#6B6B68] dark:text-zinc-400">{children}</div>
      {acao}
    </div>
  </div>
);

export const BotaoLapis = ({ rotulo, onClick }: { rotulo: string; onClick: () => void }) => (
  <button
    type="button"
    aria-label={rotulo}
    title={rotulo}
    onClick={onClick}
    className={`${foco} grid size-8 shrink-0 place-items-center rounded-[8px] text-[#1A1A1A] transition-colors hover:bg-[#F2F2F0] dark:text-zinc-200 dark:hover:bg-white/10`}
  >
    <PencilEdit02Icon size={17} strokeWidth={1.6} aria-hidden="true" />
  </button>
);

const entradaEmLinha =
  "w-full min-w-0 rounded-[7px] border border-[#E2E2DF] bg-[#FAFAF9] px-2.5 py-1.5 text-[14px] text-[#141414] outline-none transition focus:border-[#2563EB] focus:bg-white dark:border-white/15 dark:bg-white/5 dark:text-white";

/* Campo de texto editável: mostra o valor em cinza; o lápis troca por uma
   caixa de texto no mesmo lugar. Quem guarda é o botão "Salvar alterações". */
export const CampoTexto = ({
  rotulo,
  valor,
  onChange,
  vazio = "Não informado",
  placeholder,
  tipo = "text",
  autoComplete,
}: {
  rotulo: string;
  valor: string;
  onChange: (valor: string) => void;
  vazio?: string;
  placeholder?: string;
  tipo?: string;
  autoComplete?: string;
}) => {
  const [editando, setEditando] = useState(false);
  const entradaRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editando) entradaRef.current?.focus();
  }, [editando]);

  return (
    <CampoEmLinha
      rotulo={rotulo}
      acao={editando ? undefined : <BotaoLapis rotulo={`Editar ${rotulo.toLowerCase()}`} onClick={() => setEditando(true)} />}
    >
      {editando ? (
        <input
          ref={entradaRef}
          type={tipo}
          aria-label={rotulo}
          autoComplete={autoComplete}
          placeholder={placeholder}
          value={valor}
          onChange={(evento) => onChange(evento.target.value)}
          onBlur={() => setEditando(false)}
          onKeyDown={(evento) => {
            if (evento.key === "Enter" || evento.key === "Escape") {
              evento.preventDefault();
              evento.stopPropagation();
              setEditando(false);
            }
          }}
          className={entradaEmLinha}
        />
      ) : (
        <span className={`block truncate ${valor ? "" : "text-[#A8A8A4]"}`}>{valor || vazio}</span>
      )}
    </CampoEmLinha>
  );
};

/* Campo curto (rótulo em cima, valor embaixo), para ficar lado a lado. */
export const CampoCurto = ({
  rotulo,
  children,
  acao,
  className = "",
}: {
  rotulo: string;
  children: ReactNode;
  acao?: ReactNode;
  className?: string;
}) => (
  <div className={`${cartaoBranco} flex min-h-[76px] items-start gap-2 px-5 py-4 sm:px-7 ${className}`}>
    <div className="min-w-0 flex-1">
      <span className="block text-[14px] font-semibold text-[#141414] dark:text-white">{rotulo}</span>
      <div className="mt-1.5 text-[14px] text-[#6B6B68] dark:text-zinc-400">{children}</div>
    </div>
    {acao}
  </div>
);

export const entradaCurta =
  "w-full min-w-0 border-0 bg-transparent p-0 text-[14px] text-[#141414] outline-none placeholder:text-[#A8A8A4] focus:ring-0 dark:text-white";

/* Aviso: cartão cinza com o ícone num quadradinho branco. */
export const Aviso = ({
  Icone,
  children,
  tom = "neutro",
}: {
  Icone: typeof UserIcon;
  children: ReactNode;
  tom?: "neutro" | "perigo";
}) => (
  <div className="flex items-start gap-3.5 rounded-[12px] border border-[#E2E2DF] bg-[#EFEFED] p-4 dark:border-white/10 dark:bg-white/[0.04] sm:flex-col sm:items-stretch sm:gap-4 sm:p-6">
    <span className="grid size-10 shrink-0 place-items-center rounded-[9px] border border-[#E2E2DF] bg-white dark:border-white/10 dark:bg-[#18181B]">
      <Icone
        size={19}
        strokeWidth={1.6}
        aria-hidden="true"
        className={tom === "perigo" ? "text-[#DC2626]" : "text-[#1A1A1A] dark:text-zinc-200"}
      />
    </span>
    <p className="text-[13.5px] leading-[1.55] text-[#5E5E5B] dark:text-zinc-400 [&_strong]:font-semibold [&_strong]:text-[#2A2A28] dark:[&_strong]:text-zinc-200">
      {children}
    </p>
  </div>
);

/* Nota pequena com o ícone "i". */
export const Nota = ({ children, className = "" }: { children: ReactNode; className?: string }) => (
  <p className={`flex items-start gap-2.5 text-[12.5px] leading-[1.5] text-[#7A7A76] dark:text-zinc-500 ${className}`}>
    <InformationCircleIcon size={17} strokeWidth={1.6} aria-hidden="true" className="mt-px shrink-0 text-[#8E8E8A]" />
    <span>{children}</span>
  </p>
);

export const botaoPreto =
  `${foco} inline-flex h-10 items-center justify-center gap-2 rounded-[9px] bg-[#111111] px-5 text-[14px] font-medium text-white transition-colors hover:bg-[#2A2A2A] disabled:cursor-default disabled:bg-[#B9B9B6] dark:bg-white dark:text-black dark:hover:bg-zinc-200 dark:disabled:bg-white/30`;

export const botaoClaro =
  `${foco} inline-flex h-10 items-center justify-center gap-2 rounded-[9px] border border-[#E2E2DF] bg-white px-4 text-[14px] font-medium text-[#1A1A1A] transition-colors hover:bg-[#F4F4F2] disabled:cursor-default disabled:opacity-60 dark:border-white/15 dark:bg-transparent dark:text-white dark:hover:bg-white/10`;

export const botaoPequeno =
  `${foco} inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] border border-[#E2E2DF] bg-white px-3 text-[13px] font-medium text-[#1A1A1A] transition-colors hover:bg-[#F4F4F2] disabled:opacity-60 dark:border-white/15 dark:bg-transparent dark:text-white dark:hover:bg-white/10`;

/* Rodapé com o botão preto no canto inferior direito. */
export const RodapeDeAcoes = ({ children }: { children: ReactNode }) => (
  <div className="mt-8 flex flex-wrap items-center justify-end gap-2.5">{children}</div>
);

/* Etiqueta pequena (ex.: "Em breve", "Conectado"). */
export const Etiqueta = ({ children, tom = "neutro" }: { children: ReactNode; tom?: "neutro" | "ok" | "azul" }) => (
  <span
    className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11.5px] font-medium ${
      tom === "ok"
        ? "bg-[#ECFDF3] text-[#15803D] dark:bg-emerald-500/15 dark:text-emerald-300"
        : tom === "azul"
          ? "bg-[#EFF4FF] text-[#1E3A8A] dark:bg-blue-500/15 dark:text-blue-300"
          : "bg-[#F1F1EF] text-[#5E5E5B] dark:bg-white/10 dark:text-zinc-400"
    }`}
  >
    {children}
  </span>
);
