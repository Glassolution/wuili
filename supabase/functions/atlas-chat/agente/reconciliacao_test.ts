import { assert, assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { confirmarProposta, type Proposta, type Resultado } from "./confirmacoes.ts";
import { conferirResultadoIncerto } from "./reconciliacao.ts";

type Linha = Proposta & { user_id: string; updated_at?: string };
const antiga = (): Linha => ({ id: "antiga", user_id: "dono", publication_id: "anuncio", action: "pausar_anuncio",
  params: {}, snapshot: { ml_item_id: "MLB5645053353" }, state: "uncertain", expires_at: "2026-01-01T00:00:00Z",
  result: { ok: false, incerto: true, message: "Resultado não confirmado" } });
const nova = (): Linha => ({ ...antiga(), id: "nova", action: "reativar_anuncio", state: "pending",
  expires_at: new Date(Date.now() + 900000).toISOString(), result: null });

/** Model the real executing-only unique index, owner filters and CAS, including competing claims. */
function cenario(status = "paused") {
  const linhas: Linha[] = [antiga(), nova()];
  const anuncio = { id: "anuncio", user_id: "dono", ml_item_id: "MLB5645053353", status: "active", price: 96,
    title: "Fone", permalink: null, paused_reason: null };
  let gets = 0, puts = 0, falharGet = false, falharClaim = false;
  const vivo = { id: "MLB5645053353", seller_id: 2522145515, status, sub_status: status === "paused" ? ["paused_by_seller"] : [], tags: ["cart_eligible"], price: 96 };
  const db = { from(table: string) {
    const filtros: Array<[string, unknown, string]> = [];
    let update: Record<string, unknown> | null = null;
    const run = (single = false) => {
      const rows: Record<string, unknown>[] = table === "user_publications" ? [anuncio] : linhas;
      const encontrados = rows.filter(r => filtros.every(([k, v, op]) => op === "gt" ? String(r[k]) > String(v) : r[k] === v));
      if (update?.state === "executing" && (falharClaim || linhas.some(r => r.state === "executing" && r.publication_id === encontrados[0]?.publication_id))) {
        return { data: null, error: { code: falharClaim ? "XX000" : "23505" } };
      }
      if (update) encontrados.forEach(r => Object.assign(r, update));
      return { data: single ? encontrados[0] ? { ...encontrados[0] } : null : encontrados.map(r => ({ ...r })), error: null };
    };
    const q = { select: (_?: string) => q,
      eq: (k: string, v: unknown) => (filtros.push([k, v, "eq"]), q),
      gt: (k: string, v: unknown) => (filtros.push([k, v, "gt"]), q),
      update: (v: Record<string, unknown>) => (update = v, q),
      maybeSingle: () => Promise.resolve(run(true)),
      then: (ok: (v: unknown) => unknown) => Promise.resolve(run()).then(ok) };
    return q;
  } };
  const deps = {
    getSellerAccessToken: async () => ({ ok: true as const, accessToken: "falso", mlUserId: 2522145515 }),
    mlFetch: async () => { gets++; return new Response(JSON.stringify(vivo), { status: falharGet ? 503 : 200 }); },
  };
  const conferir = (p: Proposta) => conferirResultadoIncerto(db, "dono", p, deps);
  const executar = async (): Promise<Resultado> => { puts++; return { ok: true, message: "Nova ação confirmada" }; };
  return { db, linhas, vivo, anuncio, conferir, executar, gets: () => gets, puts: () => puts,
    falharGet: () => { falharGet = true; }, falharClaim: () => { falharClaim = true; } };
}

Deno.test("incerto antigo com GET paused_by_seller conclui, libera nova tentativa e nunca repete a pausa", async () => {
  const c = cenario();
  const resultado = await confirmarProposta(c.db, "dono", "nova", c.executar, c.conferir);
  assertEquals(resultado.ok, true);
  assertEquals(c.linhas[0].state, "completed");
  assertEquals(c.linhas[0].result?.reconciliacao?.resultado_anterior, { ok: false, incerto: true, message: "Resultado não confirmado" });
  assertEquals(c.anuncio.status, "paused");
  assertEquals(c.gets(), 1);
  assertEquals(c.puts(), 1, "só a NOVA ação explicitamente confirmada executa");
  await confirmarProposta(c.db, "dono", "nova", c.executar, c.conferir);
  assertEquals(c.puts(), 1);
});
Deno.test("clicar no incerto antigo só reconcilia via GET, nunca chama execução", async () => {
  const c = cenario();
  assertEquals((await confirmarProposta(c.db, "dono", "antiga", c.executar, c.conferir)).ok, true);
  assertEquals(c.linhas[0].state, "completed");
  assertEquals(c.puts(), 0);
});
Deno.test("GET sem alvo não inventa sucesso nem repete o incerto; nova proposta não tem trava eterna", async () => {
  const c = cenario("active");
  const antigo = await confirmarProposta(c.db, "dono", "antiga", c.executar, c.conferir);
  assertEquals(antigo.incerto, true);
  assertEquals(c.puts(), 0);
  assertEquals(c.linhas[0].state, "uncertain");
  assertEquals((await confirmarProposta(c.db, "dono", "nova", c.executar, c.conferir)).ok, true);
  assertEquals(c.linhas[0].state, "uncertain");
  assertEquals(c.puts(), 1);
});
Deno.test("falha de GET impede nova alteração sem dizer que há execução rodando", async () => {
  const c = cenario(); c.falharGet();
  const r = await confirmarProposta(c.db, "dono", "nova", c.executar, c.conferir);
  assertEquals(r.ok, false);
  assertEquals(c.puts(), 0);
  assert(!r.message.includes("executada"));
});
Deno.test("índice bloqueia somente executing verdadeiro e não executa segundo comando", async () => {
  const c = cenario(); c.linhas[0].state = "executing";
  const r = await confirmarProposta(c.db, "dono", "nova", c.executar, c.conferir);
  assertEquals(r.ok, false);
  assert(r.message.includes("está sendo executada"));
  assertEquals(c.puts(), 0);
});
Deno.test("falha de reserva sem executing não afirma confirmação em andamento", async () => {
  const c = cenario(); c.linhas[0].state = "completed"; c.falharClaim();
  const r = await confirmarProposta(c.db, "dono", "nova", c.executar, c.conferir);
  assertEquals(r.ok, false);
  assert(!/andamento|está sendo executada/.test(r.message));
  assertEquals(c.puts(), 0);
});
Deno.test("duas confirmações simultâneas fazem apenas uma execução", async () => {
  const c = cenario(); c.linhas[0].state = "completed";
  let liberar: (() => void) | undefined;
  const espera = new Promise<void>(resolve => { liberar = resolve; });
  let n = 0;
  const executar = async () => { n++; await espera; return { ok: true, message: "ok" }; };
  const primeira = confirmarProposta(c.db, "dono", "nova", executar, c.conferir);
  for (let i = 0; i < 10 && n === 0; i++) await Promise.resolve();
  const segunda = await confirmarProposta(c.db, "dono", "nova", executar, c.conferir);
  assertEquals(segunda.ok, false);
  liberar?.(); await primeira;
  assertEquals(n, 1);
});
Deno.test("outra conta não reconcilia nem executa o resultado antigo", async () => {
  const c = cenario();
  assertEquals((await confirmarProposta(c.db, "outro", "antiga", c.executar, c.conferir)).ok, false);
  assertEquals(c.gets(), 0); assertEquals(c.puts(), 0);
});