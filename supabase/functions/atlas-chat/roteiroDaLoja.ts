/*
  Roteiro de criar loja do Tilo, resolvido em código (sem modelo).
  Espelha exatamente src/lib/atlasDemo.ts + src/lib/briefingDaLoja.ts +
  src/lib/personalidadeDaMarca.ts (o front não deploya junto, por isso a cópia).
  Mudou lá? Mude aqui também. Nada aqui inventa número, oferta ou promessa.
*/

export type TipoDeLoja = "fisico" | "infoproduto" | "curso" | "jogo" | "servico";
export type OrigemDosProdutos = "proprios" | "catalogo" | "ambos";
export type EtapaDoBriefing = "marca" | "nome" | "logo" | "publico" | "estilo" | "modelo" | "cores" | "fonte" | "diferencial" | "produtos" | "categorias" | "oferta" | "resumo" | "mudar";
export type BriefingDaLoja = {
  tipo: TipoDeLoja;
  ideia: string;
  nicho: string;
  termos: string[];
  marca?: { tem: boolean; fonte?: string | null };
  nomeDaLoja?: string;
  temLogo?: boolean;
  oferta?: string[];
  publico?: string | null;
  estilo?: string;
  modeloDaLoja?: ModeloDaLoja;
  /** Etapa "modelo" já respondida (mesmo sem escolha). */
  modeloRespondido?: boolean;
  diferencial?: string | null;
  cores?: string;
  produtos?: OrigemDosProdutos;
  categorias?: string[];
  /** IDs marcados no carrossel da loja, na ordem em que a pessoa tocou. */
  produtosEscolhidos?: string[];
  noCatalogo?: number | null;
  etapa: EtapaDoBriefing;
  revisando?: boolean;
};
export type ProdutoParaEscolherNaLoja = {
  product_id: string;
  product: {
    id: string;
    title: string;
    image_url: string | null;
    margin_percent: number | null;
    suggested_price: number | null;
    route: string;
  };
};
type Acao =
  | { type: "quick_reply"; label: string; message: string }
  | { type: "create_store"; label: string; briefing: BriefingDaLoja }
  | { type: "store_products"; label: string; products: ProdutoParaEscolherNaLoja[] };
export type RespostaDaLoja = { message: string; actions: Acao[]; briefing: BriefingDaLoja | null };
/** Conta produtos do nicho no catálogo (ativos, sem bloqueio, com estoque). -1 = erro. */
export type ContarNoCatalogo = (b: BriefingDaLoja) => Promise<number>;
export type CategoriaDoCatalogo = { nome: string; quantidade: number };
export type ConsultaCatalogo = {
  listarCategorias: () => Promise<CategoriaDoCatalogo[]>;
  contarProdutos: (categorias: string[]) => Promise<number>;
  buscarProdutos: (categorias: string[]) => Promise<ProdutoParaEscolherNaLoja[]>;
};
export type EscolhaDeProdutosDaLoja = { ativa: boolean; ids?: string[] };
const MAXIMO_DE_PRODUTOS_ESCOLHIDOS = 8;

const ROTULO_DO_TIPO: Record<TipoDeLoja, string> = {
  fisico: "produtos físicos", infoproduto: "infoprodutos", curso: "cursos", jogo: "itens de jogos online", servico: "serviços",
};
const tipoUsaCatalogo = (t: TipoDeLoja) => t === "fisico";
const TIPOS = Object.keys(ROTULO_DO_TIPO);
const ETAPAS = ["marca", "nome", "logo", "publico", "estilo", "modelo", "cores", "fonte", "diferencial", "produtos", "categorias", "oferta", "resumo", "mudar"];

const PALAVRAS_DO_TIPO: [TipoDeLoja, RegExp][] = [
  ["jogo", /\b(jogos?|games?|gamer|free ?fire|roblox|robux|minecraft|valorant|fortnite|lol|league of legends|cs ?2|csgo|gta|skins?|diamantes|gold|moedas? do jogo|itens? (de|do|em) jogos?|contas? de jogo|gift ?card)\b/i],
  ["curso", /\b(cursos?|aulas?|mentorias?|treinamentos?|ensinar|alunos?|membros|professora?)\b/i],
  ["infoproduto", /\b(infoprodutos?|e-?books?|ebooks?|pdfs?|planilhas?|templates?|modelos? prontos?|guias? digitais?|material digital|produtos? digita(l|is))\b/i],
  ["servico", /\b(servi[çc]os?|agendamentos?|consultorias?|consult[óo]rio|atendimentos?|freela|dentista|odonto|cl[íi]nica|psic[óo]log[oa]|nutricionista|advogad[oa]|manicure|barbearia|sal[ãa]o|est[ée]tica|fot[óo]graf[oa]|personal)\b/i],
];
const detectarTipoDeLoja = (t: string): TipoDeLoja => PALAVRAS_DO_TIPO.find(([, r]) => r.test(t))?.[0] ?? "fisico";

const SEM_SENTIDO = new Set([
  "quero", "queria", "gostaria", "criar", "montar", "fazer", "abrir", "vender", "venda", "vendas", "loja",
  "lojas", "site", "online", "uma", "um", "para", "pra", "meu", "minha", "meus", "minhas", "com", "sem",
  "produtos", "produto", "coisas", "tipo", "como", "começar", "comecar", "catalogo", "catálogo", "itens",
  "item", "todo", "toda", "todos", "mais", "muito", "bem", "isso", "esse", "essa", "sobre", "pelo", "pela",
  "me", "ajude", "ajuda", "ajudar", "pode", "poderia", "preciso", "vendendo", "negócio", "negocio", "internet",
]);
export const NICHO_GERAL = "produtos variados";
/** Exemplos da pergunta do diferencial, por tipo de loja. */
export const EXEMPLOS_DO_DIFERENCIAL: Record<TipoDeLoja, string> = {
  fisico: "a curadoria, a qualidade, o atendimento",
  infoproduto: "quem criou, o resultado, os bônus",
  curso: "o método, o suporte, o certificado",
  servico: "a hora marcada, a experiência, a localização",
  jogo: "a entrega rápida, o suporte, o preço",
};


