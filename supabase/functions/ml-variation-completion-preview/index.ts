// Prévia administrativa e SOMENTE LEITURA para completar opções de anúncios.
// Não renova tokens, não grava no banco e nunca chama POST/PUT/DELETE no ML.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { listarOpcoesDaFornecedora } from "../_shared/supplierOptions.ts";
import {
  buildVariationCompletionPreview,
  type ExistingVariation,
} from "../_shared/variationCompletionPreview.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PUBLICATIONS = 10;

type PublicationRow = {
  id: string;
  user_id: string;
  ml_item_id: string | null;
  title: string | null;
  price: number | null;
  cost_price: number | null;
  catalog_product_id: string | null;
  status: string | null;
};

type IntegrationRow = {
  access_token: string | null;
  expires_at: string | null;
  refresh_failed_at: string | null;
};

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return json({ error: "Não autorizado." }, 401);

  const url = Deno.env.get("SUPABASE_URL")!;
  const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: claims, error: claimsError } = await userClient.auth.getClaims(authHeader.slice(7));
  const callerId = claims?.claims?.sub;
  if (claimsError || !callerId) return json({ error: "Não autorizado." }, 401);

  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: role } = await admin
    .from("user_roles")
    .select("role")
    .eq("user_id", callerId)
    .eq("role", "admin")
    .maybeSingle();
  if (!role) return json({ error: "Acesso exclusivo de administrador." }, 403);

  const body = asRecord(await req.json().catch(() => ({})));
  if (body.apply === true) {
    return json({ error: "Esta função é somente leitura e não aceita apply.", code: "READ_ONLY" }, 400);
  }
  const rawIds = body.publication_ids;
  if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > MAX_PUBLICATIONS) {
    return json({ error: "Informe de 1 a 10 publication_ids." }, 400);
  }
  const publicationIds = [...new Set(rawIds.map(String))];
  if (publicationIds.length !== rawIds.length || publicationIds.some((id) => !UUID.test(id))) {
    return json({ error: "publication_ids contém UUID inválido ou repetido." }, 400);
  }

  const { data: publications, error: publicationsError } = await admin
    .from("user_publications")
    .select("id,user_id,ml_item_id,title,price,cost_price,catalog_product_id,status")
    .in("id", publicationIds);
  if (publicationsError) return json({ error: publicationsError.message }, 500);

  const byId = new Map((publications ?? []).map((row) => [row.id, row as PublicationRow]));
  const categoryCache = new Map<string, Array<Record<string, unknown>>>();
  const report: Array<Record<string, unknown>> = [];

  for (const publicationId of publicationIds) {
    const publication = byId.get(publicationId);
    if (!publication) {
      report.push({ publication_id: publicationId, status: "publicacao_nao_encontrada" });
      continue;
    }
    const entry: Record<string, unknown> = {
      publication_id: publication.id,
      ml_item_id: publication.ml_item_id,
      title: publication.title,
    };
    if (!publication.ml_item_id || !publication.catalog_product_id) {
      report.push({ ...entry, status: "dados_incompletos" });
      continue;
    }

    const { data: integration } = await admin
      .from("user_integrations")
      .select("access_token,expires_at,refresh_failed_at")
      .eq("user_id", publication.user_id)
      .eq("platform", "mercadolivre")
      .maybeSingle() as { data: IntegrationRow | null };
    const validToken = integration?.access_token && integration.expires_at &&
      new Date(integration.expires_at).getTime() > Date.now() + 60_000 && !integration.refresh_failed_at;
    if (!validToken) {
      report.push({ ...entry, status: "token_indisponivel_sem_renovacao_automatica" });
      continue;
    }

    const { data: catalog, error: catalogError } = await admin
      .from("catalog_products")
      .select("external_id,variants,cost_price,source,stock_quantity")
      .eq("external_id", publication.catalog_product_id)
      .maybeSingle();
    if (catalogError || !catalog) {
      report.push({ ...entry, status: "produto_catalogo_nao_encontrado" });
      continue;
    }
    if (catalog.source !== "c7drop") {
      report.push({ ...entry, status: "fornecedor_fora_do_escopo", source: catalog.source });
      continue;
    }

    try {
      const itemResponse = await fetch(`https://api.mercadolibre.com/items/${publication.ml_item_id}`, {
        headers: { Authorization: `Bearer ${integration.access_token}` },
        signal: AbortSignal.timeout(20_000),
      });
      if (!itemResponse.ok) {
        const detail = await itemResponse.text();
        report.push({ ...entry, status: "erro_leitura_ml", http_status: itemResponse.status, detail: detail.slice(0, 300) });
        continue;
      }
      const item = asRecord(await itemResponse.json());
      const categoryId = String(item.category_id ?? "");
      let categoryAttrs = categoryCache.get(categoryId);
      if (!categoryAttrs) {
        const attrsResponse = await fetch(`https://api.mercadolibre.com/categories/${categoryId}/attributes`, {
          signal: AbortSignal.timeout(20_000),
        });
        if (!attrsResponse.ok) {
          const detail = await attrsResponse.text();
          report.push({ ...entry, status: "erro_leitura_categoria_ml", http_status: attrsResponse.status, detail: detail.slice(0, 300) });
          continue;
        }
        const attrsBody = await attrsResponse.json();
        categoryAttrs = Array.isArray(attrsBody) ? attrsBody as Array<Record<string, unknown>> : [];
        categoryCache.set(categoryId, categoryAttrs);
      }

      const options = listarOpcoesDaFornecedora(catalog.variants, Number(catalog.cost_price ?? publication.cost_price ?? 0));
      const existingVariations = Array.isArray(item.variations) ? item.variations as ExistingVariation[] : [];
      const preview = buildVariationCompletionPreview({
        options,
        existingVariations,
        categoryAttrs,
        itemStatus: String(item.status ?? "desconhecido"),
        soldQuantity: Number(item.sold_quantity ?? 0),
        hasFamilyName: Boolean(String(item.family_name ?? "").trim()),
      });
      report.push({
        ...entry,
        ...preview,
        ml_status: item.status,
        sold_quantity: Number(item.sold_quantity ?? 0),
        family_name: item.family_name ?? null,
        category_id: categoryId,
        preco_anuncio: Number(item.price ?? publication.price ?? 0),
        variacoes_no_ml: existingVariations.length,
      });
    } catch (error) {
      report.push({ ...entry, status: "falha_tecnica_de_leitura", detail: String(error).slice(0, 300) });
    }
  }

  const summary: Record<string, number> = {};
  for (const row of report) {
    const status = String(row.status);
    summary[status] = (summary[status] ?? 0) + 1;
  }
  const totals = report.reduce<{ opcoes_faltando: number; precos_divergentes: number; revisao_manual: number }>((acc, row) => {
    const current = asRecord(row.totais);
    acc.opcoes_faltando += Number(current.faltando ?? 0);
    acc.precos_divergentes += Number(current.precos_divergentes ?? 0);
    acc.revisao_manual += Number(current.revisao_manual ?? 0);
    return acc;
  }, { opcoes_faltando: 0, precos_divergentes: 0, revisao_manual: 0 });

  return json({
    read_only: true,
    database_mutations: 0,
    mercado_livre_mutations: 0,
    requested: publicationIds.length,
    processed: report.length,
    summary,
    totals,
    report,
  });
});
