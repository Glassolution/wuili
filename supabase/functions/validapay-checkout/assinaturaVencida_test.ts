// Exercita as funções reais (validapay-checkout e validapay-webhook) com o banco e a
// ValidaPay simulados em fetch. Nenhuma chamada sai da máquina; nada é cobrado.
// Rodar: deno test -A supabase/functions/validapay-checkout/assinaturaVencida_test.ts
import { assertEquals, assertNotEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { subscriptionHasAccess } from "../_shared/subscriptionAccessPolicy.ts";

const BANCO = "http://banco.teste";
for (const [nome, valor] of Object.entries({
  SUPABASE_URL: BANCO, SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service",
  VALIDAPAY_CLIENT_ID: "teste", VALIDAPAY_CLIENT_SECRET: "teste", VALIDAPAY_ENV: "sandbox",
  VALIDAPAY_WEBHOOK_TOKEN: "token-de-teste",
  VALIDAPAY_PRICE_BASE: "price_base", VALIDAPAY_PRICE_PRO: "price_pro", VALIDAPAY_PRICE_BUSINESS: "price_business",
})) Deno.env.set(nome, valor);

type Handler = (req: Request) => Response | Promise<Response>;
async function carregar(arquivo: string): Promise<Handler> {
  const original = Deno.serve;
  let handler: Handler | undefined;
  Object.defineProperty(Deno, "serve", { configurable: true, writable: true, value: (h: Handler) => { handler = h; } });
  try { await import(arquivo); } finally {
    Object.defineProperty(Deno, "serve", { configurable: true, writable: true, value: original });
  }
  return handler!;
}
const { MONTHLY_PRICE_ENV } = await import("../_shared/planPriceConfig.ts");
for (const [plano, env] of Object.entries(MONTHLY_PRICE_ENV)) Deno.env.set(env, `price_${plano}`);
const checkout = await carregar("./index.ts");
const webhook = await carregar("../validapay-webhook/index.ts");

const DIA = 86_400_000;
const UID = "00000000-0000-4000-8000-000000000001";
const EMAIL = "pessoa_teste@exemplo.com";
const dias = (n: number) => new Date(Date.now() + n * DIA).toISOString();

// deno-lint-ignore no-explicit-any -- linhas livres do banco simulado.
type Linha = Record<string, any>;
type Contrato = Linha & { depoisDoDelete?: string; erroNoDelete?: { status: number; code: string } };
type Mundo = {
  tabelas: Record<string, Linha[]>;
  contratos: Record<string, Contrato | number | "demora">;
  chamadas: string[];
  aoCancelar?: (m: Mundo) => void;
  bancoFora?: string;
};
let mundo: Mundo;

const assinatura = (id: string, venceuHa: number, extra: Linha = {}): Linha => ({
  id, user_id: UID, plan: "base", status: "active", provider: "validapay", purchase_kind: "recurring",
  payment_method: "pix", amount: 39.9, validapay_subscription_id: `sub_${id}`, validapay_charge_id: null,
  current_period_start: dias(-venceuHa - 30), current_period_end: dias(-venceuHa), created_at: dias(-venceuHa - 30),
  cancel_at_period_end: false, cancelled_at: null, ...extra,
});
const contrato = (paymentType: string, status: string, extra: Linha = {}): Contrato => ({
  paymentType, status, cancellation: { immediate: true, effectiveAt: null }, billingCycles: [], ...extra,
});
const aviso = (extra: Linha = {}): Linha => ({
  id: crypto.randomUUID(), event: "subscription.renewed", status: "PAID", charge_id: "cha_perdida",
  subscription_id: null, amount: 39.9, processed: false, created_at: dias(-1), payload: {}, ...extra,
});
function montar(assinaturas: Linha[], contratos: Mundo["contratos"] = {}, extra: Partial<Mundo> = {}): Mundo {
  mundo = {
    contratos, chamadas: [], ...extra,
    tabelas: {
      subscriptions: assinaturas, profiles: [{ user_id: UID, plano: "gratis" }], payment_incidents: [],
      validapay_webhook_events: [], plan_upgrade_requests: [], refund_requests: [], ...extra.tabelas,
    },
  };
  return mundo;
}

// ------------------------------------------------------ Banco simulado (PostgREST)
const campo = (l: Linha, caminho: string) =>
  caminho.split(/->>?/).reduce<unknown>((v, k) => (v as Linha | null | undefined)?.[k], l);
function passa(l: Linha, coluna: string, regra: string): boolean {
  const v = campo(l, coluna);
  const negado = regra.startsWith("not.");
  const [, op, alvo] = (negado ? regra.slice(4) : regra).match(/^(\w+)\.([\s\S]*)$/)!;
  const lista = () => alvo.replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, ""));
  const data = (x: unknown) => Date.parse(String(x));
  const ok = op === "eq" ? v != null && String(v) === alvo
    : op === "neq" ? String(v) !== alvo
    : op === "in" ? lista().includes(String(v))
    : op === "is" ? v == null
    : op === "gt" ? data(v) > data(alvo)
    : op === "gte" ? data(v) >= data(alvo)
    : op === "lt" ? data(v) < data(alvo)
    : op === "lte" ? data(v) <= data(alvo)
    : op === "ilike" ? v != null && String(v).toLowerCase() === alvo.replace(/\\(.)/g, "$1").toLowerCase()
    : (() => { throw new Error(`operador não simulado: ${op}`); })();
  return negado ? !ok : ok;
}
const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

