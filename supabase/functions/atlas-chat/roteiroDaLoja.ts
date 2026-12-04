/*
  Roteiro de criar loja do Tilo, resolvido em código (sem modelo).
  Espelha exatamente src/lib/atlasDemo.ts + src/lib/briefingDaLoja.ts +
  src/lib/personalidadeDaMarca.ts (o front não deploya junto, por isso a cópia).
  Mudou lá? Mude aqui também. Nada aqui inventa número, oferta ou promessa.
*/

export type TipoDeLoja = "fisico" | "infoproduto" | "curso" | "jogo" | "servico";
export type OrigemDosProdutos = "proprios" | "catalogo" | "ambos";
export type EtapaDoBriefing = "marca" | "publico" | "estilo" | "cores" | "fonte" | "diferencial" | "produtos" | "resumo" | "mudar";
export type BriefingDaLoja = {
  tipo: TipoDeLoja;
  ideia: string;
  nicho: string;
  termos: string[];
  marca?: { tem: boolean; fonte?: string | null };
  publico?: string | null;
  estilo?: string;
  diferencial?: string | null;
  cores?: string;
  produtos?: OrigemDosProdutos;
  noCatalogo?: number | null;
  etapa: EtapaDoBriefing;
  revisando?: boolean;
};
type Acao =
  | { type: "quick_reply"; label: string; message: string }
  | { type: "create_store"; label: string; briefing: BriefingDaLoja };
export type RespostaDaLoja = { message: string; actions: Acao[]; briefing: BriefingDaLoja | null };
/** Conta produtos do nicho no catálogo (ativos, sem bloqueio, com estoque). -1 = erro. */
export type ContarNoCatalogo = (b: BriefingDaLoja) => Promise<number>;

const ROTULO_DO_TIPO: Record<TipoDeLoja, string> = {
  fisico: "produtos físicos", infoproduto: "infoprodutos", curso: "cursos", jogo: "itens de jogos online", servico: "serviços",
};
const tipoUsaCatalogo = (t: TipoDeLoja) => t === "fisico";
const TIPOS = Object.keys(ROTULO_DO_TIPO);
const ETAPAS = ["marca", "publico", "estilo", "cores", "fonte", "diferencial", "produtos", "resumo", "mudar"];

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
]);
export const NICHO_GERAL = "produtos variados";
/** Exemplos da pergunta do diferencial, por tipo de loja. */
export const EXEMPLOS_DO_DIFERENCIAL: Record<TipoDeLoja, string> = {
  fisico: "o tecido, o caimento, a entrega",
  infoproduto: "quem criou, o resultado, os bônus",
  curso: "o método, o suporte, o certificado",
  servico: "a hora marcada, a experiência, a localização",
  jogo: "a entrega rápida, o suporte, o preço",
};

/** Cores quando a pessoa pede "escolhe por mim". */
export const CORES_ESCOLHIDAS_POR_MIM = "Preto e dourado";
export const FRASE_CORES_POR_MIM = "Escolhi preto e dourado pra você: combina com uma marca ousada.";

const limparNicho = (t: string) =>
  t.replace(/[.!?;].*$/, "").trim().replace(/^(?:vender|vendo|ofere[çc]er|ofere[çc]o)\s+/i, "").replace(/^(?:meus|minhas|meu|minha|os|as|o|a)\s+/i, "").replace(/^(?:produtos?|itens?|coisas?|artigos?)\s+(?:de|do|da|dos|das|para|pra)\s+/i, "").trim().slice(0, 60);
export function extrairNicho(ideia: string): string {
  const linha = ideia.split("\n")[0].trim();
  for (const p of [
    /\b(?:loja|site|cat[áa]logo|p[áa]gina)\s+(?:online\s+)?(?:de|da|do|das|dos|para|pra)\s+(.+)/i,
    /\b(?:vender|vendo|ofere[çc]o|oferecer)\s+(?:meus?\s+|minhas?\s+)?(.+)/i,
  ]) {
    const a = linha.match(p)?.[1];
    if (a) return limparNicho(a) || NICHO_GERAL;
  }
  const resto = limparNicho(linha.replace(/^(?:eu\s+)?(?:quero|queria|gostaria\s+de|preciso\s+de|vou)?\s*(?:criar|montar|abrir|fazer|ter)?\s*(?:uma|um|a|o|minha|meu)?\s*(?:loja|site|neg[óo]cio|e-?commerce)?\s*(?:online|virtual|na\s+internet)?\s*/i, ""));
  return resto || NICHO_GERAL;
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
  if (!tipoUsaCatalogo(b.tipo)) return "Seus próprios (o catálogo da Velo só tem produtos físicos)";
  if (b.produtos === "catalogo") return "Do catálogo da Velo, sem estoque";
  if (b.produtos === "ambos") return "Seus produtos e também do catálogo da Velo";
  return "Seus próprios produtos";
}

