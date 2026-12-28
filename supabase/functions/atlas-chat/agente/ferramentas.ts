/**
 * Ferramentas do Tilo agente (Parte A5 do prompt mestre).
 *
 * Todas rodam com o user_id do JWT; nenhuma aceita user_id do modelo.
 * Leitura: devolvem dados reais. Ação: só PROPÕEM a mudança (card de
 * confirmação); quem executa é `executarAcaoConfirmada`, chamada pelo clique em
 * Confirmar, que confere tudo de novo no servidor.
 */
import { ATLAS_NAV_ITEMS } from "../../_shared/atlas-knowledge.ts";
import { ATLAS_FAQ } from "../../_shared/atlas-faq.ts";
import { limparMemoria } from "../../_shared/atlas-memoria.ts";
import { descreverPlano, formatarReais, nomeDoPlano } from "../../_shared/atlas-planos.ts";
import { getSellerAccessToken } from "../../_shared/mlSellerToken.ts";
import { mlFetch } from "../../_shared/mlClient.ts";
import { listarOpcoesDaFornecedora } from "../../_shared/supplierOptions.ts";
import { guardarProposta, type Resultado } from "./confirmacoes.ts";
import { lerEstadoMl, pendenciaDoEstadoMl, sincronizarEstadoMl } from "./estadoMl.ts";
import { recusaDoTeste } from "./janelaTeste.ts";
import { recusaDaAcao } from "./disponibilidade.ts";
import { cotarSobra } from "./preco.ts";
import {
  COLUNAS_DO_PEDIDO,
  descreverPedido,
  lerPedidos,
  lerPlanoEUso,
  lerStatusMl,
  motivoDaPausa,
  primeiraFoto,
  sobraPorVenda,
  STATUS_DO_ANUNCIO,
  STATUS_PARA_ML,
  type Db,
  type LinhaDePedido,
} from "./dados.ts";

export type AcaoDoChat = Record<string, unknown> & { type: string };

export type RespostaFuncaoMl = {
  ok: boolean;
  json: {
    error?: unknown;
    synced?: { price?: unknown; title?: unknown; description?: unknown };
    warnings?: unknown;
  };
};

/** Dependências substituíveis apenas nos testes; a produção usa os clientes reais. */
export type DependenciasDeAcao = {
  cotarSobra: typeof cotarSobra;
  chamarFuncao: (nome: string, authHeader: string, corpo: unknown) => Promise<RespostaFuncaoMl>;
  getSellerAccessToken: typeof getSellerAccessToken;
  mlFetch: typeof mlFetch;
};

export type ContextoDaFerramenta = {
  db: Db;
  userId: string;
  /** Header Authorization do próprio usuário, para chamar ml-update-listing/ml-delete-listing como ele. */
  authHeader: string;
  /** Ações (cards) que a resposta vai levar. */
  acoes: AcaoDoChat[];
  memoriaAtualizada: boolean;
  quotaRestante: number | null;
  dependencias?: Partial<DependenciasDeAcao>;
  /** Compra pela API da C7 liberada para o usuário: pós-venda pelo botão "Pagar". */
  fluxoApi?: boolean;
};

export type AcaoConfirmavel = "editar_anuncio" | "pausar_anuncio" | "reativar_anuncio" | "encerrar_anuncio";

