import { supabase } from "@/integrations/supabase/client";
import { fetchAllPages } from "@/lib/adminWalletFetch";

/*
  Fluxo da página de vendas (/vender) para o Rastreio do admin novo (03/12/2026).

  Os dados vêm de landing_events, gravados por src/lib/funilVender.ts:
  `vender_etapa` (detail = id da etapa), `vender_vsl` (detail = % assistido) e
  `vender_plano` (detail = plano). O cadastro é o `signup_success` do mesmo
  visitor_id. As imagens de cada tela ficam em public/admin/vender-telas/ e foram
  tiradas no celular (390×844): se uma tela mudar, tire a foto de novo.
*/

export type EtapaDoVender = {
  id: string;
  nome: string;
  /** O que a tela faz, em uma linha. */
  resumo: string;
  /** O que pede de esforço da pessoa (a fricção que ela traz). */
  esforco: string;
  /** Sem ela o funil não funciona (entrada e planos). As outras podem ser testadas fora. */
  essencial: boolean;
};

/** Na mesma ordem de VenderPage.tsx (`etapas`). Mudou lá? Mude aqui. */
export const ETAPAS_DO_VENDER: EtapaDoVender[] = [
  {
    id: "abertura",
    nome: "Abertura",
    resumo: "Promessa com o faturamento mediano dos lojistas e o botão Iniciar agora.",
    esforco: "Só leitura e um toque (o deslizar para iniciar saiu em 03/12/2026).",
    essencial: true,
  },
  {
    id: "video",
    nome: "Vídeo",
    resumo: "O vídeo de vendas (VSL) explicando a Velo.",
    esforco: "O Continuar só libera quando o vídeo termina: quem não quer assistir fica preso.",
    essencial: false,
  },
  {
    id: "nao-precisa",
    nome: "Resultado do mês",
    resumo: "Vendido por dia pelos lojistas e o que a pessoa não precisa fazer.",
    esforco: "Só leitura e um toque.",
    essencial: false,
  },
  {
    id: "caminhos",
    nome: "Comparação de modelos",
    resumo: "Estoque × vídeos × Mercado Livre com a Velo.",
    esforco: "Só leitura e um toque; mais um texto de atenção para ler.",
    essencial: false,
  },
  {
    id: "conversa",
    nome: "Conversa",
    resumo: "Chat com o Fabio que se digita sozinho, com áudio de depoimento.",
    esforco: "A pessoa espera as mensagens chegarem e responde com toques antes do Continuar.",
    essencial: false,
  },
  {
    id: "crescimento",
    nome: "Crescimento",
    resumo: "Gráfico das vendas dos lojistas mês a mês.",
    esforco: "Só leitura e um toque.",
    essencial: false,
  },
  {
    id: "beneficios",
    nome: "Sem × com a Velo",
    resumo: "Lista do antes e depois e a IA montando o anúncio.",
    esforco: "Página longa, com rolagem até o botão.",
    essencial: false,
  },
  {
    id: "resgate",
    nome: "Resgate do voucher",
    resumo: "Cupom de 1º mês para tocar e resgatar.",
    esforco: "Um toque a mais só para resgatar o cupom (ele já vem aplicado nos planos).",
    essencial: false,
  },
  {
    id: "recebe",
    nome: "O que você recebe",
    resumo: "Foto do Fabio e a lista do que vem na assinatura.",
    esforco: "Página longa, com rolagem até o botão.",
    essencial: false,
  },
  {
    id: "planos",
    nome: "Planos",
    resumo: "Base e Pro com o voucher aplicado no 1º mês.",
    esforco: "Escolher o plano e seguir para o cadastro.",
    essencial: true,
  },
];

export const imagemDaEtapa = (id: string) => `/admin/vender-telas/${id}.webp`;

/** Abaixo disso a taxa da tela ainda é sorte, não sinal. */
export const BASE_MINIMA_DO_VENDER = 30;
/** Perda a partir da qual a tela é um ponto de atrito. */
export const PERDA_ALTA = 0.4;
export const PERDA_ATENCAO = 0.2;

export type Aparelho = "" | "mobile" | "desktop";

type Linha = {
  visitor_id: string | null;
  event: string;
  detail: string | null;
  device: string | null;
  created_at: string;
};

export const buscarFluxoDoVender = async (desde: number) => {
  const desdeIso = new Date(desde).toISOString();
  return fetchAllPages<Linha>((a, b) =>
    supabase
      .from("landing_events")
      .select("visitor_id,event,detail,device,created_at")
      .in("event", ["vender_etapa", "vender_vsl", "vender_plano", "signup_success"])
      .gte("created_at", desdeIso)
      .order("created_at")
      .order("id")
      .range(a, b),
  );
};

