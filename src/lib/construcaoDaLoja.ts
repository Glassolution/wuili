/*
  Construção da loja pedida no chat ("Criar meu site").

  Roda fora do React (um Map por id), para que fechar e reabrir o chat não
  interrompa nem repita a construção; o cartão AtlasConstrucaoDaLoja só lê o
  estado com useSyncExternalStore.

  Passos: entender → modelo/cores/fonte → imagem do tema (IA, função
  `generate-store-banner`) → produtos (catálogo e/ou os da pessoa) → criar o
  rascunho em `user_projects`, que aparece em Projetos. Grava também no modo
  demonstração (src/lib/atlasDemo.ts), desde que a pessoa esteja logada: a loja
  montada fica em `metadata.vitrineDoAtlas` e reabre igual (EditorDoProjeto).

  Imagem do tema: gerada por IA, não copiada do Pinterest ou do Google — foto
  de lá tem dono e não pode ir para a loja de alguém sem licença.
*/

import { dadosDaPersonalidade, personalidadeDe } from "@/lib/personalidadeDaMarca";
import {
  categoriaDoProduto,
  categoriasDosItens,
  cenaDaCapa,
  cenaDaCategoria,
  cenasDosAtalhos,
  menuDaLojaDeModa,
  modelosDaFoto,
  pessoasDaCapa,
  variacoesDaVitrine,
} from "@/lib/variacoesDaVitrine";
import { arquivoParaDataUrl, prepararCapa } from "@/lib/imagemDaCapa";
import { supabase } from "@/integrations/supabase/client";
import { atlasEmModoDemo } from "@/lib/atlasDemo";
import {
  NICHO_GERAL,
  ROTULO_DO_TIPO,
  produtosParaALoja,
  corDeApoio,
  corPrincipal,
  fonteDaLoja,
  modeloDaLoja,
  tipoUsaCatalogo,
  type PedidoDeLoja,
  type ProdutoDoCatalogo,
  type TipoDeLoja,
} from "@/lib/briefingDaLoja";
import { montarMontagem } from "@/lib/montagemDaVitrine";
import type { DadosDoPalco } from "@/lib/palcoDoSite";
import { createUserProject, updateProjectMetadata } from "@/lib/userProjects";

/**
 * A capa que vai para a loja: a da IA vem em 4K (vários MB). Aqui ela perde as
 * tarjas, vai para no máximo 2560px em WebP e é salva no bucket `assets`, na
 * pasta da pessoa (`{user_id}/capas/`, a mesma regra de gravação do bucket).
 * Se não der para salvar: fica a original quando já é um link e não precisou
 * de corte; senão, a versão leve embutida.
 */
async function capaParaALoja(src: string, larguraMaxima?: number): Promise<string> {
  const leve = await prepararCapa(src, larguraMaxima);
  if (!leve) return src;
  try {
    const { data } = await supabase.auth.getUser();
    const id = data.user?.id;
    if (id) {
      const caminho = `${id}/capas/${crypto.randomUUID()}.${leve.extensao}`;
      const { error } = await supabase.storage.from("assets").upload(caminho, leve.arquivo, {
        contentType: leve.arquivo.type,
        cacheControl: "31536000",
        upsert: false,
      });
      if (!error) return supabase.storage.from("assets").getPublicUrl(caminho).data.publicUrl;
    }
  } catch {
    /* segue com a alternativa abaixo */
  }
  if (/^https?:/i.test(src) && !leve.cortou) return src;
  return arquivoParaDataUrl(leve.arquivo).catch(() => src);
}

/** Cards e atalhos aparecem pequenos na loja: 1280px já é nítido em tela de alta resolução. */
const LARGURA_DOS_DETALHES = 1280;

/** Roda as tarefas com no máximo `limite` ao mesmo tempo (o gateway de imagem não gosta de rajada). */
async function emParalelo<T>(tarefas: (() => Promise<T>)[], limite: number): Promise<T[]> {
  const saida: T[] = new Array(tarefas.length);
  let proxima = 0;
  const trabalhador = async () => {
    while (proxima < tarefas.length) {
      const i = proxima++;
      saida[i] = await tarefas[i]();
    }
  };
  await Promise.all(Array.from({ length: Math.min(limite, tarefas.length) }, trabalhador));
  return saida;
}

export type StatusDoPasso = "esperando" | "fazendo" | "feito" | "aviso";

/** O que a IA "abre" num passo: aparece como arquivo na linha do tempo. */
export type FonteDoPasso = {
  tipo: "dados" | "documento" | "imagem" | "catalogo" | "modelo" | "cor";
  nome: string;
  /** Miniatura (tipo imagem). */
  imagem?: string;
  /** Bolinha de cor (tipo cor). */
  cor?: string;
};

