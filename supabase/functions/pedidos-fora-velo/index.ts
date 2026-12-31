// pedidos-fora-velo
// -----------------
// Limpeza das vendas que não são da Velo (31/12/2026). Só admin logado. Regras no banco (0132).
//
// Ações (POST { acao }):
//  • "simular": confere de novo as vendas guardadas e conta o que sairia. Não apaga nada.
//  • "apagar" { confirmo: true, incluir_reembolsadas?: true }: apaga em lotes até acabar o tempo;
//    devolve `faltam` para a tela chamar de novo.
//
// Fora da limpeza: compra na C7, reembolso da Velo, conversão enviada, pagamento de fornecedor e, sem
// marcar a opção, venda reembolsada ou em disputa no ML. Também fica de fora (e contada à parte) a
// venda com nome parecido com o de um produto da C7: melhor guardar a mais do que perder venda da Velo.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { pareceDaVelo, type Candidato, separarParecidas } from "../_shared/pedidosFora.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, "Content-Type": "application/json" } });
// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
type Supa = any;
const LOTE = 200;
const ORCAMENTO_MS = 90_000;

async function tudo<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, onde: string): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(`${onde}: ${error.message}`);
    out.push(...(data ?? []));
    if ((data ?? []).length < 1000) return out;
  }
}

async function candidatos(supa: Supa) {
  const { data, error } = await supa.rpc("pedidos_fora_lista");
  if (error) throw new Error(`pedidos_fora_lista: ${error.message}`);
  const linhas = (data ?? []) as Candidato[];
  const produtos = await tudo<{ title: string | null }>((a, b) => supa.from("catalog_products").select("id,title").eq("source", "c7drop").order("id").range(a, b), "catalog_products");
  return separarParecidas(linhas, pareceDaVelo(produtos.map((p) => p.title ?? "")));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const supa: Supa = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: quem } = token ? await supa.auth.getUser(token) : { data: null };
    if (!quem?.user?.id) return json({ error: "unauthorized" }, 401);
    const { data: isAdmin } = await supa.rpc("is_admin", { _user_id: quem.user.id });
    if (isAdmin !== true) return json({ error: "forbidden" }, 403);

    const body = await req.json().catch(() => ({})) as { acao?: string; confirmo?: boolean; incluir_reembolsadas?: boolean };
    if (body.acao === "simular") {
      // Marca antes: anúncio ligado à C7 depois volta a contar como da Velo.
      const m = await supa.rpc("marcar_vendas_da_velo");
      if (m.error) throw new Error(`marcar_vendas_da_velo: ${m.error.message}`);
      const s = await supa.rpc("pedidos_fora_simular");
      if (s.error) throw new Error(`pedidos_fora_simular: ${s.error.message}`);
      const c = await candidatos(supa);
      const conta = (f: (x: Candidato) => boolean) => c.apagaveis.filter(f).length;
      return json({
        ok: true,
        ...s.data,
        parecidas: c.parecidas.length,
        reembolso_ou_disputa: conta((x) => x.reembolso_ml),
        apagar_pedido: conta((x) => !x.reembolso_ml && !x.sem_dados_do_item),
        apagar_so_comprador: conta((x) => !x.reembolso_ml && x.sem_dados_do_item),
      });
    }

    if (body.acao === "apagar") {
      if (body.confirmo !== true) return json({ ok: false, erro: "confirme" }, 400);
      const comReembolso = body.incluir_reembolsadas === true;
      const inicio = Date.now();
      const fila = (await candidatos(supa)).apagaveis.filter((x) => comReembolso || !x.reembolso_ml);
      const total = { pedidos: 0, so_comprador: 0, avisos: 0, etiquetas: 0 };
      let feitos = 0;
      for (; feitos < fila.length && Date.now() - inicio < ORCAMENTO_MS; feitos += LOTE) {
        const lote = fila.slice(feitos, feitos + LOTE);
        const mls = lote.map((x) => x.ml_order_id).filter((x): x is string => !!x);
        // A etiqueta tem nome e endereço: sai do Storage antes, senão o arquivo ficaria órfão.
        const { data: etq, error: e1 } = await supa.from("dropship_orders").select("etiqueta_ml_path").in("ml_order_id", mls).not("etiqueta_ml_path", "is", null);
        if (e1) throw new Error(`dropship_orders: ${e1.message}`);
        const arquivos = ((etq ?? []) as Array<{ etiqueta_ml_path: string }>).map((x) => x.etiqueta_ml_path);
        if (arquivos.length > 0) {
          const { error: e2 } = await supa.storage.from("shipping-labels").remove(arquivos);
          if (e2) throw new Error(`shipping-labels: ${e2.message}`);
          total.etiquetas += arquivos.length;
        }
        const { data, error } = await supa.rpc("pedidos_fora_apagar", { p_ids: lote.map((x) => x.id), p_reembolsadas: comReembolso });
        if (error) throw new Error(`pedidos_fora_apagar: ${error.message}`);
        total.pedidos += Number(data?.pedidos ?? 0);
        total.so_comprador += Number(data?.so_comprador ?? 0);
        total.avisos += Number(data?.avisos ?? 0);
      }
      return json({ ok: true, ...total, faltam: Math.max(0, fila.length - feitos) });
    }
    return json({ error: "acao inválida" }, 400);
  } catch (e) {
    console.error("[pedidos-fora-velo]", (e as Error).message);
    return json({ ok: false, error: (e as Error).message }, 500);
  }
});
