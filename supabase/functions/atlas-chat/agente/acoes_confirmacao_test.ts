import { assert, assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { confirmarProposta } from "./confirmacoes.ts";
Deno.env.set("TILO_AGENTE", "1"); // Explicit simulated rollout, never a production secret.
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
        if (op === "in") return Array.isArray(valor) && valor.includes(linha[campo]);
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
      in: (campo: string, valor: unknown[]) => (filtros.push({ campo, valor, op: "in" }), query),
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
const clienteMlFalso = (status = "active") => {
  const chamadas: ChamadaDeMutacao[] = [];
  const leituras: string[] = [];
  const vivo = { id: "MLB123", seller_id: 123, status, sub_status: [] as string[],
    title: "Item de teste, por favor não ofertar", price: 79.9 };
  let aplicar = true;
  let cotacoes = 0;
  const dependencias: DependenciasDeAcao = {
    cotarSobra: async () => {
      cotacoes++;
      return 20;
    },
    chamarFuncao: async (nome, _authHeader, corpo) => {
      chamadas.push({ origem: "funcao", nome, corpo });
      const entrada = corpo as Linha;
      if (aplicar && nome === "ml-update-listing") {
        if (typeof entrada.price === "number") vivo.price = entrada.price;
        if (typeof entrada.title === "string") vivo.title = entrada.title;
      }
      return {
        ok: true,
        json: nome === "ml-update-listing"
          ? { synced: { price: entrada.price, title: entrada.title, description: entrada.description !== undefined } }
          : {},
      };
    },
    getSellerAccessToken: async () => ({ ok: true, accessToken: "credencial_falsa_de_teste", mlUserId: 123 }),
    mlFetch: async (input, init = {}) => {
      if (!init.method || init.method === "GET") {
        leituras.push(String(input));
        return new Response(JSON.stringify(vivo), { status: 200 });
      }
      chamadas.push({ origem: "ml", nome: `${init.method ?? "GET"} ${String(input)}`, corpo: init.body });
      if (aplicar) {
        const corpo = JSON.parse(String(init.body));
        if (typeof corpo.status === "string") vivo.status = corpo.status;
      }
      return new Response("{}", { status: 200, headers: { "Content-Type": "application/json" } });
    },
  };
  return { chamadas, leituras, vivo, dependencias, totalDeCotacoes: () => cotacoes,
    naoAplicarPut: () => { aplicar = false; } };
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
  { acao: "encerrar_anuncio", args: { anuncio_id: ANUNCIO_ID }, esperada: "PUT https://api.mercadolibre.com/items/MLB123" },
] as const) {
  Deno.test(`${caso.acao}: nenhuma mutação antes de Confirmar e exatamente uma depois, mesmo com clique duplo`, async () => {
    const estado = estadoInicial("active");
    const ml = clienteMlFalso(String(estado.anuncio.status));
    const proposta = await propor(estado, caso.acao, caso.args, ml.dependencias);

    assertEquals(proposta.saida.aguardando_confirmacao, true);
    assert(proposta.card && typeof proposta.card.proposta_id === "string");
    assertEquals(ml.chamadas.length, 0, "a proposta não pode alterar o anúncio");
    assertEquals(ml.leituras.length, 1, "o card exige GET vivo antes de propor");

    const propostaId = String(proposta.card.proposta_id);
    const primeira = await confirmar(proposta.db, propostaId, ml.dependencias);
    assertEquals(primeira.ok, true);
    assertEquals(ml.chamadas.length, 1);
    assertEquals(ml.chamadas[0].nome, caso.esperada);
    assertEquals(ml.leituras.length, 3, "GET antes de confirmar e depois da alteração");
    assertEquals(estado.anuncio.status, ml.vivo.status);
    assertEquals(estado.anuncio.price, ml.vivo.price);

    const segunda = await confirmar(proposta.db, propostaId, ml.dependencias);
    assertEquals(segunda, primeira);
    assertEquals(ml.chamadas.length, 1, "confirmar de novo não pode repetir a mutação");
  });
}