export type PassoDaConstrucao = {
  id: "entender" | "visual" | "imagens" | "produtos" | "criar";
  titulo: string;
  status: StatusDoPasso;
  /** Frase do que está fazendo agora ("Lendo a conversa"). */
  leitura?: string;
  fontes: FonteDoPasso[];
  detalhe?: string;
};

export type EstadoDaConstrucao = {
  passos: PassoDaConstrucao[];
  terminou: boolean;
  demo: boolean;
  projetoId: string | null;
  erro: string | null;
  iniciouEm: number;
  terminouEm: number | null;
  /** Site sendo montado ao vivo (último passo); o relógio da cena é `Date.now() - comecouEm`. */
  palco: { dados: DadosDoPalco; comecouEm: number; duracao: number } | null;
};

const estados = new Map<string, EstadoDaConstrucao>();
const ouvintes = new Set<() => void>();

const avisar = () => ouvintes.forEach((ouvinte) => ouvinte());

export const assinarConstrucoes = (ouvinte: () => void) => {
  ouvintes.add(ouvinte);
  return () => ouvintes.delete(ouvinte);
};

export const lerConstrucao = (id: string) => estados.get(id) ?? null;

/* A tela do editor (AtlasEditorAoVivo) abre sozinha uma vez por construção; depois, só pelo botão. */
const editoresVistos = new Set<string>();
export const editorJaVisto = (id: string) => editoresVistos.has(id);
export const marcarEditorVisto = (id: string) => {
  editoresVistos.add(id);
};

const atualizar = (id: string, mudar: (estado: EstadoDaConstrucao) => EstadoDaConstrucao) => {
  const atual = estados.get(id);
  if (!atual) return;
  estados.set(id, mudar(atual));
  avisar();
};

const mudarPasso = (id: string, passo: PassoDaConstrucao["id"], dados: Partial<PassoDaConstrucao>) =>
  atualizar(id, (e) => ({ ...e, passos: e.passos.map((p) => (p.id === passo ? { ...p, ...dados } : p)) }));

const esperar = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** Mostra uma fonte sendo aberta, com um respiro entre uma e outra. */
async function abrir(id: string, passo: PassoDaConstrucao["id"], fonte: FonteDoPasso, pausa = 420) {
  atualizar(id, (e) => ({
    ...e,
    passos: e.passos.map((p) => (p.id === passo ? { ...p, fontes: [...p.fontes, fonte] } : p)),
  }));
  await esperar(pausa);
}

/** Roda o trabalho do passo com um tempo mínimo, para dar para acompanhar na tela. */
async function passo<T>(
  id: string,
  qual: PassoDaConstrucao["id"],
  leitura: string,
  trabalho: () => Promise<T>,
  minimo = 900,
): Promise<T> {
  mudarPasso(id, qual, { status: "fazendo", leitura });
  const [resultado] = await Promise.all([trabalho(), esperar(minimo)]);
  return resultado;
}

const lista = (itens: string[], maximo = 3) =>
  itens.length <= maximo ? itens.join(", ") : `${itens.slice(0, maximo).join(", ")} e mais ${itens.length - maximo}`;

const arquivo = (texto: string) =>
  texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);

/** Começa a construção (uma vez por id). */
export function iniciarConstrucao(id: string, pedido: PedidoDeLoja) {
  if (estados.has(id)) return;
  const { briefing } = pedido;
  const ehServico = briefing.tipo === "servico";
  const novo = (pid: PassoDaConstrucao["id"], titulo: string): PassoDaConstrucao => ({
    id: pid,
    titulo,
    status: "esperando",
    fontes: [],
  });
  estados.set(id, {
    demo: atlasEmModoDemo(),
    terminou: false,
    projetoId: null,
    erro: null,
    iniciouEm: Date.now(),
    terminouEm: null,
    palco: null,
    passos: [
      novo("entender", "Entendendo a sua loja"),
      novo("visual", "Escolhendo modelo, cores e fonte"),
      novo(
        "imagens",
        briefing.tipo === "fisico" && !ehModa(briefing.nicho, pedido.descricao)
          ? "Criando a foto de capa"
          : `Criando imagens no clima de ${briefing.nicho}`,
      ),
      novo("produtos", ehServico ? "Organizando os serviços" : "Organizando os produtos"),
      novo("criar", `Montando a ${pedido.nome} ao vivo`),
    ],
  });
  avisar();
  void construir(id, pedido);
}