export type PassoDoFluxo = {
  etapa: EtapaDoVender;
  /** Pessoas que chegaram a esta tela (ou passaram dela). */
  chegaram: number;
  /** Das que chegaram, quantas foram para a próxima tela. */
  seguiram: number;
  sairam: number;
  /** 0 a 1. Na última tela, é quem não escolheu plano. */
  perda: number;
  /** Mediana em segundos entre abrir esta tela e abrir a próxima. */
  tempoMediano: number | null;
};

export type FluxoDoVender = {
  passos: PassoDoFluxo[];
  abriram: number;
  escolheramPlano: number;
  planos: Record<string, number>;
  criaramConta: number;
  /** Quem chegou ao vídeo e assistiu pelo menos 0/25/50/75/100%. */
  vsl: Array<{ marco: number; pessoas: number }> | null;
};

const mediana = (valores: number[]) => {
  if (!valores.length) return null;
  const ordenados = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(ordenados.length / 2);
  return ordenados.length % 2 ? ordenados[meio] : (ordenados[meio - 1] + ordenados[meio]) / 2;
};

type Visitante = {
  primeiraVez: Map<string, number>;
  maiorIndice: number;
  vsl: number;
  plano: string | null;
  cadastrouEm: number | null;
  aparelho: string | null;
};

export const montarFluxo = (linhas: Linha[], aparelho: Aparelho): FluxoDoVender => {
  const visitantes = new Map<string, Visitante>();
  const cadastros = new Map<string, number>();
  const vistas = new Set<string>();

  const pegar = (id: string) => {
    let v = visitantes.get(id);
    if (!v) {
      v = { primeiraVez: new Map(), maiorIndice: -1, vsl: -1, plano: null, cadastrouEm: null, aparelho: null };
      visitantes.set(id, v);
    }
    return v;
  };

  for (const linha of linhas) {
    const id = linha.visitor_id;
    // visitantes de teste (Playwright, QA) não entram na conta
    if (!id || id === "anon" || id.startsWith("teste-")) continue;
    const quando = Date.parse(linha.created_at);
    if (linha.event === "signup_success") {
      if (!cadastros.has(id)) cadastros.set(id, quando);
      continue;
    }
    const v = pegar(id);
    v.aparelho = v.aparelho ?? linha.device;
    if (linha.event === "vender_etapa" && linha.detail) {
      vistas.add(linha.detail);
      if (!v.primeiraVez.has(linha.detail)) v.primeiraVez.set(linha.detail, quando);
    } else if (linha.event === "vender_vsl") {
      v.vsl = Math.max(v.vsl, Number(linha.detail) || 0);
    } else if (linha.event === "vender_plano") {
      v.plano = v.plano ?? linha.detail ?? "?";
    }
  }

  // Todas as telas, com zero onde ninguém chegou ainda. O vídeo só sai quando
  // alguém passou dele sem vê-lo (VSL não configurada no ar).
  const iVideoNaLista = ETAPAS_DO_VENDER.findIndex((e) => e.id === "video");
  const pulouOVideo = ETAPAS_DO_VENDER.slice(iVideoNaLista + 1).some((e) => vistas.has(e.id));
  const etapas = ETAPAS_DO_VENDER.filter((e) => e.id !== "video" || vistas.has("video") || !pulouOVideo);
  const posicao = new Map(etapas.map((e, i) => [e.id, i]));

  const lista: Visitante[] = [];
  for (const [id, v] of visitantes) {
    if (aparelho && v.aparelho !== aparelho) continue;
    if (!v.primeiraVez.size) continue;
    for (const etapa of v.primeiraVez.keys()) {
      const i = posicao.get(etapa);
      if (i !== undefined) v.maiorIndice = Math.max(v.maiorIndice, i);
    }
    const cadastro = cadastros.get(id);
    const inicio = Math.min(...v.primeiraVez.values());
    v.cadastrouEm = cadastro !== undefined && cadastro >= inicio ? cadastro : null;
    lista.push(v);
  }

  const passos: PassoDoFluxo[] = etapas.map((etapa, i) => {
    const chegaram = lista.filter((v) => v.maiorIndice >= i).length;
    const ultima = i === etapas.length - 1;
    const seguiram = ultima
      ? lista.filter((v) => v.maiorIndice >= i && v.plano).length
      : lista.filter((v) => v.maiorIndice >= i + 1).length;
    const tempos: number[] = [];
    if (!ultima) {
      const proxima = etapas[i + 1].id;
      for (const v of lista) {
        const a = v.primeiraVez.get(etapa.id);
        const b = v.primeiraVez.get(proxima);
        // mais de 30 min é aba esquecida aberta, não tempo de leitura
        if (a !== undefined && b !== undefined && b > a && b - a < 30 * 60_000) tempos.push((b - a) / 1000);
      }
    }
    return {
      etapa,
      chegaram,
      seguiram,
      sairam: Math.max(0, chegaram - seguiram),
      perda: chegaram ? Math.max(0, 1 - seguiram / chegaram) : 0,
      tempoMediano: mediana(tempos),
    };
  });

  const planos: Record<string, number> = {};
  for (const v of lista) if (v.plano) planos[v.plano] = (planos[v.plano] ?? 0) + 1;

  const iVideo = posicao.get("video");
  const noVideo = iVideo === undefined ? [] : lista.filter((v) => v.maiorIndice >= iVideo);

  return {
    passos,
    abriram: lista.length,
    escolheramPlano: lista.filter((v) => v.plano).length,
    planos,
    criaramConta: lista.filter((v) => v.cadastrouEm !== null).length,
    vsl: noVideo.length
      ? [0, 25, 50, 75, 100].map((marco) => ({ marco, pessoas: noVideo.filter((v) => v.vsl >= marco).length }))
      : null,
  };
};