type Definicao = {
  type: "function";
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

const def = (name: string, description: string, properties: Record<string, unknown> = {}, required: string[] = []): Definicao => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

export const DEFINICOES_LEITURA: Definicao[] = [
  def("buscar_produtos", "Busca produtos reais do catálogo da Velo, só com estoque. Use quando a pessoa quer ideia de produto, cita um tipo (garrafa térmica, pet), pede mais vendidos ou boa margem. Os produtos aparecem como cards na conversa.", {
    termo: { type: "string", description: "Palavra do produto, como garrafa ou pet." },
    categoria: { type: "string", description: "Categoria do catálogo, se a pessoa citou." },
    ordenar: { type: "string", enum: ["vendas", "margem", "preco"] },
    preco_max: { type: "number", description: "Preço sugerido máximo em reais, para quem está começando ou quer produto mais barato." },
    preco_min: { type: "number", description: "Preço sugerido mínimo em reais." },
    limite: { type: "integer", minimum: 1, maximum: 8 },
  }),
  def("ver_produto", "Detalhes de um produto do catálogo: ficha, fotos, preço sugerido, sobra estimada, estoque e variações. Use quando a pessoa quer saber mais de um produto.", {
    produto_id: { type: "string" },
  }, ["produto_id"]),
  def("listar_meus_anuncios", "Lista os anúncios da própria pessoa. Use em qualquer pergunta sobre meus anúncios, o que está no ar ou o que pausou e por quê.", {
    status: { type: "string", enum: ["ativo", "pausado", "encerrado", "em_revisao", "inativo"] },
    busca: { type: "string", description: "Parte do título." },
    limite: { type: "integer", minimum: 1, maximum: 20 },
  }),
  def("ver_anuncio", "Detalhe de um anúncio da pessoa: por que pausou, quanto sobra, estoque do fornecedor e última sincronização.", {
    anuncio_id: { type: "string", description: "id do anúncio na Velo ou código MLB." },
  }, ["anuncio_id"]),
  def("listar_pedidos", "Pedidos da pessoa. Use em vendi?, meus pedidos, tem pedido para pagar.", {
    situacao: { type: "string", enum: ["para_pagar_fornecedor", "pagos", "enviados", "entregues", "todos"] },
    limite: { type: "integer", minimum: 1, maximum: 10 },
  }),
  def("ver_pedido", "Detalhe de um pedido ou rastreio.", { pedido_id: { type: "string" } }, ["pedido_id"]),
  def("resumo_da_conta", "Plano, limites, uso do mês e se a publicação incluída já foi usada. Use em meu plano, quanto falta, o que consigo fazer."),
  def("status_mercado_livre", "Confere se a conta do Mercado Livre está conectada, se a autorização vale e se há pendência. Use antes de publicar, quando a pessoa diz que conectou ou quando há erro de conexão."),
  def("consultar_ajuda", "Busca na base de ajuda da Velo: uso do app, regras, reembolso, cancelamento.", {
    pergunta: { type: "string" },
  }, ["pergunta"]),
];

export const DEFINICOES_ACAO: Definicao[] = [
  def("preparar_anuncio", "Abre na conversa o anúncio pronto de um produto do catálogo, com título, preço e descrição. Quem publica é a pessoa, no botão Publicar.", {
    produto_id: { type: "string" },
  }, ["produto_id"]),
  def("editar_anuncio", "Propõe mudar título, preço ou descrição de um anúncio da pessoa. Mostra um card com antes e depois; só muda quando ela confirma.", {
    anuncio_id: { type: "string" },
    titulo: { type: "string", description: "Até 60 caracteres. Marca do aparelho compatível só no fim (Compatível iPhone), nunca no começo; a marca real do produto fica." },
    preco: { type: "number" },
    descricao: { type: "string" },
  }, ["anuncio_id"]),
  def("pausar_anuncio", "Propõe pausar um anúncio no Mercado Livre. Só pausa quando a pessoa confirma no card.", { anuncio_id: { type: "string" } }, ["anuncio_id"]),
  def("encerrar_anuncio", "Propõe encerrar de vez um anúncio no Mercado Livre. Não tem volta. Só encerra quando a pessoa confirma no card.", { anuncio_id: { type: "string" } }, ["anuncio_id"]),
  def("conectar_mercado_livre", "Mostra o botão de conectar a conta do Mercado Livre."),
  def("abrir_tela", "Atalho para uma tela do app, só quando ir até lá for mais fácil que resolver na conversa.", {
    rota: { type: "string", enum: ATLAS_NAV_ITEMS.map((i) => i.route) },
  }, ["rota"]),
  def("lembrar", "Guarda um fato duradouro sobre o negócio da pessoa, quando ela conta ou pede para lembrar.", { fato: { type: "string" } }, ["fato"]),
  def("esquecer", "Apaga da memória o que a pessoa pediu para esquecer.", { assunto: { type: "string" } }, ["assunto"]),
  def("chamar_suporte", "Mostra o card para abrir um atendimento com a equipe, quando o Tilo não resolve ou a pessoa pede uma pessoa.", {
    resumo: { type: "string", description: "Resumo do problema em uma ou duas frases, na voz da pessoa." },
  }, ["resumo"]),
];

/** Rótulo cinza mostrado enquanto a ferramenta roda. */
export const ROTULO_DA_FERRAMENTA: Record<string, string> = {
  buscar_produtos: "Procurando produtos no catálogo…",
  ver_produto: "Abrindo o produto…",
  listar_meus_anuncios: "Vendo seus anúncios…",
  ver_anuncio: "Abrindo o anúncio…",
  listar_pedidos: "Vendo seus pedidos…",
  ver_pedido: "Abrindo o pedido…",
  resumo_da_conta: "Vendo seu plano…",
  status_mercado_livre: "Conferindo o Mercado Livre…",
  consultar_ajuda: "Consultando a ajuda da Velo…",
  preparar_anuncio: "Preparando o anúncio…",
  editar_anuncio: "Preparando a mudança…",
  pausar_anuncio: "Preparando a pausa…",
  reativar_anuncio: "Conferindo o estoque…",
  encerrar_anuncio: "Preparando o encerramento…",
  conectar_mercado_livre: "Preparando a conexão…",
  abrir_tela: "Abrindo atalho…",
  lembrar: "Anotando…",
  esquecer: "Apagando da memória…",
  chamar_suporte: "Preparando o atendimento…",
};

const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const lim = (v: unknown, padrao: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 ? Math.min(n, max) : padrao;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const limparBusca = (v: string) => v.replace(/[^\p{L}\p{N} ]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 60);

type Produto = {
  id: string; title: string; images: unknown; suggested_price: number | null; cost_price: number | null;
  margin_percent: number | null; category: string | null; stock_quantity: number | null; description?: string | null;
  variants?: unknown; orders_count?: number | null;
};

const fichaCurta = (p: Produto) => ({
  id: p.id,
  nome: p.title,
  foto: primeiraFoto(p.images),
  preco_sugerido: p.suggested_price,
  sobra_estimada_por_venda: sobraPorVenda(p.suggested_price, p.cost_price),
  sobra_observacao: "antes da tarifa e do frete do Mercado Livre",
  estoque: p.stock_quantity,
  categoria: p.category,
});

const cardDoProduto = (p: Produto): AcaoDoChat => ({
  type: "product_card",
  product_id: p.id,
  product: {
    id: p.id,
    title: p.title,
    image_url: primeiraFoto(p.images),
    margin_percent: p.margin_percent,
    suggested_price: p.suggested_price,
    route: `/dashboard/catalogo/${p.id}`,
  },
});

const catalogoBase = (db: Db, colunas: string) =>
  db.from("catalog_products").select(colunas)
    .eq("is_active", true).eq("is_blocked", false).gt("stock_quantity", 0)
    // AliExpress é exclusivo de admins; o Tilo nunca oferece.
    .neq("source", "aliexpress");

type Anuncio = {
  id: string; ml_item_id: string | null; title: string | null; status: string | null; paused_reason: string | null;
  price: number | null; cost_price: number | null; permalink: string | null; catalog_product_id: string | null;
  stock_synced_at: string | null; published_at: string | null; variation_value?: string | null; updated_at?: string;
};

const COLUNAS_DO_ANUNCIO = "id,ml_item_id,title,status,paused_reason,price,cost_price,permalink,catalog_product_id,stock_synced_at,published_at,variation_value,updated_at";

export const acharAnuncio = async (db: Db, userId: string, id: string): Promise<Anuncio | null> => {
  const chave = str(id, 60);
  if (!chave) return null;
  let q = db.from("user_publications").select(COLUNAS_DO_ANUNCIO).eq("user_id", userId);
  q = UUID.test(chave) ? q.eq("id", chave) : q.eq("ml_item_id", chave.toUpperCase().replace(/^MLB-?/, "MLB"));
  const { data, error } = await q.limit(1).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Anuncio | null) ?? null;
};

const estoqueDoFornecedor = async (db: Db, ids: string[]) => {
  const mapa = new Map<string, number | null>();
  const validos = ids.filter((i) => UUID.test(i));
  if (!validos.length) return mapa;
  const { data, error } = await db.from("catalog_products").select("id,stock_quantity,is_active").in("id", validos);
  if (error) throw new Error("estoque indisponível agora");
  for (const p of (data ?? []) as Array<{ id: string; stock_quantity: number | null; is_active: boolean | null }>) {
    mapa.set(p.id, p.is_active === false ? 0 : p.stock_quantity === null ? null : Number(p.stock_quantity));
  }
  return mapa;
};

const descreverAnuncio = (a: Anuncio, estoque: Map<string, number | null>, vendas?: Map<string, number>) => ({
  anuncio_id: a.id,
  titulo: a.title,
  mlb: a.ml_item_id,
  status: STATUS_DO_ANUNCIO[String(a.status)] ?? a.status,
  motivo_da_pausa: motivoDaPausa(a.status, a.paused_reason),
  preco: a.price,
  sobra_bruta_antes_das_tarifas_e_frete: sobraPorVenda(a.price, a.cost_price),
  estoque_do_fornecedor: a.catalog_product_id ? estoque.get(a.catalog_product_id) ?? null : null,
  vendas_do_produto_nesta_conta: vendas && a.catalog_product_id ? vendas.get(a.catalog_product_id) ?? null : null,
  vendas_deste_anuncio: "indisponível agora",
  link: a.permalink,
});

// ---------------------------------------------------------------------------
// Leitura

const leitura: Record<string, (args: Record<string, unknown>, ctx: ContextoDaFerramenta) => Promise<unknown>> = {
  async buscar_produtos(args, ctx) {
    const termo = limparBusca(str(args.termo));
    const categoria = limparBusca(str(args.categoria));
    const limite = lim(args.limite, 6, 8);
    let q = catalogoBase(ctx.db, "id,title,images,suggested_price,cost_price,margin_percent,category,stock_quantity,orders_count");
    const precoMax = Number(args.preco_max);
    const precoMin = Number(args.preco_min);
    if (Number.isFinite(precoMax) && precoMax > 0) q = q.lte("suggested_price", precoMax);
    if (Number.isFinite(precoMin) && precoMin > 0) q = q.gte("suggested_price", precoMin);
    const filtros: string[] = [];
    for (const palavra of termo.split(" ").filter((p) => p.length >= 3).slice(0, 3)) {
      filtros.push(`title.ilike.%${palavra}%`, `category.ilike.%${palavra}%`);
    }
    if (filtros.length) q = q.or(filtros.join(","));
    if (categoria) q = q.ilike("category", `%${categoria}%`);
    const ordem = args.ordenar === "margem" ? "margin_percent" : args.ordenar === "preco" ? "suggested_price" : "orders_count";
    q = q.order(ordem, { ascending: ordem === "suggested_price", nullsFirst: false });
    const { data, error } = await q.limit(limite);
    if (error) throw new Error(error.message);
    const produtos = (data ?? []) as Produto[];
    ctx.acoes = ctx.acoes.filter((a) => a.type !== "product_card");
    ctx.acoes.push(...produtos.slice(0, 8).map(cardDoProduto));
    return {
      produtos: produtos.map(fichaCurta),
      observacao: produtos.length
        ? "Os primeiros aparecem como cards na conversa. Não repita a lista inteira no texto."
        : "Nada com estoque para essa busca. Tente outro termo.",
    };
  },

  async ver_produto(args, ctx) {
    const id = str(args.produto_id, 60);
    if (!UUID.test(id)) return { erro: "produto não encontrado" };
    const { data, error } = await catalogoBase(ctx.db, "id,title,images,suggested_price,cost_price,margin_percent,category,stock_quantity,description,variants")
      .eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { erro: "produto não encontrado ou sem estoque" };
    const p = data as Produto;
    const fotos = (Array.isArray(p.images) ? p.images : []).map((i) => (typeof i === "string" ? i : (i as { url?: string })?.url)).filter(Boolean).slice(0, 4);
    const variacoes = (Array.isArray(p.variants) ? p.variants : [])
      .map((v) => str((v as Record<string, unknown>)?.name ?? (v as Record<string, unknown>)?.value ?? "", 60)).filter(Boolean).slice(0, 12);
    ctx.acoes = ctx.acoes.filter((a) => a.type !== "product_card");
    ctx.acoes.push(cardDoProduto(p));
    return { ...fichaCurta(p), fotos, variacoes, ficha: String(p.description ?? "").replace(/<[^>]+>/g, " ").slice(0, 900) };
  },

  async listar_meus_anuncios(args, ctx) {
    const limite = lim(args.limite, 10, 20);
    let q = ctx.db.from("user_publications").select(COLUNAS_DO_ANUNCIO).eq("user_id", ctx.userId).neq("status", "archived_duplicate");
    const status = STATUS_PARA_ML[str(args.status)];
    if (status) q = q.in("status", status);
    const busca = limparBusca(str(args.busca));
    if (busca) q = q.ilike("title", `%${busca}%`);
    const { data, error } = await q.order("published_at", { ascending: false, nullsFirst: false }).limit(limite);
    if (error) throw new Error(error.message);
    const anuncios = (data ?? []) as Anuncio[];
    const ids = [...new Set(anuncios.map((a) => a.catalog_product_id).filter(Boolean) as string[])];
    const estoque = await estoqueDoFornecedor(ctx.db, ids);
    const vendas = new Map<string, number>();
    if (ids.length) {
      await Promise.all(ids.map(async (id) => {
        const { count, error } = await ctx.db.from("orders").select("id", { count: "exact", head: true }).eq("user_id", ctx.userId).eq("catalog_product_id", id);
        if (!error && count !== null) vendas.set(id, count);
      }));
    }
    return {
      total_mostrado: anuncios.length,
      anuncios: anuncios.map((a) => descreverAnuncio(a, estoque, vendas)),
      observacao: "O estoque do anúncio segue o do fornecedor automaticamente, conferido a cada hora.",
    };
  },

  async ver_anuncio(args, ctx) {
    let a = await acharAnuncio(ctx.db, ctx.userId, str(args.anuncio_id, 60));
    if (!a) return { erro: "anúncio não encontrado nesta conta" };
    if (!a.ml_item_id) return { erro: "esse anúncio não tem código no Mercado Livre" };
    const vivo = await lerEstadoMl(ctx.db, ctx.userId, a.ml_item_id, ctx.dependencias);
    a = await sincronizarEstadoMl(ctx.db, ctx.userId, a, vivo);
    const estoque = await estoqueDoFornecedor(ctx.db, a.catalog_product_id ? [a.catalog_product_id] : []);
    return {
      ...descreverAnuncio(a, estoque),
      estado_mercado_livre: { status: vivo.status, sub_status: vivo.sub_status, tags: vivo.tags ?? null },
      pendencia_confirmada: pendenciaDoEstadoMl(vivo),
      motivo_da_situacao: vivo.status === "paused" && vivo.sub_status.includes("paused_by_seller")
        ? "O anúncio está pausado pelo vendedor, sem revisão ou correção indicada nesta consulta."
        : pendenciaDoEstadoMl(vivo) ?? "A consulta não informa um motivo específico para esta situação.",
      publicado_em: a.published_at,
      ultima_sincronizacao_de_estoque: a.stock_synced_at,
      qualidade_da_publicacao: "indisponível agora",
    };
  },

  async listar_pedidos(args, ctx) {
    const limite = lim(args.limite, 5, 10);
    const situacao = str(args.situacao);
    let q = ctx.db.from("ml_orders_view").select(COLUNAS_DO_PEDIDO, { count: "exact" }).eq("user_id", ctx.userId);
    if (situacao === "para_pagar_fornecedor") q = q.eq("status", "paid").is("tracking_code", null).not("fulfillment_status", "in", "(shipped,delivered)");
    if (situacao === "pagos") q = q.eq("status", "paid");
    if (situacao === "enviados") q = q.eq("status", "shipped");
    if (situacao === "entregues") q = q.eq("status", "delivered");
    const { data, error, count } = await q.order("ordered_at", { ascending: false, nullsFirst: false }).limit(limite);
    if (error) throw new Error("pedidos indisponíveis");
    return { total: count, pedidos: (data ?? []).map((p: LinhaDePedido) => descreverPedido(p, ctx.fluxoApi === true)) };
  },

  async ver_pedido(args, ctx) {
    const chave = str(args.pedido_id, 60);
    if (!chave) return { erro: "pedido não encontrado" };
    let q = ctx.db.from("ml_orders_view").select(`${COLUNAS_DO_PEDIDO},buyer_name,buyer_city,buyer_state,quantity`).eq("user_id", ctx.userId);
    q = UUID.test(chave) ? q.eq("id", chave) : q.or(`ml_order_id.eq.${chave.replace(/[^0-9A-Za-z]/g, "")},external_order_id.eq.${chave.replace(/[^0-9A-Za-z]/g, "")}`);
    const { data, error } = await q.limit(1).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { erro: "pedido não encontrado nesta conta" };
    const p = data as Record<string, unknown>;
    return {
      ...descreverPedido(data as LinhaDePedido, ctx.fluxoApi === true),
      quantidade: p.quantity,
      comprador: { primeiro_nome: String(p.buyer_name ?? "").trim().split(/\s+/)[0] || null, cidade: [p.buyer_city, p.buyer_state].filter(Boolean).join(" ") || null },
      rastreio: p.tracking_code ?? null,
    };
  },

  async resumo_da_conta(_args, ctx) {
    const plano = await lerPlanoEUso(ctx.db, ctx.userId);
    if (!plano) throw new Error("plano indisponível");
    return {
      plano: nomeDoPlano(plano.plano),
      o_que_inclui: descreverPlano(plano.plano),
      publicacoes_neste_mes: plano.publicacoesNoMes,
      limite_de_publicacoes_no_mes: plano.plano === "gratis" ? null : plano.limites.mlPublicationsPerMonth,
      publicacao_incluida_ja_usada: plano.plano === "gratis" && plano.publicacoesNaVida !== null ? plano.publicacoesNaVida > 0 : null,
      mensagens_do_tilo_restantes_hoje: ctx.quotaRestante,
    };
  },

  async status_mercado_livre(_args, ctx) {
    const ml = await lerStatusMl(ctx.db, ctx.userId);
    if (ml?.conectado) {
      const token = await getSellerAccessToken(ctx.db, ctx.userId);
      ml.tokenValido = token.ok;
      if (token.ok) {
        const status = await chamarFuncao("ml-seller-status", ctx.authHeader, {});
        if (status.ok && typeof status.json?.canList === "boolean") ml.podePublicar = status.json.canList;
        else ml.podePublicar = null;
      }
    }
    if (!ml) throw new Error("status indisponível");
    return {
      conectado: ml.conectado,
      autorizacao_valida: ml.tokenValido,
      precisa_reconectar: ml.precisaReconectar,
      apelido: ml.apelido,
      pode_publicar: ml.podePublicar,
      pendencias: ml.pendencias,
    };
  },

  async consultar_ajuda(args, ctx) {
    const pergunta = str(args.pergunta, 300).toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
    const palavras = pergunta.split(/\W+/).filter((p) => p.length >= 4);
    const pontuados = ATLAS_FAQ.map((e) => {
      const alvo = e.message.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu, "");
      const pontos = (e.pattern.test(pergunta) ? 5 : 0) + palavras.filter((p) => alvo.includes(p) || e.id.includes(p)).length;
      return { e, pontos };
    }).filter((x) => x.pontos > 0).sort((a, b) => b.pontos - a.pontos).slice(0, 3);
    const busca = limparBusca(str(args.pergunta, 100));
    const termos = busca.split(" ").filter((p) => p.length >= 4).slice(0, 4);
    const { data: artigos } = termos.length ? await ctx.db.from("help_articles").select("title,summary,content").eq("status", "published")
      .or(termos.map((t) => `title.ilike.%${t}%,summary.ilike.%${t}%`).join(",")).limit(3) : { data: [] };
    return {
      trechos: [ ...pontuados.map(({ e }) => ({ assunto: e.id, texto: e.message })),
        ...(artigos ?? []).map((a: { title: string; summary: string; content: string }) => ({ assunto: a.title, texto: String(a.summary || a.content).replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").slice(0, 1500) })) ],
      observacao: pontuados.length ? "Use só o que responde a pergunta." : "Nada na base de ajuda. Diga que não tem essa informação e ofereça o suporte.",
    };
  },
};

// ---------------------------------------------------------------------------
// Ação (proposta + card)

const cardDeConfirmacao = (
  acao: AcaoConfirmavel,
  a: Anuncio,
  mudancas: Array<{ campo: string; antes: string; depois: string }>,
  params: Record<string, unknown> = {},
  propostaId = "",
): AcaoDoChat => ({
  type: "confirm_action",
  proposta_id: propostaId,
  acao,
  anuncio_id: a.id,
  anuncio_titulo: String(a.title ?? a.ml_item_id ?? "Anúncio"),
  mudancas,
  perigo: acao === "encerrar_anuncio",
  label: acao === "encerrar_anuncio" ? "Encerrar anúncio" : "Confirmar",
});

/** Regras de cada ação, compartilhadas entre a proposta e a execução confirmada. */
export const validarAcao = async (
  db: Db,
  userId: string,
  acao: AcaoConfirmavel,
  args: Record<string, unknown>,
  cotar = cotarSobra,
  dependencias: Partial<DependenciasDeAcao> = {},
): Promise<{ ok: true; anuncio: Anuncio; mudancas: Array<{ campo: string; antes: string; depois: string }>; params: Record<string, unknown> } | { ok: false; motivo: string }> => {
  const indisponivel = recusaDaAcao(acao);
  if (indisponivel) return { ok: false, motivo: indisponivel };
  const bloqueio = recusaDoTeste(userId, acao);
  if (bloqueio) return { ok: false, motivo: bloqueio };
  let a = await acharAnuncio(db, userId, str(args.anuncio_id, 60));
  if (!a) return { ok: false, motivo: "anúncio não encontrado nesta conta" };
  if (!a.ml_item_id) return { ok: false, motivo: "esse anúncio não tem código no Mercado Livre" };
  const foraDoEscopo = recusaDoTeste(userId, acao, a.ml_item_id);
  if (foraDoEscopo) return { ok: false, motivo: foraDoEscopo };
  try {
    const vivo = await lerEstadoMl(db, userId, a.ml_item_id, dependencias);
    a = await sincronizarEstadoMl(db, userId, a, vivo);
    const pendencia = pendenciaDoEstadoMl(vivo);
    if (pendencia) return { ok: false, motivo: pendencia };
    if (acao === "editar_anuncio" && (vivo.price === undefined || vivo.title === undefined)) {
      return { ok: false, motivo: "Não consegui conferir o preço e o título atuais no Mercado Livre." };
    }
    if (["closed", "inactive"].includes(vivo.status) || vivo.sub_status.includes("deleted")) {
      return { ok: false, motivo: "Esse anúncio já está encerrado ou inativo no Mercado Livre." };
    }
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : "Não consegui conferir o anúncio no Mercado Livre." };
  }
  if (!a.ml_item_id) return { ok: false, motivo: "Não encontrei o código desse anúncio no Mercado Livre." };
  let custoAtual = Number(a.cost_price);
  let estoqueAtual: number | null = null;
  if (acao === "reativar_anuncio" || (acao === "editar_anuncio" && args.preco !== undefined)) {
    if (!a.catalog_product_id) return { ok: false, motivo: "não consegui confirmar o custo e o estoque do fornecedor" };
    const { data: produto, error } = await db.from("catalog_products").select("cost_price,stock_quantity,is_active,is_blocked,source,variants")
      .eq("id", a.catalog_product_id).maybeSingle();
    if (error || !produto || produto.is_active === false || produto.is_blocked || produto.source === "aliexpress") {
      return { ok: false, motivo: "esse produto não está disponível para alterar pela conversa" };
    }
    custoAtual = Number(produto.cost_price);
    estoqueAtual = produto.stock_quantity === null || produto.stock_quantity === undefined ? null : Number(produto.stock_quantity);
    if (a.variation_value) {
      const opcoes = listarOpcoesDaFornecedora(produto.variants, custoAtual).filter((o) => o.valor === a.variation_value);
      if (opcoes.length !== 1) return { ok: false, motivo: "não consegui confirmar a opção desse produto no fornecedor" };
      custoAtual = opcoes[0].custo;
      estoqueAtual = opcoes[0].estoque ?? estoqueAtual;
    }
    if (!Number.isFinite(custoAtual) || custoAtual <= 0) return { ok: false, motivo: "o custo atual está indisponível" };
  }

  if (acao === "editar_anuncio") {
    const mudancas: Array<{ campo: string; antes: string; depois: string }> = [];
    const params: Record<string, unknown> = {};
    const titulo = str(args.titulo, 120);
    if (titulo && titulo !== a.title) {
      if (titulo.length < 3 || titulo.length > 60) return { ok: false, motivo: "o título precisa ter entre 3 e 60 caracteres" };
      mudancas.push({ campo: "Título", antes: String(a.title ?? ""), depois: titulo });
      params.titulo = titulo;
    }
    if (args.preco !== undefined && args.preco !== null && args.preco !== "") {
      const preco = Math.round(Number(args.preco) * 100) / 100;
      if (!Number.isFinite(preco) || preco <= 0) return { ok: false, motivo: "preço inválido" };
      if (preco < custoAtual) return { ok: false, motivo: "esse preço fica abaixo do custo atual do fornecedor e dá prejuízo" };
      const sobra = await cotar(db, userId, a.ml_item_id, preco, custoAtual);
      if (sobra === null) return { ok: false, motivo: "não consegui conferir as tarifas e o frete agora, então não vou alterar o preço sem saber o que sobra" };
      if (sobra < 0) {
        return { ok: false, motivo: `com ${formatarReais(preco)} a venda fica abaixo do custo do fornecedor e dá prejuízo. O menor preço sem prejuízo, antes das tarifas do Mercado Livre, é acima do custo atual.` };
      }
      if (preco !== Number(a.price)) {
        const antes = await cotar(db, userId, a.ml_item_id, Number(a.price), custoAtual);
        mudancas.push({ campo: "Preço", antes: a.price ? formatarReais(Number(a.price)) : "sem preço", depois: formatarReais(preco) });
        if (antes !== null && sobra !== null) mudancas.push({ campo: "Sobra estimada após tarifa e frete", antes: formatarReais(antes), depois: formatarReais(sobra) });
        params.preco = preco;
      }
    }
    const descricao = str(args.descricao, 5000);
    if (descricao) {
      const token = await (dependencias.getSellerAccessToken ?? getSellerAccessToken)(db, userId);
      if (!token.ok) return { ok: false, motivo: "reconecte a conta antes de editar a descrição" };
      const res = await (dependencias.mlFetch ?? mlFetch)(`https://api.mercadolibre.com/items/${a.ml_item_id}/description`, { headers: { Authorization: `Bearer ${token.accessToken}` } });
      if (!res.ok) return { ok: false, motivo: "não consegui ler a descrição atual para mostrar a mudança" };
      const atual = await res.json();
      if (descricao.length < 21) return { ok: false, motivo: "a descrição precisa ter pelo menos 21 caracteres" };
      mudancas.push({ campo: "Descrição", antes: String(atual.plain_text ?? "sem descrição"), depois: descricao });
      params.descricao = descricao;
    }
    if (!mudancas.length) return { ok: false, motivo: "nada para mudar: os valores são iguais aos atuais" };
    return { ok: true, anuncio: a, mudancas, params };
  }

  if (acao === "pausar_anuncio") {
    if (a.status === "paused") return { ok: false, motivo: "esse anúncio já está pausado" };
    if (a.status !== "active") return { ok: false, motivo: `só dá para pausar anúncio ativo; este está ${STATUS_DO_ANUNCIO[String(a.status)] ?? a.status}` };
    return { ok: true, anuncio: a, mudancas: [{ campo: "Situação", antes: "Ativo", depois: "Pausado" }], params: {} };
  }

  if (acao === "reativar_anuncio") {
    if (a.status !== "paused") return { ok: false, motivo: "só dá para reativar anúncio pausado" };
    if (estoqueAtual === null || !Number.isFinite(estoqueAtual)) return { ok: false, motivo: "Não consegui conferir o estoque do fornecedor agora." };
    if (estoqueAtual <= 0) return { ok: false, motivo: "o fornecedor está sem estoque desse produto; não vou reativar" };
    const plano = await lerPlanoEUso(db, userId);
    const { count: ativos, error } = await db.from("user_publications").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("status", "active");
    if (!plano || error) return { ok: false, motivo: "não consegui conferir o limite do plano" };
    if (plano.limites.mlActiveListings !== null && Number(ativos) >= plano.limites.mlActiveListings) return { ok: false, motivo: "o plano já chegou ao limite de anúncios ativos" };
    return { ok: true, anuncio: a, mudancas: [{ campo: "Situação", antes: "Pausado", depois: "Ativo" }], params: {} };
  }

  // encerrar
  return { ok: true, anuncio: a, mudancas: [{ campo: "Situação", antes: STATUS_DO_ANUNCIO[String(a.status)] ?? String(a.status), depois: "Encerrado, sem volta" }], params: {} };
};

export const snapshotDoAnuncio = (a: Anuncio): Record<string, unknown> => ({
  ml_item_id: a.ml_item_id, title: a.title, price: a.price, status: a.status,
  cost_price: a.cost_price, catalog_product_id: a.catalog_product_id, updated_at: a.updated_at ?? null,
});

const salvarMemoria = async (db: Db, userId: string, memoria: string) => {
  const { error } = await db.from("atlas_user_memory").upsert({ user_id: userId, memoria, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
};

const acao: Record<string, (args: Record<string, unknown>, ctx: ContextoDaFerramenta) => Promise<unknown>> = {
  async preparar_anuncio(args, ctx) {
    const id = str(args.produto_id, 60);
    if (!UUID.test(id)) return { erro: "produto não encontrado" };
    const { data, error } = await catalogoBase(ctx.db, "id").eq("id", id).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) return { erro: "produto não encontrado ou sem estoque" };
    const plano = await lerPlanoEUso(ctx.db, ctx.userId);
    if (!plano || plano.publicacoesNaVida === null || plano.publicacoesNoMes === null) return { erro: "não consegui conferir o limite de publicação agora" };
    if (plano.plano === "gratis" && plano.publicacoesNaVida >= 1) return { erro: "a publicação incluída já foi usada; para publicar outra, precisa escolher um plano" };
    if (plano.plano !== "gratis" && plano.limites.mlPublicationsPerMonth !== null && plano.publicacoesNoMes >= plano.limites.mlPublicationsPerMonth) return { erro: "o plano chegou ao limite de publicações deste mês" };
    ctx.acoes.push({ type: "ml_listing", label: "Publicar", product_id: id });
    return { ok: true, observacao: "O anúncio pronto apareceu na conversa. A pessoa revisa e aperta Publicar." };
  },
  async conectar_mercado_livre(_args, ctx) {
    ctx.acoes.push({ type: "connect_ml", label: "Conectar Mercado Livre" });
    return { ok: true };
  },
  async abrir_tela(args, ctx) {
    const item = ATLAS_NAV_ITEMS.find((i) => i.route === str(args.rota));
    if (!item) return { erro: "tela desconhecida" };
    ctx.acoes.push({ type: "navigation", label: `Abrir ${item.label}`, route: item.route });
    return { ok: true };
  },
  async lembrar(args, ctx) {
    const fato = str(args.fato, 200).replace(/\n/g, " ");
    if (!fato) return { erro: "nada para lembrar" };
    const { data, error } = await ctx.db.from("atlas_user_memory").select("memoria").eq("user_id", ctx.userId).maybeSingle();
    if (error) throw new Error("memória indisponível agora");
    const atual = limparMemoria(data?.memoria);
    await salvarMemoria(ctx.db, ctx.userId, limparMemoria(`${atual}\n- ${fato}`));
    ctx.memoriaAtualizada = true;
    return { ok: true };
  },
  async esquecer(args, ctx) {
    const assunto = str(args.assunto, 120).toLowerCase();
    if (!assunto) return { erro: "nada para esquecer" };
    const { data, error } = await ctx.db.from("atlas_user_memory").select("memoria").eq("user_id", ctx.userId).maybeSingle();
    if (error) throw new Error("memória indisponível agora");
    const linhas = limparMemoria(data?.memoria).split("\n").filter(Boolean);
    const palavras = assunto.split(/\s+/).filter((p) => p.length >= 3);
    const ficam = linhas.filter((l) => !palavras.some((p) => l.toLowerCase().includes(p)));
    if (ficam.length === linhas.length) return { ok: false, observacao: "não havia nada sobre isso na memória" };
    await salvarMemoria(ctx.db, ctx.userId, ficam.join("\n"));
    ctx.memoriaAtualizada = true;
    return { ok: true, removidos: linhas.length - ficam.length };
  },
  async chamar_suporte(args, ctx) {
    const resumo = str(args.resumo, 1000) || "Preciso de ajuda com a minha conta.";
    ctx.acoes.push({ type: "open_support", label: "Abrir atendimento", message: resumo });
    return { ok: true, observacao: "O card de atendimento apareceu. Diga que uma pessoa da equipe vai olhar." };
  },
};

for (const nome of ["editar_anuncio", "pausar_anuncio", "reativar_anuncio", "encerrar_anuncio"] as AcaoConfirmavel[]) {
  acao[nome] = async (args, ctx) => {
    const r = await validarAcao(ctx.db, ctx.userId, nome, args, ctx.dependencias?.cotarSobra ?? cotarSobra, ctx.dependencias);
    if (!r.ok) return { recusado: true, motivo: r.motivo };
    ctx.acoes = ctx.acoes.filter((a) => !(a.type === "confirm_action" && a.anuncio_id === r.anuncio.id && a.acao === nome));
    const propostaId = await guardarProposta(ctx.db, ctx.userId, r.anuncio.id, nome, r.params, snapshotDoAnuncio(r.anuncio));
    ctx.acoes.push(cardDeConfirmacao(nome, r.anuncio, r.mudancas, r.params, propostaId));
    return { aguardando_confirmacao: true, mudancas: r.mudancas, observacao: "Nada mudou ainda. O card de confirmação apareceu; diga em uma frase o que vai mudar e peça para confirmar ali embaixo." };
  };
}

export const FERRAMENTAS_DE_LEITURA = new Set(Object.keys(leitura));

export const executarFerramenta = async (
  nome: string,
  argsBrutos: string,
  ctx: ContextoDaFerramenta,
  incluirAcoes: boolean,
): Promise<unknown> => {
  const indisponivel = recusaDaAcao(nome);
  if (indisponivel) return { recusado: true, motivo: indisponivel };
  const fn = leitura[nome] ?? (incluirAcoes ? acao[nome] : undefined);
  if (!fn) return { erro: `ferramenta desconhecida: ${nome}` };
  if (!leitura[nome]) {
    const bloqueio = recusaDoTeste(ctx.userId, nome);
    if (bloqueio) return { recusado: true, motivo: bloqueio };
  }
  let args: Record<string, unknown> = {};
  try {
    const parsed = argsBrutos ? JSON.parse(argsBrutos) : {};
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) args = parsed;
  } catch {
    return { erro: "parâmetros inválidos" };
  }
  delete args.user_id;
  const definicao = [...DEFINICOES_LEITURA, ...DEFINICOES_ACAO].find((d) => d.function.name === nome);
  const properties = (definicao?.function.parameters.properties ?? {}) as Record<string, { type?: string; enum?: string[]; minimum?: number; maximum?: number }>;
  const required = (definicao?.function.parameters.required ?? []) as string[];
  if (required.some((k) => args[k] === undefined) || Object.keys(args).some((k) => !(k in properties))) return { erro: "parâmetros inválidos" };
  for (const [k, valor] of Object.entries(args)) {
    const p = properties[k];
    if (p.type === "string" && (typeof valor !== "string" || valor.length > 5000)) return { erro: "parâmetros inválidos" };
    if (p.type === "number" || p.type === "integer") {
      if (typeof valor !== "number" || !Number.isFinite(valor) || (p.type === "integer" && !Number.isInteger(valor))) return { erro: "parâmetros inválidos" };
      if ((p.minimum !== undefined && valor < p.minimum) || (p.maximum !== undefined && valor > p.maximum)) return { erro: "parâmetros inválidos" };
    }
    if (p.enum && !p.enum.includes(String(valor))) return { erro: "parâmetros inválidos" };
  }
  return await fn(args, ctx);
};

// ---------------------------------------------------------------------------
// Execução depois do clique em Confirmar

const chamarFuncao = async (nome: string, authHeader: string, corpo: unknown) => {
  const url = `${Deno.env.get("SUPABASE_URL")}/functions/v1/${nome}`;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: authHeader,
      apikey: Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(corpo),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && !json?.error, json };
};

export const executarAcaoConfirmada = async (
  db: Db,
  userId: string,
  authHeader: string,
  nome: AcaoConfirmavel,
  args: Record<string, unknown>,
  snapshot?: Record<string, unknown>,
  dependencias: Partial<DependenciasDeAcao> = {},
): Promise<Resultado> => {
  const chamar = dependencias.chamarFuncao ?? chamarFuncao;
  const obterToken = dependencias.getSellerAccessToken ?? getSellerAccessToken;
  const buscarMl = dependencias.mlFetch ?? mlFetch;
  const r = await validarAcao(db, userId, nome, args, dependencias.cotarSobra ?? cotarSobra, dependencias);
  if (!r.ok) return { ok: false, message: r.motivo };
  const a = r.anuncio;
  if (snapshot && Object.entries(snapshot).some(([k, v]) => snapshotDoAnuncio(a)[k] !== v)) {
    return { ok: false, message: "O anúncio mudou depois da proposta, então preciso revisar a mudança antes de confirmar." };
  }
  if (!a.ml_item_id) return { ok: false, message: "Não encontrei o código desse anúncio no Mercado Livre." };
  const titulo = String(a.title ?? a.ml_item_id);
  const conferir = async (pausaConfirmada = false) => {
    const vivo = await lerEstadoMl(db, userId, String(a.ml_item_id), dependencias);
    // The editing function may already have updated this row: compare with that fresh row.
    const local = await acharAnuncio(db, userId, a.id);
    if (!local) throw new Error("O registro do anúncio precisa ser conferido.");
    await sincronizarEstadoMl(db, userId, local, vivo, pausaConfirmada && vivo.status === "paused");
    return vivo;
  };
  const incerto = (vivo: Awaited<ReturnType<typeof lerEstadoMl>>): Resultado => ({
    ok: false, incerto: true,
    message: pendenciaDoEstadoMl(vivo) ?? "O Mercado Livre ainda não confirmou a mudança, então não vou repetir a ação.",
  });

  if (nome === "editar_anuncio") {
    const bloqueio = recusaDoTeste(userId, nome, a.ml_item_id);
    if (bloqueio) return { ok: false, message: bloqueio };
    await chamar("ml-update-listing", authHeader, {
      publication_id: a.id,
      ...(r.params.titulo ? { title: r.params.titulo } : {}),
      ...(r.params.preco ? { price: r.params.preco } : {}),
      ...(r.params.descricao ? { description: r.params.descricao } : {}),
    });
    const vivo = await conferir();
    if (pendenciaDoEstadoMl(vivo) || (r.params.preco !== undefined && vivo.price !== r.params.preco) ||
      (r.params.titulo !== undefined && vivo.title !== r.params.titulo)) return incerto(vivo);
    if (r.params.descricao !== undefined) {
      const token = await obterToken(db, userId);
      if (!token.ok) throw new Error("Não consegui confirmar a descrição.");
      const res = await buscarMl(`https://api.mercadolibre.com/items/${a.ml_item_id}/description`, {
        headers: { Authorization: `Bearer ${token.accessToken}` },
      });
      const descricao = await res.json().catch(() => null);
      if (!res.ok || descricao?.plain_text !== r.params.descricao) return incerto(vivo);
    }
    return { ok: true, message: `O anúncio **${titulo}** foi atualizado no Mercado Livre.` };
  }

  const token = await obterToken(db, userId);
  if (!token.ok) return { ok: false, message: "Não consegui falar com a sua conta do Mercado Livre. Reconecte a conta e tente de novo." };
  const novo = nome === "pausar_anuncio" ? "paused" : nome === "reativar_anuncio" ? "active" : "closed";
  // Recheck after token/GET latency: no new PUT may start beyond the window.
  const bloqueio = recusaDoTeste(userId, nome, a.ml_item_id);
  if (bloqueio) return { ok: false, message: bloqueio };
  console.info("tilo mutacao", JSON.stringify({ userId, ml_item_id: a.ml_item_id, acao: nome, fase: "antes_put", status: a.status, alvo: novo, horario: new Date().toISOString() }));
  const res = await buscarMl(`https://api.mercadolibre.com/items/${a.ml_item_id}`, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token.accessToken}`, "Content-Type": "application/json" },
    body: JSON.stringify({ status: novo }),
  });
  await res.text();
  const vivo = await conferir(nome === "pausar_anuncio");
  console.info("tilo mutacao", JSON.stringify({ userId, ml_item_id: vivo.id, acao: nome, fase: "depois_get", status: vivo.status, sub_status: vivo.sub_status, tags: vivo.tags ?? null, alvo: novo, put_status: res.status, confirmado: vivo.status === novo && !pendenciaDoEstadoMl(vivo), horario: new Date().toISOString() }));
  if (vivo.status !== novo || pendenciaDoEstadoMl(vivo)) return incerto(vivo);
  if (nome === "encerrar_anuncio") return { ok: true, message: `O anúncio **${titulo}** foi encerrado no Mercado Livre.` };
  return { ok: true, message: novo === "paused" ? `Pronto, o anúncio **${titulo}** está pausado no Mercado Livre.` : `Pronto, o anúncio **${titulo}** voltou ao ar.` };
};