function banco(url: URL, req: Request, texto: string): Response {
  if (url.pathname === "/auth/v1/user") return resposta({ id: UID, email: EMAIL, aud: "authenticated" });
  const tabela = url.pathname.replace("/rest/v1/", "");
  if (tabela.startsWith("rpc/")) return resposta(null);
  if (mundo.bancoFora === tabela) return resposta({ message: "fora do ar" }, 500);
  const linhas = (mundo.tabelas[tabela] ??= []);
  const objeto = req.headers.get("accept")?.includes("pgrst.object");
  const devolver = (r: Linha[]) => objeto ? (r.length === 1 ? resposta(r[0]) : resposta({ code: "PGRST116", message: "0 linhas", details: "0 rows" }, 406)) : resposta(r);
  if (req.method === "POST") {
    const novas = [JSON.parse(texto)].flat().map((l: Linha) => ({ id: crypto.randomUUID(), created_at: new Date().toISOString(), ...l }));
    linhas.push(...novas);
    return devolver(novas);
  }
  const fora = ["select", "order", "limit", "offset", "columns", "on_conflict"];
  let achadas = linhas.filter((l) => [...url.searchParams].every(([k, v]) => fora.includes(k) || passa(l, k, v)));
  if (req.method === "PATCH") for (const l of achadas) Object.assign(l, JSON.parse(texto));
  const ordem = url.searchParams.get("order")?.split(".");
  if (ordem) achadas = [...achadas].sort((a, b) => String(a[ordem[0]]).localeCompare(String(b[ordem[0]])) * (ordem[1] === "desc" ? -1 : 1));
  return devolver(achadas.slice(0, Number(url.searchParams.get("limit") ?? 1000)));
}