export type Gravidade = "alta" | "atencao" | "ok" | "pouco";

export const gravidadeDoPasso = (passo: PassoDoFluxo): Gravidade => {
  if (passo.chegaram < BASE_MINIMA_DO_VENDER) return "pouco";
  if (passo.perda >= PERDA_ALTA) return "alta";
  if (passo.perda >= PERDA_ATENCAO) return "atencao";
  return "ok";
};

/** O que fazer com a tela, em uma frase, a partir do que os números mostram. */
export const recomendacaoDoPasso = (passo: PassoDoFluxo): { titulo: string; texto: string } => {
  const g = gravidadeDoPasso(passo);
  const perda = `${Math.round(passo.perda * 100)}%`;
  const { etapa } = passo;
  if (g === "pouco") {
    return {
      titulo: "Poucos dados",
      texto: !passo.chegaram
        ? `Ninguém foi medido nesta tela ainda. Com ${BASE_MINIMA_DO_VENDER} pessoas ou mais, aparece aqui se vale manter ou tirar.`
        : `Só ${passo.chegaram} ${passo.chegaram === 1 ? "pessoa chegou" : "pessoas chegaram"} aqui. Espere pelo menos ${BASE_MINIMA_DO_VENDER} para decidir.`,
    };
  }
  if (etapa.id === "planos") {
    return g === "ok"
      ? { titulo: "Está segurando bem", texto: `${perda} saem sem escolher plano, dentro do esperado para a tela de preço.` }
      : {
          titulo: "Preço ou oferta travando",
          texto: `${perda} chegam aos planos e não escolhem nenhum. A tela é necessária: teste o texto, a ordem dos planos ou a oferta, não tirá-la.`,
        };
  }
  if (g === "alta") {
    return etapa.essencial
      ? {
          titulo: "Atrito alto, mas a tela é necessária",
          texto: `Perde ${perda} de quem chega. Melhore em vez de tirar: ${etapa.esforco.charAt(0).toLowerCase()}${etapa.esforco.slice(1)}`,
        }
      : {
          titulo: "Candidata a sair",
          texto: `Perde ${perda} de quem chega e não é obrigatória para vender. Teste o funil sem ela por uma semana e compare quantos chegam aos planos.`,
        };
  }
  if (g === "atencao") {
    return {
      titulo: "Vale observar",
      texto: etapa.essencial
        ? `Perde ${perda}. Dá para simplificar o que ela pede antes de pensar em mudar o resto.`
        : `Perde ${perda}. Se ela não traz um argumento que as outras telas não trazem, encurte ou junte com a próxima.`,
    };
  }
  return { titulo: "Está segurando bem", texto: `Só ${perda} saem aqui. Pode manter.` };
};

export const formatarTempo = (segundos: number | null) => {
  if (segundos === null) return "—";
  if (segundos < 60) return `${Math.round(segundos)} s`;
  const min = Math.floor(segundos / 60);
  const s = Math.round(segundos % 60);
  return s ? `${min} min ${s} s` : `${min} min`;
};