/** Grupos de loja física: casam o nicho com categorias parecidas do catálogo e o exemplo do diferencial. */
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const GRUPOS_DE_LOJA = [
  { nome: "eletrônicos", nicho: /eletr[oô]nic|eletronica|tecnologia|gadget|informatica|celular/, categoria: /eletr|informatica|fone|caixa.*som|som\b|ilumina|led|celular|carregador|gamer|camera|smart|tecnologia/, exemplo: "a garantia, a curadoria, o atendimento" },
  { nome: "beleza", nicho: /beleza|maquiagem|cosmetic|skin ?care|cabelo|perfum|unha/, categoria: /beleza|maquiagem|cosmetic|cabelo|perfum|cuidado pessoal|unha/, exemplo: "os produtos testados, a curadoria, o atendimento" },
  { nome: "casa", nicho: /\bcasa\b|decora|cozinha|utensilio|lar\b|organiza/, categoria: /casa|decora|cozinha|utensilio|organiza|banheiro/, exemplo: "a qualidade dos materiais, a curadoria, o atendimento" },
  { nome: "moda", nicho: /roupa|moda|vestido|camis|cal[cç]a|bolsa|sapato|tenis|lingerie|fitness/, categoria: /roupa|moda|vestu|cal[cç]ado|bolsa|acessorios de moda/, exemplo: "o tecido, o caimento, o atendimento" },
];
const grupoDaLoja = (nicho: string) => { const n = semAcento(nicho); return GRUPOS_DE_LOJA.find((g) => g.nicho.test(n)); };
/** Exemplo da pergunta do diferencial conforme o tipo e o nicho da loja (sem promessa de frete, prazo ou desconto). */
export function exemploDoDiferencial(b: Pick<BriefingDaLoja, "tipo" | "nicho">): string {
  if (b.tipo !== "fisico") return EXEMPLOS_DO_DIFERENCIAL[b.tipo];
  return grupoDaLoja(b.nicho)?.exemplo ?? EXEMPLOS_DO_DIFERENCIAL.fisico;
}
/** Categorias do catálogo parecidas com o nicho (ex.: "eletrônicos" → Informática, Fones de Ouvido…). */
export function categoriasParecidas<C extends { nome: string }>(nicho: string, categorias: C[]): { grupo: string; categorias: C[] } | null {
  const g = grupoDaLoja(nicho);
  if (!g) return null;
  const achadas = categorias.filter((c) => g.categoria.test(semAcento(c.nome)));
  return achadas.length ? { grupo: g.nome, categorias: achadas } : null;
}

/** Cores quando a pessoa pede "escolhe por mim". */
export const CORES_ESCOLHIDAS_POR_MIM = "Preto e dourado";
export const FRASE_CORES_POR_MIM = "Escolhi preto e dourado pra você: combina com uma marca ousada.";

const limparNicho = (t: string) =>
  t.replace(/[.!?;].*$/, "").trim().replace(/^(?:vender|vendo|ofere[çc]er|ofere[çc]o)\s+/i, "").replace(/^(?:meus|minhas|meu|minha|os|as|o|a)\s+/i, "").replace(/^(?:produtos?|itens?|coisas?|artigos?)\s+(?:de|do|da|dos|das|para|pra)\s+/i, "").trim().slice(0, 60);
const nichoComProduto = (texto: string): string => {
  const limpo = limparNicho(texto);
  return limpo && termosDoNicho(limpo).length > 0 ? limpo : NICHO_GERAL;
};
export function extrairNicho(ideia: string): string {
  const linha = ideia.split("\n")[0].trim();
  for (const p of [
    /\b(?:loja|site|cat[áa]logo|p[áa]gina)\s+(?:online\s+)?(?:de|da|do|das|dos|para|pra)\s+(.+)/i,
    /\b(?:vender|vendo|ofere[çc]o|oferecer)\s+(?:meus?\s+|minhas?\s+)?(.+)/i,
  ]) {
    const a = linha.match(p)?.[1];
    if (a) return nichoComProduto(a);
  }
  const resto = linha.replace(/^(?:eu\s+)?(?:(?:pode|poderia)\s+)?(?:me\s+)?(?:ajude|ajuda|ajudar|quero|queria|gostaria\s+de|preciso\s+de\s+ajuda\s+para|preciso\s+de|vou)?\s*(?:a\s+)?(?:criar|montar|abrir|fazer|ter|come[çc]ar)?\s*(?:a\s+)?(?:uma|um|a|o|minha|meu)?\s*(?:loja|site|neg[óo]cio|e-?commerce)?\s*(?:online|virtual|na\s+internet)?\s*/i, "");
  return nichoComProduto(resto);
}
export function termosDoNicho(nicho: string): string[] {
  const p = nicho.toLowerCase().replace(/[^a-z0-9à-ÿ\s]/g, " ").split(/\s+/)
    .filter((x) => x.length >= 4 && !SEM_SENTIDO.has(x))
    .map((x) => (x.length > 4 && x.endsWith("s") && !x.endsWith("ss") ? x.slice(0, -1) : x));
  return Array.from(new Set(p)).slice(0, 3);
}
export function novoBriefing(ideia: string): BriefingDaLoja {
  const nicho = extrairNicho(ideia);
  return { tipo: detectarTipoDeLoja(ideia), ideia: ideia.slice(0, 500), nicho, termos: nicho === NICHO_GERAL ? [] : termosDoNicho(nicho), etapa: "marca" };
}

