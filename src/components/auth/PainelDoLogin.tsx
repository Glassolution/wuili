import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";

/*
  Painel com foto da tela de login (30/12/2026, referência mandada pelo dono).
  No computador ocupa a metade direita, com texto e setas; no celular e no tablet é só
  uma faixa com a primeira foto, no alto. Fotos: scripts/gerar-fotos-login.mjs.

  Sem as estrelas da referência: a Velo não tem nota de avaliação. A frase da Rafaela
  (cliente real, a mesma da landing) fica sobre uma foto sem ninguém e com o retrato
  dela ao lado do nome, para ela não ser confundida com as pessoas das fotos.
*/
type Quadro = {
  foto: string;
  srcSet?: string;
  posicao: string;
  texto: string;
  nome: string;
  linhas: [string, string];
  retrato?: string;
};

const QUADROS: Quadro[] = [
  {
    foto: "/landing/login-painel-1-1176.webp",
    srcSet: "/landing/login-painel-1-720.webp 720w, /landing/login-painel-1-1176.webp 1176w",
    posicao: "object-[52%_24%] lg:object-[52%_50%]",
    texto: "Venda no Mercado Livre sem comprar estoque. Você só paga o fornecedor depois que o cliente compra.",
    nome: "Fornecedores brasileiros",
    linhas: ["Eles embalam e enviam", "Você acompanha tudo em Pedidos"],
  },
  {
    foto: "/landing/login-painel-2-900.webp",
    posicao: "object-[80%_50%]",
    texto: "“No fim deu tudo certo, minhas vendas começaram e não foi tão difícil assim. Eu recomendo.”",
    nome: "Rafaela",
    linhas: ["Lojista da Velo", "Vende no Mercado Livre"],
    retrato: "/vender/rafaela.jpg",
  },
  {
    foto: "/landing/login-painel-3-790.webp",
    posicao: "object-center",
    texto: "A IA monta o anúncio do produto. Você revisa, ajusta o preço e publica.",
    nome: "Anúncio com IA",
    linhas: ["Título, descrição e preço sugerido", "Pronto para o Mercado Livre"],
  },
];

const SETA =
  "grid size-12 place-items-center rounded-full border border-white/70 text-white transition-colors hover:bg-white hover:text-[#101828] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

const PainelDoLogin = () => {
  const [atual, setAtual] = useState(0);
  const quadro = QUADROS[atual];
  const andar = (passo: number) => setAtual((n) => (n + passo + QUADROS.length) % QUADROS.length);

  return (
    <aside
      aria-label="Sobre a Velo"
      className="relative order-first h-[132px] shrink-0 overflow-hidden bg-[#1B2A6B] sm:h-[240px] lg:sticky lg:top-0 lg:order-last lg:h-[100dvh] [@media(max-height:620px)]:max-lg:hidden"
    >
      {QUADROS.map((q, i) => (
        <img
          key={q.foto}
          src={q.foto}
          srcSet={q.srcSet}
          sizes={q.srcSet ? "(max-width: 1023px) 100vw, 50vw" : undefined}
          alt=""
          // As outras fotos só existem no computador: `hidden` + lazy não baixa nada no celular.
          loading={i === 0 ? "eager" : "lazy"}
          decoding="async"
          className={`absolute inset-0 h-full w-full select-none object-cover transition-opacity duration-500 ease-out motion-reduce:transition-none ${q.posicao} ${i === 0 ? "" : "hidden lg:block"} ${i === atual ? "opacity-100" : "opacity-0"}`}
        />
      ))}

      <div aria-hidden="true" className="absolute inset-x-0 bottom-0 hidden h-[68%] bg-[linear-gradient(180deg,rgba(9,14,32,0)_0%,rgba(9,14,32,0.5)_45%,rgba(9,14,32,0.82)_100%)] lg:block" />

      <div className="absolute inset-x-0 bottom-0 hidden p-10 text-white lg:block xl:p-12">
        <div aria-live="polite">
          <p className="max-w-[560px] text-balance text-[28px] font-semibold leading-[1.28] tracking-[-0.02em] xl:text-[34px]">{quadro.texto}</p>
          <div className="mt-8 flex min-h-[76px] items-center gap-4 pr-[128px]">
            {quadro.retrato && <img src={quadro.retrato} alt="Retrato da Rafaela" className="size-14 shrink-0 rounded-full object-cover" />}
            <div>
              <p className="text-[22px] font-semibold leading-7 tracking-[-0.015em] xl:text-[24px]">{quadro.nome}</p>
              <p className="mt-1 text-[15px] font-semibold leading-6">{quadro.linhas[0]}</p>
              <p className="text-[14px] leading-5 text-white/85">{quadro.linhas[1]}</p>
            </div>
          </div>
        </div>
        <div className="absolute bottom-10 right-10 flex gap-4 xl:bottom-12 xl:right-12">
          <button type="button" aria-label="Anterior" onClick={() => andar(-1)} className={SETA}>
            <ArrowLeft size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
          <button type="button" aria-label="Próximo" onClick={() => andar(1)} className={SETA}>
            <ArrowRight size={20} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
};

export default PainelDoLogin;