const AVISO_DO_TIPO: Partial<Record<TipoDeLoja, string>> = {
  jogo: "Antes de publicar, confira as regras de cada jogo: alguns proíbem a venda de contas ou itens fora da loja oficial.",
};
const respostas = (itens: string[]): Acao[] => itens.map((label) => ({ type: "quick_reply", label, message: label }));
const escolheuPorMim = (t: string) => /escolhe|tanto faz|voc[êe] decide|pode escolher|sei l[áa]/i.test(t);
const listaPersonalidades = () => PERSONALIDADES.slice(0, 4).map((p) => `${p.rotulo}: ${p.descricao}`).join("\n");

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
const perguntarDiferencial = (b: BriefingDaLoja, a = ""): RespostaDaLoja => ({
  message: `${a}Por que alguém compraria de você? Pode ser ${EXEMPLOS_DO_DIFERENCIAL[b.tipo]}, e você pode pular.`,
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

export function resumo(b: BriefingDaLoja, abertura = "Fechado!"): RespostaDaLoja {
  const final: BriefingDaLoja = { ...b, etapa: "resumo", revisando: false };
  const aviso = AVISO_DO_TIPO[b.tipo];
  const publico = b.publico ? ` para ${b.publico}` : "";
  const resumoDaLoja = `Sua loja de ${b.nicho}${publico} terá estilo ${String(b.estilo).toLowerCase()}, cores ${String(b.cores).toLowerCase()} e ${descreverProdutos(b).toLowerCase()}.`;
  const fechamento = "Toque em Criar meu site para continuar, ou me diga o que quer mudar.";
  return {
    message: aviso
      ? `${resumoDaLoja} ${aviso} ${fechamento}`
      : `${abertura} ${resumoDaLoja} ${fechamento}`,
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
  if (b.marca.tem && !b.cores) return perguntarCores(b, a);
  if (b.marca.tem && b.marca.fonte === undefined) return perguntarFonte(b, a);
  if (b.publico === undefined) return perguntarPublico(b, a);
  if (!b.estilo) return perguntarEstilo(b, a);
  if (!b.cores) return perguntarCores(b, a);
  if (b.diferencial === undefined) return perguntarDiferencial(b, a);
  if (!b.produtos) {
    if (tipoUsaCatalogo(b.tipo)) return perguntarProdutos(b, a);
    return resumo({ ...b, produtos: "proprios" }, "Fechado!");
  }
  return resumo(b);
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
export async function continuarLoja(texto0: string, b: BriefingDaLoja, contar: ContarNoCatalogo): Promise<RespostaDaLoja | null> {
  const texto = texto0.trim();
  if (/come[çc]ar outra loja|trocar o tipo de loja|outra loja/i.test(texto)) return lojaNova();

  // Sem o botão "Quero mudar algo" (02/12/2026): no resumo, "muda as cores", "quero trocar o público"… também entra aqui.
  if (/^quero mudar algo/i.test(texto) || b.etapa === "mudar" || (b.etapa === "resumo" && /\b(mud(ar|a|e)|troc(ar|a|e)|alter(ar|a|e))\b/i.test(texto))) {
    const tudoBem = "Tudo bem. ";
    if (/marca/i.test(texto)) return perguntarMarca({ ...b, marca: undefined, cores: undefined, estilo: undefined }, tudoBem);
    if (/estilo|personalidade/i.test(texto)) return perguntarEstilo({ ...b, revisando: true }, tudoBem);
    if (/p[úu]blico|cliente|pra quem/i.test(texto)) return perguntarPublico({ ...b, revisando: true }, tudoBem);
    if (/diferencial/i.test(texto)) return perguntarDiferencial({ ...b, revisando: true }, tudoBem);
    if (/fonte/i.test(texto) && b.marca?.tem) return perguntarFonte({ ...b, revisando: true }, tudoBem);
    if (/cor/i.test(texto)) return perguntarCores({ ...b, revisando: true }, tudoBem);
    if (/produto/i.test(texto) && tipoUsaCatalogo(b.tipo)) return perguntarProdutos({ ...b, revisando: true });
    return {
      message: `O que você quer mudar? Pode ser a marca, a personalidade, o público, as cores, o diferencial${b.marca?.tem ? ", a fonte" : ""}${tipoUsaCatalogo(b.tipo) ? ", os produtos" : ""} ou começar outra loja.`,
      actions: respostas([
        "Mudar a marca", "Mudar a personalidade", "Mudar o público", "Mudar as cores", "Mudar o diferencial",
        ...(b.marca?.tem ? ["Mudar a fonte"] : []),
        ...(tipoUsaCatalogo(b.tipo) ? ["Mudar os produtos"] : []),
        "Começar outra loja",
      ]),
      briefing: { ...b, etapa: "mudar" },
    };
  }

  if (b.etapa === "marca") {
    const tem = temMarca(texto);
    if (tem === null) return { ...perguntarMarca(b), message: "Você já tem uma marca ou vamos criar uma agora?" };
    return depoisDe({ ...b, marca: { tem }, cores: undefined, revisando: false },
      tem ? "Ótimo, vou usar a cara da sua marca.\n\n" : "Sem problema, vamos criar sua marca agora.\n\n");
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
    if (!/cat[áa]logo|velo|os dois|ambos|tamb[ée]m/i.test(texto)) return depoisDe({ ...b, produtos: "proprios", noCatalogo: null });
    let achados = -1;
    try { achados = await contar(b); } catch { achados = -1; }
    const origem: OrigemDosProdutos = /os dois|ambos|tamb[ée]m/i.test(texto) ? "ambos" : "catalogo";
    if (achados === 0)
      return resumo({ ...b, produtos: "proprios", noCatalogo: 0 }, "Sem produtos desse tipo hoje, você cadastra os seus.");
    const abertura = achados > 0
      ? b.nicho === NICHO_GERAL
        ? "Fechado!"
        : `Achei produtos de ${b.nicho} para a sua loja.`
      : "Fechado!";
    return resumo({ ...b, produtos: origem, noCatalogo: achados > 0 ? achados : null }, abertura);
  }
  // Resumo já mostrado e a pessoa falou de outra coisa: deixa o Tilo responder normalmente.
  return null;
}