async function construir(id: string, pedido: PedidoDeLoja) {
  const { briefing } = pedido;
  const r = {
    capa: null as string | null,
    /** Imagens dos cards e atalhos, no estilo criativo da loja (moda). */
    fotos: { categorias: {} as Record<string, string>, atalhos: [null, null, null] as (string | null)[] },
    estiloCriativo: null as string | null,
    produtos: [] as ProdutoDoCatalogo[],
    /** Vitrine minimalista: fotos de estúdio feitas pela IA, no mesmo índice de `produtos`. */
    estudios: [] as (string | null)[],
    avisoCatalogo: false,
    projetoId: null as string | null,
    erro: null as string | null,
  };

  // 1. Recapitula o que a conversa decidiu.
  await passo(id, "entender", "Lendo a conversa", async () => {
    await abrir(id, "entender", { tipo: "dados", nome: "conversa_com_o_atlas.json" });
    await abrir(id, "entender", { tipo: "documento", nome: `briefing_${arquivo(briefing.nicho)}.json` });
    if (pedido.logo) await abrir(id, "entender", { tipo: "imagem", nome: "logo.png", imagem: pedido.logo });
    if (pedido.produtosPlanejados.length > 0) await abrir(id, "entender", { tipo: "documento", nome: "produtos_da_loja.txt" });
  });
  mudarPasso(id, "entender", {
    status: "feito",
    detalhe: `Loja de ${briefing.nicho} (${ROTULO_DO_TIPO[briefing.tipo]}), marca ${briefing.estilo?.toLowerCase() ?? "moderna"}${briefing.publico ? `, para ${briefing.publico}` : ""}.`,
  });

  // 2. Visual.
  const modelo = modeloDaLoja(briefing);
  // Loja de variedades: o passo mostra o modelo que a pessoa vai ver (o `modelo.id` antigo segue no projeto).
  const variedadesNoVisual = briefing.tipo === "fisico" && !ehModa(briefing.nicho, pedido.descricao);
  const linhaDaLoja = variedadesNoVisual ? linhaDasVariedades(briefing, pedido.descricao) : null;
  const linhaLeve = linhaDaLoja === "leve";
  const linhaMinimal = linhaDaLoja === "minimal";
  const nomeDoModelo = variedadesNoVisual ? (linhaMinimal ? "Vitrine minimalista" : linhaLeve ? "Vitrine leve" : "Vitrine variedades") : modelo.nome;
  const cor = corPrincipal(briefing.cores);
  // Quem já tem marca: a fonte dela; senão, a que combina com o estilo.
  const fonte = fonteDaLoja(briefing);
  const personalidade = personalidadeDe(briefing.estilo);
  // Sorteado uma vez por loja: com o nome, escolhe o modelo (duas "Founder" não saem iguais).
  const variante = Math.floor(Math.random() * 1_000_000_000);
  const fonteDaMarca = briefing.marca?.tem ? (briefing.marca.fonte ?? null) : null;
  await passo(id, "visual", "Comparando os modelos da Velo", async () => {
    if (variedadesNoVisual) {
      await abrir(id, "visual", { tipo: "modelo", nome: linhaMinimal ? "modelo_vitrine_minimalista" : linhaLeve ? "modelo_vitrine_leve" : "modelo_vitrine_variedades" });
    } else {
      await abrir(id, "visual", { tipo: "modelo", nome: "modelo_vitrine_classica" });
      await abrir(id, "visual", { tipo: "modelo", nome: "modelo_marketly" });
    }
    await abrir(id, "visual", { tipo: "cor", nome: `paleta_${arquivo(briefing.cores ?? "neutra")}`, cor: cor.hex });
    await abrir(id, "visual", { tipo: "documento", nome: `fonte_${arquivo(fonte)}` });
  });
  mudarPasso(id, "visual", {
    status: "feito",
    detalhe: briefing.marca?.tem
      ? `Modelo ${nomeDoModelo} com a sua marca: destaque em ${cor.nome} e fonte ${fonte}${fonteDaMarca ? " (a da marca)" : ""}.`
      : `Modelo ${nomeDoModelo}, destaque em ${cor.nome} e fonte ${fonte}.`,
  });

  const lojaDeModa = briefing.tipo === "fisico" && ehModa(briefing.nicho, pedido.descricao);
  const usaCatalogo = tipoUsaCatalogo(briefing.tipo) && briefing.produtos !== "proprios";
  // Vitrine variedades (eletrônicos, casa…): a capa é feita com os próprios produtos, sem imagem de IA.
  const lojaDeVariedades = briefing.tipo === "fisico" && !lojaDeModa;
  // 3. Imagens (geradas por IA; ver a nota no topo). Na loja de moda o Tilo define um
  //    estilo criativo (cenário, luz, paleta e look) e faz nele a capa e as imagens dos
  //    cards, como fotos da mesma campanha.
  const variacoes = lojaDeModa ? variacoesDaVitrine({ nome: pedido.nome, etiqueta: etiquetaDaLoja(briefing.nicho), personalidade, variante }) : null;
  const cena = variacoes ? cenaDaCapa({ capa: variacoes.capa, lado: variacoes.lado, nicho: briefing.nicho, semente: variacoes.semente, modelo: variacoes.modelo }) : null;
  // Cards de categoria só para os produtos da pessoa (os do catálogo já têm foto).
  const categoriasParaFoto =
    lojaDeModa && !usaCatalogo
      ? categoriasDosItens(pedido.produtosPlanejados.map((titulo) => ({ titulo, categoria: categoriaDoProduto(titulo) })), 6)
      : [];
  // O público que a pessoa descreveu vira a persona. A personalidade vai só como "estilo X":
  // os adjetivos de clima ("poses animadas", "muito espaço vazio") pioraram as capas em
  // 26/11/2026 (5 modelos misturados, fundo liso); a direção de arte da cena manda na foto.
  const corpoDaImagem = {
    brandName: pedido.nome,
    persona: briefing.publico || `pessoas interessadas em ${briefing.nicho}`,
    salesAngle: [
      `loja de ${briefing.nicho}`,
      `estilo ${personalidade ? dadosDaPersonalidade(personalidade).rotulo.toLowerCase() : (briefing.estilo ?? "moderno")}`,
      `cores ${briefing.cores ?? "neutras"}`,
    ].join("; "),
    // De ponta a ponta, nas cores da pessoa (suaves); ver generate-store-banner.
    palette: paletaDaCapa(briefing.cores),
    layout: "tela-cheia",
    // Mesmo número de pessoas da cena: "models" sem número enchia a capa de gente.
    ...(lojaDeModa ? { people: cena ? pessoasDaCapa(cena, briefing.nicho) : modelosDaFoto(briefing.nicho) } : {}),
  };
  /** Pede uma imagem; devolve o link da versão leve salva no `assets` (ou null). */
  const gerarImagem = async (extra: Record<string, string>, larguraMaxima?: number): Promise<string | null> => {
    try {
      const { data, error } = await supabase.functions.invoke("generate-store-banner", { body: { ...corpoDaImagem, ...extra } });
      const url = (data as { imageUrl?: string } | null)?.imageUrl;
      // Sem tarjas, reduzida e comprimida antes de ir para a loja (ver capaParaALoja).
      return !error && typeof url === "string" && url ? await capaParaALoja(url, larguraMaxima) : null;
    } catch {
      return null;
    }
  };
  await passo(
    id,
    "imagens",
    cena ? `Estilo criativo: ${cena.estilo.nome.toLowerCase()}` : "Montando a cena",
    async () => {
      await abrir(id, "imagens", { tipo: "documento", nome: `cena_${arquivo(briefing.nicho)}_${arquivo(briefing.estilo ?? "")}.txt` });
      if (lojaDeVariedades) {
        // Vitrine variedades: uma foto de produto na mão sobre uma onda de seda na cor da loja
        // (formato "produto", Pro 16:9). Sem a foto, a capa usa a onda em SVG (VitrineVariedades).
        // Vitrine leve: pessoa sorrindo com o produto perto do rosto, céu claro (formato "estilo-de-vida").
        // Vitrine minimalista: a capa é a foto do próprio produto no fundo claro; nenhuma imagem de IA.
        if (linhaMinimal) r.capa = null;
        else r.capa = linhaLeve
          ? await gerarImagem({ scene: cenaDaCapaLeve(briefing.nicho, briefing.cores, briefing.publico), formato: "estilo-de-vida" })
          : await gerarImagem({ scene: cenaDaCapaDeProduto(briefing.nicho, briefing.cores), formato: "produto" });
      } else if (!cena) {
        r.capa = await gerarImagem({});
      } else {
        r.estiloCriativo = cena.estilo.nome;
        // Atalhos e categorias: `formato: "detalhe"` (4:3 em 1K, sem espaço para título) no mesmo estilo da capa.
        const [produtos, contato] = cenasDosAtalhos(cena.estilo);
        const tarefas: (() => Promise<void>)[] = [
          async () => {
            r.capa = await gerarImagem({ scene: cena.texto });
          },
          async () => {
            r.fotos.atalhos[1] = await gerarImagem({ scene: produtos, formato: "detalhe" }, LARGURA_DOS_DETALHES);
          },
          async () => {
            r.fotos.atalhos[2] = await gerarImagem({ scene: contato, formato: "detalhe" }, LARGURA_DOS_DETALHES);
          },
          ...categoriasParaFoto.map((categoria) => async () => {
            const foto = await gerarImagem({ scene: cenaDaCategoria(cena.estilo, categoria), formato: "detalhe" }, LARGURA_DOS_DETALHES);
            if (foto) r.fotos.categorias[categoria] = foto;
          }),
        ];
        await emParalelo(tarefas, 4);
      }
      if (r.capa) await abrir(id, "imagens", { tipo: "imagem", nome: "capa_da_loja.png", imagem: r.capa }, 300);
      const primeiraCategoria = Object.entries(r.fotos.categorias)[0];
      if (primeiraCategoria)
        await abrir(id, "imagens", { tipo: "imagem", nome: `categoria_${arquivo(primeiraCategoria[0])}.png`, imagem: primeiraCategoria[1] }, 300);
    },
    1600,
  );
  const extras = Object.keys(r.fotos.categorias).length + r.fotos.atalhos.filter(Boolean).length;
  mudarPasso(
    id,
    "imagens",
    lojaDeVariedades
      ? {
          status: "feito",
          detalhe: linhaMinimal
            ? "A capa usa as fotos dos próprios produtos, num fundo claro e limpo."
            : r.capa
            ? "Fiz uma foto de capa com um produto da loja nas cores da marca."
            : "A capa vai usar uma onda nas cores da marca; você troca a foto depois no editor.",
        }
      : r.capa
      ? {
          status: "feito",
          detalhe: r.estiloCriativo
            ? `Defini o estilo criativo da loja (${r.estiloCriativo.toLowerCase()}) e fiz nele a capa${extras > 0 ? ` e mais ${extras} imagens para os cards` : ""}.`
            : `Fiz uma imagem de capa no clima de ${briefing.nicho}.`,
        }
      : { status: "aviso", detalhe: "Não consegui criar a imagem agora. Você gera depois no editor, em Banner." },
  );

  // 4. Produtos.
  await passo(id, "produtos", usaCatalogo ? "Consultando o catálogo" : "Lendo a sua lista", async () => {
    if (usaCatalogo) {
      await abrir(id, "produtos", { tipo: "catalogo", nome: `catalogo_velo?busca=${briefing.termos.join("+") || "geral"}` });
      try {
        r.produtos = await produtosParaALoja(briefing, 8);
      } catch {
        r.avisoCatalogo = true;
      }
      for (const p of r.produtos.slice(0, 3)) await abrir(id, "produtos", { tipo: "catalogo", nome: p.title }, 320);
    }
    if (pedido.produtosPlanejados.length > 0)
      await abrir(id, "produtos", { tipo: "documento", nome: "produtos_da_loja.txt" });
  });
  const partes: string[] = [];
  const escolhidos = briefing.produtosEscolhidos?.length ?? 0;
  // Sem nenhum escolhido com estoque, a busca cai nas categorias: aí a frase é a de sempre.
  const saoOsEscolhidos = escolhidos > 0 && r.produtos.every((p) => briefing.produtosEscolhidos?.includes(p.id));
  if (r.produtos.length > 0 && saoOsEscolhidos) {
    partes.push(r.produtos.length === 1 ? "Coloquei na loja o produto que você escolheu." : `Coloquei na loja os ${r.produtos.length} produtos que você escolheu.`);
    if (r.produtos.length < Math.min(escolhidos, 8)) partes.push("Algum dos escolhidos ficou sem estoque e saiu da lista.");
  } else if (r.produtos.length > 0) partes.push(`Separei ${r.produtos.length} produtos de ${briefing.nicho} do catálogo da Velo.`);
  else if (usaCatalogo)
    partes.push(r.avisoCatalogo ? "Não consegui olhar o catálogo agora." : `O catálogo não tem produtos de ${briefing.nicho} hoje.`);
  if (pedido.produtosPlanejados.length > 0) partes.push(`Deixei espaço para: ${lista(pedido.produtosPlanejados)}.`);
  if (partes.length === 0)
    partes.push(`Você cadastra ${briefing.tipo === "servico" ? "os seus serviços" : "os seus produtos"} no editor.`);
  mudarPasso(id, "produtos", { status: r.avisoCatalogo ? "aviso" : "feito", detalhe: partes.join(" ") });

  // 4b. Vitrine minimalista (05/12/2026): a IA trata a foto dos produtos da capa (até 4) e
  // devolve o mesmo produto como foto de estúdio, fundo branco e sombra suave. Falhou: fica a do catálogo.
  const daCapa = linhaMinimal ? indicesDaCapaMinimal(r.produtos) : [];
  if (daCapa.length > 0) {
    await passo(id, "imagens", "Tratando as fotos dos produtos", async () => {
      for (const i of daCapa.slice(0, 2)) await abrir(id, "imagens", { tipo: "catalogo", nome: `estudio_${arquivo(r.produtos[i].title)}.png` }, 320);
      const fotos = await emParalelo(
        daCapa.map((i) => () => gerarImagem({ formato: "estudio", productImage: r.produtos[i].imagem as string }, LARGURA_DOS_DETALHES)),
        4,
      );
      daCapa.forEach((i, n) => (r.estudios[i] = fotos[n]));
    });
    const tratadas = r.estudios.filter(Boolean).length;
    mudarPasso(id, "imagens", {
      status: "feito",
      detalhe:
        tratadas > 0
          ? `Tratei ${tratadas === 1 ? "a foto de 1 produto" : `as fotos de ${tratadas} produtos`} como foto de estúdio, num fundo claro e limpo.`
          : "A capa usa as fotos dos próprios produtos, num fundo claro e limpo.",
    });
  }

  // 5. Monta a loja na tela do editor (AtlasEditorAoVivo + montagemDaVitrine) enquanto grava o rascunho.
  const dados = {
    ...dadosDoPalco(pedido, { capa: r.capa, produtos: r.produtos, estudios: r.estudios, destaque: cor.hex, fonte }),
    ...(fonteDaMarca ? { fonteDaMarca } : {}),
    ...(personalidade ? { personalidade } : {}),
    ...(lojaDeModa ? { variante } : {}),
    ...(briefing.diferencial ? { diferencial: briefing.diferencial } : {}),
    ...(r.estiloCriativo ? { fotos: r.fotos, estiloCriativo: r.estiloCriativo } : {}),
  };
  const { duracao, modelo: modeloDaVitrine } = montarMontagem(dados);
  atualizar(id, (e) => ({ ...e, palco: { dados, comecouEm: Date.now(), duracao } }));
  await passo(id, "criar", "Montando o site", async () => {
    await abrir(id, "criar", { tipo: "dados", nome: `${arquivo(pedido.nome)}/config.json` }, 0);
    try {
      const projeto = await createUserProject({
        nome: pedido.nome,
        descricao: pedido.descricao || `Loja de ${briefing.nicho}`,
        tipo: "loja_completa",
        productIds: r.produtos.map((p) => p.id),
        template: modelo.id,
        logoImage: pedido.logo,
      });
      await updateProjectMetadata(projeto, {
        accent: cor.hex,
        font: fonte,
        ...(r.capa ? { heroImage: r.capa } : {}),
        ...(r.estiloCriativo ? { estiloCriativo: r.estiloCriativo, imagensDaLoja: r.fotos } : {}),
        tipoDeLoja: briefing.tipo,
        briefingDoAtlas: briefing,
        produtosPlanejados: pedido.produtosPlanejados,
        // A loja como foi montada: Projetos reabre exatamente esta vitrine (EditorDoProjeto).
        // `modelo` aqui é o da vitrine (vitrine-moda/editorial), não o template antigo (loja-1/loja-2).
        vitrineDoAtlas: { modelo: modeloDaVitrine, dados },
      });
      r.projetoId = projeto.id;
    } catch (e) {
      r.erro = e instanceof Error ? e.message : "Não consegui criar a loja agora.";
    }
  }, duracao);
  mudarPasso(
    id,
    "criar",
    r.erro
      ? { status: "aviso", detalhe: `Não consegui salvar a loja em Projetos: ${r.erro === "not_authenticated" ? "entre na sua conta" : r.erro}` }
      : { status: "feito", detalhe: "Rascunho salvo em Projetos. Só você vê até publicar." },
  );

  atualizar(id, (e) => ({ ...e, terminou: true, terminouEm: Date.now(), projetoId: r.projetoId, erro: r.erro }));
}

