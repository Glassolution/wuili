CREATE OR REPLACE FUNCTION public.fluxo_primeiros_pagamentos()
RETURNS TABLE(subscription_id uuid,user_id uuid,pago_em timestamptz,reembolsado boolean,fonte text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $pay$
WITH elegiveis AS MATERIALIZED (
 SELECT s.* FROM public.subscriptions s
 WHERE NOT coalesce(s.is_trial,false) AND s.duplicate_of_subscription_id IS NULL
 AND s.status NOT IN ('duplicate','blocked','test','sandbox')
 AND coalesce(s.provider,'') !~* '(test|sandbox|manual|courtesy|cortesia|free)'
 AND coalesce(s.payment_method,'') !~* '(test|sandbox|manual|courtesy|cortesia|free)'
), eventos AS MATERIALIZED (
 SELECT e.id,e.event,e.status,e.processed,e.error,e.charge_id,e.subscription_id,e.payment_id,
 public.fluxo_uuid(e.payload#>>'{metadata,velo_purchase_id}') AS compra,
 coalesce(e.amount,public.fluxo_numero(e.payload#>>'{currentCycle,amount}')) AS valor,
 coalesce(public.fluxo_timestamp(e.payload#>>'{currentCycle,paidAt}'),public.fluxo_timestamp(e.payload->>'paidAt'),e.created_at) AS quando,
 coalesce(public.fluxo_numero(e.payload#>>'{currentCycle,cycleNumber}'),public.fluxo_numero(e.payload->>'currentCycleNumber'),1)<=1 AS inicial,
 coalesce(e.payload->>'test','false') NOT IN ('true','1')
 AND coalesce(e.payload->>'sandbox','false') NOT IN ('true','1')
 AND coalesce(e.payload#>>'{metadata,test}','false') NOT IN ('true','1')
 AND coalesce(e.payload#>>'{metadata,sandbox}','false') NOT IN ('true','1') AS real
 FROM public.validapay_webhook_events e
 WHERE e.event IN ('subscription.activated','payment.success','oneoff.payment.success','refund.confirmed')
), pares AS MATERIALIZED (
 SELECT e.id,s.id AS sid FROM eventos e JOIN elegiveis s ON s.id=e.compra
 UNION SELECT e.id,s.id FROM eventos e JOIN elegiveis s ON s.validapay_charge_id=e.charge_id WHERE e.compra IS NULL AND nullif(e.charge_id,'') IS NOT NULL
 UNION SELECT e.id,s.id FROM eventos e JOIN elegiveis s ON s.validapay_subscription_id=e.subscription_id WHERE e.compra IS NULL AND nullif(e.subscription_id,'') IS NOT NULL
 UNION SELECT e.id,s.id FROM eventos e JOIN elegiveis s ON s.mp_payment_id=e.payment_id WHERE e.compra IS NULL AND nullif(e.payment_id,'') IS NOT NULL
), unicos AS (
 SELECT id,min(sid::text)::uuid AS sid FROM pares GROUP BY id HAVING count(*)=1
), evidencias AS MATERIALIZED (
 SELECT u.sid,
 min(e.quando) FILTER(WHERE e.processed AND e.error IS NULL AND e.status='PAID' AND e.valor>0 AND e.inicial AND e.real AND e.event<>'refund.confirmed') AS quando,
 bool_or(e.processed AND e.error IS NULL AND e.event='refund.confirmed') AS reembolsado,
 bool_or((e.error IS NOT NULL OR NOT e.real OR e.status IN ('FAILED','BLOCKED','DUPLICATE','TEST','SANDBOX')) AND e.event<>'refund.confirmed') AS erro
 FROM unicos u JOIN eventos e ON e.id=u.id GROUP BY u.sid
)
SELECT s.id,s.user_id,coalesce(e.quando,s.origin_paid_at,s.created_at),
 s.status='refunded' OR coalesce(e.reembolsado,false),CASE WHEN e.quando IS NOT NULL THEN 'webhook' ELSE 'status' END
FROM elegiveis s LEFT JOIN evidencias e ON e.sid=s.id
WHERE (e.quando IS NOT NULL OR (s.status IN ('active','paid') AND coalesce(s.amount,0)>0 AND NOT coalesce(e.erro,false)))
 AND coalesce(e.quando,s.origin_paid_at,s.created_at)<=now();
$pay$;

CREATE OR REPLACE FUNCTION public.rpc_landing_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_utm_medium text DEFAULT NULL::text, p_utm_campaign text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_trafego text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count bigint;
  v_visitor uuid := public.fluxo_uuid(p_visitor_id);
  v_user uuid := auth.uid();
BEGIN
  IF p_event NOT IN (
    'landing_view','cta_offer_click','cta_header_login_click','cta_hero_signup_click',
    'cta_how_it_works_click','cta_sticky_signup_click','cta_steps_signup_click',
    'cta_profit_signup_click','cta_final_signup_click','cta_primary_click',
    'how_it_works_click','login_link_click'
  ) THEN
    RETURN false;
  END IF;

  -- Reenvio sempre confirma sucesso, inclusive depois do limite.
  IF p_event_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.landing_events WHERE client_event_id=p_event_id) THEN RETURN true; END IF;
  IF v_visitor IS NOT NULL THEN
    IF v_user IS NOT NULL THEN
      INSERT INTO public.visitor_accounts(visitor_id,user_id,first_linked_at,source)
      VALUES(v_visitor,v_user,now(),'rpc') ON CONFLICT(visitor_id,user_id) DO NOTHING;
    END IF;
    -- Aproximado e sem trava: utiliza landing_events_visitor_idx.
    BEGIN
      SELECT count(*) INTO v_count FROM public.landing_events
      WHERE visitor_id=p_visitor_id AND created_at >= now()-interval '24 hours';
    EXCEPTION WHEN query_canceled THEN v_count := 0;
      WHEN OTHERS THEN v_count := 0;
    END;
    IF v_count >= 500 THEN RETURN true; END IF;
  END IF;

  INSERT INTO public.landing_events (user_id, client_event_id, event, visitor_id, device, referrer, origem, utm_medium, utm_campaign, browser_kind, trafego)
  VALUES (v_user, p_event_id, p_event, left(coalesce(p_visitor_id,''),64), left(coalesce(p_device,''),20),
          left(coalesce(p_referrer,''),300), left(nullif(p_origem,''),80),
          left(nullif(p_utm_medium,''),80), left(nullif(p_utm_campaign,''),80),
          left(nullif(p_browser,''),20), public.landing_tipo_trafego(p_trafego))
  ON CONFLICT(client_event_id) WHERE client_event_id IS NOT NULL DO NOTHING;
  RETURN true;
END;
$function$;

CREATE OR REPLACE FUNCTION public.rpc_signup_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_detail text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_trafego text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_count bigint;
  v_visitor uuid := public.fluxo_uuid(p_visitor_id);
  v_user uuid := auth.uid();
BEGIN
  IF p_event NOT IN (
    'signup_form_view','plans_view','checkout_open',
    'signup_view','signup_start','signup_submit','signup_success','signup_error',
    'signup_google_click','signup_inapp_browser','login_submit','login_success','login_error',
    'onboarding_view','onboarding_start','onboarding_question_view','onboarding_answer',
    'onboarding_skip','onboarding_back','onboarding_complete','onboarding_ml_guide',
    'onboarding_first_product_view',
    'vender_etapa','vender_vsl','vender_plano'
  ) THEN
    RETURN false;
  END IF;

  -- Reenvio sempre confirma sucesso, inclusive depois do limite.
  IF p_event_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.landing_events WHERE client_event_id=p_event_id) THEN RETURN true; END IF;
  IF v_visitor IS NOT NULL THEN
    IF v_user IS NOT NULL THEN
      INSERT INTO public.visitor_accounts(visitor_id,user_id,first_linked_at,source)
      VALUES(v_visitor,v_user,now(),'rpc') ON CONFLICT(visitor_id,user_id) DO NOTHING;
    END IF;
    -- Aproximado e sem trava: utiliza landing_events_visitor_idx.
    BEGIN
      SELECT count(*) INTO v_count FROM public.landing_events
      WHERE visitor_id=p_visitor_id AND created_at >= now()-interval '24 hours';
    EXCEPTION WHEN query_canceled THEN v_count := 0;
      WHEN OTHERS THEN v_count := 0;
    END;
    IF v_count >= 500 THEN RETURN true; END IF;
  END IF;

  INSERT INTO public.landing_events (user_id, client_event_id, event, visitor_id, device, referrer, detail, origem, browser_kind, trafego)
  VALUES (v_user, p_event_id, p_event, left(coalesce(p_visitor_id,''),64), left(coalesce(p_device,''),20),
          left(coalesce(p_referrer,''),300), left(coalesce(p_detail,''),120),
          left(nullif(p_origem,''),80), left(nullif(p_browser,''),20), public.landing_tipo_trafego(p_trafego))
  ON CONFLICT(client_event_id) WHERE client_event_id IS NOT NULL DO NOTHING;
  RETURN true;
END;
$function$;
