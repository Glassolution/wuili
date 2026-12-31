import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";
import { dispatchOrderToBot, retryShippingLabel } from "../_shared/c7dropBotDispatch.ts";
import { healPublicationLink, resolveCatalogLink } from "../_shared/catalogLink.ts";
import { isDeadRefreshError, markRefreshTokenDead } from "../_shared/mlSellerToken.ts";
import { camposDeRastreio } from "../_shared/mlShipmentTracking.ts";
import { ligacoesDasVendas, pedidoJaDaVelo, vendaDaVelo } from "../_shared/vendaDaVelo.ts";

// deno-lint-ignore no-explicit-any -- cliente supabase sem tipos gerados no Deno
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- idem
type Supa = any;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

function formatBRL(value: number) {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

const ML_ORDER_PAGE_LIMIT = 50;
const ML_ORDER_MAX_PAGES = 20;
const SAO_PAULO_UTC_OFFSET = "-03:00";

function pad2(value: number) {
  return String(value).padStart(2, "0");
}

function getSaoPauloDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

function addCalendarDays(
  parts: ReturnType<typeof getSaoPauloDateParts>,
  days: number,
) {
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  };
}

function formatMlDateBoundary(parts: ReturnType<typeof getSaoPauloDateParts>) {
  return `${parts.year}-${pad2(parts.month)}-${pad2(parts.day)}T00:00:00.000${SAO_PAULO_UTC_OFFSET}`;
}

function getYesterdayTodayRange(daysBack = 1) {
  const today = getSaoPauloDateParts();
  return {
    from: formatMlDateBoundary(addCalendarDays(today, -Math.max(1, daysBack))),
    to: formatMlDateBoundary(addCalendarDays(today, 1)),
  };
}

function calculateMlOrderTotal(mlOrder: any) {
  const orderItems = Array.isArray(mlOrder?.order_items) ? mlOrder.order_items : [];
  const itemsTotal = orderItems.reduce((sum: number, orderItem: any) => {
    const quantity = Number(orderItem?.quantity ?? 1);
    const unitPrice = Number(orderItem?.unit_price ?? 0);
    return sum + (Number.isFinite(quantity) ? quantity : 1) * (Number.isFinite(unitPrice) ? unitPrice : 0);
  }, 0);
  const total = Number(mlOrder?.total_amount ?? 0);
  return Number.isFinite(total) && total > 0 ? total : itemsTotal;
}

