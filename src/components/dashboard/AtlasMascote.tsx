import { useEffect, useRef, useState } from "react";
import { RostoDoTilo, useOlharDoTilo, type ExpressaoDoTilo } from "@/components/tilo/RostoDoTilo";

type Props = {
  focada: boolean;
  digitando: boolean;
  enviando: boolean;
  onClick: () => void;
};

/**
 * O Tilo ao lado do nome, no título do Novo chat (do tamanho da letra de 48px). Os olhos seguem o cursor e, enquanto a
 * pessoa escreve, olham para o texto; a expressão acompanha o que ela faz na caixa.
 */
const AtlasMascote = ({ focada, digitando, enviando, onClick }: Props) => {
  const ref = useRef<HTMLButtonElement>(null);
  const [sobre, setSobre] = useState(false);
  const [alegre, setAlegre] = useState(false);
  useOlharDoTilo(ref, digitando);

  // O clique deixa o Tilo animado por um instante.
  useEffect(() => {
    if (!alegre) return;
    const timer = window.setTimeout(() => setAlegre(false), 1200);
    return () => window.clearTimeout(timer);
  }, [alegre]);

  const expressao: ExpressaoDoTilo = enviando
    ? "pensando"
    : alegre
      ? "animado"
      : digitando
        ? "atento"
        : sobre
          ? "feliz"
          : focada
            ? "atento"
            : "ouvindo";

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => {
        setAlegre(true);
        onClick();
      }}
      onPointerEnter={() => setSobre(true)}
      onPointerLeave={() => setSobre(false)}
      aria-label="Falar com o Tilo"
      className="ml-3.5 inline-block cursor-pointer rounded-[10px] align-baseline !bg-transparent p-0 text-[#2563EB] !shadow-none outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 focus-visible:ring-offset-4"
    >
      <RostoDoTilo expressao={expressao} largura={60} />
    </button>
  );
};

export default AtlasMascote;
