import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { confirmarProposta } from "./confirmacoes.ts";
import {
  executarAcaoConfirmada,
  executarFerramenta,
  type AcaoConfirmavel,
  type ContextoDaFerramenta,
  type DependenciasDeAcao,
} from "./ferramentas.ts";

type Linha = Record<string, unknown>;
type Estado = {
  anuncio: Linha;
  produto: Linha;
  propostas: Map<string, Linha>;
};

const DONO = "8a2c1b4e-0000-4000-8000-000000000010";
const OUTRO = "8a2c1b4e-0000-4000-8000-000000000099";
const ANUNCIO_ID = "8a2c1b4e-0000-4000-8000-000000000001";
const PRODUTO_ID = "8a2c1b4e-0000-4000-8000-000000000002";

const estadoInicial = (status = "active"): Estado => ({
  anuncio: {
    id: ANUNCIO_ID,
    user_id: DONO,
    ml_item_id: "MLB123",
    title: "Item de teste, por favor não ofertar",
    status,
    paused_reason: status === "paused" ? "user_paused" : null,
    price: 79.9,
    cost_price: 50,
    permalink: null,
    catalog_product_id: PRODUTO_ID,
    stock_synced_at: null,
    published_at: null,
    variation_value: null,
    updated_at: "2026-12-03T00:00:00.000Z",
  },
  produto: {
    id: PRODUTO_ID,
    cost_price: 50,
    stock_quantity: 12,
    is_active: true,
    is_blocked: false,
    source: "c7drop",
    variants: [],
  },
  propostas: new Map(),
});

/** Banco em memória com os mesmos filtros usados pela proposta e pela confirmação. */
const bancoFalso = (estado: Estado) => ({
  from(table: string) {
    const filtros: Array<{ campo: string; valor: unknown; op: string }> = [];
    let contagem = false;
    let atualizacao: Linha | null = null;
    let inserida: Linha | null = null;

    const linhas = (): Linha[] => {
      if (table === "user_publications") return [estado.anuncio];
      if (table === "catalog_products") return [estado.produto];
      if (table === "tilo_action_confirmations") return [...estado.propostas.values()];
      if (table === "subscriptions") {
        return [{
          user_id: DONO,
          plan: "pro",
          status: "active",
          provider: "validapay",
          purchase_kind: "subscription",
          current_period_end: "2027-01-01T00:00:00.000Z",
        }];
      }
      return [];
    };

    const finalizar = (uma: boolean) => {
      if (inserida) return { data: { ...inserida }, error: null };
      let encontradas = linhas().filter((linha) => filtros.every(({ campo, valor, op }) => {
        if (op === "gt") return String(linha[campo] ?? "") > String(valor);
        if (op === "gte") return String(linha[campo] ?? "") >= String(valor);
        return linha[campo] === valor;
      }));
      if (atualizacao) {
        for (const linha of encontradas) Object.assign(linha, atualizacao);
      }
      if (contagem) return { data: null, count: encontradas.length, error: null };
      if (uma) return { data: encontradas[0] ? { ...encontradas[0] } : null, error: null };
      encontradas = encontradas.map((linha) => ({ ...linha }));
      return { data: encontradas, count: encontradas.length, error: null };
    };

    const query = {
      select: (_colunas?: string, opcoes?: { head?: boolean }) => {
        contagem = opcoes?.head === true;
        return query;
      },
      eq: (campo: string, valor: unknown) => (filtros.push({ campo, valor, op: "eq" }), query),
      gt: (campo: string, valor: unknown) => (filtros.push({ campo, valor, op: "gt" }), query),
      gte: (campo: string, valor: unknown) => (filtros.push({ campo, valor, op: "gte" }), query),
      limit: (_n: number) => query,
      insert: (valores: Linha) => {
        inserida = {
          ...valores,
          id: crypto.randomUUID(),
          state: "pending",
          expires_at: new Date(Date.now() + 900_000).toISOString(),
          result: null,
        };
        estado.propostas.set(String(inserida.id), inserida);
        return query;
      },
      update: (valores: Linha) => (atualizacao = valores, query),
      single: () => Promise.resolve(finalizar(true)),
      maybeSingle: () => Promise.resolve(finalizar(true)),
      then: (ok: (valor: unknown) => unknown) => Promise.resolve(finalizar(false)).then(ok),
    };
    return query;
  },
});

type ChamadaDeMutacao = { origem: string; nome: string; corpo: unknown };

/** Cliente ML falso: toda mutação passa a ser contada, sem rede ou credenciais. */
const clienteMlFalso = () => {
  const chamadas: ChamadaDeMutacao[] = [];
  let cotacoes = 0;
  const dependencias: DependenciasDeAcao = {
    cotarSobra: async () => {
      cotacoes++;
      return 20;
    },
    chamarFuncao: async (nome, _authHeader, corpo) => {
      chamadas.push({ origem: "funcao", nome, corpo });
      const entrada = corpo as Linha;
      return {
        ok: true,
        json: nome === "ml-update-listing"
          ? { synced: { price: entrada.price, title: entrada.title, description: entrada.description !== undefined } }
          : {},
      };
    },
    getSellerAccessToken: async () => ({ ok: true, accessToken: "credencial_falsa_de_teste", mlUserId: 123 }),
    mlFetch: async (input, init = {}) => {
      chamadas.push({ origem: "ml", nome: `${init.method ?? "GET"} ${String(input)}`, corpo: init.body });
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    },
  };
  return { chamadas, dependencias, totalDeCotacoes: () => cotacoes };
};