const PERSONALIDADES = [
  { id: "ousada", rotulo: "Ousada", descricao: "fala alto, frases curtas, chama atenção" },
  { id: "elegante", rotulo: "Elegante", descricao: "discreta, sofisticada, poucas palavras" },
  { id: "acolhedora", rotulo: "Acolhedora", descricao: "próxima, conversa como uma amiga que indica" },
  { id: "energia", rotulo: "Cheia de energia", descricao: "vibrante, movimento, ritmo" },
  { id: "minimalista", rotulo: "Minimalista", descricao: "limpa, direta, sem excesso" },
];
const PALAVRAS_PERSONALIDADE: [string, RegExp][] = [
  ["ousada", /ousad|atrevid|chama aten|forte|marcante|rebeld|provocant|intens/i],
  ["elegante", /elegan|sofistic|luxo|cl[áa]ssic|refinad|discret|chique/i],
  ["acolhedora", /acolhed|pr[óo]xim|amig|carinh|aconcheg|calor|leve|natural|r[úu]stic/i],
  ["energia", /energ|vibrant|alegr|divertid|colorid|moviment|esport|animad|jovem/i],
  ["minimalista", /minimal|limp|simples|clean|b[áa]sic|modern|diret/i],
];
export function personalidadeDe(t = "") {
  const exato = PERSONALIDADES.find((p) => t.trim().toLowerCase().startsWith(p.rotulo.toLowerCase()));
  if (exato) return exato;
  const id = PALAVRAS_PERSONALIDADE.find(([, r]) => r.test(t))?.[0];
  return id ? PERSONALIDADES.find((p) => p.id === id)! : null;
}
export function fraseDoDiferencial(t = ""): string | null {
  const l = t.replace(/\s+/g, " ").trim().replace(/^(?:o\s+)?(?:diferencial|meu diferencial)\s*(?:[ée]|:)\s*/i, "").slice(0, 140).trim();
  if (l.length < 8) return null;
  const m = l[0].toUpperCase() + l.slice(1);
  return /[.!?]$/.test(m) ? m : `${m}.`;
}
export function temMarca(t: string): boolean | null {
  if (/\b(n[ãa]o|ainda|nenhuma|criar|cria|come[çc]ando|sem marca)\b/i.test(t)) return false;
  if (/\b(sim|j[áa]|tenho|temos|possuo|claro|minha marca|uma marca)\b/i.test(t)) return true;
  return null;
}
export function nomeDaFonte(t: string): string | null {
  if (/n[ãa]o sei|escolhe|tanto faz|qualquer|n[ãa]o tenho|nenhuma/i.test(t)) return null;
  const l = t.replace(/^(?:a\s+)?(?:fonte|letra)(?:\s+(?:[ée]|da marca [ée]|que uso [ée]))?\s*:?\s*/i, "")
    .replace(/[^a-z0-9à-ÿ\s]/gi, " ").replace(/\s+/g, " ").trim().slice(0, 40);
  if (l.length < 2) return null;
  return l.replace(/\b([a-zà-ÿ])/g, (x) => x.toUpperCase());
}
const ESTILOS = PERSONALIDADES.map((p) => p.rotulo);
const PALETAS = ["Azul e branco", "Verde e bege", "Preto e dourado", "Rosa e lilás", "Laranja e creme"];
const ESTILO_PADRAO: Record<TipoDeLoja, { estilo: string; cores: string }> = {
  fisico: { estilo: "Minimalista", cores: "Azul e branco" },
  infoproduto: { estilo: "Minimalista", cores: "Verde e bege" },
  curso: { estilo: "Acolhedora", cores: "Azul e branco" },
  jogo: { estilo: "Cheia de energia", cores: "Roxo e preto" },
  servico: { estilo: "Elegante", cores: "Preto e dourado" },
};
function descreverProdutos(b: BriefingDaLoja) {
  if (!tipoUsaCatalogo(b.tipo)) return "seus próprios (o catálogo da Velo só tem produtos físicos)";
  const escolhidos = b.produtosEscolhidos?.length ?? 0;
  if (escolhidos > 0) return `os ${escolhidos} que você escolheu`;
  const categorias = b.categorias?.length ? ` (${b.categorias.join(", ")})` : "";
  if (b.produtos === "catalogo") return `do catálogo da Velo${categorias}`;
  if (b.produtos === "ambos") return `seus produtos e também do catálogo da Velo${categorias}`;
  return "seus próprios produtos";
}


/* ----- Estilo da loja (etapa "modelo", 05/12/2026): só produtos físicos fora de moda ----- */
export type ModeloDaLoja = "variedades" | "leve" | "minimalista";
export const ROTULO_DO_MODELO: Record<ModeloDaLoja, string> = { variedades: "Variedades", leve: "Leve", minimalista: "Minimalista" };
export const PERGUNTA_DO_MODELO =
  "🖼️ **Qual estilo de loja combina mais com você?**\n" +
  "• **Variedades**: moderna e colorida, capa com o produto em destaque e muitas categorias.\n" +
  "• **Leve**: suave e aconchegante, cartões claros, ótima para beleza, casa e bem-estar.\n" +
  "• **Minimalista**: fundo claro e limpo, um produto grande por vez e grade organizada.\n" +
  "Se não souber, eu escolho pelo tipo de produto.";
export const FRASE_MODELO_POR_MIM = "Deixo comigo: escolho o estilo pelo tipo de produto.";
const LOJA_DE_MODA = /\b(roupas?|moda|vestu[áa]rio|vestidos?|camis\w*|blusas?|lingerie|cal[çc]as?|saias?|biqu[íi]nis?|moda praia|fitness|looks?|boutique)\b/i;
/** Pergunta só para loja de produtos físicos que não é de moda. */
export const perguntaModeloDaLoja = (b: { tipo: string; nicho: string; ideia: string }) =>
  b.tipo === "fisico" && !LOJA_DE_MODA.test(`${b.nicho} ${b.ideia}`);
/** "Escolhe por mim"/"não sei" → "por_mim"; sem reconhecer → null. */
export function lerModeloDaLoja(t: string): ModeloDaLoja | "por_mim" | null {
  if (/escolhe|n[ãa]o sei|tanto faz|voc[êe] decide|pode escolher/i.test(t)) return "por_mim";
  if (/minimal|limp/i.test(t)) return "minimalista";
  if (/\bleve|suave|delicad/i.test(t)) return "leve";
  if (/variedade|colorid|modern/i.test(t)) return "variedades";
  return null;
}
export const linhaDoModelo = (b: { modeloDaLoja?: ModeloDaLoja }) =>
  b.modeloDaLoja ? ROTULO_DO_MODELO[b.modeloDaLoja] : "escolhido pelo Tilo";

const AVISO_DO_TIPO: Partial<Record<TipoDeLoja, string>> = {
  jogo: "Antes de publicar, confira as regras de cada jogo: alguns proíbem a venda de contas ou itens fora da loja oficial.",
};
const respostas = (itens: string[]): Acao[] => itens.map((label) => ({ type: "quick_reply", label, message: label }));
const escolheuPorMim = (t: string) => /escolhe|tanto faz|voc[êe] decide|pode escolher|sei l[áa]/i.test(t);
const listaPersonalidades = () => PERSONALIDADES.slice(0, 4).map((p) => `${p.rotulo}: ${p.descricao}`).join("\n");

/* ----- Nome, logo e oferta (etapas do chat desde 04/12/2026, sem modal) ----- */