Deno.test("preço abaixo do custo é recusado antes de qualquer mutação no Mercado Livre", async () => {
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

for (const acao of ["editar_anuncio", "pausar_anuncio", "encerrar_anuncio"] as const) {
  Deno.test(`${acao}: revisão no GET bloqueia card mesmo com estado local ativo`, async () => {
    const estado = estadoInicial();
    const ml = clienteMlFalso("under_review");
    ml.vivo.sub_status = ["waiting_for_patch"];
    const p = await propor(estado, acao, { anuncio_id: ANUNCIO_ID, ...(acao === "editar_anuncio" ? { preco: 89.9 } : {}) }, ml.dependencias);
    assertEquals(p.saida.recusado, true);
    assertEquals(p.ctx.acoes.length, 0);
    assertEquals(estado.propostas.size, 0);
    assertEquals(estado.anuncio.status, "under_review");
    assertEquals(ml.chamadas.length, 0);
    assertEquals(ml.leituras.length, 1);
  });
}

Deno.test("pendência no GET bloqueia card mesmo com status active", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  ml.vivo.sub_status = ["picture_downloading"];
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(p.saida.recusado, true);
  assertEquals(p.ctx.acoes.length, 0);
  assertEquals(ml.chamadas.length, 0);
});

for (const acao of ["pausar_anuncio", "editar_anuncio", "encerrar_anuncio"] as const) {
  Deno.test(`${acao}: PUT 200 sem mudança no GET fica incerto e nunca é reenviado`, async () => {
    const estado = estadoInicial("active");
    const ml = clienteMlFalso(String(estado.anuncio.status));
    ml.naoAplicarPut();
    const p = await propor(estado, acao, { anuncio_id: ANUNCIO_ID, ...(acao === "editar_anuncio" ? { preco: 89.9 } : {}) }, ml.dependencias);
    assert(p.card);
    const id = String(p.card.proposta_id);
    const r = await confirmar(p.db, id, ml.dependencias);
    assertEquals(r.ok, false);
    assertEquals(r.incerto, true);
    assertEquals(estado.propostas.get(id)?.state, "uncertain");
    assertEquals(estado.anuncio.status, ml.vivo.status);
    assertEquals(estado.anuncio.price, ml.vivo.price);
    assertEquals(await confirmar(p.db, id, ml.dependencias), r);
    assertEquals(ml.chamadas.length, 1);
    assertEquals(ml.leituras.length, 3);
  });
}

for (const [acao, local, vivo] of [
  ["pausar_anuncio", "paused", "active"],
] as const) {
  Deno.test(`${acao}: GET vence estado local desatualizado na proposta e no resultado`, async () => {
    const estado = estadoInicial(local);
    const ml = clienteMlFalso(vivo);
    const p = await propor(estado, acao, { anuncio_id: ANUNCIO_ID }, ml.dependencias);
    assert(p.card);
    assertEquals(estado.anuncio.status, vivo);
    assertEquals(ml.chamadas.length, 0);
    const r = await confirmar(p.db, String(p.card.proposta_id), ml.dependencias);
    assertEquals(r.ok, true);
    assertEquals(estado.anuncio.status, "paused");
    assertEquals(estado.anuncio.paused_reason, "user_paused");
  });
}

Deno.test("revisão surgida depois do card é sincronizada e impede a mutação", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  ml.vivo.status = "under_review";
  const r = await confirmar(p.db, String(p.card.proposta_id), ml.dependencias);
  assertEquals(r.ok, false);
  assertEquals(ml.chamadas.length, 0);
  assertEquals(estado.anuncio.status, "under_review");
});

Deno.test("GET pós PUT em revisão mantém resultado incerto e status local fiel", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  const original = ml.dependencias.mlFetch;
  ml.dependencias.mlFetch = async (input, init) => {
    const res = await original(input, init);
    if (init?.method === "PUT") { ml.vivo.status = "under_review"; ml.vivo.sub_status = ["waiting_for_patch"]; }
    return res;
  };
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  const id = String(p.card.proposta_id);
  const r = await confirmar(p.db, id, ml.dependencias);
  assertEquals(r.ok, false);
  assertEquals(r.incerto, true);
  assertEquals(estado.anuncio.status, "under_review");
  assertEquals(estado.propostas.get(id)?.state, "uncertain");
  assertEquals(await confirmar(p.db, id, ml.dependencias), r);
  assertEquals(ml.chamadas.length, 1);
  console.log("Resposta honesta após PUT 200:", r.message);
});

Deno.test("anúncio de outro vendedor no GET não gera card nem mutação", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  ml.vivo.seller_id = 999;
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(p.saida.recusado, true);
  assertEquals(p.ctx.acoes.length, 0);
  assertEquals(ml.chamadas.length, 0);
});