/* ----- O que o palco mostra ----- */

const MENU: Record<TipoDeLoja, string[]> = {
  fisico: ["Início", "Produtos", "Sobre", "Contato"],
  servico: ["Início", "Serviços", "Agenda", "Contato"],
  curso: ["Início", "Cursos", "Sobre", "Contato"],
  infoproduto: ["Início", "Materiais", "Sobre", "Contato"],
  jogo: ["Início", "Jogos", "Pacotes", "Ajuda"],
};
/**
 * Tipo de produto que vai para a Vitrine leve (beleza, cuidado pessoal, casa, bem-estar,
 * pet, bebê). O resto das lojas de variedades (eletrônicos, gadgets, ferramentas,
 * esporte, carro…) fica na Vitrine variedades.
 */
export const ehLinhaLeve = (...textos: (string | null | undefined)[]) =>
  /\b(beleza|cosm[eé]tic\w*|skin ?care|pele|rosto|facial|cabelos?|capilar|maquiage[mn]s?|make|perfum\w*|fragr[aâ]ncias?|higiene|cuidados?|autocuidado|bem[- ]estar|sa[uú]de|spa|unhas?|barba|sabonetes?|hidratante\w*|cremes?|s[eé]runs?|casa|lar|cozinha|decora\w*|banho|cama|mesa|org[aâ]nic\w*|naturais?|velas?|aroma\w*|difusor\w*|beb[eê]s?|maternidade|pets?|cachorros?|gatos?)\b/i.test(
    textos.filter(Boolean).join(" "),
  );