/** Exemplo do campo de produtos: mesma lógica de exemploDeProdutos em src/lib/briefingDaLoja.ts. */
const EXEMPLO_NEUTRO: Record<TipoDeLoja, string> = {
  fisico: "Ex.:\nProduto 1 (nome e preço)\nProduto 2 (nome e preço)",
  infoproduto: "Ex.:\nE-book principal\nMaterial bônus",
  curso: "Ex.:\nCurso completo\nMódulo para iniciantes",
  jogo: "Ex.:\nPacote pequeno\nPacote grande",
  servico: "Ex.:\nServiço principal\nPacote com desconto",
};
const EXEMPLOS_POR_NICHO: [RegExp, string][] = [
  [/roupa|moda|vestido|camis|blusa|lingerie|fitness/i, "Ex.:\nVestido midi canelado\nConjunto de blusa e saia"],
  [/cozinha|pote|casa|organiza/i, "Ex.:\nKit de potes herméticos\nOrganizador de gaveta"],
  [/receita|fit|dieta|emagrec/i, "Ex.:\nE-book de receitas fit\nPlanilha de cardápio semanal"],
  [/viol[ãa]o|m[úu]sica|guitarra/i, "Ex.:\nViolão do zero\nHarmonia para iniciantes"],
  [/free ?fire|diamante/i, "Ex.:\n100 diamantes\nPasse de elite"],
  [/barb|cabelo|sal[ãa]o/i, "Ex.:\nCorte masculino\nBarba completa"],
  [/dent|odonto/i, "Ex.:\nLimpeza e profilaxia\nClareamento dental"],
];
export function exemploDeProdutos(b: Pick<BriefingDaLoja, "tipo" | "nicho">): string {
  const achado = EXEMPLOS_POR_NICHO.find(([r]) => r.test(b.nicho ?? ""));
  return achado ? achado[1] : EXEMPLO_NEUTRO[b.tipo];
}
/** "produtos", "serviços" ou "cursos", conforme o tipo. */
export const nomeDaOferta = (t: TipoDeLoja) => (t === "servico" ? "serviços" : t === "curso" ? "cursos" : "produtos");
export const pedeSugestaoDeNome = (t: string) => /me ajuda|sugere|sugest|sugir|n[ãa]o sei|n[ãa]o pensei|escolhe|tanto faz/i.test(t);
/** Nome da loja: sem "o nome é", sem aspas, até 60 caracteres. */
export function limparNomeDaLoja(t: string): string {
  return t.replace(/\s+/g, " ").trim()
    .replace(/^(?:o\s+)?(?:nome\s+(?:da\s+(?:minha\s+)?(?:marca|loja)\s+)?(?:[ée]|ser[áa])|(?:ela|a\s+loja|a\s+marca|minha\s+marca|minha\s+loja)\s+(?:se\s+chama|[ée])|se\s+chama|chama)\s*:?\s*/i, "")
    .replace(/["“”'‘’«»]/g, "").replace(/[.!]+$/, "").trim().slice(0, 60).trim();
}
/** Três nomes curtos a partir do nicho. */
export function sugerirNomes(b: Pick<BriefingDaLoja, "nicho" | "termos">): string[] {
  const base = b.termos[0] ?? termosDoNicho(b.nicho)[0];
  const p = base ? base[0].toUpperCase() + base.slice(1) : "Bela";
  return [`Casa ${p}`, `${p} & Cia`, `Ponto ${p}`];
}
export const respondeuLogo = (t: string): boolean | null =>
  /^enviei a minha logo$/i.test(t.trim()) ? true : /n[ãa]o tenho|sem logo|n[ãa]o tem logo|pular/i.test(t) ? false : null;
/** Itens da oferta: um por linha ou separados por vírgula, sem vazios, até 30. */
export function lerOferta(t: string): string[] {
  if (/^\s*pular\s*$/i.test(t)) return [];
  return t.split(/\n|,|;/).map((x) => x.replace(/^\s*(?:[-•*]|\d+[.)])\s*/, "").trim()).filter((x) => x && !/^ex\.?:?$/i.test(x)).slice(0, 30).map((x) => x.slice(0, 120));
}

export const PERGUNTA_LOJA_NOVA = "Que loja você quer criar, e do quê?";

/** Briefing vindo do histórico (cliente): aceita só o formato esperado. */
export function lerBriefing(v: unknown): BriefingDaLoja | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Record<string, unknown>;
  if (!TIPOS.includes(String(b.tipo)) || !ETAPAS.includes(String(b.etapa)) || typeof b.nicho !== "string") return null;
  return {
    ...(b as unknown as BriefingDaLoja),
    nicho: b.nicho.slice(0, 60),
    ideia: String(b.ideia ?? "").slice(0, 500),
    termos: Array.isArray(b.termos) ? b.termos.filter((t): t is string => typeof t === "string").slice(0, 3) : [],
    nomeDaLoja: typeof b.nomeDaLoja === "string" ? b.nomeDaLoja.slice(0, 60) : undefined,
    temLogo: typeof b.temLogo === "boolean" ? b.temLogo : undefined,
    oferta: Array.isArray(b.oferta) ? b.oferta.filter((t): t is string => typeof t === "string").slice(0, 30) : undefined,
    modeloDaLoja: typeof b.modeloDaLoja === "string" && b.modeloDaLoja in ROTULO_DO_MODELO ? b.modeloDaLoja as ModeloDaLoja : undefined,
    categorias: Array.isArray(b.categorias) ? b.categorias.filter((t): t is string => typeof t === "string").slice(0, 8) : undefined,
    produtosEscolhidos: Array.isArray(b.produtosEscolhidos)
      ? [...new Set(b.produtosEscolhidos.filter((t): t is string => typeof t === "string"))].slice(0, MAXIMO_DE_PRODUTOS_ESCOLHIDOS)
      : undefined,
  };
}

/**
 * Pedido de criar loja/site NOVO. Frases sobre a loja que a pessoa já tem
 * ("mudar o banner da minha loja", "ver meu site") seguem a conversa normal.
 */
const LOJA_EXISTENTE = /\b(minha|meu|minhas|meus|da minha|do meu|na minha|no meu)\s+(loja|site)\b/i;
const VERBO_DE_EDICAO = /\b(mudar|muda|editar|edita|ver|veja|trocar|troca|colocar|coloca|adicionar|adiciona|publicar|publica|alterar|tirar|remover|atualizar|acessar|abrir a)\b/i;
export const pedeLoja = (t: string) => {
  if (/mercado ?livre|shopee|\bml\b/i.test(t)) return false;
  if (LOJA_EXISTENTE.test(t) && VERBO_DE_EDICAO.test(t)) return false;
  return (
    /\b(criar|montar|abrir|fazer|ter)\b[^.?!]{0,30}\b(loja|site|e-?commerce)\b/i.test(t) ||
    /\bquero\s+(uma|um)\s+(loja|site|e-?commerce)\b/i.test(t)
  );
};