Deno.test("estoque desconhecido não permite reativação", async () => {
  const estado = estadoInicial("paused");
  estado.produto.stock_quantity = null;
  const ml = clienteMlFalso("paused");
  const p = await propor(estado, "reativar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(p.saida.recusado, true);
  assertEquals(p.ctx.acoes.length, 0);
  assertEquals(ml.chamadas.length, 0);
});

Deno.test("GET pós PUT indisponível conserva resultado incerto e impede reenvio", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  const original = ml.dependencias.mlFetch;
  ml.dependencias.mlFetch = (input, init) => {
    if (!init?.method && ml.chamadas.length) return Promise.resolve(new Response("{}", { status: 503 }));
    return original(input, init);
  };
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  const id = String(p.card.proposta_id);
  const r = await confirmar(p.db, id, ml.dependencias);
  assertEquals(r.ok, false);
  assertEquals(r.incerto, true);
  assertEquals(estado.propostas.get(id)?.state, "uncertain");
  assertEquals(await confirmar(p.db, id, ml.dependencias), r);
  assertEquals(ml.chamadas.length, 1);
  assertEquals(estado.anuncio.status, "active", "não inventar estado quando GET falha");
});

Deno.test("preço vivo vence o local no antes do card", async () => {
  const estado = estadoInicial();
  estado.anuncio.price = 1;
  const ml = clienteMlFalso();
  const p = await propor(estado, "editar_anuncio", { anuncio_id: ANUNCIO_ID, preco: 89.9 }, ml.dependencias);
  assert(p.card);
  assertEquals(estado.anuncio.price, 79.9);
  const snapshot = estado.propostas.get(String(p.card.proposta_id))?.snapshot as Linha;
  assertEquals(snapshot.price, 79.9);
  assertEquals(ml.chamadas.length, 0);
});

Deno.test("preço alterado no ML depois do card exige revisão sem enviar mutação", async () => {
  const estado = estadoInicial();
  const ml = clienteMlFalso();
  const p = await propor(estado, "editar_anuncio", { anuncio_id: ANUNCIO_ID, preco: 89.9 }, ml.dependencias);
  assert(p.card);
  ml.vivo.price = 84.9;
  const r = await confirmar(p.db, String(p.card.proposta_id), ml.dependencias);
  assertEquals(r.ok, false);
  assertEquals(estado.anuncio.price, 84.9);
  assertEquals(ml.chamadas.length, 0);
});

const comJanela = async (itemId: string, executar: () => Promise<void>) => {
  const anterior = Deno.env.get("TILO_AGENTE");
  Deno.env.set("TILO_AGENTE", JSON.stringify({ email: "xavierluisfelipe12@gmail.com", user_id: DONO,
    ml_item_id: itemId, started_at: new Date(Date.now() - 1000).toISOString(),
    expires_at: new Date(Date.now() + 3_600_000).toISOString() }));
  try { await executar(); } finally {
    if (anterior === undefined) Deno.env.delete("TILO_AGENTE");
    else Deno.env.set("TILO_AGENTE", anterior);
  }
};