const propor = async (
  estado: Estado,
  acao: AcaoConfirmavel,
  args: Linha,
  dependencias: DependenciasDeAcao,
  userId = DONO,
) => {
  const db = bancoFalso(estado);
  const ctx: ContextoDaFerramenta = {
    db,
    userId,
    authHeader: "Bearer sessao_falsa",
    acoes: [],
    memoriaAtualizada: false,
    quotaRestante: null,
    dependencias,
  };
  const saida = await executarFerramenta(acao, JSON.stringify(args), ctx, true) as Linha;
  const card = ctx.acoes.find((item) => item.type === "confirm_action");
  return { db, ctx, saida, card };
};

const confirmar = (
  db: ReturnType<typeof bancoFalso>,
  propostaId: string,
  dependencias: DependenciasDeAcao,
  userId = DONO,
) => confirmarProposta(db, userId, propostaId, (proposta) => executarAcaoConfirmada(
  db,
  userId,
  "Bearer sessao_falsa",
  proposta.action as AcaoConfirmavel,
  { ...proposta.params, anuncio_id: proposta.publication_id },
  proposta.snapshot,
  dependencias,
));

for (const caso of [
  { acao: "editar_anuncio", args: { anuncio_id: ANUNCIO_ID, preco: 89.9 }, esperada: "ml-update-listing" },
  { acao: "pausar_anuncio", args: { anuncio_id: ANUNCIO_ID }, esperada: "PUT https://api.mercadolibre.com/items/MLB123" },
  { acao: "reativar_anuncio", args: { anuncio_id: ANUNCIO_ID }, esperada: "PUT https://api.mercadolibre.com/items/MLB123" },
  { acao: "encerrar_anuncio", args: { anuncio_id: ANUNCIO_ID }, esperada: "ml-delete-listing" },
] as const) {
  Deno.test(`${caso.acao}: nenhuma mutação antes de Confirmar e exatamente uma depois, mesmo com clique duplo`, async () => {
    const estado = estadoInicial(caso.acao === "reativar_anuncio" ? "paused" : "active");
    const ml = clienteMlFalso();
    const proposta = await propor(estado, caso.acao, caso.args, ml.dependencias);

    assertEquals(proposta.saida.aguardando_confirmacao, true);
    assert(proposta.card && typeof proposta.card.proposta_id === "string");
    assertEquals(ml.chamadas.length, 0, "a proposta não pode alterar o anúncio");

    const propostaId = String(proposta.card.proposta_id);
    const primeira = await confirmar(proposta.db, propostaId, ml.dependencias);
    assertEquals(primeira.ok, true);
    assertEquals(ml.chamadas.length, 1);
    assertEquals(ml.chamadas[0].nome, caso.esperada);

    const segunda = await confirmar(proposta.db, propostaId, ml.dependencias);
    assertEquals(segunda, primeira);
    assertEquals(ml.chamadas.length, 1, "confirmar de novo não pode repetir a mutação");
  });
}

Deno.test("preço abaixo do custo é recusado antes de qualquer chamada ao Mercado Livre", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  const proposta = await propor(estado, "editar_anuncio", { anuncio_id: ANUNCIO_ID, preco: 40 }, ml.dependencias);

  assertEquals(proposta.saida.recusado, true);
  assertStringIncludes(String(proposta.saida.motivo), "prejuízo");
  assertEquals(ml.totalDeCotacoes(), 0);
  assertEquals(ml.chamadas.length, 0);
  assertEquals(estado.propostas.size, 0);
});

Deno.test("preço acima do custo, mas negativo depois das tarifas, também não vira proposta", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  ml.dependencias.cotarSobra = async () => -0.1;
  const proposta = await propor(estado, "editar_anuncio", { anuncio_id: ANUNCIO_ID, preco: 59.9 }, ml.dependencias);

  assertEquals(proposta.saida.recusado, true);
  assertStringIncludes(String(proposta.saida.motivo), "prejuízo");
  assertEquals(ml.chamadas.length, 0);
  assertEquals(estado.propostas.size, 0);
});

Deno.test("anúncio de outra conta não gera confirmação nem pode ser alterado", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  const proposta = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias, OUTRO);

  assertEquals(proposta.saida.recusado, true);
  assertStringIncludes(String(proposta.saida.motivo), "nesta conta");
  assertEquals(proposta.ctx.acoes.length, 0);
  assertEquals(estado.propostas.size, 0);

  const direto = await executarAcaoConfirmada(
    proposta.db,
    OUTRO,
    "Bearer sessao_falsa",
    "pausar_anuncio",
    { anuncio_id: ANUNCIO_ID },
    undefined,
    ml.dependencias,
  );
  assertEquals(direto.ok, false);
  assertEquals(ml.chamadas.length, 0);
  assertEquals(estado.anuncio.status, "active");
});