const perguntarMarca = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Você já tem uma marca ou loja? Se tiver logo e cores, eu uso os seus.`,
  actions: respostas(["Já tenho uma marca", "Ainda não tenho"]),
  briefing: { ...b, etapa: "marca" },
});
const perguntarNome = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: b.marca?.tem
    ? `${a}Qual é o nome da sua marca?`
    : `${a}Que nome você quer dar pra loja? Se ainda não pensou, eu sugiro alguns.`,
  actions: b.marca?.tem ? [] : respostas(["Me sugere nomes"]),
  briefing: { ...b, etapa: "nome" },
});
const sugerirNome = (b: BriefingDaLoja): RespostaDaLoja => {
  const nomes = sugerirNomes(b);
  return {
    message: `Que tal ${nomes[0]}, ${nomes[1]} ou ${nomes[2]}? Qual você prefere? Pode escrever outro também.`,
    actions: respostas(nomes),
    briefing: { ...b, etapa: "nome" },
  };
};
const perguntarLogo = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Me manda a logo da sua marca? Toca em Enviar logo aqui embaixo. Se não tiver, tudo bem.`,
  actions: [],
  briefing: { ...b, etapa: "logo" },
});
const perguntarOferta = (b: BriefingDaLoja, a = ""): RespostaDaLoja => {
  const pergunta = b.tipo === "servico"
    ? "Quais serviços você oferece? Um por linha."
    : b.tipo === "curso"
    ? "Quais cursos você vai vender? Um por linha."
    : b.produtos === "ambos"
    ? "Quais produtos próprios você vai vender além dos do catálogo? Escreva um por linha, com o preço se já souber."
    : "Quais produtos você vai vender? Escreva um por linha, com o preço se já souber.";
  return { message: `${a}${pergunta}\n\n${exemploDeProdutos(b)}`, actions: respostas(["Pular"]), briefing: { ...b, etapa: "oferta" } };
};
const perguntarPublico = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Para quem é a sua loja? Descreva quem compra de você ou diga que ainda não sabe.`,
  actions: respostas(["Ainda não sei"]),
  briefing: { ...b, etapa: "publico" },
});
const perguntarEstilo = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message:
    `${a}Se a sua marca fosse uma pessoa, como ela seria?\n\n` +
    `${listaPersonalidades()}\n\nEscreva a que combina com você, ou peça para eu escolher.`,
  actions: respostas([...ESTILOS, "Escolhe por mim"]),
  briefing: { ...b, etapa: "estilo" },
});
const perguntarModelo = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}${PERGUNTA_DO_MODELO}`,
  actions: respostas(["Variedades", "Leve", "Minimalista", "Escolhe por mim"]),
  briefing: { ...b, etapa: "modelo" },
});
const perguntarDiferencial = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Por que alguém compraria de você? Pode ser ${exemploDoDiferencial(b)}, e você pode pular.`,
  actions: respostas(["Pular"]),
  briefing: { ...b, etapa: "diferencial" },
});
const perguntarCores = (b: BriefingDaLoja, a = ""): RespostaDaLoja =>
  b.marca?.tem
    ? {
        message: `${a}Quais são as cores da sua marca? Escreva como prefere, por exemplo, azul marinho e creme.`,
        actions: respostas(["Não sei as cores", "Escolhe por mim"]),
        briefing: { ...b, etapa: "cores" },
      }
    : {
        message: `${a}Quais cores combinam com a sua marca? Escreva as cores ou peça para eu escolher.`,
        actions: respostas([...PALETAS, "Escolhe por mim"]),
        briefing: { ...b, etapa: "cores" },
      };
const perguntarFonte = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Qual fonte a sua marca usa? Se não souber, eu escolho uma que combine.`,
  actions: respostas(["Não sei a fonte"]),
  briefing: { ...b, etapa: "fonte" },
});
const perguntarProdutos = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Você vai vender produtos seus ou quer escolher no catálogo da Velo? No catálogo, você não precisa ter estoque.`,
  actions: respostas(["Meus próprios produtos", "Usar o catálogo da Velo", "Os dois"]),
  briefing: { ...b, etapa: "produtos" },
});

const CATEGORIAS_QUE_NAO_SAO_TIPOS = new Set([
  "Produtos diversos", "Fora de Estoque", "Mais vendidos", "Promoções do Mês", "Produto de Natal", "Copa do Mundo",
].map((nome) => nome.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()));
const normalizarCategoria = (texto: string) =>
  texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
const singular = (palavra: string) => palavra.length > 4 && palavra.endsWith("s") && !palavra.endsWith("ss") ? palavra.slice(0, -1) : palavra;
const CONECTORES_DE_CATEGORIA = new Set(["de", "da", "do", "das", "dos", "e", "para", "com"]);
export function categoriasQueBatem(texto: string, categorias: CategoriaDoCatalogo[]): string[] {
  const resposta = normalizarCategoria(texto);
  const palavras = new Set(resposta.split(" ").filter(Boolean).map(singular));
  return categorias.filter(({ nome }) => {
    const categoria = normalizarCategoria(nome);
    if (resposta === categoria || resposta.includes(categoria)) return true;
    return categoria.split(" ").some((palavra) =>
      palavra.length >= 3 && !CONECTORES_DE_CATEGORIA.has(palavra) && palavras.has(singular(palavra))
    );
  }).map(({ nome }) => nome);
}

const finalizarEscolhaDeProdutos = (b: BriefingDaLoja, ids: string[]): RespostaDaLoja => {
  const comEscolha = { ...b, produtosEscolhidos: ids };
  const abertura = ids.length ? `Anotei os ${ids.length} produtos que você escolheu.` : "Eu escolho os produtos do catálogo para você.";
  if (!b.revisando && b.produtos === "ambos") return perguntarOferta(comEscolha, `${abertura}\n\n`);
  return resumo({ ...comEscolha, oferta: b.produtos === "catalogo" ? [] : b.oferta }, abertura);
};

const mostrarEscolhaDeProdutos = async (b: BriefingDaLoja, catalogo: ConsultaCatalogo, a = ""): Promise<RespostaDaLoja> => {
  const products = await catalogo.buscarProdutos(b.categorias ?? []);
  if (!products.length) return depoisDe({ ...b, produtosEscolhidos: [] }, "Não consegui mostrar os produtos agora. Vou separá-los na hora de criar a loja.\n\n");
  return {
    message: `${a}Toque nos produtos para marcar ou desmarcar, até ${MAXIMO_DE_PRODUTOS_ESCOLHIDOS}. Depois confirme a seleção ou peça para eu escolher.`,
    actions: [{ type: "store_products", label: "Escolher produtos da loja", products }],
    briefing: { ...b, etapa: "categorias" },
  };
};

const perguntarCategorias = (b: BriefingDaLoja, categorias: CategoriaDoCatalogo[], a = ""): RespostaDaLoja => {
  const sugeridas = categoriasQueBatem(b.termos.join(" "), categorias);
  const terceiraFrase = sugeridas.length
    ? `Pode marcar mais de um; ${sugeridas.join(" e ")} pode combinar com o que você pediu.`
    : "Pode marcar mais de um.";
  return {
    message: `${a}📦 **Que tipos de produto do catálogo você quer na loja?** Os produtos, as fotos e os preços já estão prontos no catálogo da Velo, você só escolhe. ${terceiraFrase}`,
    actions: respostas([...categorias.map((c) => c.nome), "De tudo um pouco"]),
    briefing: { ...b, etapa: "categorias" },
  };
};

/** Consulta interna ao catálogo, sem expor credenciais nem dados além de categorias e totais. */
async function consultarCatalogoRest(params: URLSearchParams, method: "GET" | "HEAD" = "GET") {
  const base = Deno.env.get("SUPABASE_URL");
  const chave = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!base || !chave) throw new Error("Catálogo indisponível");
  const resposta = await fetch(`${base.replace(/\/$/, "")}/rest/v1/catalog_products?${params}`, {
    method,
    headers: { apikey: chave, Authorization: `Bearer ${chave}`, Prefer: "count=exact" },
  });
  if (!resposta.ok) throw new Error("Consulta ao catálogo falhou");
  return resposta;
}
const filtrosDoCatalogo = () => new URLSearchParams({
  is_active: "eq.true", is_blocked: "eq.false", stock_quantity: "gt.0",
});
async function listarCategoriasNoBanco(): Promise<CategoriaDoCatalogo[]> {
  const totais = new Map<string, number>();
  for (let offset = 0; ; offset += 1000) {
    const params = filtrosDoCatalogo();
    params.set("select", "category");
    params.set("category", "not.is.null");
    params.set("order", "category");
    params.set("limit", "1000");
    params.set("offset", String(offset));
    const resposta = await consultarCatalogoRest(params);
    const linhas = await resposta.json() as { category?: string | null }[];
    for (const linha of linhas) {
      const nome = typeof linha.category === "string" ? linha.category.trim() : "";
      if (!nome || CATEGORIAS_QUE_NAO_SAO_TIPOS.has(normalizarCategoria(nome))) continue;
      totais.set(nome, (totais.get(nome) ?? 0) + 1);
    }
    if (linhas.length < 1000) break;
  }
  return Array.from(totais, ([nome, quantidade]) => ({ nome, quantidade }))
    .sort((a, b) => b.quantidade - a.quantidade || a.nome.localeCompare(b.nome, "pt-BR"))
    .slice(0, 8);
}
const primeiraImagem = (images: unknown): string | null => {
  let lista = images;
  if (typeof images === "string") {
    try { lista = JSON.parse(images); } catch { lista = [images]; }
  }
  const url = Array.isArray(lista) ? lista.find((item): item is string => typeof item === "string" && !!item.trim()) : null;
  return url ?? null;
};
async function buscarProdutosNoBanco(categorias: string[]): Promise<ProdutoParaEscolherNaLoja[]> {
  const params = filtrosDoCatalogo();
  params.set("select", "id,title,images,suggested_price,margin_percent,category,orders_count");
  params.set("order", "orders_count.desc.nullslast");
  params.set("limit", String(MAXIMO_DE_PRODUTOS_ESCOLHIDOS));
  if (categorias.length) {
    const valores = categorias.map((c) => `"${c.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",");
    params.set("category", `in.(${valores})`);
  }
  const resposta = await consultarCatalogoRest(params);
  const linhas = await resposta.json() as { id: string; title: string; images: unknown; suggested_price: number | null; margin_percent: number | null }[];
  return linhas.map((produto) => ({
    product_id: produto.id,
    product: {
      id: produto.id,
      title: produto.title,
      image_url: primeiraImagem(produto.images),
      margin_percent: typeof produto.margin_percent === "number" ? produto.margin_percent : null,
      suggested_price: typeof produto.suggested_price === "number" ? produto.suggested_price : null,
      route: `/dashboard/catalogo/${produto.id}`,
    },
  }));
}
async function contarProdutosNoBanco(categorias: string[]): Promise<number> {
  const params = filtrosDoCatalogo();
  params.set("select", "id");
  if (categorias.length) {
    const valores = categorias.map((c) => `"${c.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",");
    params.set("category", `in.(${valores})`);
  }
  const resposta = await consultarCatalogoRest(params, "HEAD");
  const total = resposta.headers.get("content-range")?.match(/\/(\d+)$/)?.[1];
  if (total === undefined) throw new Error("Total do catálogo indisponível");
  return Number(total);
}
export const catalogoDireto: ConsultaCatalogo = { listarCategorias: listarCategoriasNoBanco, contarProdutos: contarProdutosNoBanco, buscarProdutos: buscarProdutosNoBanco };

export function resumo(b: BriefingDaLoja, abertura = "Fechado!"): RespostaDaLoja {
  const final: BriefingDaLoja = { ...b, etapa: "resumo", revisando: false };
  const aviso = AVISO_DO_TIPO[b.tipo];
  const publico = b.publico ? ` para ${b.publico}` : "";
  const comeco = b.nomeDaLoja ? `A ${b.nomeDaLoja} vai ser uma loja de ${b.nicho}` : `Sua loja de ${b.nicho}`;
  const verbo = b.nomeDaLoja ? "" : " terá";
  const n = b.oferta?.length ?? 0;
  // Logo e lista entram na mesma frase: o roteiro fica em no máximo três frases (escrita_test.ts).
  const extras = [
    b.temLogo ? "a logo enviada" : b.temLogo === false ? "sem logo por enquanto" : "",
    n > 0 ? `${n} ${n === 1 ? nomeDaOferta(b.tipo).replace(/s$/, "") : nomeDaOferta(b.tipo)} ${n === 1 ? "listado" : "listados"}` : "",
  ].filter(Boolean);
  const resumoDaLoja = `${comeco}${publico}${b.nomeDaLoja ? ", com" : verbo} estilo ${String(b.estilo).toLowerCase()}, cores ${String(b.cores).toLowerCase()} e ${descreverProdutos(b)}${extras.length ? `; ${extras.join(" e ")}` : ""}.`;
  const linhaModelo = perguntaModeloDaLoja(b) ? `\n\nEstilo da loja: ${linhaDoModelo(b)}.` : "";
  const fechamento = "Toque em Criar meu site e eu monto tudo aqui na sua frente.";
  return {
    message: aviso
      ? `${resumoDaLoja} ${aviso} ${fechamento}${linhaModelo}`
      : `${abertura} ${resumoDaLoja} ${fechamento}${linhaModelo}`,
    actions: [
      { type: "create_store", label: "Criar meu site", briefing: final },
      { type: "quick_reply", label: "Quero mudar algo", message: "Quero mudar algo" },
    ],
    briefing: final,
  };
}

function depoisDe(b: BriefingDaLoja, a = ""): RespostaDaLoja {
  if (b.revisando) return resumo(b, "Mudei.");
  if (!b.marca) return perguntarMarca(b, a);
  if (b.nomeDaLoja === undefined) return perguntarNome(b, a);
  if (b.marca.tem && b.temLogo === undefined) return perguntarLogo(b, a);
  if (b.marca.tem && !b.cores) return perguntarCores(b, a);
  if (b.marca.tem && b.marca.fonte === undefined) return perguntarFonte(b, a);
  if (b.publico === undefined) return perguntarPublico(b, a);
  if (!b.estilo) return perguntarEstilo(b, a);
  if (perguntaModeloDaLoja(b) && !b.modeloRespondido) return perguntarModelo(b, a);
  if (!b.cores) return perguntarCores(b, a);
  if (b.diferencial === undefined) return perguntarDiferencial(b, a);
  if (!b.produtos) {
    if (tipoUsaCatalogo(b.tipo)) return perguntarProdutos(b, a);
    return perguntarOferta({ ...b, produtos: "proprios" }, a);
  }
  if (b.oferta === undefined) {
    if (b.produtos === "catalogo") return resumo({ ...b, oferta: [] }, a.trim() || "Fechado!");
    return perguntarOferta(b, a);
  }
  return resumo(b, a.trim() || "Fechado!");
}

export const lojaNova = (): RespostaDaLoja => ({
  message: `Claro. ${PERGUNTA_LOJA_NOVA} Escreva do seu jeito, como uma loja de roupas ou de serviços.`,
  actions: [
    { type: "quick_reply", label: "Produtos físicos", message: "Quero uma loja de produtos para casa" },
    { type: "quick_reply", label: "Cursos", message: "Quero vender meus cursos online" },
    { type: "quick_reply", label: "Serviços", message: "Quero um catálogo dos serviços do meu consultório" },
    { type: "quick_reply", label: "Itens de jogos", message: "Quero uma loja de itens de jogos online" },
    { type: "quick_reply", label: "Infoprodutos", message: "Quero vender e-books e planilhas" },
  ],
  briefing: null,
});

/** Começa a loja a partir da descrição ("loja de roupas fitness"). */
export function comecarLoja(texto: string): RespostaDaLoja {
  const novo = novoBriefing(texto);
  return perguntarMarca(novo, `Boa, vou criar sua loja de ${novo.nicho}. `);
}

/**
 * Próxima resposta com briefing em andamento. Retorna null quando o briefing
 * já está no resumo e a pessoa falou de outra coisa (vai para o modelo).
 */
export async function continuarLoja(texto0: string, b: BriefingDaLoja, contar: ContarNoCatalogo, catalogo: ConsultaCatalogo = catalogoDireto, escolha: EscolhaDeProdutosDaLoja = { ativa: false }): Promise<RespostaDaLoja | null> {
  const texto = texto0.trim();
  if (/come[çc]ar outra loja|trocar o tipo de loja|outra loja/i.test(texto)) return lojaNova();
  if (escolha.ativa && (b.produtos === "catalogo" || b.produtos === "ambos")) {
    if (escolheuPorMim(texto)) return finalizarEscolhaDeProdutos(b, []);
    const ids = [...new Set(escolha.ids ?? [])].slice(0, MAXIMO_DE_PRODUTOS_ESCOLHIDOS);
    if (!ids.length) return mostrarEscolhaDeProdutos(b, catalogo);
    return finalizarEscolhaDeProdutos(b, ids);
  }

  // Sem o botão "Quero mudar algo" (02/12/2026): no resumo, "muda as cores", "quero trocar o público"… também entra aqui.
  if (/^quero mudar algo/i.test(texto) || b.etapa === "mudar" || (b.etapa === "resumo" && /\b(mud(ar|a|e)|troc(ar|a|e)|alter(ar|a|e))\b/i.test(texto))) {
    const tudoBem = "Tudo bem. ";
    if (/\bnome\b/i.test(texto)) return perguntarNome({ ...b, revisando: true }, tudoBem);
    if (/logo/i.test(texto) && b.marca?.tem) return perguntarLogo({ ...b, revisando: true }, tudoBem);
    if (/marca/i.test(texto)) return perguntarMarca({ ...b, marca: undefined, cores: undefined, estilo: undefined, nomeDaLoja: undefined, temLogo: undefined }, tudoBem);
    if (/estilo da loja|modelo da loja/i.test(texto) && perguntaModeloDaLoja(b)) return perguntarModelo({ ...b, revisando: true }, tudoBem);
    if (/estilo|personalidade/i.test(texto)) return perguntarEstilo({ ...b, revisando: true }, tudoBem);
    if (/p[úu]blico|cliente|pra quem/i.test(texto)) return perguntarPublico({ ...b, revisando: true }, tudoBem);
    if (/diferencial/i.test(texto)) return perguntarDiferencial({ ...b, revisando: true }, tudoBem);
    if (/fonte/i.test(texto) && b.marca?.tem) return perguntarFonte({ ...b, revisando: true }, tudoBem);
    if (/cor/i.test(texto)) return perguntarCores({ ...b, revisando: true }, tudoBem);
    if (/produto/i.test(texto) && tipoUsaCatalogo(b.tipo) && (b.produtos === "catalogo" || b.produtos === "ambos"))
      return mostrarEscolhaDeProdutos({ ...b, revisando: true }, catalogo, tudoBem);
    if (/lista|servi[çc]o|curso|oferta/i.test(texto) || (/produto/i.test(texto) && !tipoUsaCatalogo(b.tipo)))
      return perguntarOferta({ ...b, revisando: true }, tudoBem);
    if (/produto/i.test(texto) && tipoUsaCatalogo(b.tipo)) return perguntarProdutos({ ...b, revisando: true });
    return {
      message: `O que você quer mudar? Pode ser o nome, a marca${b.marca?.tem ? ", a logo" : ""}, a personalidade, o público, as cores, o diferencial${b.marca?.tem ? ", a fonte" : ""}${tipoUsaCatalogo(b.tipo) ? ", os produtos" : ""}, ${b.tipo === "fisico" ? "a lista de produtos" : `os ${nomeDaOferta(b.tipo)}`} ou começar outra loja.`,
      actions: respostas([
        "Mudar o nome",
        ...(b.marca?.tem ? ["Mudar a logo"] : []),
        "Mudar a marca", "Mudar a personalidade", ...(perguntaModeloDaLoja(b) ? ["Muda o estilo da loja"] : []), "Mudar o público", "Mudar as cores", "Mudar o diferencial",
        ...(b.marca?.tem ? ["Mudar a fonte"] : []),
        ...(tipoUsaCatalogo(b.tipo) ? ["Mudar os produtos"] : []),
        b.tipo === "fisico" ? "Mudar a lista de produtos" : `Mudar os ${nomeDaOferta(b.tipo)}`,
        "Começar outra loja",
      ]),
      briefing: { ...b, etapa: "mudar" },
    };
  }

  if (b.etapa === "marca") {
    const tem = temMarca(texto);
    if (tem === null) return { ...perguntarMarca(b), message: "Você já tem uma marca ou vamos criar uma agora?" };
    return depoisDe({ ...b, marca: { tem }, cores: undefined, revisando: false, ...(tem ? {} : { temLogo: false }) },
      tem ? "Ótimo, vou usar a cara da sua marca.\n\n" : "Sem problema, vamos criar sua marca agora.\n\n");
  }
  if (b.etapa === "nome") {
    if (pedeSugestaoDeNome(texto)) return sugerirNome(b);
    const nomeDaLoja = limparNomeDaLoja(texto);
    if (nomeDaLoja.length < 2) return perguntarNome(b);
    // A pergunta da logo já tem três frases: sem abertura antes dela.
    return depoisDe({ ...b, nomeDaLoja }, b.marca?.tem && !b.revisando ? "" : `Anotado, ${nomeDaLoja}.\n\n`);
  }
  if (b.etapa === "logo") {
    const temLogo = respondeuLogo(texto);
    if (temLogo === null) return perguntarLogo(b);
    return depoisDe({ ...b, temLogo }, temLogo ? "Recebi a logo.\n\n" : "Tudo bem, a loja fica sem logo por enquanto.\n\n");
  }
  if (b.etapa === "oferta") {
    const oferta = lerOferta(texto);
    return depoisDe({ ...b, oferta }, oferta.length ? "Anotado.\n\n" : "");
  }
  if (b.etapa === "publico") {
    const publico = /n[ãa]o sei|pular|tanto faz|qualquer|todo mundo/i.test(texto) ? null : texto.replace(/\s+/g, " ").slice(0, 160);
    return depoisDe({ ...b, publico }, publico ? "Anotado.\n\n" : `Sem problema, a loja fala com quem gosta de ${b.nicho}.\n\n`);
  }
  if (b.etapa === "estilo") {
    if (escolheuPorMim(texto)) {
      const estilo = ESTILO_PADRAO[b.tipo].estilo;
      return depoisDe({ ...b, estilo }, `Escolhi ${estilo} para você.\n\n`);
    }
    const p = personalidadeDe(texto);
    if (!p) return { ...perguntarEstilo(b), message: `Qual dessas combina mais com a sua marca?\n\n${listaPersonalidades()}` };
    const estilo = PERSONALIDADES.some((x) => x.rotulo === texto) ? p.rotulo : `${p.rotulo} (${texto.slice(0, 60)})`;
    return depoisDe({ ...b, estilo }, `Boa, sua marca será ${p.rotulo.toLowerCase()}.\n\n`);
  }
  if (b.etapa === "modelo") {
    const m = lerModeloDaLoja(texto);
    if (!m) return perguntarModelo(b);
    if (m === "por_mim") return depoisDe({ ...b, modeloDaLoja: undefined, modeloRespondido: true }, `${FRASE_MODELO_POR_MIM}\n\n`);
    return depoisDe({ ...b, modeloDaLoja: m, modeloRespondido: true }, `Fechado: loja no estilo ${ROTULO_DO_MODELO[m]}.\n\n`);
  }
  if (b.etapa === "diferencial") {
    const diferencial = /^(pular|n[ãa]o sei|n[ãa]o tenho|nenhum)/i.test(texto) ? null : fraseDoDiferencial(texto);
    return depoisDe({ ...b, diferencial }, diferencial ? "Isso vai para a loja do jeito que você falou.\n\n" : "");
  }
  if (b.etapa === "fonte") {
    const fonte = nomeDaFonte(texto);
    return depoisDe({ ...b, marca: { tem: true, fonte } }, fonte ? `Anotado, fonte ${fonte}.\n\n` : "Sem problema, escolho uma fonte que combine.\n\n");
  }
  if (b.etapa === "cores") {
    if (escolheuPorMim(texto)) return depoisDe({ ...b, cores: CORES_ESCOLHIDAS_POR_MIM }, `${FRASE_CORES_POR_MIM}\n\n`);
    const naoSabe = /n[ãa]o sei/i.test(texto);
    const cores = naoSabe ? ESTILO_PADRAO[b.tipo].cores : texto.replace(/^minhas cores:\s*/i, "").slice(0, 120);
    return depoisDe({ ...b, cores }, `Anotado, ${cores}.\n\n`);
  }
  if (b.etapa === "produtos") {
    if (!/cat[áa]logo|velo|os dois|ambos|tamb[ée]m/i.test(texto)) return depoisDe({ ...b, produtos: "proprios", categorias: undefined, noCatalogo: null });
    const origem: OrigemDosProdutos = /os dois|ambos|tamb[ée]m/i.test(texto) ? "ambos" : "catalogo";
    const base: BriefingDaLoja = { ...b, produtos: origem, categorias: undefined, oferta: undefined, noCatalogo: null };
    let achados = -1;
    if (b.nicho !== NICHO_GERAL) {
      try { achados = await contar(base); } catch { achados = -1; }
    }
    let categorias: CategoriaDoCatalogo[];
    try {
      categorias = await catalogo.listarCategorias();
      if (!categorias.length) throw new Error("Sem categorias");
    } catch {
      return depoisDe({ ...base, categorias: [] }, "Separo os produtos do catálogo na hora de criar a loja.\n\n");
    }
    const parecidas = categoriasParecidas(b.nicho, categorias);
    if (parecidas) categorias = [...parecidas.categorias, ...categorias.filter((c) => !parecidas.categorias.includes(c))];
    const abertura = parecidas
      ? `Separei as categorias de ${parecidas.grupo} do catálogo:\n\n`
      : achados === 0 ? `Ainda não temos ${b.nicho} no catálogo, mas tem estas opções prontas pra vender:\n\n` : "";
    return perguntarCategorias({ ...base, noCatalogo: achados >= 0 ? achados : null }, categorias, abertura);
  }
  if (b.etapa === "categorias") {
    const deTudo = /^de tudo um pouco[.!]?$/i.test(texto);
    let selecionadas: string[] = [];
    let disponiveis: CategoriaDoCatalogo[] = [];
    if (!deTudo) {
      try {
        disponiveis = await catalogo.listarCategorias();
        selecionadas = categoriasQueBatem(texto, disponiveis);
      } catch {
        return depoisDe({ ...b, categorias: [], noCatalogo: null }, "Separo os produtos do catálogo na hora de criar a loja.\n\n");
      }
      if (!selecionadas.length) return perguntarCategorias(b, disponiveis, "Não encontrei essa opção hoje, escolha uma das categorias:\n\n");
    }
    const nicho = deTudo ? NICHO_GERAL : b.nicho === NICHO_GERAL && selecionadas.length ? selecionadas[0].toLowerCase() : b.nicho;
    const base: BriefingDaLoja = {
      ...b,
      nicho,
      termos: nicho === NICHO_GERAL ? [] : nicho !== b.nicho ? termosDoNicho(nicho) : b.termos,
      categorias: selecionadas,
    };
    let total: number;
    try { total = await catalogo.contarProdutos(selecionadas); }
    catch {
      return depoisDe({ ...base, noCatalogo: null }, "Separo os produtos do catálogo na hora de criar a loja.\n\n");
    }
    if (total === 0 && !deTudo) return perguntarCategorias(b, disponiveis, "Essas opções ficaram sem produtos agora, escolha outras:\n\n");
    try {
      return await mostrarEscolhaDeProdutos({ ...base, noCatalogo: total }, catalogo, `Separei produtos ${selecionadas.length ? `de ${selecionadas.join(" e ")}` : "do catálogo"} para a sua loja. `);
    } catch {
      return depoisDe({ ...base, noCatalogo: total, produtosEscolhidos: [] }, "Não consegui mostrar os produtos agora. Vou separá-los na hora de criar a loja.\n\n");
    }
  }
  // Resumo já mostrado e a pessoa falou de outra coisa: deixa o Tilo responder normalmente.
  return null;
}