/** Menu da Vitrine leve: menu curto numa pílula no centro do topo. */
const MENU_DA_LINHA_LEVE = ["Catálogo", "Sobre nós", "Contato"];

/** Menu da Vitrine variedades (estrutura de loja de eletrônicos e casa). */
const MENU_DE_VARIEDADES = ["Loja", "Categorias", "Sobre", "Contato"];
const BOTAO: Record<TipoDeLoja, string> = {
  fisico: "Ver produtos",
  servico: "Agendar horário",
  curso: "Ver cursos",
  infoproduto: "Quero o meu",
  jogo: "Ver pacotes",
};

/** Cores da pessoa para a foto de capa: nomes e códigos ("azul (#2563EB) e branco"). */
export function paletaDaCapa(cores: string | null | undefined): string {
  const texto = (cores ?? "").replace(/^minhas cores:\s*/i, "").trim();
  if (!texto) return "";
  const principal = corPrincipal(texto);
  const apoio = corDeApoio(texto);
  return /#[0-9a-f]{6}/i.test(texto) ? texto : `${texto} (main ${principal.hex}${apoio ? `, support ${apoio}` : ""})`;
}

/** Linha pequena da capa: o nicho com maiúscula ("Roupas masculinas"), ou "Novidades" sem nicho. */
export const etiquetaDaLoja = (nicho: string) => (nicho === NICHO_GERAL ? "Novidades" : nicho.charAt(0).toUpperCase() + nicho.slice(1));

