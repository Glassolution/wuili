import { FormEvent, KeyboardEvent as ReactKeyboardEvent, ReactNode, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { ImagemResponsiva } from "@/components/landing/ImagemResponsiva";
import { LogoVelo, VitrineChamada, VitrineExemplos } from "@/components/landing/VitrineExemplos";
import mascoteApontando from "@/assets/mascote/apontando.webp";
import { guardarIdeiaDaLanding } from "@/lib/ideiaDaLanding";
import { tiktokCliqueCadastro } from "@/lib/tiktokPixel";
import { metaVeloCliqueCadastro } from "@/lib/veloMetaPixel";
import { urlComOrigem } from "@/lib/origemVisitante";

/*
  Landing da Velo (rota "/"), no modelo da base44.com (nov/2026).

  Mensagem: qualquer pessoa pode vender online com a Velo — criando a própria loja
  ou publicando no Mercado Livre (onde estão os lojistas atuais). Uma página só,
  responsiva: a mesma estrutura serve celular e desktop.

  Regras que continuam valendo (CLAUDE.md §11):
  - nada de número, depoimento ou resultado inventado;
  - nenhuma promessa de ganho;
  - nada de "grátis" nos botões (não existe plano gratuito);
  - nada de dado pessoal na URL: o Pixel da Meta manda a URL inteira. Por isso a
    ideia digitada no hero vai para o cadastro por estado de navegação e
    sessionStorage, nunca por query string.
*/

const FONTE_TITULO = "[font-family:'Inter_Tight','Inter',ui-sans-serif,system-ui,sans-serif]";
const TITULO = `${FONTE_TITULO} font-semibold tracking-[-0.042em] sm:tracking-[-0.055em] text-[#16181D]`;

/* Seções abaixo da hero, no estilo da página do ChatGPT da OpenAI (01/12/2026, pedido do dono). */
/* Cores da Velo: branco e azul (#2563EB, escuro #1E3A8A). A cor do texto vai em cada uso. */
const TITULO_SECAO = "mx-auto max-w-[900px] text-center text-[clamp(30px,3.6vw,48px)] font-medium leading-[1.1] tracking-[-0.03em]";
const SUBTITULO_SECAO = "mx-auto mt-4 max-w-[640px] text-center text-[16px] leading-[1.6] sm:text-[18px]";
const BOTAO_AZUL =
  "inline-flex h-10 items-center gap-1.5 rounded-full bg-[#2563EB] px-5 text-[14px] font-medium text-white transition hover:bg-[#1D4ED8] active:scale-[0.98]";

/*
  Números informados pela operação em 17/11/2026 (mesmos da landing anterior):
  - lojistas: piso. Se o banco (rpc_landing_stats) passar disso, vale o banco,
    arredondado para baixo em 50.
  - vendas: soma do que os lojistas da Velo vendem por mês. Não é promessa de
    ganho para quem entra; atualize aqui quando o número mudar.
*/
const LOJISTAS_ATIVOS_PISO = 1250;
const VENDAS_MES_LOJISTAS = "R$ 300 mil+";

type Canal = "loja" | "mercado-livre" | "pagina" | "imagens" | "catalogo";

/*
  Desde 28/11/2026 o público só vê o que o Tilo já faz bem: publicar no Mercado
  Livre e encontrar produtos. Loja online, Página de vendas e Imagens com IA
  saíram do seletor enquanto a criação de loja é ajustada (fica só para admins,
  travada também na função `atlas-chat`). Para voltar, é só devolver os itens:
    { id: "loja", rotulo: "Loja online", inicio: "Quero criar minha loja online para vender " },
    { id: "pagina", rotulo: "Página de vendas", inicio: "Quero uma página de vendas para " },
    { id: "imagens", rotulo: "Imagens com IA", inicio: "Quero criar imagens com IA para " },
*/
const CANAIS: { id: Canal; rotulo: string; inicio: string }[] = [
  { id: "mercado-livre", rotulo: "Mercado Livre", inicio: "Quero vender no Mercado Livre " },
  { id: "catalogo", rotulo: "Encontrar produtos", inicio: "Quero achar um produto para vender sem estoque no nicho de " },
];

// Exemplos que o campo do hero vai "digitando" enquanto a pessoa não escreve nada.
const EXEMPLOS_DIGITADOS = [
  "Quero vender acessórios para pet no Mercado Livre",
  "Quero vender produtos de beleza sem ter estoque",
  "Quero achar um produto de cozinha para vender",
  "Quero publicar fones bluetooth no Mercado Livre",
];

/*
  Menu do topo no modelo da Base44: itens com seta abrem um painel ao passar o
  mouse (ou ao clicar, no toque/teclado), itens sem seta rolam até a seção, e um
  destaque em azul entre quadradinhos (lá é "Superagents", aqui é o Tilo).
  Todos os destinos existem nesta página ou no app: nada de âncora morta.
*/
type ItemPainel = { titulo: string; texto: string; alvo?: string; href?: string };
type ItemMenu = { rotulo: string; alvo?: string; painel?: ItemPainel[] };

const MENU: ItemMenu[] = [
  {
    rotulo: "Produto",
    painel: [
      { titulo: "Loja online", texto: "Sua loja com seu nome e seu link, a partir de modelos prontos.", alvo: "formas-de-vender" },
      { titulo: "Mercado Livre", texto: "Publique anúncios com título, descrição e fotos já montados.", alvo: "formas-de-vender" },
      { titulo: "Catálogo Velo", texto: "Produtos de fornecedores brasileiros, sem estoque.", alvo: "recursos" },
      { titulo: "Páginas e imagens com IA", texto: "Gere a página de vendas e variações de imagem do produto.", alvo: "recursos" },
    ],
  },
  {
    rotulo: "Para quem",
    painel: [
      { titulo: "Quem está começando", texto: "Da ideia à primeira venda, passo a passo.", alvo: "como-funciona" },
      { titulo: "Quem já vende no Mercado Livre", texto: "Catálogo, anúncios e pedidos no mesmo painel.", alvo: "formas-de-vender" },
      { titulo: "Quem quer a própria loja", texto: "Um canal seu, para divulgar onde quiser.", alvo: "formas-de-vender" },
    ],
  },
  {
    rotulo: "Ajuda",
    painel: [
      { titulo: "Central de Ajuda", texto: "Tutoriais e respostas sobre a plataforma.", href: "/ajuda" },
      { titulo: "Perguntas frequentes", texto: "Estoque, loja própria, Mercado Livre e mais.", alvo: "perguntas-frequentes" },
    ],
  },
  { rotulo: "Como funciona", alvo: "como-funciona" },
  { rotulo: "Recursos", alvo: "recursos" },
];

// Menu do celular: lista simples, sem painéis.
const MENU_CELULAR = [
  { rotulo: "Loja online", alvo: "formas-de-vender" },
  { rotulo: "Mercado Livre", alvo: "formas-de-vender" },
  { rotulo: "Como funciona", alvo: "como-funciona" },
  { rotulo: "Tilo IA", alvo: "atlas" },
  { rotulo: "Recursos", alvo: "recursos" },
  { rotulo: "Perguntas", alvo: "perguntas-frequentes" },
];

/* Linhas da seção "formas de vender": cada uma abre um texto curto. Só recursos que existem no produto. */
const FORMAS = [
  {
    titulo: "Sua loja, com seu nome e seu link",
    texto: "Escolha um modelo pronto, coloque os produtos do catálogo e ajuste textos, cores e fotos no editor, sem código. Depois é só divulgar no Instagram, WhatsApp, TikTok ou em anúncios.",
  },
  {
    titulo: "Anúncios prontos no Mercado Livre",
    texto: "Conecte sua conta do Mercado Livre e publique direto da Velo. O anúncio sai com título, descrição e fotos já montados, e você revisa antes de publicar.",
  },
  {
    titulo: "Fornecedores brasileiros, sem estoque",
    texto: "O catálogo Velo mostra o custo no fornecedor, o preço sugerido e a margem de cada produto. Você só paga o fornecedor quando sai uma venda.",
  },
  {
    titulo: "Páginas e imagens criadas com IA",
    texto: "Gere a página de vendas a partir do produto do catálogo e crie variações de imagem para testar seus anúncios e criativos.",
  },
  {
    titulo: "Pedidos e envios num só painel",
    texto: "Quando sai uma venda, você confirma o pedido com o fornecedor pelo painel e ele faz o envio. Tudo o que foi publicado e vendido fica no mesmo lugar.",
  },
  {
    titulo: "O Tilo te ajuda a decidir",
    texto: "Não sabe o que vender? O Tilo, a IA da Velo, sugere um produto do catálogo com o motivo e diz qual é o próximo passo.",
  },
];

/* Itens do bloco do Tilo. Só o que o Tilo faz hoje (conferido no painel). Os 3 primeiros viram os cartões da seção. */
const ATLAS_ITENS = [
  {
    titulo: "Sugestão de produto",
    texto: "Diga o nicho e o Tilo indica um produto específico do catálogo, com o motivo da escolha.",
    botao: "Pedir uma sugestão",
  },
  {
    titulo: "Preço e margem",
    texto: "Ele mostra o custo no fornecedor e ajuda a definir o preço de venda antes de você publicar.",
    botao: "Ver o preço sugerido",
  },
  {
    titulo: "Próximo passo",
    texto: "Depois da sugestão, o Tilo diz o que fazer em seguida e leva você direto ao catálogo.",
    botao: "Começar agora",
  },
  {
    titulo: "Dúvidas no caminho",
    texto: "Pergunte sobre a sua loja, o Mercado Livre ou o painel, do jeito que você falaria com alguém.",
    botao: "Tirar uma dúvida",
  },
];

const PASSOS = [
  {
    numero: "01",
    titulo: "Sua ideia",
    texto: "Escreva do seu jeito o que quer vender: o nicho, o produto ou só a ideia. Se ainda não sabe, o Tilo, a IA da Velo, sugere por onde começar.",
    botao: "Escrever minha ideia",
  },
  {
    numero: "02",
    titulo: "Seu produto",
    texto: "Escolha no catálogo de fornecedores brasileiros, com custo e margem à vista. A Velo monta a loja, a página ou o anúncio com título, descrição e fotos.",
    botao: "Ver os recursos",
  },
  {
    numero: "03",
    titulo: "Sua venda",
    texto: "Publique na sua loja, no Mercado Livre ou nos dois. Quando sair uma venda, você confirma o pedido pelo painel e o fornecedor faz o envio.",
    botao: "Começar agora",
  },
];

const FAQ = [
  {
    pergunta: "Preciso ter estoque para vender com a Velo?",
    resposta: "Não. Os produtos vêm de fornecedores brasileiros do catálogo Velo. Quando sai uma venda, você confirma o pedido com o fornecedor pelo painel e ele faz o envio.",
  },
  {
    pergunta: "Consigo criar minha própria loja sem saber programar?",
    resposta: "Sim. Você escolhe um modelo e os produtos, a Velo monta a loja e você ajusta textos, cores e fotos no editor. Não precisa escrever código.",
  },
  {
    pergunta: "Já vendo no Mercado Livre. A Velo continua servindo para mim?",
    resposta: "Sim. O Mercado Livre continua sendo um canal da Velo: você conecta sua conta e publica o anúncio direto da plataforma, com título, descrição e fotos já montados. Se quiser, também pode ter sua loja própria.",
  },
  {
    pergunta: "Posso vender na minha loja e no Mercado Livre ao mesmo tempo?",
    resposta: "Pode. O mesmo produto do catálogo pode ir para a sua loja e para o seu Mercado Livre, e os pedidos ficam no mesmo painel.",
  },
  {
    pergunta: "A Velo é para quem está começando?",
    resposta: "Sim. A experiência foi pensada para quem está montando a primeira operação online: passos claros, decisões simples e o Tilo para tirar dúvidas no caminho.",
  },
];

function VeloLogo() {
  return (
    <span className="flex items-center gap-2">
      <ImagemResponsiva
        base="logo"
        larguras={[96]}
        original="/logo.png"
        sizes="30px"
        alt=""
        prioritaria
        width={30}
        height={30}
        className="block h-[30px] w-[30px] shrink-0 object-contain"
      />
      <span className={`${FONTE_TITULO} text-[23px] font-semibold leading-none tracking-[-0.06em] text-[#16181D]`}>Velo</span>
    </span>
  );
}

/*
  Ícones dos atalhos do campo do hero: todos cheios e na mesma cor, como os da
  Base44 (App, Dashboard, Website…).
*/
function IconeAtalho({ canal }: { canal: Canal }) {
  const props = { className: "h-[15px] w-[15px] shrink-0 text-[#4F6BED]", viewBox: "0 0 16 16", fill: "currentColor", "aria-hidden": true };
  switch (canal) {
    case "loja":
      return (
        <svg {...props}>
          <path d="M2 2.5h12l1 3.2a2.1 2.1 0 0 1-3.9 1.2 2.1 2.1 0 0 1-3.6 0 2.1 2.1 0 0 1-3.6 0A2.1 2.1 0 0 1 1 5.7L2 2.5Z" />
          <path d="M2.5 9.2c.9.3 1.9.2 2.7-.3.7.4 1.4.6 2.2.6h1.2c.8 0 1.5-.2 2.2-.6.8.5 1.8.6 2.7.3V14H9.6v-3.2H6.4V14H2.5V9.2Z" />
        </svg>
      );
    case "mercado-livre":
      return (
        <svg {...props}>
          <path d="M8.6 1.5H14a.5.5 0 0 1 .5.5v5.4a1 1 0 0 1-.3.7l-6.1 6.1a1 1 0 0 1-1.4 0L2 9.5a1 1 0 0 1 0-1.4l6.1-6.1a1 1 0 0 1 .5-.5Zm2.9 4.3a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6Z" />
        </svg>
      );
    case "pagina":
      return (
        <svg {...props}>
          <path d="M3.5 1.5h6l3 3v9a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-11a1 1 0 0 1 1-1Zm1.5 6v1.3h6V7.5H5Zm0 2.8v1.3h4v-1.3H5Z" />
        </svg>
      );
    case "imagens":
      return (
        <svg {...props}>
          <path d="M2.5 2h11A1.5 1.5 0 0 1 15 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 1 12.5v-9A1.5 1.5 0 0 1 2.5 2Zm3 5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Zm-2.5 5h10l-3.2-4.3-2.6 3.1-1.6-1.6L3 12Z" />
        </svg>
      );
    default:
      return (
        <svg {...props}>
          <rect x="1.5" y="1.5" width="5.6" height="5.6" rx="1" />
          <rect x="8.9" y="1.5" width="5.6" height="5.6" rx="1" />
          <rect x="1.5" y="8.9" width="5.6" height="5.6" rx="1" />
          <rect x="8.9" y="8.9" width="5.6" height="5.6" rx="1" />
        </svg>
      );
  }
}

function IconeRecurso({ nome }: { nome: string }) {
  const props = { className: "h-5 w-5", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  switch (nome) {
    case "catalogo":
      return <svg {...props}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></svg>;
    case "loja":
      return <svg {...props}><path d="M4 10v9a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-9" /><path d="M3 6.5 4.5 4h15L21 6.5V8a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V6.5Z" /><path d="M10 20v-5h4v5" /></svg>;
    case "atlas":
      return <svg {...props}><path d="M12 3a7 7 0 0 1 7 7c0 3.9-3.1 7-7 7H6l-2 3V10a7 7 0 0 1 8-7Z" /><path d="M9 10h.01M15 10h.01" strokeWidth="2.4" /></svg>;
    case "pagina":
      return <svg {...props}><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg>;
    case "imagem":
      return <svg {...props}><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="m21 16-5-5-9 9" /></svg>;
    default:
      return <svg {...props}><path d="M3 7h18M3 12h18M3 17h12" /></svg>;
  }
}

/*
  Mini telas dos passos de "Como funciona" (01/12/2026, pedido do dono: menos genérico,
  com coisas da landing antiga, em azul e branco). Mostram o que a pessoa vê em cada
  passo; o passo 2 é o print real do catálogo (`hero-painel-catalogo`).
*/
function TelaDoPasso({ indice }: { indice: number }) {
  if (indice === 0) {
    return (
      <div className="flex h-full flex-col justify-center gap-3 p-5">
        <div className="rounded-[16px] bg-white p-4 shadow-[0_10px_30px_rgba(30,58,138,0.12)]">
          <p className="text-[14px] text-[#16181D]">
            Quero vender acessórios para pet
            <span aria-hidden="true" className="ml-0.5 inline-block h-[15px] w-[1.5px] translate-y-[3px] animate-pulse bg-[#2563EB]" />
          </p>
          <div className="mt-6 flex items-center justify-between">
            <span aria-hidden="true" className="text-[18px] leading-none text-black/40">+</span>
            <span className="flex items-center gap-2.5">
              <span className="text-[12px] font-medium text-[#16181D]">Mercado Livre</span>
              <span className="grid h-7 w-7 place-items-center rounded-full bg-[#2563EB] text-white">
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </span>
            </span>
          </div>
        </div>
        <div className="flex gap-2">
          {["Mercado Livre", "Encontrar produtos"].map((chip) => (
            <span key={chip} className="rounded-full bg-white px-3 py-1.5 text-[12px] font-medium text-[#1E3A8A]">
              {chip}
            </span>
          ))}
        </div>
      </div>
    );
  }
  if (indice === 1) {
    return (
      <div className="absolute inset-x-5 bottom-0 top-5 overflow-hidden rounded-t-[16px] bg-white shadow-[0_10px_30px_rgba(30,58,138,0.14)]">
        <ImagemResponsiva
          base="hero-painel-catalogo"
          larguras={[480, 720]}
          original="/hero-painel-catalogo.webp"
          alt="Produto do catálogo da Velo com o preço sugerido e o custo no fornecedor"
          sizes="(min-width: 1024px) 340px, 90vw"
          className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
          style={{ objectPosition: "50% 56%" }}
        />
      </div>
    );
  }
  return (
    <div className="flex h-full flex-col justify-center gap-2.5 p-5">
      <div className="flex items-center gap-3 rounded-[16px] bg-white p-3.5 shadow-[0_10px_30px_rgba(30,58,138,0.12)]">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#2563EB] text-white">
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" aria-hidden="true">
            <path d="M6 8h12l-1 12H7L6 8Z M9 8V6a3 3 0 0 1 6 0v2" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
          </svg>
        </span>
        <span className="min-w-0">
          <span className="block text-[13px] font-semibold text-[#16181D]">Nova venda no Mercado Livre</span>
          <span className="block text-[12px] text-black/50">Confirme o pedido com o fornecedor</span>
        </span>
      </div>
      <ol className="space-y-2 rounded-[16px] bg-white/80 p-3.5 text-[12.5px] text-[#16181D]">
        {["Pedido confirmado", "Fornecedor separa o produto", "Enviado para o cliente"].map((etapa, i) => (
          <li key={etapa} className="flex items-center gap-2">
            <span
              className={`grid h-4 w-4 shrink-0 place-items-center rounded-full ${i < 2 ? "bg-[#2563EB] text-white" : "border-[1.5px] border-[#2563EB]/40"}`}
            >
              {i < 2 && (
                <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" aria-hidden="true">
                  <path d="m2.5 6.2 2.2 2.2 4.8-4.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            {etapa}
          </li>
        ))}
      </ol>
    </div>
  );
}

/* Trama da landing antiga por cima do azul (granulado). */
function TramaAzul() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0"
      style={{ backgroundImage: "url(/landing/textura-trama.png?v=2)", backgroundSize: "238px 238px" }}
    />
  );
}

/* Topo de cada cartão do mosaico de recursos: ícone azul + título + texto. */
function TopoDoRecurso({ icone, titulo, texto, claro = false }: { icone: string; titulo: string; texto: string; claro?: boolean }) {
  return (
    <span className="relative block">
      <span className={`grid h-10 w-10 place-items-center rounded-full ${claro ? "bg-white/15 text-white" : "bg-white text-[#2563EB]"}`}>
        <IconeRecurso nome={icone} />
      </span>
      <span className={`mt-5 block text-[22px] font-medium leading-[1.15] tracking-[-0.02em] sm:text-[24px] ${claro ? "text-white" : "text-black"}`}>{titulo}</span>
      <span className={`mt-2 block max-w-[420px] text-[15px] leading-[1.6] ${claro ? "text-white/85" : "text-black/60"}`}>{texto}</span>
    </span>
  );
}

const CARTAO_RECURSO = "group relative flex flex-col overflow-hidden rounded-[28px] p-6 text-left transition duration-300 hover:-translate-y-1 sm:p-7";

/*
  Mosaico de "Tudo o que vem depois de publicar" (01/12/2026): prints reais do produto
  (catálogo, página de vendas, tema da loja), o Tilo em azul com o mascote, e pedidos.
*/
function MosaicoDeRecursos({ aoClicar }: { aoClicar: () => void }) {
  return (
    <div className="mx-auto mt-12 grid max-w-[1200px] gap-4 sm:mt-16 sm:grid-cols-2 lg:grid-cols-4">
      {/* Catálogo: print real da tela do produto. */}
      <button type="button" onClick={aoClicar} className={`${CARTAO_RECURSO} min-h-[480px] bg-[#EEF4FF] sm:col-span-2 lg:row-span-2`}>
        <TopoDoRecurso icone="catalogo" titulo="Catálogo Velo" texto="Produtos de fornecedores brasileiros, com custo, preço sugerido e margem à vista antes de publicar." />
        <span className="relative -mx-1 -mb-7 mt-8 block min-h-[250px] flex-1 overflow-hidden rounded-t-[18px] bg-white shadow-[0_-10px_40px_rgba(37,99,235,0.16)] sm:-mb-8">
          <span aria-hidden="true" className="flex h-8 items-center gap-1.5 border-b border-black/5 px-4">
            <span className="h-2 w-2 rounded-full bg-[#2563EB]/25" />
            <span className="h-2 w-2 rounded-full bg-[#2563EB]/25" />
            <span className="h-2 w-2 rounded-full bg-[#2563EB]/25" />
          </span>
          <span className="absolute inset-x-0 bottom-0 top-8 block">
            <ImagemResponsiva
              base="prova-catalogo"
              larguras={[640, 960, 1440]}
              original="/prova-catalogo.webp"
              alt="Tela de um produto no catálogo da Velo, com preço sugerido, custo no fornecedor e estoque"
              sizes="(min-width: 1024px) 600px, 100vw"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
              style={{ objectPosition: "0% 0%" }}
            />
          </span>
        </span>
      </button>

      {/* Tilo: azul da Velo, trama da landing antiga e o mascote. */}
      <button type="button" onClick={aoClicar} className={`${CARTAO_RECURSO} min-h-[480px] bg-[#2563EB] lg:row-span-2`}>
        <TramaAzul />
        <TopoDoRecurso icone="atlas" titulo="Tilo" texto="A IA da Velo ajuda a escolher produto, preço e o próximo passo." claro />
        <span className="relative mt-6 block w-fit max-w-[220px] self-end rounded-[18px] rounded-br-[6px] bg-white px-4 py-3 text-[14px] leading-[1.45] text-[#16181D]">
          Me indica um produto de pet para começar?
        </span>
        <img
          src={mascoteApontando}
          alt=""
          width={321}
          height={440}
          loading="lazy"
          className="pointer-events-none relative -mb-7 mt-auto h-auto w-[52%] max-w-[170px] select-none drop-shadow-[0_12px_18px_rgba(10,25,80,0.35)] transition-transform duration-300 group-hover:-translate-y-1.5 sm:-mb-8"
        />
      </button>

      {/* Loja própria: imagem de tema de loja. */}
      <button type="button" onClick={aoClicar} className={`${CARTAO_RECURSO} border border-[#2563EB]/15 bg-white`}>
        <span className="relative block h-[120px] overflow-hidden rounded-[18px]">
          <ImagemResponsiva
            base="card-catalogo-fundo"
            larguras={[800]}
            original="/landing/card-catalogo-fundo-800.webp"
            alt="Produtos arrumados para a vitrine de uma loja online"
            sizes="300px"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
          />
        </span>
        <span className="mt-5 block text-[20px] font-medium tracking-[-0.02em] text-black">Loja própria</span>
        <span className="mt-1.5 block text-[14.5px] leading-[1.55] text-black/60">Sua loja com seu nome e seu link, a partir de modelos prontos.</span>
      </button>

      {/* Páginas com IA: print de uma página de vendas gerada. */}
      <button type="button" onClick={aoClicar} className={`${CARTAO_RECURSO} bg-[#EEF4FF]`}>
        <span className="relative block h-[120px] overflow-hidden rounded-[18px] bg-white">
          <ImagemResponsiva
            base="card-pagina-vendas"
            larguras={[630]}
            original="/landing/card-pagina-vendas-630.webp"
            alt="Página de vendas de um fone de ouvido criada com IA na Velo"
            sizes="300px"
            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
            style={{ objectPosition: "0% 0%" }}
          />
        </span>
        <span className="mt-5 block text-[20px] font-medium tracking-[-0.02em] text-black">Páginas com IA</span>
        <span className="mt-1.5 block text-[14.5px] leading-[1.55] text-black/60">A página de vendas sai pronta a partir do produto do catálogo.</span>
      </button>

      {/* Imagens com IA: a mesma foto em variações. */}
      <button type="button" onClick={aoClicar} className={`${CARTAO_RECURSO} border border-[#2563EB]/15 bg-white sm:flex-row sm:items-center sm:gap-6 lg:col-span-2`}>
        <span className="block sm:w-[46%]">
          <TopoDoRecurso icone="imagem" titulo="Imagens com IA" texto="Crie variações de imagem para testar anúncios e criativos." />
        </span>
        <span aria-hidden="true" className="mt-6 grid flex-1 grid-cols-3 gap-2 sm:mt-0">
          {[
            { posicao: "50% 25%", tom: "" },
            { posicao: "30% 45%", tom: "bg-[#2563EB]/20 mix-blend-multiply" },
            { posicao: "70% 20%", tom: "bg-white/25" },
          ].map((variacao, i) => (
            <span key={i} className={`relative block h-[150px] overflow-hidden rounded-[16px] transition-transform duration-300 ${i === 1 ? "group-hover:-translate-y-1.5" : ""}`}>
              <ImagemResponsiva
                base="pessoa-04"
                larguras={[640]}
                original="/pessoa%2004.webp"
                alt=""
                sizes="160px"
                className="h-full w-full object-cover"
                style={{ objectPosition: variacao.posicao }}
              />
              {variacao.tom && <span className={`absolute inset-0 ${variacao.tom}`} />}
            </span>
          ))}
        </span>
      </button>

      {/* Pedidos: lista curta, sem número inventado. */}
      <button type="button" onClick={aoClicar} className={`${CARTAO_RECURSO} bg-[#EEF4FF] sm:flex-row sm:items-center sm:gap-6 lg:col-span-2`}>
        <span className="block sm:w-[46%]">
          <TopoDoRecurso icone="pedidos" titulo="Pedidos num só painel" texto="Veja o que foi publicado em cada canal e acompanhe cada pedido." />
        </span>
        <span aria-hidden="true" className="mt-6 block flex-1 space-y-2 sm:mt-0">
          {[
            { canal: "Mercado Livre", status: "Novo" },
            { canal: "Sua loja", status: "Confirmado" },
            { canal: "Mercado Livre", status: "Enviado" },
          ].map((pedido, i) => (
            <span key={i} className="flex items-center justify-between gap-3 rounded-[14px] bg-white px-4 py-3 transition-transform duration-300 group-hover:translate-x-1" style={{ transitionDelay: `${i * 40}ms` }}>
              <span className="text-[13.5px] font-medium text-[#16181D]">Pedido · {pedido.canal}</span>
              <span
                className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${pedido.status === "Novo" ? "bg-[#2563EB] text-white" : "bg-[#EEF4FF] text-[#1E3A8A]"}`}
              >
                {pedido.status}
              </span>
            </span>
          ))}
        </span>
      </button>
    </div>
  );
}

/* "+" que vira "×" ao abrir (listas de perguntas e formas de vender). */
function IconeMais({ aberto }: { aberto: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-[18px] w-[18px] shrink-0 text-[#2563EB] transition-transform duration-200 ${aberto ? "rotate-45" : "group-hover:rotate-90"}`}
      fill="none"
      aria-hidden="true"
    >
      <path d="M10 4v12M4 10h12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

function SetaDiagonal() {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
      <path d="M5 11 11 5M6 5h5v5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Secao({ id, children, className = "" }: { id?: string; children: ReactNode; className?: string }) {
  return (
    <section id={id} className={`scroll-mt-20 px-4 sm:px-8 ${className}`}>
      <div className="mx-auto max-w-[1200px]">{children}</div>
    </section>
  );
}

/* Digita e apaga os exemplos no placeholder do campo do hero. Parado se a pessoa já escreveu algo. */
function usePlaceholderDigitado(ativo: boolean) {
  const [texto, setTexto] = useState("");
  useEffect(() => {
    if (!ativo) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTexto(EXEMPLOS_DIGITADOS[0]);
      return;
    }
    let indice = 0;
    let letras = 0;
    let apagando = false;
    let timer: number;
    const passo = () => {
      const alvo = EXEMPLOS_DIGITADOS[indice];
      if (!apagando) {
        letras += 1;
        setTexto(alvo.slice(0, letras));
        if (letras >= alvo.length) {
          apagando = true;
          timer = window.setTimeout(passo, 1800);
          return;
        }
        timer = window.setTimeout(passo, 42);
        return;
      }
      letras -= 2;
      setTexto(alvo.slice(0, Math.max(letras, 0)));
      if (letras <= 0) {
        apagando = false;
        letras = 0;
        indice = (indice + 1) % EXEMPLOS_DIGITADOS.length;
        timer = window.setTimeout(passo, 350);
        return;
      }
      timer = window.setTimeout(passo, 18);
    };
    timer = window.setTimeout(passo, 600);
    return () => window.clearTimeout(timer);
  }, [ativo]);
  return texto;
}

/*
  Microfone do campo do hero: ditado por voz em português com a Web Speech API do
  próprio navegador (Chrome, Edge, Safari). Nada sai para servidor da Velo. Onde o
  navegador não tem a API (Firefox), o botão simplesmente não aparece.
*/
type Reconhecimento = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};
type ConstrutorReconhecimento = new () => Reconhecimento;

function useDitado(aoOuvir: (texto: string) => void) {
  const [disponivel, setDisponivel] = useState(false);
  const [ouvindo, setOuvindo] = useState(false);
  const reconhecimento = useRef<Reconhecimento | null>(null);
  const callback = useRef(aoOuvir);
  callback.current = aoOuvir;

  useEffect(() => {
    const janela = window as unknown as { SpeechRecognition?: ConstrutorReconhecimento; webkitSpeechRecognition?: ConstrutorReconhecimento };
    setDisponivel(Boolean(janela.SpeechRecognition || janela.webkitSpeechRecognition));
    return () => reconhecimento.current?.stop();
  }, []);

  const alternar = () => {
    if (ouvindo) {
      reconhecimento.current?.stop();
      return;
    }
    const janela = window as unknown as { SpeechRecognition?: ConstrutorReconhecimento; webkitSpeechRecognition?: ConstrutorReconhecimento };
    const Construtor = janela.SpeechRecognition || janela.webkitSpeechRecognition;
    if (!Construtor) return;
    const rec = new Construtor();
    rec.lang = "pt-BR";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (event) => {
      const texto = Array.from(event.results, (resultado) => resultado[0]?.transcript ?? "").join(" ").trim();
      if (texto) callback.current(texto);
    };
    rec.onend = () => setOuvindo(false);
    rec.onerror = () => setOuvindo(false);
    reconhecimento.current = rec;
    try {
      rec.start();
      setOuvindo(true);
    } catch {
      setOuvindo(false);
    }
  };

  return { disponivel, ouvindo, alternar };
}

export default function Index() {
  const navigate = useNavigate();
  const { user, loading: authLoading } = useAuth();
  const [ideia, setIdeia] = useState("");
  const [canal, setCanal] = useState<Canal>("mercado-livre");
  const [menuCanalAberto, setMenuCanalAberto] = useState(false);
  const [menuIdeiasAberto, setMenuIdeiasAberto] = useState(false);
  const menuIdeiasRef = useRef<HTMLDivElement>(null);
  const { disponivel: ditadoDisponivel, ouvindo, alternar: alternarDitado } = useDitado((texto) =>
    setIdeia((atual) => (atual.trim() ? `${atual.trimEnd()} ${texto}` : texto)),
  );
  const [menuAberto, setMenuAberto] = useState(false);
  const [headerSolido, setHeaderSolido] = useState(false);
  const [faqAberta, setFaqAberta] = useState(0);
  const [formaAberta, setFormaAberta] = useState<number | null>(null);
  const [assinantesAtivos, setAssinantesAtivos] = useState<number | null>(null);
  const campoRef = useRef<HTMLTextAreaElement>(null);
  const menuCanalRef = useRef<HTMLDivElement>(null);
  const [painelAberto, setPainelAberto] = useState<string | null>(null);
  const timerPainel = useRef<number>();
  const placeholder = usePlaceholderDigitado(ideia.length === 0);

  const logado = !authLoading && Boolean(user);
  const authTarget = logado ? "/dashboard" : "/login";
  const signupTarget = logado ? "/dashboard" : "/login?novo=1";
  // Leva UTM, fbclid e vid adiante: se a pessoa trocar de navegador, a origem vai junto (main, 01/12/2026).
  const alvoCadastro = () => (signupTarget === "/dashboard" ? signupTarget : urlComOrigem(signupTarget));
  const canalAtual = CANAIS.find((item) => item.id === canal) ?? CANAIS[0];

  /*
    Funil da landing (só números agregados, nada de dado pessoal). Os nomes dos
    eventos são os mesmos da landing anterior, para o painel do funil continuar
    comparando com o histórico.
  */
  const registrarEvento = async (evento: string) => {
    try {
      let visitor = window.localStorage.getItem("velo_visitor_id");
      if (!visitor) {
        visitor = crypto.randomUUID();
        window.localStorage.setItem("velo_visitor_id", visitor);
      }
      const params = new URLSearchParams(window.location.search);
      const ua = navigator.userAgent || "";
      const interno = /Instagram|FBAN|FBAV|FB_IAB|Messenger|musical_ly|Bytedance|TikTok|Trill/i.test(ua);
      let origem = params.get("utm_source") || params.get("ref") || null;
      if (!origem && document.referrer) {
        try { origem = new URL(document.referrer).hostname.replace(/^www\./, ""); } catch { origem = null; }
      }
      if (!origem && interno) origem = "rede-social";
      await supabase.rpc("rpc_landing_track", {
        p_event: evento,
        p_visitor_id: visitor,
        p_device: window.innerWidth < 640 ? "mobile" : "desktop",
        p_referrer: document.referrer || null,
        p_origem: origem ?? "direto",
        p_utm_medium: params.get("utm_medium"),
        p_utm_campaign: params.get("utm_campaign"),
        p_browser: interno ? "interno" : "normal",
      });
    } catch {
      /* medição nunca pode quebrar a página */
    }
  };

  // Logado, o botão só leva ao painel: contar como clique de cadastro inflaria o funil.
  const registrarCliqueCadastro = (evento: string) => {
    if (user) return;
    void registrarEvento(evento);
    tiktokCliqueCadastro(evento);
    metaVeloCliqueCadastro(evento);
  };

  useEffect(() => {
    void registrarEvento("landing_view");
    supabase.rpc("rpc_landing_stats").then(({ data }) => {
      const total = (data as { assinantes_ativos?: number } | null)?.assinantes_ativos;
      if (typeof total === "number") setAssinantesAtivos(total);
    });
  }, []);

  useEffect(() => {
    const aoRolar = () => setHeaderSolido(window.scrollY > 12);
    aoRolar();
    window.addEventListener("scroll", aoRolar, { passive: true });
    return () => window.removeEventListener("scroll", aoRolar);
  }, []);

  /*
    index.css força `scroll-behavior: auto` no html, o que anula o "smooth" pedido
    por JS. A landing liga a propriedade enquanto está montada e restaura ao sair.
  */
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const anterior = root.style.scrollBehavior;
    root.style.scrollBehavior = "smooth";
    return () => {
      root.style.scrollBehavior = anterior;
    };
  }, []);

  // Fecha os menus do campo (canal e ideias) ao clicar fora ou apertar Esc.
  useEffect(() => {
    if (!menuCanalAberto && !menuIdeiasAberto) return;
    const aoClicar = (event: MouseEvent) => {
      const alvo = event.target as Node;
      if (!menuCanalRef.current?.contains(alvo)) setMenuCanalAberto(false);
      if (!menuIdeiasRef.current?.contains(alvo)) setMenuIdeiasAberto(false);
    };
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenuCanalAberto(false);
      setMenuIdeiasAberto(false);
    };
    document.addEventListener("mousedown", aoClicar);
    window.addEventListener("keydown", aoTeclar);
    return () => {
      document.removeEventListener("mousedown", aoClicar);
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [menuCanalAberto, menuIdeiasAberto]);

  // Menu do celular aberto: a página atrás não rola.
  useEffect(() => {
    if (!menuAberto) return;
    document.body.style.overflow = "hidden";
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuAberto(false);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", aoTeclar);
    };
  }, [menuAberto]);

  /*
    Atraso curto ao fechar o painel do menu: sem ele o painel some no vão entre o
    item e o cartão, e o mouse nunca chega lá.
  */
  const abrirPainel = (rotulo: string) => {
    window.clearTimeout(timerPainel.current);
    setPainelAberto(rotulo);
  };
  const fecharPainelDepois = () => {
    window.clearTimeout(timerPainel.current);
    timerPainel.current = window.setTimeout(() => setPainelAberto(null), 160);
  };

  useEffect(() => {
    if (!painelAberto) return;
    const aoTeclar = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPainelAberto(null);
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [painelAberto]);

  useEffect(() => () => window.clearTimeout(timerPainel.current), []);

  const irPara = (id: string) => {
    setMenuAberto(false);
    setPainelAberto(null);
    document.body.style.overflow = "";
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: "start" }), 0);
  };

  const escolherCanal = (novo: Canal) => {
    setCanal(novo);
    setMenuCanalAberto(false);
    const inicio = CANAIS.find((item) => item.id === novo)?.inicio ?? "";
    // Só preenche se o campo está vazio ou ainda é o começo de outro chip.
    if (!ideia.trim() || CANAIS.some((item) => item.inicio === ideia)) setIdeia(inicio);
    window.requestAnimationFrame(() => {
      const campo = campoRef.current;
      if (!campo) return;
      campo.focus();
      campo.setSelectionRange(campo.value.length, campo.value.length);
    });
  };

  const comecar = (evento: string) => {
    if (logado) {
      navigate("/dashboard");
      return;
    }
    registrarCliqueCadastro(evento);
    navigate(alvoCadastro());
  };

  /*
    A ideia do campo vai direto para o chat do Tilo, que a envia sozinho e já
    começa a montar ou a procurar produto (src/lib/ideiaDaLanding.ts). Quem não
    está logado passa antes pelo login/cadastro; a ideia espera no sessionStorage
    da aba, nunca na URL.
  */
  const enviarIdeia = (event?: FormEvent) => {
    event?.preventDefault();
    const texto = ideia.trim();
    if (texto) guardarIdeiaDaLanding(texto, canal);
    if (logado) {
      navigate("/dashboard");
      return;
    }
    registrarCliqueCadastro("cta_hero_signup_click");
    navigate(alvoCadastro(), { state: texto ? { ideia: texto, canal } : undefined });
  };

  // Botão "Escrever minha ideia": volta ao topo e põe o cursor no campo do hero.
  const escreverIdeia = () => {
    window.scrollTo({ top: 0 });
    window.setTimeout(() => campoRef.current?.focus({ preventScroll: true }), 450);
  };

  const usarIdeiaPronta = (texto: string) => {
    setIdeia(texto);
    setMenuIdeiasAberto(false);
    window.requestAnimationFrame(() => {
      const campo = campoRef.current;
      if (!campo) return;
      campo.focus();
      campo.setSelectionRange(campo.value.length, campo.value.length);
    });
  };

  const aoTeclarNoCampo = (event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      enviarIdeia();
    }
  };

  const lojistasAtivos = Math.max(LOJISTAS_ATIVOS_PISO, assinantesAtivos !== null ? Math.floor(assinantesAtivos / 50) * 50 : 0);
  const NUMEROS = [
    { numero: `${lojistasAtivos.toLocaleString("pt-BR")}+`, rotulo: "lojistas assinantes da Velo" },
    { numero: VENDAS_MES_LOJISTAS, rotulo: "vendidos por mês pelos lojistas" },
    { numero: "100%", rotulo: "fornecedores nacionais" },
  ];

  return (
    // data-velo-flat-buttons: botões chapados, como na referência (sem o relevo global do index.css).
    <main data-velo-flat-buttons className="relative min-h-screen overflow-x-hidden bg-[#F0EEEC] font-sans text-[#16181D] [font-family:'Inter',ui-sans-serif,system-ui,sans-serif]">
      {/*
        Textura de tela (trama de linho) do fundo, no padrão da base44.com: pontinhos
        escuros nos cruzamentos dos fios, cor média #F0EEEC. Gerada por script, não é
        a imagem deles. O arquivo tem 476px e aparece a 238px, nítido em tela retina;
        são ~35 KB baixados pelo CSS, sem travar a primeira tela.
      */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{ backgroundImage: "url(/landing/textura-fundo.webp?v=2)", backgroundSize: "238px 238px" }}
      />

      {/* ───────── Header (modelo Base44: largura toda, itens com seta e painel) ───────── */}
      <header
        onMouseLeave={fecharPainelDepois}
        style={headerSolido || menuAberto || painelAberto ? { backgroundImage: "url(/landing/textura-fundo.webp?v=2)", backgroundSize: "238px 238px" } : undefined}
        className={`fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow] duration-200 ${
          headerSolido || menuAberto || painelAberto ? "bg-[#F0EEEC]/95 shadow-[0_1px_0_rgba(22,24,29,0.08)] backdrop-blur-md" : "bg-transparent"
        }`}
      >
        <div className="flex h-[64px] items-center px-4 sm:h-[76px] sm:px-8 lg:px-9">
          <button type="button" onClick={() => window.scrollTo({ top: 0 })} aria-label="Velo, voltar ao topo" className="shrink-0">
            <VeloLogo />
          </button>

          <nav className="ml-10 hidden items-center gap-1 lg:flex" aria-label="Menu principal">
            {MENU.map((item) => {
              const aberto = painelAberto === item.rotulo;
              return (
                <div key={item.rotulo} className="relative" onMouseEnter={() => (item.painel ? abrirPainel(item.rotulo) : fecharPainelDepois())}>
                  <button
                    type="button"
                    aria-expanded={item.painel ? aberto : undefined}
                    aria-haspopup={item.painel ? "true" : undefined}
                    onClick={() => {
                      if (item.painel) {
                        setPainelAberto(aberto ? null : item.rotulo);
                        return;
                      }
                      if (item.alvo === "como-funciona") void registrarEvento("cta_how_it_works_click");
                      if (item.alvo) irPara(item.alvo);
                    }}
                    className={`flex h-10 items-center gap-1.5 rounded-[8px] px-3 text-[16px] tracking-[-0.01em] transition ${aberto ? "text-[#16181D]" : "text-[#2A2D34] hover:text-[#16181D]"}`}
                  >
                    {item.rotulo}
                    {item.painel && (
                      <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true" className={`mt-px transition-transform duration-200 ${aberto ? "rotate-180" : ""}`}>
                        <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </button>

                  {item.painel && aberto && (
                    <div className="absolute left-0 top-full pt-2" onMouseEnter={() => abrirPainel(item.rotulo)}>
                      <ul className="w-[340px] rounded-[14px] border border-[#16181D]/10 bg-white p-2 shadow-[0_18px_48px_-16px_rgba(22,24,29,0.28)]">
                        {item.painel.map((sub) => (
                          <li key={sub.titulo}>
                            <button
                              type="button"
                              onClick={() => {
                                setPainelAberto(null);
                                if (sub.href) navigate(sub.href);
                                else if (sub.alvo) irPara(sub.alvo);
                              }}
                              className="block w-full rounded-[10px] px-3.5 py-3 text-left transition hover:bg-[#F0EEEC]"
                            >
                              <span className="block text-[15px] font-medium text-[#16181D]">{sub.titulo}</span>
                              <span className="mt-0.5 block text-[13.5px] leading-[1.45] text-[#6B6F78]">{sub.texto}</span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Destaque em azul entre quadradinhos, como o "Superagents" da referência. */}
            <button
              type="button"
              onMouseEnter={fecharPainelDepois}
              onClick={() => irPara("atlas")}
              className="ml-4 flex h-10 items-center gap-2.5 px-2 text-[16px] font-medium tracking-[-0.01em] text-[#2563EB] transition hover:text-[#1E3A8A]"
            >
              <span aria-hidden="true" className="h-[5px] w-[5px] bg-current" />
              Tilo IA
              <span aria-hidden="true" className="h-[5px] w-[5px] bg-current" />
            </button>
          </nav>

          <div className="ml-auto flex items-center gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={() => {
                if (!logado) void registrarEvento("cta_header_login_click");
                navigate(authTarget);
              }}
              className="hidden h-10 rounded-[8px] px-3 text-[16px] tracking-[-0.01em] text-[#2A2D34] transition hover:text-[#16181D] sm:block"
            >
              {logado ? "Painel" : "Entrar"}
            </button>
            <button
              type="button"
              onClick={() => comecar("cta_primary_click")}
              className="h-[38px] rounded-[8px] bg-[#2B2B2B] px-4 text-[15px] font-semibold tracking-[-0.01em] text-white transition hover:bg-[#16181D] sm:h-10"
            >
              {logado ? "Ir para o painel" : "Começar agora"}
            </button>
            <button
              type="button"
              aria-label={menuAberto ? "Fechar menu" : "Abrir menu"}
              aria-expanded={menuAberto}
              aria-controls="menu-landing"
              onClick={() => setMenuAberto((aberto) => !aberto)}
              className="grid h-10 w-10 place-items-center rounded-[8px] text-[#16181D] lg:hidden"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                {menuAberto ? (
                  <path d="M6 6l12 12M18 6 6 18" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                ) : (
                  <path d="M4 8h16M4 16h16" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                )}
              </svg>
            </button>
          </div>
        </div>

        {menuAberto && (
          <div id="menu-landing" className="h-[calc(100dvh-64px)] overflow-y-auto border-t border-[#16181D]/10 bg-[#F0EEEC] px-4 pb-8 pt-2 lg:hidden">
            {MENU_CELULAR.map((item) => (
              <button
                key={item.rotulo}
                type="button"
                onClick={() => irPara(item.alvo)}
                className={`${FONTE_TITULO} flex w-full items-center justify-between border-b border-[#16181D]/10 py-4 text-left text-[22px] font-medium tracking-[-0.03em] ${item.alvo === "atlas" ? "text-[#2563EB]" : ""}`}
              >
                {item.rotulo}
                <span aria-hidden="true" className="text-[#8A8F99]">→</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                if (!logado) void registrarEvento("cta_header_login_click");
                navigate(authTarget);
              }}
              className="mt-6 h-[52px] w-full rounded-[12px] border border-[#16181D]/15 bg-white text-[16px] font-medium"
            >
              {logado ? "Ir para o painel" : "Entrar"}
            </button>
          </div>
        )}
      </header>

      {/* ───────── Hero ───────── */}
      <section id="top" className="relative px-4 pt-[112px] sm:px-8 sm:pt-[150px] lg:pt-[170px]">
        <div className="mx-auto max-w-[1440px] text-center">
          {/* Fonte de títulos da Velo (Instrument Serif, a mesma do "Olá … Por onde você quer começar?" do painel): pedido do dono, 01/12/2026. */}
          <h1 className={`${TITULO} velo-titulo mx-auto max-w-[1300px] text-[clamp(46px,9.4vw,132px)] leading-[0.94]`}>
            Qualquer pessoa
            <br className="hidden sm:block" /> pode vender online
          </h1>
          <p className="mx-auto mt-6 max-w-[760px] text-[17px] leading-[1.5] tracking-[-0.01em] text-[#33363D] sm:mt-8 sm:text-[22px]">
            Venda no Mercado Livre com a Velo, sem precisar de estoque. Você conta o que quer vender, o Tilo acha o produto e monta o anúncio.
          </p>

          {/*
            Campo de ideia, cópia do "I want to build…" da Base44: bandeja cinza,
            caixa branca com "+" à esquerda e, à direita, o seletor de canal (no
            lugar do "Build"), o microfone e a seta. Atalhos embaixo, dentro da bandeja.
          */}
          <div className="mx-auto mt-9 max-w-[800px] rounded-[12px] bg-[#E6E4E0] p-[4px] text-left sm:mt-12">
            <form onSubmit={enviarIdeia} className="rounded-[9px] border border-[#DEDCD7] bg-white">
              <label htmlFor="ideia-landing" className="sr-only">O que você quer vender?</label>
              <textarea
                id="ideia-landing"
                ref={campoRef}
                value={ideia}
                onChange={(event) => setIdeia(event.target.value)}
                onKeyDown={aoTeclarNoCampo}
                rows={3}
                maxLength={280}
                placeholder={ouvindo ? "Pode falar, estou ouvindo…" : placeholder}
                className="block min-h-[100px] w-full resize-none rounded-t-[9px] bg-transparent px-5 pt-5 text-[16px] leading-[1.5] text-[#16181D] outline-none placeholder:text-[#76767A] sm:min-h-[104px] sm:px-[26px] sm:pt-[24px] sm:text-[17px]"
              />
              <div className="flex items-center gap-1 px-3 pb-3 sm:px-[14px]">
                <div ref={menuIdeiasRef} className="relative">
                  <button
                    type="button"
                    aria-label="Ideias para começar"
                    aria-haspopup="listbox"
                    aria-expanded={menuIdeiasAberto}
                    onClick={() => {
                      setMenuCanalAberto(false);
                      setMenuIdeiasAberto((aberto) => !aberto);
                    }}
                    className="grid h-9 w-9 place-items-center rounded-[8px] text-[#16181D] transition hover:bg-[#16181D]/[0.05]"
                  >
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                      <path d="M10 3.5v13M3.5 10h13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                  {menuIdeiasAberto && (
                    <ul role="listbox" aria-label="Ideias para começar" className="absolute left-0 top-[calc(100%+6px)] z-20 w-[300px] max-w-[calc(100vw-48px)] rounded-[12px] border border-[#16181D]/10 bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(22,24,29,0.3)]">
                      <li className="px-2.5 pb-1 pt-1.5 text-[12px] font-medium uppercase tracking-[0.08em] text-[#8A8F99]">Ideias para começar</li>
                      {EXEMPLOS_DIGITADOS.map((exemplo) => (
                        <li key={exemplo}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={false}
                            onClick={() => usarIdeiaPronta(exemplo)}
                            className="w-full rounded-[8px] px-2.5 py-2 text-left text-[14px] leading-[1.4] text-[#16181D] transition hover:bg-[#F0EEEC]"
                          >
                            {exemplo}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div ref={menuCanalRef} className="relative ml-auto">
                  <button
                    type="button"
                    aria-haspopup="listbox"
                    aria-expanded={menuCanalAberto}
                    onClick={() => {
                      setMenuIdeiasAberto(false);
                      setMenuCanalAberto((aberto) => !aberto);
                    }}
                    className="flex h-9 items-center gap-1.5 rounded-[8px] px-2.5 text-[16px] font-medium tracking-[-0.01em] text-[#16181D] transition hover:bg-[#16181D]/[0.05] sm:text-[17px]"
                  >
                    {canalAtual.rotulo}
                    <svg width="13" height="13" viewBox="0 0 12 12" fill="none" aria-hidden="true" className={`mt-px transition ${menuCanalAberto ? "rotate-180" : ""}`}>
                      <path d="m2.5 4.5 3.5 3.5 3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  {menuCanalAberto && (
                    <ul role="listbox" aria-label="Onde você quer vender" className="absolute right-0 top-[calc(100%+6px)] z-20 w-[230px] rounded-[12px] border border-[#16181D]/10 bg-white p-1.5 shadow-[0_16px_40px_-12px_rgba(22,24,29,0.3)]">
                      {CANAIS.map((item) => (
                        <li key={item.id}>
                          <button
                            type="button"
                            role="option"
                            aria-selected={item.id === canal}
                            onClick={() => escolherCanal(item.id)}
                            className={`flex w-full items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-left text-[14px] transition hover:bg-[#F0EEEC] ${item.id === canal ? "bg-[#F0EEEC] font-medium" : ""}`}
                          >
                            <IconeAtalho canal={item.id} />
                            {item.rotulo}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {ditadoDisponivel && (
                  <button
                    type="button"
                    aria-label={ouvindo ? "Parar de ouvir" : "Falar a ideia"}
                    aria-pressed={ouvindo}
                    onClick={alternarDitado}
                    className={`grid h-9 w-9 place-items-center rounded-[8px] transition ${ouvindo ? "bg-[#2563EB]/10 text-[#2563EB]" : "text-[#16181D] hover:bg-[#16181D]/[0.05]"}`}
                  >
                    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true" className={ouvindo ? "animate-pulse" : ""}>
                      <rect x="7" y="2.5" width="6" height="10" rx="3" stroke="currentColor" strokeWidth="1.6" />
                      <path d="M4.5 9.5a5.5 5.5 0 0 0 11 0M10 15v2.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                )}

                <button
                  type="submit"
                  aria-label={logado ? "Ir para o painel" : "Começar com esta ideia"}
                  className="ml-1.5 grid h-10 w-10 place-items-center rounded-[8px] bg-[#2563EB] text-white transition hover:bg-[#1E3A8A]"
                >
                  <svg width="18" height="18" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M6 14 14 6M7 6h7v7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
            </form>

            <div className="flex gap-2 overflow-x-auto px-[8px] pb-[6px] pt-[8px] [scrollbar-width:none] sm:flex-wrap [&::-webkit-scrollbar]:hidden">
              {CANAIS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => escolherCanal(item.id)}
                  className="flex h-[34px] shrink-0 items-center gap-2 rounded-[5px] bg-white px-[11px] text-[15px] tracking-[-0.01em] text-[#16181D] transition hover:bg-[#FAFAF8]"
                >
                  <IconeAtalho canal={item.id} />
                  {item.rotulo}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 pb-6 sm:mt-7 sm:pb-24">
          <VitrineExemplos />
        </div>
      </section>

      {/*
        ───────── Daqui para baixo: estilo da página do ChatGPT da OpenAI (01/12/2026, pedido do dono) ─────────
        Fundo branco liso (a trama fica só atrás da hero), títulos centralizados em sans de peso
        médio, caixas cinza-claro arredondadas sem sombra, botões pílula pretos e o bloco do Tilo
        no formato "Amostras" (abas em pílula + conversa de exemplo). A hero não mudou.
      */}
      <div className="relative bg-white">
        {/* ───────── Aviso para quem já vende (caixa da referência, em azul-claro) ───────── */}
        <div className="px-4 py-16 sm:px-8 sm:py-20">
          <div className="mx-auto flex max-w-[680px] items-start gap-3 rounded-[16px] bg-[#EEF4FF] px-5 py-4 sm:px-6 sm:py-5">
            <svg viewBox="0 0 20 20" className="mt-[3px] h-4 w-4 shrink-0 text-[#2563EB]" fill="none" aria-hidden="true">
              <path d="M16 7.5A6.5 6.5 0 0 0 4.2 5.6M4 12.5a6.5 6.5 0 0 0 11.8 1.9M4 3v3h3M16 17v-3h-3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <p className="text-[14px] leading-[1.65] text-black">
              <span className="font-medium text-[#1E3A8A]">Já vende no Mercado Livre com a Velo?</span> Continua tudo igual: catálogo, anúncios e pedidos. A loja própria é um canal a mais.
            </p>
          </div>
        </div>

        {/* ───────── Como funciona: faixa azul com a trama da landing antiga e mini telas de cada passo ───────── */}
        <section id="como-funciona" className="relative scroll-mt-20 overflow-hidden bg-[#2563EB] px-4 py-20 sm:px-8 sm:py-28">
          <TramaAzul />
          <div className="relative">
            <h2 className={`${TITULO_SECAO} text-white`}>Da ideia à primeira venda.</h2>
            <p className={`${SUBTITULO_SECAO} text-white/80`}>Três passos para vender online com a Velo, na sua loja, no Mercado Livre ou nos dois.</p>

            <ol className="mx-auto mt-12 grid max-w-[1200px] gap-4 sm:mt-16 lg:grid-cols-3">
              {PASSOS.map((passo, indice) => (
                <li
                  key={passo.titulo}
                  className="group flex flex-col rounded-[28px] border-b-[8px] border-[#1E3A8A] bg-white p-3 text-[#16181D] transition duration-300 hover:-translate-y-1"
                >
                  <div className="relative h-[230px] overflow-hidden rounded-[20px] bg-[#EEF4FF]">
                    <TelaDoPasso indice={indice} />
                  </div>
                  <div className="flex flex-1 flex-col px-3 pb-4 pt-6 sm:px-4">
                    <div className="flex items-baseline justify-between gap-4">
                      <h3 className="text-[30px] font-medium leading-[1.05] tracking-[-0.035em] sm:text-[34px]">{passo.titulo}</h3>
                      <span className="[font-family:ui-monospace,'SF_Mono',Menlo,monospace] text-[13px] text-[#2563EB]">{passo.numero}</span>
                    </div>
                    <p className="mt-3 text-[15px] leading-[1.6] text-black/65 sm:text-[16px]">{passo.texto}</p>
                    <div className="mt-auto pt-6">
                      <button
                        type="button"
                        onClick={() => {
                          if (indice === 0) {
                            escreverIdeia();
                            return;
                          }
                          if (indice === 1) {
                            irPara("recursos");
                            return;
                          }
                          comecar("cta_profit_signup_click");
                        }}
                        className={BOTAO_AZUL}
                      >
                        {indice === 2 && logado ? "Ir para o painel" : passo.botao}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/*
          ───────── Tilo no formato antigo da landing (modelo "What will you build?" da Base44) ─────────
          Pedido do dono (01/12/2026): no lugar das abas com conversa, os cartões grandes de antes,
          com a barra azul no pé; no hover o cartão inteiro vira azul e o texto passa a branco.
        */}
        <section id="atlas" className="scroll-mt-20 py-20 sm:py-28 lg:py-32">
          <div className="px-4 sm:px-8 lg:px-[90px]">
            <h2 className={`${TITULO} text-[clamp(40px,4.6vw,76px)] leading-[0.98]`}>Não sabe o que vender? Pergunte ao Tilo.</h2>
            <p className="mt-4 max-w-[960px] text-[17px] leading-[1.5] text-[#2A2D34] sm:mt-5 sm:text-[22px]">
              O Tilo, a IA da Velo, olha o catálogo com você e diz qual é o próximo passo, na sua loja ou no Mercado Livre.
            </p>
          </div>

          <ol className="mt-12 grid gap-4 sm:mt-20 lg:grid-cols-3 lg:gap-5">
            {ATLAS_ITENS.slice(0, 3).map((item, indice) => (
              <li
                key={item.titulo}
                className="group flex min-h-[340px] flex-col border-b-[10px] border-[#2563EB] bg-[#F4F7FE] px-5 pb-10 pt-6 transition-colors duration-300 hover:bg-[#2563EB] sm:min-h-[460px] sm:px-6 lg:min-h-[520px]"
              >
                <div className="flex items-start justify-between gap-4">
                  <h3 className={`${FONTE_TITULO} text-[40px] font-medium leading-[1] tracking-[-0.04em] text-[#16181D] transition-colors duration-300 group-hover:text-white sm:text-[52px]`}>
                    {item.titulo}
                  </h3>
                  <span className="[font-family:ui-monospace,'SF_Mono',Menlo,monospace] mt-2 text-[13px] text-[#2563EB] transition-colors duration-300 group-hover:text-white/70">
                    {String(indice + 1).padStart(2, "0")}
                  </span>
                </div>
                <p className="mt-auto max-w-[520px] pt-16 text-[17px] leading-[1.5] text-[#2A2D34] transition-colors duration-300 group-hover:text-white sm:text-[20px]">
                  {item.texto}
                </p>
                <button
                  type="button"
                  onClick={() => comecar("cta_profit_signup_click")}
                  className="mt-8 h-[44px] w-fit rounded-[7px] bg-[#1E3A8A] px-5 text-[15px] font-medium text-white transition hover:bg-[#16181D] group-hover:bg-white group-hover:text-[#2563EB]"
                >
                  {item.botao}
                </button>
              </li>
            ))}
          </ol>
        </section>

        {/* ───────── Recursos: mosaico com prints reais, o Tilo em azul e o mascote ───────── */}
        <section id="recursos" className="scroll-mt-20 px-4 py-20 sm:px-8 sm:py-28">
          <h2 className={`${TITULO_SECAO} text-black`}>Tudo o que vem depois de publicar</h2>
          <p className={`${SUBTITULO_SECAO} text-black/60`}>A Velo não para no anúncio. Do produto ao pedido, tudo o que você precisa para vender fica no mesmo painel.</p>
          <MosaicoDeRecursos aoClicar={() => comecar("cta_profit_signup_click")} />
        </section>

        {/* ───────── Números ───────── */}
        <section className="px-4 py-16 sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-[1200px] gap-8 border-y border-black/10 py-10 text-center sm:grid-cols-3 sm:gap-6 sm:py-14">
            {NUMEROS.map((item) => (
              <div key={item.rotulo}>
                <p className="text-[44px] font-medium leading-none tracking-[-0.035em] text-[#2563EB] sm:text-[56px]">{item.numero}</p>
                <p className="mt-3 text-[14px] text-black/60">{item.rotulo}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ───────── Formas de vender (no fim da página, pedido do dono 01/12/2026) ───────── */}
        <section id="formas-de-vender" className="scroll-mt-20 px-4 py-20 sm:px-8 sm:py-28">
          <div className="mx-auto max-w-[760px]">
            <h2 className={`${TITULO_SECAO} text-black`}>Loja ou Mercado Livre. Você escolhe.</h2>
            <p className={`${SUBTITULO_SECAO} text-black/60`}>
              Venda com produtos de fornecedores brasileiros, sem comprar estoque e sem montar nada do zero. Loja, anúncio e página já saem prontos da Velo.
            </p>

            <div className="relative mt-12 aspect-[16/9] overflow-hidden rounded-[24px] bg-[#EEF4FF]">
              <ImagemResponsiva
                base="pessoa-02"
                larguras={[640, 960]}
                original="/pessoa%2002.webp"
                alt="Mulher sorrindo olhando o celular"
                sizes="(min-width: 800px) 760px, 100vw"
                className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 hover:scale-[1.02]"
                style={{ objectPosition: "60% 35%" }}
              />
            </div>

            <ul className="mt-10 border-t border-black/10">
              {FORMAS.map((forma, indice) => {
                const aberta = formaAberta === indice;
                return (
                  <li key={forma.titulo} className="border-b border-black/10">
                    <button
                      type="button"
                      aria-expanded={aberta}
                      onClick={() => setFormaAberta(aberta ? null : indice)}
                      className="group flex w-full items-center justify-between gap-6 py-5 text-left"
                    >
                      <span className="text-[17px] font-medium leading-[1.35] tracking-[-0.01em] text-black sm:text-[18px]">{forma.titulo}</span>
                      <IconeMais aberto={aberta} />
                    </button>
                    {aberta && <p className="-mt-1 max-w-[640px] pb-6 pr-10 text-[15px] leading-[1.65] text-black/65 sm:text-[16px]">{forma.texto}</p>}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>

        {/* ───────── Perguntas frequentes ───────── */}
        <section id="perguntas-frequentes" className="scroll-mt-20 px-4 py-20 sm:px-8 sm:py-28">
          <h2 className={`${TITULO_SECAO} text-black`}>Perguntas frequentes</h2>
          <ul className="mx-auto mt-12 max-w-[760px] border-t border-black/10">
            {FAQ.map((item, indice) => {
              const aberta = faqAberta === indice;
              return (
                <li key={item.pergunta} className="border-b border-black/10">
                  <button
                    type="button"
                    aria-expanded={aberta}
                    onClick={() => setFaqAberta(aberta ? -1 : indice)}
                    className="group flex w-full items-center justify-between gap-6 py-5 text-left"
                  >
                    <span className="text-[17px] font-medium leading-[1.35] tracking-[-0.01em] text-black sm:text-[18px]">{item.pergunta}</span>
                    <IconeMais aberto={aberta} />
                  </button>
                  {aberta && <p className="-mt-1 max-w-[680px] pb-6 pr-10 text-[15px] leading-[1.65] text-black/65 sm:text-[16px]">{item.resposta}</p>}
                </li>
              );
            })}
          </ul>
        </section>

        {/* ───────── Chamada final: faixa azul com a trama, como na landing antiga ───────── */}
        <section className="relative overflow-hidden bg-[#2563EB] px-4 pb-20 pt-16 text-white sm:px-8 sm:pb-28 sm:pt-24">
          <TramaAzul />
          <div className="relative">
            <h2 className={`${TITULO_SECAO} text-white sm:text-[clamp(40px,4.4vw,64px)]`}>
              Pode começar.
              <br />
              O resto a gente monta.
            </h2>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
              <button
                type="button"
                onClick={() => comecar("cta_final_signup_click")}
                className="inline-flex h-11 items-center gap-1.5 rounded-full bg-white px-6 text-[15px] font-medium text-[#2563EB] transition hover:bg-[#EEF4FF] active:scale-[0.98]"
              >
                {logado ? "Ir para o painel" : "Começar agora"}
                <SetaDiagonal />
              </button>
              <button
                type="button"
                onClick={() => irPara("como-funciona")}
                className="inline-flex h-10 items-center gap-1 text-[14px] font-medium text-white transition hover:text-white/75"
              >
                Ver como funciona
                <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" aria-hidden="true">
                  <path d="m6 3.5 4.5 4.5L6 12.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </button>
            </div>
            <div className="mt-14 sm:mt-20">
              <VitrineChamada />
            </div>
          </div>
        </section>

      {/* ───────── Rodapé (modelo da Base44: texto à esquerda, colunas à direita) ───────── */}
      <footer className="relative border-t border-black/10 px-4 pb-10 pt-14 sm:px-8 sm:pt-20">
        <div className="mx-auto grid max-w-[1200px] gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:gap-16">
          <div>
            <VeloLogo />
            <p className="mt-6 max-w-[460px] text-[14px] leading-[1.65] text-black/60">
              A Velo é a plataforma para qualquer pessoa vender online: na sua própria loja, no Mercado Livre ou nos dois. Você escolhe os produtos no catálogo de fornecedores brasileiros e a Velo monta a loja, as páginas e os anúncios.
            </p>
          </div>
          <nav aria-label="Rodapé" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
            {[
              {
                titulo: "Produto",
                links: [
                  { rotulo: "Formas de vender", alvo: "formas-de-vender" },
                  { rotulo: "Como funciona", alvo: "como-funciona" },
                  { rotulo: "Tilo IA", alvo: "atlas" },
                  { rotulo: "Recursos", alvo: "recursos" },
                ],
              },
              {
                titulo: "Ajuda",
                links: [
                  { rotulo: "Central de Ajuda", href: "/ajuda" },
                  { rotulo: "Perguntas frequentes", alvo: "perguntas-frequentes" },
                  { rotulo: "Reembolso", href: "/ajuda/reembolso" },
                  { rotulo: "Entrar", href: "/login" },
                ],
              },
              {
                titulo: "Legal",
                links: [
                  { rotulo: "Termos de serviço", href: "/termos-de-servico" },
                  { rotulo: "Política de privacidade", href: "/politica-de-privacidade" },
                ],
              },
            ].map((coluna) => (
              <div key={coluna.titulo}>
                <p className="text-[13px] text-black/50">{coluna.titulo}</p>
                <ul className="mt-4 space-y-1">
                  {coluna.links.map((link) => (
                    <li key={link.rotulo}>
                      {"href" in link ? (
                        <a href={link.href} className="inline-flex min-h-[32px] items-center text-[14px] text-black transition hover:text-black/60">
                          {link.rotulo}
                        </a>
                      ) : (
                        <button type="button" onClick={() => irPara(link.alvo)} className="inline-flex min-h-[32px] items-center text-left text-[14px] text-black transition hover:text-black/60">
                          {link.rotulo}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <p className="mx-auto mt-14 max-w-[1200px] text-[13px] text-black/50 sm:mt-20">© {new Date().getFullYear()} Velo. Apenas venda.</p>
      </footer>
      </div>
    </main>
  );
}
