ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS shipment_status text,
  ADD COLUMN IF NOT EXISTS shipment_substatus text,
  ADD COLUMN IF NOT EXISTS date_ready_to_ship timestamptz,
  ADD COLUMN IF NOT EXISTS date_shipped timestamptz,
  ADD COLUMN IF NOT EXISTS date_delivered timestamptz,
  ADD COLUMN IF NOT EXISTS shipment_checked_at timestamptz;

CREATE INDEX IF NOT EXISTS orders_shipment_id_idx ON public.orders (shipment_id) WHERE shipment_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS orders_shipment_pending_check_idx
  ON public.orders (shipment_checked_at NULLS FIRST, ordered_at)
  WHERE platform = 'mercadolivre' AND status = 'paid' AND shipment_id IS NOT NULL;

CREATE OR REPLACE VIEW public.ml_orders_view WITH (security_invoker = true) AS
 SELECT o.id,
    o.user_id,
    o.ml_order_id,
    o.ml_user_id,
    o.external_order_id,
    o.shipment_id,
    o.status,
    o.fulfillment_status,
    o.sale_price,
    o.total_amount,
    o.cost_price,
    o.profit,
    o.quantity,
    o.ordered_at,
    o.created_at,
    o.product_title,
    o.product_image,
    o.buyer_name,
    o.buyer_email,
    o.buyer_phone,
    o.buyer_address,
    o.buyer_number,
    o.buyer_complement,
    o.buyer_neighborhood,
    o.buyer_city,
    o.buyer_state,
    o.buyer_zip,
    o.tracking_code,
    o.catalog_product_id,
    COALESCE(o.supplier_url, cp.product_url) AS supplier_url,
    cp.supplier_name,
    cp.title AS catalog_title,
    cp.images AS catalog_images,
    o.shipment_status,
    o.shipment_substatus,
    o.date_ready_to_ship,
    o.date_shipped,
    o.date_delivered
   FROM public.orders o
     LEFT JOIN public.catalog_products cp ON cp.id = o.catalog_product_id
  WHERE o.platform = 'mercadolivre'::text;