// -------------------------------------------------------------- ValidaPay simulada
function validapay(url: URL, req: Request): Response | Promise<Response> {
  if (url.pathname === "/auth/token") return resposta({ access_token: "t", expires_in: 3600 });
  mundo.chamadas.push(`${req.method} ${url.pathname}`);
  if (url.pathname.startsWith("/v1/checkout")) return resposta({ id: "cs_nova", url: "https://pagar.teste/cs_nova", sessionId: "cs_nova" });
  const id = url.pathname.split("/").pop()!;
  const c = mundo.contratos[id];
  if (c === undefined) return resposta({ error: { code: "NOT_FOUND" } }, 404);
  if (c === "demora") return new Promise((_, r) => req.signal.addEventListener("abort", () => r(new Error("abortado"))));
  if (typeof c === "number") return resposta({ error: { code: "ERRO" } }, c);
  if (req.method === "GET") return resposta(c);
  mundo.aoCancelar?.(mundo);
  if (c.depoisDoDelete) Object.assign(c, { status: c.depoisDoDelete });
  if (c.erroNoDelete) return resposta({ error: { code: c.erroNoDelete.code } }, c.erroNoDelete.status);
  return resposta({ success: true, status: c.status, immediate: Boolean(c.depoisDoDelete), cancelAtPeriodEnd: !c.depoisDoDelete });
}

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const jwt = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: UID, email: EMAIL, exp: Math.floor(Date.now() / 1000) + 3600 })}.${b64("x")}`;

globalThis.fetch = async (entrada: string | URL | Request, init?: RequestInit) => {
  const req = new Request(entrada, init);
  const url = new URL(req.url);
  if (url.origin === BANCO) return banco(url, req, await req.text());
  if (url.hostname.endsWith("validapay.com.br")) return await validapay(url, req);
  throw new Error(`rede externa bloqueada no teste: ${url.origin}`);
};

async function pagar(plan = "base", cycle = "monthly") {
  const r = await checkout(new Request("http://local/validapay-checkout", {
    method: "POST", headers: { Authorization: `Bearer ${jwt}`, "Content-Type": "application/json" },
    body: JSON.stringify({ plan, cycle }),
  }));
  const corpo = await r.json();
  const cancelou = mundo.chamadas.some((c) => c.startsWith("DELETE"));
  const sessoes = mundo.chamadas.filter((c) => c.startsWith("POST /v1/checkout")).length;
  const pendentes = mundo.tabelas.subscriptions.filter((s) => s.status === "pending");
  return { status: r.status, corpo, cancelou, sessoes, pendentes };
}
type Resultado = Awaited<ReturnType<typeof pagar>>;
function liberou(r: Resultado, plano = "base") {
  assertEquals([r.status, r.corpo.url, r.sessoes, r.pendentes.length], [200, "https://pagar.teste/cs_nova", 1, 1], JSON.stringify(r.corpo));
  assertEquals(r.pendentes[0].plan, plano);
}
function bloqueou(r: Resultado, status: number, trecho: string) {
  assertEquals([r.status, r.sessoes, r.pendentes.length], [status, 0, 0], JSON.stringify(r.corpo));
  assertStringIncludes(r.corpo.error, trecho);
}
const CARTAO = "A renovação no seu cartão ainda está em aberto.";
const CONFERENCIA = "Encontramos um pagamento seu em conferência. Não pague de novo: fale com o suporte.";
const NAO_CONFIRMADA = "Não conseguimos confirmar sua assinatura anterior. Fale com o suporte.";
const INDISPONIVEL = "Não conseguimos conferir sua assinatura agora. Tente de novo em alguns minutos.";

const teste = (nome: string, fn: () => Promise<void>) =>
  Deno.test({ name: nome, fn, sanitizeOps: false, sanitizeResources: false });

// ---------------------------------------------------------------- Plano válido
teste("plano válido continua bloqueado, com a mensagem de hoje", async () => {
  montar([assinatura("a", -10)]);
  const r = await pagar();
  bloqueou(r, 409, "Sua assinatura deste plano já está ativa.");
  assertEquals([r.corpo.alreadyActive, mundo.chamadas.length, mundo.tabelas.profiles[0].plano], [true, 0, "base"]);
});
teste("vitalício continua bloqueado, mesmo sem data de fim", async () => {
  montar([assinatura("a", 90, { purchase_kind: "lifetime", plan: "pro", current_period_end: null, validapay_subscription_id: null })]);
  bloqueou(await pagar("pro"), 409, "Sua assinatura deste plano já está ativa.");
  bloqueou(await pagar("base"), 409, "Você já está em um plano superior.");
});
teste("provedor antigo com data vencida continua como hoje: bloqueado", async () => {
  montar([assinatura("a", 90, { provider: "mercadopago", validapay_subscription_id: null })]);
  bloqueou(await pagar(), 409, "Sua assinatura deste plano já está ativa.");
});
teste("uma válida e outra vencida: vale a válida, sem tocar na vencida", async () => {
  montar([assinatura("valida", -10), assinatura("velha", 20, { plan: "pro" })], { sub_velha: contrato("PIX", "DEFAULT", { depoisDoDelete: "CANCELED" }) });
  const r = await pagar();
  bloqueou(r, 409, "Sua assinatura deste plano já está ativa.");
  assertEquals([r.corpo.plan, r.cancelou, mundo.tabelas.profiles[0].plano], ["base", false, "base"]);
});

// ------------------------------------------------------------------ Pix vencido
teste("Pix vencido há 1 dia: libera, não cancela e mantém o acesso", async () => {
  const velha = assinatura("a", 1);
  const original = structuredClone(velha);
  montar([velha], { sub_a: contrato("PIX", "ACTIVE") });
  const r = await pagar();
  liberou(r);
  assertEquals([r.cancelou, velha, subscriptionHasAccess(velha)], [false, original, true]);
});
teste("Pix vencido há 5 dias com contrato aberto: cancela, confirma e libera", async () => {
  const velha = assinatura("a", 5);
  const original = structuredClone(velha);
  montar([velha], { sub_a: contrato("PIX", "DEFAULT", { depoisDoDelete: "CANCELED" }) });
  const r = await pagar();
  liberou(r);
  assertEquals(mundo.chamadas, ["GET /v1/subscriptions/sub_a", "DELETE /v1/subscriptions/sub_a", "GET /v1/subscriptions/sub_a", mundo.chamadas[3]]);
  assertEquals(velha, original, "o checkout não altera a assinatura vencida");
  assertNotEquals(r.pendentes[0].id, velha.id);
});
teste("Pix vencido libera também em plano superior", async () => {
  montar([assinatura("a", 5)], { sub_a: contrato("pix", "default", { depoisDoDelete: "CANCELED" }) });
  liberou(await pagar("pro"), "pro");
});
for (const status of ["EXPIRED", "CANCELED", "CANCELLED"]) {
  teste(`Pix vencido há 5 dias com contrato ${status}: libera sem cancelar`, async () => {
    montar([assinatura("a", 5)], { sub_a: contrato("PIX", status) });
    const r = await pagar();
    liberou(r);
    assertEquals(r.cancelou, false);
  });
}
teste("cancelamento apenas agendado depois do pedido: não libera", async () => {
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "ACTIVE", { cancelAtPeriodEnd: true }) });
  const r = await pagar();
  bloqueou(r, 503, INDISPONIVEL);
  assertEquals(r.cancelou, true);
});
teste("ValidaPay avisa que o cancelamento seria agendado: não cancela nem libera", async () => {
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "ACTIVE", { cancellation: { immediate: false }, depoisDoDelete: "CANCELED" }) });
  const r = await pagar();
  bloqueou(r, 503, INDISPONIVEL);
  assertEquals(r.cancelou, false);
});
teste("já cancelada na ValidaPay: consulta de novo e libera só com CANCELED", async () => {
  const erroNoDelete = { status: 400, code: "SUBSCRIPTION_ALREADY_CANCELED" };
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "ACTIVE", { erroNoDelete, depoisDoDelete: "CANCELED" }) });
  liberou(await pagar());
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "ACTIVE", { erroNoDelete }) });
  bloqueou(await pagar(), 503, INDISPONIVEL);
});
teste("cancelamento falhou: 503, sem pagamento novo e sem fila de cancelamento", async () => {
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "DEFAULT", { erroNoDelete: { status: 500, code: "ERRO" } }) });
  bloqueou(await pagar(), 503, INDISPONIVEL);
  assertEquals(mundo.tabelas.provider_cancellation_requests, undefined);
});

// ----------------------------------------------------------------------- Cartão
teste("cartão vencido com contrato aberto bloqueia, inclusive em plano superior, e não cancela", async () => {
  for (const plano of ["base", "pro"]) for (const ha of [1, 5]) {
    // payment_method "pix" na Velo de propósito: quem vale é o contrato.
    montar([assinatura("a", ha)], { sub_a: contrato("CREDIT_CARD", "DEFAULT", { depoisDoDelete: "CANCELED" }) });
    const r = await pagar(plano);
    bloqueou(r, 409, CARTAO);
    assertEquals(r.cancelou, false);
  }
});
teste("cartão com contrato encerrado libera", async () => {
  montar([assinatura("a", 5)], { sub_a: contrato("CREDIT_CARD", "EXPIRED") });
  liberou(await pagar());
});
teste("duas vencidas, Pix e cartão aberto: bloqueia e não cancela o Pix", async () => {
  montar([assinatura("pix", 5), assinatura("cartao", 8)], {
    sub_pix: contrato("PIX", "DEFAULT", { depoisDoDelete: "CANCELED" }), sub_cartao: contrato("CREDIT_CARD", "ACTIVE"),
  });
  const r = await pagar();
  bloqueou(r, 409, CARTAO);
  assertEquals(r.cancelou, false);
});

// ------------------------------------------------------ Pagamento não registrado
teste("pagamento não registrado bloqueia, não cancela e registra um só incidente", async () => {
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "DEFAULT", { depoisDoDelete: "CANCELED" }) },
    { tabelas: { validapay_webhook_events: [aviso({ subscription_id: "sub_a" })] } });
  const r = await pagar();
  bloqueou(r, 409, CONFERENCIA);
  bloqueou(await pagar(), 409, CONFERENCIA);
  const incidentes = mundo.tabelas.payment_incidents;
  assertEquals([r.cancelou, incidentes.length, incidentes[0].charge_id, incidentes[0].amount], [false, 1, "cha_perdida", 39.9]);
});
teste("pagamento que só aparece no contrato da ValidaPay também bloqueia", async () => {
  const pago = { cycle: { status: "PAID", chargeId: "cha_2", amount: 39.9 }, charge: { paidAt: dias(-2), amount: 39.9 } };
  montar([assinatura("a", 5)], { sub_a: contrato("PIX", "ACTIVE", { billingCycles: [pago] }) });
  bloqueou(await pagar(), 409, CONFERENCIA);
});
teste("pagamento que abriu o período, diferença de upgrade e cobrança devolvida não bloqueiam", async () => {
  montar([assinatura("a", 5, { validapay_charge_id: "cha_1" })], {
    sub_a: contrato("PIX", "EXPIRED", { billingCycles: [{ cycle: { status: "PAID", chargeId: "cha_1" }, charge: { paidAt: dias(-35) } }] }),
  }, { tabelas: {
    plan_upgrade_requests: [{ id: "u", user_id: UID, subscription_id: "x", state: "completed", charge_id: "cha_upgrade" }],
    validapay_webhook_events: [
      aviso({ subscription_id: "sub_a", charge_id: "cha_1", created_at: dias(-35) }),
      aviso({ subscription_id: "sub_a", charge_id: "cha_upgrade" }),
      aviso({ subscription_id: "sub_a", charge_id: "cha_devolvida" }),
      aviso({ event: "refund.confirmed", status: "refund.confirmed", charge_id: "cha_devolvida" }),
    ],
  } });
  liberou(await pagar());
});
teste("pagamento antigo confirmado durante o processo: não libera", async () => {
  const contratos = () => ({ sub_a: contrato("PIX", "DEFAULT", { depoisDoDelete: "CANCELED" }) });
  // O aviso chegou, mas a assinatura ainda não foi atualizada.
  montar([assinatura("a", 5)], contratos(), { aoCancelar: (m) => m.tabelas.validapay_webhook_events.push(aviso({ subscription_id: "sub_a", created_at: dias(0) })) });
  bloqueou(await pagar(), 409, CONFERENCIA);
  // O aviso já renovou a assinatura antiga.
  montar([assinatura("a", 5)], contratos(), { aoCancelar: (m) => Object.assign(m.tabelas.subscriptions[0], { current_period_start: dias(0), current_period_end: dias(30) }) });
  const r = await pagar();
  bloqueou(r, 409, "Encontramos um pagamento seu já confirmado.");
  assertEquals([r.corpo.alreadyActive, r.corpo.plan], [true, "base"]);
  // Só a própria ValidaPay mostra o pagamento.
  const c = contratos();
  montar([assinatura("a", 5)], c, { aoCancelar: () => c.sub_a.billingCycles.push({ cycle: { status: "PAID", chargeId: "cha_9" }, charge: { paidAt: dias(0) } }) });
  bloqueou(await pagar(), 409, CONFERENCIA);
});

// --------------------------------------------------------- Sem número de contrato
teste("sem contrato e vencida há 40 dias libera; vencida há 10 dias não libera", async () => {
  for (const referencia of [null, "cs_antiga"]) {
    montar([assinatura("a", 40, { validapay_subscription_id: referencia })]);
    liberou(await pagar());
    montar([assinatura("a", 10, { validapay_subscription_id: referencia })]);
    bloqueou(await pagar(), 409, NAO_CONFIRMADA);
  }
});
teste("sem contrato, vencida há 40 dias e com pagamento depois do vencimento: não libera", async () => {
  for (const payload of [{ metadata: { user_id: UID } }, { email: EMAIL.toUpperCase() }, { customer: { email: EMAIL } }, { metadata: { velo_purchase_id: "a" } }]) {
    montar([assinatura("a", 40, { validapay_subscription_id: null })], {}, { tabelas: { validapay_webhook_events: [aviso({ payload })] } });
    bloqueou(await pagar(), 409, CONFERENCIA);
  }
});
teste("pagamento já registrado em outra compra da pessoa não trava a assinatura antiga", async () => {
  const outra = assinatura("outra", -1, { status: "refunded", current_period_start: dias(-10), created_at: dias(-10) });
  montar([assinatura("a", 60, { validapay_subscription_id: null }), outra], {}, {
    tabelas: { validapay_webhook_events: [aviso({ subscription_id: "sub_outra", created_at: dias(-10), payload: { metadata: { user_id: UID } } })] },
  });
  liberou(await pagar());
});

// ------------------------------------------------------------ Dúvidas e falhas
teste("contrato não encontrado, meio desconhecido, status desconhecido ou data vazia: não confirma", async () => {
  const casos: [Linha, Mundo["contratos"]][] = [
    [assinatura("a", 5), {}],
    [assinatura("a", 5), { sub_a: contrato("BOLETO", "ACTIVE") }],
    [assinatura("a", 5), { sub_a: contrato("PIX_AUTOMATICO", "ACTIVE") }],
    [assinatura("a", 5), { sub_a: contrato("PIX", "COMPLETED") }],
    [assinatura("a", 5, { current_period_end: null }), { sub_a: contrato("PIX", "EXPIRED") }],
  ];
  for (const [linha, contratos] of casos) {
    montar([linha], contratos);
    const r = await pagar();
    bloqueou(r, 409, NAO_CONFIRMADA);
    assertEquals(r.cancelou, false);
  }
});
teste("ValidaPay fora do ar ou lenta bloqueia com 503", async () => {
  for (const falha of [500, 503, 429, "demora"] as const) {
    montar([assinatura("a", 1)], { sub_a: falha });
    bloqueou(await pagar(), 503, INDISPONIVEL);
  }
});
teste("falha ao ler os avisos de pagamento bloqueia com 503", async () => {
  montar([assinatura("a", 1)], { sub_a: contrato("PIX", "ACTIVE") }, { bancoFora: "validapay_webhook_events" });
  bloqueou(await pagar(), 503, INDISPONIVEL);
});
teste("quem nunca teve plano continua comprando normalmente", async () => {
  montar([]);
  liberou(await pagar());
});

// --------------------------------------------- Aviso de cancelamento do contrato antigo
teste("aviso de cancelamento do contrato antigo nunca altera a assinatura nova", async () => {
  const avisos: Linha[] = [
    { subscriptionId: "sub_velha", metadata: { velo_purchase_id: "velha", user_id: UID } },
    { subscriptionId: "sub_velha", metadata: { user_id: UID } },
    // Contrato que a Velo não conhece: o webhook cai na assinatura mais recente, a nova.
    { subscriptionId: "sub_desconhecido", metadata: { user_id: UID } },
  ];
  for (const estado of ["pending", "active"]) for (const [i, dados] of avisos.entries()) {
    const nova = assinatura("nova", -30, {
      status: estado, created_at: dias(0), validapay_subscription_id: estado === "pending" ? "cs_nova" : "sub_nova",
      ...(estado === "pending" ? { current_period_start: null, current_period_end: null } : { current_period_start: dias(0) }),
    });
    const original = structuredClone(nova);
    const velha = assinatura("velha", 5);
    montar([velha, nova], { sub_velha: contrato("PIX", "CANCELED"), sub_desconhecido: contrato("PIX", "CANCELED"), sub_nova: contrato("PIX", "ACTIVE") });
    await webhook(new Request("http://local/validapay-webhook?token=token-de-teste", {
      method: "POST", body: JSON.stringify({ event: "subscription.canceled", status: "CANCELED", ...dados }),
    }));
    assertEquals(nova, original, `aviso ${i}, nova ${estado}`);
    assertEquals(velha.status, i < 2 ? "cancelled" : "active");
    if (i < 2) assertEquals(mundo.tabelas.profiles[0].plano, estado === "active" ? "base" : "gratis");
  }
});
