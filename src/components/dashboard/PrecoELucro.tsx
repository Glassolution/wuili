import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { PencilEdit02Icon } from "hugeicons-react";
import { AvatarDoTilo, useOlharDoTilo, type ExpressaoDoTilo } from "@/components/tilo/RostoDoTilo";
import "./PrecoELucro.css";

const formatBRL = (valor: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(valor);

const emReais = (valor: number) => valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
// Algarismos têm 1ch; ponto e vírgula, perto de um terço disso.
const larguraDoTexto = (texto: string) => `${[...texto].reduce((soma, letra) => soma + (/\d/.test(letra) ? 0.97 : 0.31), 0.08)}ch`;

/** "1.119,90", "1.119", "89,9" ou "89.9" → número com ponto, no máximo dois centavos. */
const lerPreco = (texto: string) => {
  const ehMilhar = texto.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(texto);
  const numero = (ehMilhar ? texto.replace(/\./g, "") : texto).replace(",", ".");
  return numero.match(/^\d*(\.\d{0,2})?/)?.[0] ?? "";
};

const ROTULO = "text-[14px] max-[359px]:text-[13px] leading-5 text-[#525252]";
const VALOR =
  "mt-1 whitespace-nowrap text-[clamp(20px,5.8vw,24px)] font-semibold leading-8 tracking-[-0.02em] tabular-nums text-[#0A0A0A]";
const DETALHE = "mt-1 text-[13px] leading-5 text-[#737373]";

type Props = {
  custo: number;
  preco: number;
  sugerido: number;
  lucro: number;
  aoMudarPreco: (valor: string) => void;
};

/**
 * A conta do preço no modal de publicação (02/01/2027, pedido do dono: o balão do Tilo
 * com a sugestão "ficou confuso"): custo e preço em cima, lado a lado, e o
 * lucro no centro embaixo, um pouco maior. Tudo simétrico no mesmo eixo e sem molduras. O Tilo não fala mais aqui, só reage ao valor.
 */
const PrecoELucro = ({ custo, preco, sugerido, lucro, aoMudarPreco }: Props) => {
  const campoRef = useRef<HTMLInputElement>(null);
  const tiloRef = useRef<HTMLSpanElement>(null);
  const [editando, setEditando] = useState(false);
  const [digitado, setDigitado] = useState("");
  const [reagindo, setReagindo] = useState(false);
  const primeira = useRef(true);
  const recemFocado = useRef(false);
  useOlharDoTilo(tiloRef, false);

  // Ao entrar no campo, o valor já fica selecionado: digitar substitui.
  useLayoutEffect(() => {
    if (editando) campoRef.current?.select();
  }, [editando]);

  // A cada preço novo, o Tilo se anima por um instante.
  useEffect(() => {
    if (primeira.current) {
      primeira.current = false;
      return;
    }
    setReagindo(true);
    const tempo = window.setTimeout(() => setReagindo(false), 900);
    return () => window.clearTimeout(tempo);
  }, [preco]);

  const daLucro = lucro > 0;
  const foraDoSugerido = Math.abs(preco - sugerido) > 0.009;
  const expressao: ExpressaoDoTilo = !daLucro ? "desculpa" : reagindo ? "animado" : editando ? "atento" : "contente";

  // Com o campo em uso vale o que a pessoa digita; fora dele, o valor formatado como os outros dois.
  const textoDoCampo = editando ? digitado : preco > 0 ? emReais(preco) : "";
  const aoDigitar = (texto: string) => {
    const limpo = texto.replace(/[^\d.,]/g, "").replace(/,(\d{0,2}).*$/, ",$1");
    recemFocado.current = false;
    setDigitado(limpo);
    aoMudarPreco(lerPreco(limpo));
  };

  return (
    <div className="text-center">
      <div className="grid grid-cols-2 divide-x divide-[#E5E5E5]">
        <div className="px-2">
          <p className={ROTULO}>Custo do produto</p>
          <p className={VALOR}>{formatBRL(custo)}</p>
          <p className={DETALHE}>Pago só depois da venda</p>
        </div>

        <div className="px-2">
          {/* O lápis fica fora do fluxo para o rótulo continuar no centro. */}
          <label htmlFor="import-preco" className={`${ROTULO} relative mx-auto block w-fit cursor-pointer`}>
            Você vende por
            <PencilEdit02Icon aria-hidden size={15} strokeWidth={1.7} className="absolute left-full top-0.5 ml-1 text-[#2563EB]" />
          </label>
          <div
            onClick={() => campoRef.current?.focus()}
            className={`${VALOR} preco-campo mx-auto flex w-fit max-w-full cursor-text items-center`}
          >
            <span>R$&nbsp;</span>
            <input
              ref={campoRef}
              id="import-preco"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0,00"
              value={textoDoCampo}
              onChange={(evento) => aoDigitar(evento.target.value)}
              onFocus={() => {
                setDigitado(preco > 0 ? emReais(preco).replace(/\./g, "") : "");
                setEditando(true);
                recemFocado.current = true;
              }}
              onMouseUp={(evento) => {
                // O clique que dá foco desfaria a seleção do valor inteiro.
                if (!recemFocado.current) return;
                recemFocado.current = false;
                evento.preventDefault();
                evento.currentTarget.select();
              }}
              onBlur={() => setEditando(false)}
              style={{ width: larguraDoTexto(textoDoCampo || "0,00") }}
              className="min-w-0 max-w-[170px] bg-transparent p-0 tabular-nums caret-[#2563EB] outline-none placeholder:text-[#A3A3A3]"
            />
          </div>
          {foraDoSugerido ? (
            <button
              type="button"
              onClick={() => aoMudarPreco(String(sugerido))}
              className="-mb-2 mx-auto block pb-2 pt-1 text-[13px] font-medium leading-5 text-[#2563EB] hover:text-[#1D4ED8]"
            >
              Usar {formatBRL(sugerido)}
            </button>
          ) : (
            <p className={DETALHE}>Preço sugerido</p>
          )}
        </div>
      </div>

      <div className="mt-7">
        <span ref={tiloRef} className={`preco-tilo mx-auto w-fit ${reagindo ? "preco-tilo-reage" : ""}`}>
          <AvatarDoTilo tamanho={44} expressao={expressao} />
        </span>
        <p className="mt-3 text-[14px] font-medium leading-5 text-[#0A0A0A]">
          {daLucro ? "Seu lucro por venda" : "Seu prejuízo por venda"}
        </p>
        <p
          aria-live="polite"
          className={`mt-0.5 whitespace-nowrap text-[32px] font-semibold leading-10 tracking-[-0.025em] tabular-nums transition-colors duration-300 ${daLucro ? "text-[#15803D]" : "text-[#B91C1C]"}`}
        >
          {formatBRL(Math.abs(lucro))}
        </p>
        <p className={DETALHE}>
          {daLucro ? "Antes das taxas do Mercado Livre, frete e impostos." : "Esse preço não cobre o custo do produto."}
        </p>
      </div>
    </div>
  );
};

export default PrecoELucro;