/**
 * Cena da capa da Vitrine variedades (formato "produto"): mãos levantando UM produto
 * típico da loja, onda de seda translúcida na cor da marca, canto de baixo à esquerda
 * calmo para o nome enorme. Cabe nos 600 caracteres do campo `scene`.
 */
export function cenaDaCapaDeProduto(nicho: string, cores: string | null | undefined): string {
  const loja = nicho === NICHO_GERAL ? "a lifestyle store" : `a store that sells "${nicho.slice(0, 50)}"`;
  const tom = (cores ?? "").replace(/^minhas cores:\s*/i, "").replace(/#[0-9a-f]{6}/gi, "").replace(/[()]/g, "").trim().slice(0, 60) || "soft violet";
  return (
    `Close-up of two hands gently raising one iconic product from ${loja} toward the light, upper center of the frame, cropped at the wrists. ` +
    `Behind it, a large soft translucent silk wave in ${tom} tones flows across the frame and down to the lower right. ` +
    "Misty pale background, soft diffused light, shallow depth of field. Lower-left third calm and uncluttered."
  ).slice(0, 600);
}

/**
 * Cena da capa da Vitrine leve (formato "estilo-de-vida"): uma pessoa do público da loja,
 * dos ombros para cima, segurando UM produto típico perto do rosto, céu claro. O terço
 * esquerdo fica calmo para o título; o canto direito, para o cartão de destaque.
 */
export function cenaDaCapaLeve(nicho: string, cores: string | null | undefined, publico?: string | null): string {
  const loja = nicho === NICHO_GERAL ? "a personal care and home store" : `a store that sells "${nicho.slice(0, 50)}"`;
  const tom = (cores ?? "").replace(/^minhas cores:\s*/i, "").replace(/#[0-9a-f]{6}/gi, "").replace(/[()]/g, "").trim().slice(0, 50) || "soft pastel";
  const quem = publico ? `a person who fits "${publico.slice(0, 60)}"` : "a young adult";
  return (
    `One natural-looking portrait of ${quem}, shoulders up, slightly right of center, relaxed smile, looking off camera, ` +
    `holding one product from ${loja} close to the face, label turned away. Clear soft sky in ${tom} tones, gentle sunlight. ` +
    "Left third and right edge calm and uncluttered."
  ).slice(0, 600);
}

/** Loja de roupa, calçado ou acessório de moda: usa o modelo exatamente como ele é. */
export const ehModa = (...textos: (string | null | undefined)[]) =>
  /\b(roupas?|moda|vestu[aá]rio|camis[ae]t?a?s?|cal[cç]ados?|vestidos?|t[eê]nis|sapatos?|bolsas?|acess[oó]rios?|lingerie|jeans|streetwear|boutique|fitness)\b/i.test(
    textos.filter(Boolean).join(" "),
  );

/**
 * Qual modelo de variedades (05/12/2026). Primeiro o que a pessoa escolheu no chat
 * (`briefing.modeloDaLoja`: "variedades", "leve" ou "minimalista"). Sem escolha: personalidade Minimalista ou Elegante → Vitrine minimalista
 * (fundo claro, produto grande, grade cinza; sem foto de IA); beleza, cuidado, casa, pet… → Vitrine leve;
 * o resto → Vitrine variedades ("tech").
 */
export function linhaDasVariedades(
  briefing: { nicho: string; estilo?: string | null; modeloDaLoja?: string | null },
  descricao?: string | null,
): "tech" | "leve" | "minimal" {
  // O estilo que a pessoa escolheu no chat (pergunta do Tilo) manda; sem resposta, a regra abaixo.
  const escolhido = (briefing.modeloDaLoja ?? "").toLowerCase();
  if (escolhido.startsWith("minimal")) return "minimal";
  if (escolhido === "leve") return "leve";
  if (escolhido === "variedades") return "tech";
  const personalidade = personalidadeDe(briefing.estilo ?? "");
  if (personalidade === "minimalista" || personalidade === "elegante") return "minimal";
  return ehLinhaLeve(briefing.nicho, descricao) ? "leve" : "tech";
}

/** Produtos (entre os 8 da loja) que vão para a capa minimalista: os com foto, na ordem, até 4. */
export function indicesDaCapaMinimal(produtos: { imagem: string | null }[]): number[] {
  return produtos
    .slice(0, 8)
    .map((p, i) => (p.imagem && /^https:\/\//.test(p.imagem) ? i : -1))
    .filter((i) => i >= 0)
    .slice(0, 4);
}

export function dadosDoPalco(
  pedido: PedidoDeLoja,
  achado: { capa: string | null; produtos: ProdutoDoCatalogo[]; estudios?: (string | null)[]; destaque: string; fonte: string },
): DadosDoPalco {
  const { briefing } = pedido;
  const geral = briefing.nicho === NICHO_GERAL;
  const moda = briefing.tipo === "fisico" && ehModa(briefing.nicho, pedido.descricao);
  const variedades = briefing.tipo === "fisico" && !moda;
  const linha = linhaDasVariedades(briefing, pedido.descricao);
  // Itens de verdade: os do catálogo (com foto e preço) ou os que a pessoa listou. Nada inventado.
  const itens =
    achado.produtos.length > 0
      ? achado.produtos.slice(0, 8).map((p, i) => ({
          titulo: p.title,
          imagem: p.imagem,
          preco: p.preco,
          categoria: p.categoria,
          ...(achado.estudios?.[i] ? { estudio: achado.estudios[i] } : {}),
        }))
      : pedido.produtosPlanejados.slice(0, 8).map((titulo) => ({
          titulo,
          imagem: null,
          preco: null,
          // Moda: "Camisa de linho" entra na categoria "Camisas" (do texto da pessoa, nada inventado).
          categoria: moda || variedades ? categoriaDoProduto(titulo) : null,
        }));
  const categorias = moda ? categoriasDosItens(itens) : [];
  return {
    nome: pedido.nome,
    logo: pedido.logo,
    capa: achado.capa,
    destaque: achado.destaque,
    fundo: corDeApoio(briefing.cores ?? ""),
    fonte: achado.fonte,
    etiqueta: etiquetaDaLoja(briefing.nicho),
    subtitulo: pedido.descricao.trim() || (geral ? `Bem-vindo à ${pedido.nome}.` : `Tudo de ${briefing.nicho} em um só lugar.`),
    menu: moda ? menuDaLojaDeModa(categorias, MENU[briefing.tipo]) : variedades ? (linha === "tech" ? MENU_DE_VARIEDADES : MENU_DA_LINHA_LEVE) : MENU[briefing.tipo],
    botao: BOTAO[briefing.tipo],
    tituloDaSecao: MENU[briefing.tipo][1],
    itens,
    moda,
    ...(variedades ? { variedades, linha } : {}),
  };
}