async function fetchOrdersCreatedYesterdayAndToday(params: {
  accessToken: string;
  mlUserId: string;
  daysBack?: number;
}) {
  const { from, to } = getYesterdayTodayRange(params.daysBack ?? 1);
  const orders: any[] = [];
  let total = Infinity;

  for (
    let page = 0, offset = 0;
    page < ML_ORDER_MAX_PAGES && offset < total;
    page++, offset += ML_ORDER_PAGE_LIMIT
  ) {
    const url = new URL("https://api.mercadolibre.com/orders/search");
    url.searchParams.set("seller", params.mlUserId);
    url.searchParams.set("limit", String(ML_ORDER_PAGE_LIMIT));
    url.searchParams.set("offset", String(offset));
    url.searchParams.set("sort", "date_desc");
    url.searchParams.set("order.date_created.from", from);
    url.searchParams.set("order.date_created.to", to);

    const searchRes = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${params.accessToken}` },
    });

    if (!searchRes.ok) {
      const errText = await searchRes.text();
      throw new Error(`Failed to fetch orders from ML API: ${searchRes.status} ${errText}`);
    }

    const searchData = await searchRes.json();
    const results = Array.isArray(searchData.results) ? searchData.results : [];
    total = Number(searchData.paging?.total ?? results.length);
    orders.push(...results);

    if (results.length < ML_ORDER_PAGE_LIMIT) break;
  }

  return { orders, from, to };
}

async function notifyUser(
  client: Supa,
  row: {
    user_id: string;
    type: string;
    title: string;
    message: string;
    action_url?: string;
    metadata?: Record<string, unknown>;
  },
) {
  const { error } = await client.from("notifications").insert({
    user_id: row.user_id,
    type: row.type,
    title: row.title,
    message: row.message,
    action_url: row.action_url ?? null,
    metadata: row.metadata ?? {},
  });
  if (error) console.warn("[ml-sync-orders] falha ao criar notificacao:", error.message);
}

async function syncUserOrders(
  adminClient: Supa,
  userId: string,
  daysBack = 1,
): Promise<Response> {
  try {
    // Fetch user integrations
    const { data: integration, error: integrationError } = await adminClient
      .from("user_integrations")
      .select("*")
      .eq("user_id", userId)
      .eq("platform", "mercadolivre")
      .maybeSingle();

    if (integrationError) {
      throw integrationError;
    }

    if (!integration || !integration.access_token) {
      return new Response(JSON.stringify({ error: "Mercado Livre account not connected" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    let accessToken = integration.access_token;
    const mlUserId = integration.ml_user_id;

    // Refresh token if expired
    const expiresAt = new Date(integration.expires_at);
    if (expiresAt <= new Date()) {
      // Token morto (refresh impossível) ou sem refresh_token: não insiste.
      if (integration.refresh_failed_at || !integration.refresh_token) {
        return new Response(
          JSON.stringify({ error: "Mercado Livre session expired, please reconnect your account" }),
          { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }
      console.log("[ml-sync-orders] Token expired, refreshing...");
      const refreshRes = await fetch("https://api.mercadolibre.com/oauth/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          client_id: Deno.env.get("ML_CLIENT_ID")!,
          client_secret: Deno.env.get("ML_CLIENT_SECRET")!,
          refresh_token: integration.refresh_token,
        }),
      });

      const refreshData = await refreshRes.json();
      if (!refreshRes.ok || !refreshData.access_token) {
        console.error("[ml-sync-orders] Token refresh failed:", JSON.stringify(refreshData));
        if (isDeadRefreshError(refreshRes.status, refreshData)) {
          await markRefreshTokenDead(userId, `sync-orders refresh ${refreshRes.status}`);
        }
        return new Response(
          JSON.stringify({ error: "Mercado Livre session expired, please reconnect your account" }),
          { status: 401, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }

      accessToken = refreshData.access_token;
      await adminClient
        .from("user_integrations")
        .update({
          access_token: refreshData.access_token,
          refresh_token: refreshData.refresh_token ?? integration.refresh_token,
          expires_at: new Date(Date.now() + (refreshData.expires_in ?? 21600) * 1000).toISOString(),
          refresh_failed_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId)
        .eq("platform", "mercadolivre");

      console.log("[ml-sync-orders] Token refreshed successfully");
    }

    console.log(`[ml-sync-orders] Fetching yesterday/today orders for seller: ${mlUserId}`);
    const searchResult = await fetchOrdersCreatedYesterdayAndToday({
      accessToken,
      mlUserId: String(mlUserId),
      daysBack,
    });
    const mlOrders = searchResult.orders;
    console.log(
      `[ml-sync-orders] Found ${mlOrders.length} orders on Mercado Livre from ${searchResult.from} to ${searchResult.to}`,
    );

    let newOrdersCount = 0;
    let deFora = 0;
    let semResposta = 0;
    const syncedOrders = [];

    // Vendas de outros negócios do vendedor saem já pela lista, sem abrir o pedido nem o envio.
    // Se a conferência em lote falhar, cada venda é conferida sozinha mais abaixo.
    const foraDaVelo = new Set<string>();
    try {
      const ligacoes = await ligacoesDasVendas(adminClient, mlOrders, accessToken, fetch);
      mlOrders.forEach((o, i) => {
        if (ligacoes[i].length > 0 && ligacoes[i].every((l) => !l)) foraDaVelo.add(String(o.id));
      });
    } catch (e) {
      console.warn("[ml-sync-orders] conferência em lote falhou:", (e as Error).message);
    }

    for (const mlOrder of mlOrders) {
      const mlOrderId = String(mlOrder.id);

      // Check if already synchronized
      const { data: existing } = await adminClient
        .from("orders")
        .select("id, status, tracking_code, catalog_product_id")
        .eq("external_order_id", mlOrderId)
        .maybeSingle();

      if (foraDaVelo.has(mlOrderId)) {
        const continua = await pedidoJaDaVelo(adminClient, mlOrderId, existing).catch(() => true);
        if (!existing || !continua) {
          deFora++;
          continue;
        }
      }

      // Fetch full order for complete details (needed for both insert and status update)
      const orderRes = await fetch(`https://api.mercadolibre.com/orders/${mlOrderId}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (!orderRes.ok) {
        console.warn(`[ml-sync-orders] Failed to fetch details for order ${mlOrderId}`);
        continue;
      }
      let fullOrder = await orderRes.json();

      // Só venda da Velo é guardada, e só com os itens da Velo. Sem resposta agora: fica para a
      // próxima sincronização (o webhook também tenta de novo).
      let produtoDaVenda: string | null = null;
      try {
        const daVelo = await vendaDaVelo(adminClient, { venda: fullOrder, mlOrderId, existente: existing, token: accessToken, buscar: fetch });
        if (!daVelo) {
          deFora++;
          continue;
        }
        fullOrder = daVelo.venda;
        produtoDaVenda = daVelo.catalogProductId;
      } catch (e) {
        semResposta++;
        console.warn(`[ml-sync-orders] venda ${mlOrderId} fica para a próxima:`, (e as Error).message);
        continue;
      }

      // Derive normalized status considering refunds/cancellations
      const rawStatus = String(fullOrder.status ?? "").toLowerCase();
      const hasRefund = Array.isArray(fullOrder.payments)
        && fullOrder.payments.some((p: any) => {
          const s = String(p?.status ?? "").toLowerCase();
          return s === "refunded" || s === "charged_back" || Number(p?.transaction_amount_refunded ?? 0) > 0;
        });
      let normalizedStatus: string;
      if (hasRefund) normalizedStatus = "refunded";
      else if (rawStatus === "paid") normalizedStatus = "paid";
      else if (rawStatus === "cancelled") normalizedStatus = "cancelled";
      else normalizedStatus = "pending";

      const item = fullOrder.order_items?.[0];
      const mlItemId = item?.item?.id as string | undefined;
      const buyer = fullOrder.buyer ?? {};
      let shipping = fullOrder.shipping ?? {};

      // Fetch full shipment details — /orders/{id} only returns a shipping id,
      // the real receiver_address + receiver phone live at /shipments/{id}
      const shipmentId = shipping?.id ?? fullOrder.shipping?.id;
      if (shipmentId) {
        try {
          const shipRes = await fetch(`https://api.mercadolibre.com/shipments/${shipmentId}`, {
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          if (shipRes.ok) {
            const shipData = await shipRes.json();
            shipping = { ...shipping, ...shipData };
          } else {
            console.warn(`[ml-sync-orders] Failed to fetch shipment ${shipmentId}: ${shipRes.status}`);
          }
        } catch (e) {
          console.warn(`[ml-sync-orders] Shipment fetch error for ${shipmentId}:`, (e as Error).message);
        }
      }
      const addr = shipping.receiver_address ?? {};

      const fullBuyerName = [buyer.first_name, buyer.last_name].filter(Boolean).join(" ").trim();
      const buyerName = addr.receiver_name || fullBuyerName || buyer.nickname || "Comprador";
      const buyerEmail = buyer.email ?? "";
      const buyerPhone = addr.receiver_phone
        ?? (buyer.phone?.area_code && buyer.phone?.number ? `(${buyer.phone.area_code}) ${buyer.phone.number}` : buyer.phone?.number)
        ?? buyer.alternative_phone?.number
        ?? "";
      const streetName = addr.street_name ?? "";
      const streetNumber = addr.street_number ?? "";
      const buyerAddress = [streetName, streetNumber].filter(Boolean).join(", ");
      const buyerNeighborhood = addr.neighborhood?.name ?? "";
      const buyerCity = addr.city?.name ?? "";
      const buyerState = addr.state?.name ?? addr.state?.id ?? "";
      const buyerZip = addr.zip_code ?? "";

      if (existing) {
        const trackingCode = shipping?.tracking_number ?? null;
        const resolvedTrackingCode = trackingCode ?? existing.tracking_code ?? null;
        const updatePayload: Record<string, unknown> = {
          status: normalizedStatus,
          tracking_code: resolvedTrackingCode,
          raw: { ...fullOrder, shipping },
          da_velo: true,
          updated_at: new Date().toISOString(),
          ...camposDeRastreio(shipping),
        };
        // Backfill buyer/shipping fields when we now have them
        if (buyerName && buyerName !== "Comprador") updatePayload.buyer_name = buyerName;
        if (buyerPhone) updatePayload.buyer_phone = buyerPhone;
        if (buyerEmail) updatePayload.buyer_email = buyerEmail;
        if (buyerAddress) updatePayload.buyer_address = buyerAddress;
        if (streetNumber) updatePayload.buyer_number = streetNumber;
        if (buyerNeighborhood) updatePayload.buyer_neighborhood = buyerNeighborhood;
        if (buyerCity) updatePayload.buyer_city = buyerCity;
        if (buyerState) updatePayload.buyer_state = buyerState;
        if (buyerZip) updatePayload.buyer_zip = buyerZip;

        const { error: updErr } = await adminClient
          .from("orders")
          .update(updatePayload)
          .eq("id", existing.id);
        if (updErr) {
          console.error(`[ml-sync-orders] Error updating order ${mlOrderId}:`, updErr.message);
        } else if (existing.status !== normalizedStatus) {
          console.log(`[ml-sync-orders] Order ${mlOrderId} status: ${existing.status} → ${normalizedStatus}`);
        }
        if (!updErr && trackingCode && trackingCode !== existing.tracking_code) {
          await notifyUser(adminClient, {
            user_id: userId,
            type: "order_in_transit",
            title: "Pedido em trânsito",
            message: `${item?.item?.title ?? "Pedido Mercado Livre"} recebeu rastreio ${trackingCode}.`,
            action_url: "/dashboard/pedidos",
            metadata: {
              order_id: existing.id,
              ml_order_id: mlOrderId,
              tracking_code: trackingCode,
              event: "order_in_transit",
            },
          });
        }
        if (["cancelled", "refunded"].includes(normalizedStatus)) {
          const { data: dropship } = await adminClient
            .from("dropship_orders")
            .select("id,status,payment_status,order_number,ml_order_id")
            .eq("ml_order_id", mlOrderId)
            .maybeSingle();

          if (dropship && !["cancelado", "expirado"].includes(String(dropship.status))) {
            const paidDropshipStatuses = ["pagamento_confirmado", "finalizando_fornecedor", "pedido_concluido", "rastreio_pendente", "rastreio_disponivel"];
            const supplierTouchedStatuses = ["reservando_fornecedor", "reservado_aguardando_pagamento", ...paidDropshipStatuses];
            const refundRequired =
              paidDropshipStatuses.includes(String(dropship.status)) ||
              ["paid", "approved", "confirmed"].includes(String(dropship.payment_status ?? "").toLowerCase());
            const nextDropshipStatus = supplierTouchedStatuses.includes(String(dropship.status))
              ? "cancelamento_pendente"
              : "cancelado";

            const { error: cancelError } = await adminClient
              .from("dropship_orders")
              .update({
                status: nextDropshipStatus,
                cancel_reason: normalizedStatus === "refunded" ? "Pedido reembolsado no Mercado Livre" : "Pedido cancelado no Mercado Livre",
                refund_required: refundRequired,
                refund_status: refundRequired ? "pending" : "not_required",
                updated_at: new Date().toISOString(),
              })
              .eq("id", dropship.id);

            // Só registra evento/alerta se o pedido realmente foi fechado;
            // antes um update falho repetia o alerta a cada sincronização.
            if (cancelError) {
              console.error(`[ml-sync-orders] falha ao cancelar dropship ${mlOrderId}:`, cancelError.message);
            } else {
              await adminClient.from("dropship_order_events").insert({
                order_id: dropship.id,
                event_type: "ml_order_cancelled",
                previous_status: dropship.status,
                new_status: nextDropshipStatus,
                actor: "ml-sync-orders",
                message: normalizedStatus === "refunded" ? "Pedido reembolsado no Mercado Livre." : "Pedido cancelado no Mercado Livre.",
                metadata: { ml_order_id: mlOrderId, ml_status: normalizedStatus, refund_required: refundRequired },
              });

              await adminClient.from("dropship_worker_alerts").insert({
                order_id: dropship.id,
                order_number: dropship.order_number ?? dropship.ml_order_id ?? mlOrderId,
                severity: refundRequired ? "critical" : "warning",
                code: refundRequired ? "ml_cancelled_refund_required" : "ml_cancelled_cleanup_required",
                message: refundRequired
                  ? `Pedido ${mlOrderId} foi cancelado no ML depois do pagamento; estorno foi marcado como pendente.`
                  : `Pedido ${mlOrderId} foi cancelado no ML; worker deve limpar carrinho/reserva se houver.`,
                details: { ml_order_id: mlOrderId, ml_status: normalizedStatus, refund_required: refundRequired },
              });
            }
          }
        }

        // Nova tentativa de baixar a etiqueta do ML enquanto ela não existir.
        try {
          await retryShippingLabel(adminClient, {
            mlOrderId,
            userId,
            mlOrder: { ...fullOrder, shipping },
            accessToken,
          });
        } catch (e) {
          console.warn(`[ml-sync-orders] retry etiqueta ${mlOrderId}:`, (e as Error).message);
        }

        if (normalizedStatus === "paid") {
          try {
            const dispatch = await dispatchOrderToBot(adminClient, {
              orderId: existing.id,
              mlOrderId,
              userId,
              mlOrder: { ...fullOrder, shipping },
              precoMl: calculateMlOrderTotal(fullOrder),
              accessToken,
            });
            if (!dispatch.dispatched) {
              console.warn(`[ml-sync-orders] pedido existente ${mlOrderId} nao conectado automaticamente ao bot: ${dispatch.reason}`);
            }
          } catch (e) {
            console.warn(`[ml-sync-orders] envio ao bot falhou para pedido existente ${mlOrderId}:`, (e as Error).message);
          }
        }
        continue;
      }

      // Lookup user_publications mapping + catalog product supplier
      let cjVariantId: string | null = null;
      let cjProductId: string | null = null;
      let cjProductUrl: string | null = null;
      let costPrice: number | null = null;
      let catalogProductId: string | null = null;
      let supplierUrl: string | null = null;

      if (mlItemId) {
        const { data: pub } = await adminClient
          .from("user_publications")
          .select("cj_variant_id, cj_product_id, cj_product_url, cost_price, catalog_product_id")
          .eq("ml_item_id", mlItemId)
          .eq("user_id", userId)
          .maybeSingle();

        if (pub) {
          cjVariantId = pub.cj_variant_id ?? null;
          cjProductId = pub.cj_product_id ?? null;
          cjProductUrl = pub.cj_product_url ?? null;
          costPrice = pub.cost_price ?? null;
          catalogProductId = pub.catalog_product_id ?? null;

          if (catalogProductId) {
            // catalog_product_id in user_publications may be a UUID or the external slug
            const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(catalogProductId);
            const { data: cp } = await adminClient
              .from("catalog_products")
              .select("id, product_url")
              .or(isUuid ? `id.eq.${catalogProductId}` : `external_id.eq.${catalogProductId}`)
              .maybeSingle();
            supplierUrl = cp?.product_url ?? cjProductUrl ?? null;
            catalogProductId = cp?.id ?? null; // uuid: slug sem produto não entra em orders
          }

          if (!supplierUrl && cjProductUrl) supplierUrl = cjProductUrl;
        }
      }

      // Anúncio feito fora da Velo, mas com SKU, código de barras ou título de um produto da C7.
      if (!catalogProductId && !supplierUrl && produtoDaVenda) {
        const { data: cp } = await adminClient.from("catalog_products").select("id, product_url").eq("id", produtoDaVenda).maybeSingle();
        if (cp?.id) {
          catalogProductId = cp.id;
          supplierUrl = cp.product_url ?? null;
        }
      }

      // Anúncio sem vínculo com o catálogo: descobre pelo título/foto e
      // corrige o anúncio para as próximas vendas.
      if (!catalogProductId && !supplierUrl) {
        const found = await resolveCatalogLink(
          adminClient,
          item?.item?.title ?? null,
          item?.item?.thumbnail_url ?? null,
          item?.item?.seller_sku ?? null,
        );
        // Produto criado pela API não tem product_url e mesmo assim precisa ficar ligado.
        if (found?.id) {
          supplierUrl = found.product_url;
          catalogProductId = found.id;
          if (mlItemId) await healPublicationLink(adminClient, userId, mlItemId, found.external_id);
        }
      }

      const salePrice = calculateMlOrderTotal(fullOrder);
      const profit = costPrice ? salePrice - costPrice : null;

      // Insert new order
      const { data: newOrder, error: insertError } = await adminClient
        .from("orders")
        .insert({
          user_id: userId,
          external_order_id: mlOrderId,
          ml_order_id: mlOrderId,
          platform: "mercadolivre",
          product_title: item?.item?.title ?? "Produto Mercado Livre",
          product_image: item?.item?.thumbnail_url ?? null,
          buyer_name: buyerName,
          buyer_email: buyerEmail,
          buyer_phone: buyerPhone,
          buyer_address: buyerAddress,
          buyer_number: streetNumber,
          buyer_neighborhood: buyerNeighborhood,
          buyer_city: buyerCity,
          buyer_state: buyerState,
          buyer_zip: buyerZip,
          sale_price: salePrice,
          total_amount: salePrice,
          quantity: Number(item?.quantity ?? 1),
          cost_price: costPrice,
          profit: profit,
          status: normalizedStatus,
          tracking_code: fullOrder.shipping?.tracking_number ?? null,
          ordered_at: fullOrder.date_created,
          catalog_product_id: catalogProductId,
          supplier_url: supplierUrl,
          da_velo: true,
          raw: fullOrder,
        })
        .select()
        .single();

      if (insertError) {
        console.error(`[ml-sync-orders] Error inserting order ${mlOrderId}:`, insertError.message);
      } else {
        newOrdersCount++;
        syncedOrders.push(newOrder);
        try {
          await dispatchOrderToBot(adminClient, {
            orderId: newOrder.id,
            mlOrderId,
            userId,
            mlOrder: { ...fullOrder, shipping },
            precoMl: salePrice,
            accessToken,
          });
        } catch (e) {
          console.warn(`[ml-sync-orders] envio ao bot falhou para ${mlOrderId}:`, (e as Error).message);
        }
        await notifyUser(adminClient, {
          user_id: userId,
          type: "new_sale",
          title: "Nova venda",
          message: `${item?.item?.title ?? "Produto Mercado Livre"} vendido por ${formatBRL(salePrice)}.`,
          action_url: "/dashboard/pedidos",
          metadata: {
            order_id: newOrder.id,
            ml_order_id: mlOrderId,
            product_title: item?.item?.title ?? null,
            total_amount: salePrice,
          },
        });
      }

    }

    return new Response(
      JSON.stringify({
        success: true,
        message: `Sincronização concluída. ${newOrdersCount} novos pedidos inseridos.`,
        synced_count: newOrdersCount,
        fora_da_velo: deFora,
        sem_resposta: semResposta,
      }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: any) {
    console.error("[ml-sync-orders] Fatal error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "Missing Authorization header" }), {
      status: 401,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const dbUrl = Deno.env.get("DB_URL") ?? supabaseUrl;
  const dbKey = Deno.env.get("DB_SERVICE_ROLE_KEY") ?? serviceRoleKey;
  const adminClient = createClient(dbUrl, dbKey);

  // Identify user via JWT
  const supabaseClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: { user }, error: userError } = await supabaseClient.auth.getUser();
  if (userError || !user) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }

  // Admin bulk mode: { user_ids: string[], days_back?: number } — syncs several users in one call
  let body: { user_ids?: string[]; days_back?: number } = {};
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  if (Array.isArray(body.user_ids) && body.user_ids.length > 0) {
    const { data: isAdmin } = await supabaseClient.rpc("is_admin", { _user_id: user.id });
    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Forbidden: admin only" }), {
        status: 403,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const daysBack = Math.min(Math.max(Number(body.days_back ?? 1) || 1, 1), 14);
    const results = [];
    for (const targetUserId of body.user_ids.slice(0, 10)) {
      const res = await syncUserOrders(adminClient, targetUserId, daysBack);
      const json = await res.json().catch(() => ({}));
      results.push({ user_id: targetUserId, status: res.status, ...json });
    }

    return new Response(
      JSON.stringify({ success: true, processed: results.length, results }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } },
    );
  }

  return await syncUserOrders(adminClient, user.id);
});