Deno.test("janela real bloqueia encerramento antes de card e confirmação direta", () => comJanela("MLB123", async () => {
  const estado = estadoInicial(), ml = clienteMlFalso();
  const p = await propor(estado, "encerrar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(p.ctx.acoes.length, 0);
  assertEquals(p.saida.recusado, true);
  const r = await executarAcaoConfirmada(p.db, DONO, "", "encerrar_anuncio", { anuncio_id: ANUNCIO_ID }, undefined, ml.dependencias);
  assertEquals(r.ok, false);
  assertEquals(ml.chamadas.length, 0);
  assertEquals(ml.leituras.length, 0);
}));

Deno.test("janela real bloqueia anúncio não escolhido antes de GET ou PUT", () => comJanela("MLB999", async () => {
  const estado = estadoInicial(), ml = clienteMlFalso();
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(p.ctx.acoes.length, 0);
  assertEquals(p.saida.recusado, true);
  const r = await executarAcaoConfirmada(p.db, DONO, "", "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, undefined, ml.dependencias);
  assertEquals(r.ok, false);
  assertEquals(ml.chamadas.length, 0);
  assertEquals(ml.leituras.length, 0);
}));

Deno.test("janela permite pausa mas reativação continua desligada", () => comJanela("MLB123", async () => {
  const estado = estadoInicial(), ml = clienteMlFalso();
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  assertEquals((await confirmar(p.db, String(p.card.proposta_id), ml.dependencias)).ok, true);
  assertEquals(ml.vivo.status, "paused");
  const r = await propor(estado, "reativar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(r.card, undefined);
  assertEquals(r.saida.recusado, true);
  assertEquals(ml.vivo.status, "paused");
  assertEquals(ml.chamadas.length, 1);
  assertEquals(ml.leituras.length, 3);
}));

Deno.test("janela vencida durante obtenção de token bloqueia PUT já proposto", () => comJanela("MLB123", async () => {
  const estado = estadoInicial(), ml = clienteMlFalso();
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  const original = ml.dependencias.getSellerAccessToken;
  let tokens = 0;
  ml.dependencias.getSellerAccessToken = async (...args) => {
    tokens++;
    if (tokens === 2) Deno.env.set("TILO_AGENTE", JSON.stringify({ email: "xavierluisfelipe12@gmail.com", user_id: DONO,
      ml_item_id: "MLB123", started_at: new Date(Date.now() - 7_201_000).toISOString(),
      expires_at: new Date(Date.now() - 1000).toISOString() }));
    return await original(...args);
  };
  assertEquals((await confirmar(p.db, String(p.card.proposta_id), ml.dependencias)).ok, false);
  assertEquals(ml.chamadas.length, 0);
  assertEquals(ml.vivo.status, "active");
}));

Deno.test("desligar flag durante token impede PUT de pausa já confirmada", async () => {
  const estado = estadoInicial(), ml = clienteMlFalso();
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  const original = ml.dependencias.getSellerAccessToken;
  let tokens = 0;
  ml.dependencias.getSellerAccessToken = async (...args) => {
    if (++tokens === 2) Deno.env.delete("TILO_AGENTE");
    return await original(...args);
  };
  try {
    assertEquals((await confirmar(p.db, String(p.card.proposta_id), ml.dependencias)).ok, false);
    assertEquals(ml.chamadas.length, 0);
    assertEquals(ml.vivo.status, "active");
  } finally { Deno.env.set("TILO_AGENTE", "1"); }
});

Deno.test("GET real após pausa: paused_by_seller confirma pausa e não permite reativação", async () => {
  const estado = estadoInicial();
  estado.anuncio.ml_item_id = "MLB5645053353";
  estado.anuncio.price = 96;
  const ml = clienteMlFalso();
  ml.vivo.id = "MLB5645053353";
  ml.vivo.seller_id = 2522145515;
  ml.vivo.price = 96;
  ml.dependencias.getSellerAccessToken = async () => ({ ok: true, accessToken: "credencial_falsa", mlUserId: 2522145515 });
  const original = ml.dependencias.mlFetch;
  ml.dependencias.mlFetch = async (input, init) => {
    const res = await original(input, init);
    if (init?.method === "PUT") ml.vivo.sub_status = ml.vivo.status === "paused" ? ["paused_by_seller"] : [];
    return res;
  };
  const p = await propor(estado, "pausar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assert(p.card);
  const id = String(p.card.proposta_id);
  const resultado = await confirmar(p.db, id, ml.dependencias);
  assertEquals(resultado.ok, true);
  assertEquals(resultado.incerto, undefined);
  assertEquals(estado.propostas.get(id)?.state, "completed");
  assertEquals(estado.anuncio.status, "paused");
  assertEquals(ml.vivo.sub_status, ["paused_by_seller"]);
  const r = await propor(estado, "reativar_anuncio", { anuncio_id: ANUNCIO_ID }, ml.dependencias);
  assertEquals(r.card, undefined);
  assertEquals(r.saida.recusado, true);
  assertEquals(estado.anuncio.status, "paused");
  assertEquals(ml.chamadas.length, 1);
  assertEquals(ml.leituras.length, 3);
});

Deno.test("ver_anuncio: GET real paused_by_seller não inventa revisão e vence o estado local", async () => {
  const estado = estadoInicial("under_review"), ml = clienteMlFalso("paused");
  ml.vivo.sub_status = ["paused_by_seller"];
  const ctx: ContextoDaFerramenta = { db: bancoFalso(estado), userId: DONO, authHeader: "",
    acoes: [], memoriaAtualizada: false, quotaRestante: null, dependencias: ml.dependencias };
  const r = await executarFerramenta("ver_anuncio", JSON.stringify({ anuncio_id: ANUNCIO_ID }), ctx, true) as Linha;
  assertEquals(r.estado_mercado_livre, { status: "paused", sub_status: ["paused_by_seller"], tags: null });
  assertEquals(r.pendencia_confirmada, null);
  assertEquals(estado.anuncio.status, "paused");
  assertEquals(ml.chamadas.length, 0);
});
