-- Eventos idempotentes, vínculos e medição agregada. Nenhum evento histórico é alterado.
ALTER TABLE public.landing_events ADD COLUMN IF NOT EXISTS user_id uuid;
ALTER TABLE public.landing_events ADD COLUMN IF NOT EXISTS client_event_id uuid;
CREATE UNIQUE INDEX IF NOT EXISTS landing_events_client_event_unique ON public.landing_events(client_event_id) WHERE client_event_id IS NOT NULL;

CREATE TABLE public.visitor_accounts (
  visitor_id uuid NOT NULL,
  user_id uuid NOT NULL REFERENCES public.profiles(user_id) ON DELETE CASCADE,
  first_linked_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL,
  PRIMARY KEY(visitor_id,user_id)
);
GRANT SELECT ON public.visitor_accounts TO authenticated;
GRANT ALL ON public.visitor_accounts TO service_role;
ALTER TABLE public.visitor_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY visitor_accounts_admin_read ON public.visitor_accounts FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
CREATE INDEX visitor_accounts_user_idx ON public.visitor_accounts(user_id);

CREATE FUNCTION public.fluxo_uuid(p_value text) RETURNS uuid LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
BEGIN
  IF p_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN RETURN p_value::uuid; END IF;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.fluxo_uuid(text) FROM PUBLIC,anon,authenticated;

CREATE FUNCTION public.fluxo_numero(p_value text) RETURNS numeric LANGUAGE plpgsql IMMUTABLE SET search_path=public AS $$
BEGIN RETURN p_value::numeric; EXCEPTION WHEN OTHERS THEN RETURN NULL; END $$;
CREATE FUNCTION public.fluxo_timestamp(p_value text) RETURNS timestamptz LANGUAGE plpgsql STABLE SET search_path=public AS $$
BEGIN RETURN p_value::timestamptz; EXCEPTION WHEN OTHERS THEN RETURN NULL; END $$;
REVOKE ALL ON FUNCTION public.fluxo_numero(text), public.fluxo_timestamp(text) FROM PUBLIC,anon,authenticated;

INSERT INTO public.visitor_accounts(visitor_id,user_id,first_linked_at,source)
SELECT public.fluxo_uuid(visitor_id),user_id,created_at,'perfil' FROM public.profiles
WHERE public.fluxo_uuid(visitor_id) IS NOT NULL
ON CONFLICT(visitor_id,user_id) DO NOTHING;

DROP FUNCTION public.rpc_landing_track(text, text, text, text, text, text, text, text, text);
CREATE FUNCTION public.rpc_landing_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_utm_medium text DEFAULT NULL::text, p_utm_campaign text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_trafego text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL)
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
    EXCEPTION WHEN OTHERS THEN v_count := 0;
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
REVOKE ALL ON FUNCTION public.rpc_landing_track(text, text, text, text, text, text, text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_landing_track(text, text, text, text, text, text, text, text, text, uuid) TO anon,authenticated;

DROP FUNCTION public.rpc_signup_track(text, text, text, text, text, text, text, text);
CREATE FUNCTION public.rpc_signup_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_detail text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_trafego text DEFAULT NULL::text, p_event_id uuid DEFAULT NULL)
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
    EXCEPTION WHEN OTHERS THEN v_count := 0;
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
REVOKE ALL ON FUNCTION public.rpc_signup_track(text, text, text, text, text, text, text, text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.rpc_signup_track(text, text, text, text, text, text, text, text, uuid) TO anon,authenticated;

CREATE FUNCTION public.fluxo_visitas_classificadas(p_from timestamptz,p_to timestamptz)
RETURNS TABLE(id uuid,visitor_id text,device text,created_at timestamptz,tipo text,rajada boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $class$
WITH v AS (
    SELECT e.id, e.visitor_id, e.device, e.created_at, e.trafego, e.origem, e.referrer
    FROM public.landing_events e
    WHERE e.event = 'landing_view'
      AND e.created_at >= p_from - interval '60 seconds'
      AND e.created_at <  p_to   + interval '60 seconds'
  ),
  -- candidato a rajada: computador, sem origem, e a visita é o único registro desse visitante
  c AS (
    SELECT v.id, v.created_at
    FROM v
    WHERE coalesce(v.trafego, 'real') = 'real'
      AND v.device = 'desktop'
      AND coalesce(nullif(v.origem, ''), 'direto') = 'direto'
      AND coalesce(v.referrer, '') = ''
      AND length(v.visitor_id) > 8
      AND NOT EXISTS (
        SELECT 1 FROM public.landing_events o
        WHERE o.visitor_id = v.visitor_id AND o.id <> v.id
      )
  ),
  r AS (
    SELECT id FROM (
      SELECT c.id, c.created_at,
             lag(c.created_at)  OVER (ORDER BY c.created_at) AS ant,
             lead(c.created_at) OVER (ORDER BY c.created_at) AS prox
      FROM c
    ) w
    WHERE w.created_at - w.ant <= interval '60 seconds'
       OR w.prox - w.created_at <= interval '60 seconds'
  )
 SELECT v.id,v.visitor_id,v.device,v.created_at,
 CASE WHEN v.trafego IN ('automatico','interno') THEN v.trafego
 WHEN v.referrer ~* '^https?://(localhost|127\.0\.0\.1|[^/]*preview--[^/]*\.lovable\.app|[^/]*\.lovableproject\.com)' THEN 'interno'
 WHEN v.origem='localhost' THEN 'interno' WHEN r.id IS NOT NULL THEN 'automatico' ELSE 'real' END,
 r.id IS NOT NULL
 FROM v LEFT JOIN r ON r.id=v.id WHERE v.created_at>=p_from AND v.created_at<p_to
$class$;
REVOKE ALL ON FUNCTION public.fluxo_visitas_classificadas(timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_rastreio_visitas(p_from timestamptz,p_to timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
  IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'forbidden' USING ERRCODE='42501'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_array(visitor_id,device,created_at,tipo) ORDER BY created_at,id),'[]'::jsonb)
          FROM public.fluxo_visitas_classificadas(p_from,p_to));
END $$;
-- Não altera contratos, webhooks nem eventos. Uma linha por assinatura, primeiro pagamento.
CREATE FUNCTION public.fluxo_primeiros_pagamentos()
RETURNS TABLE(subscription_id uuid,user_id uuid,pago_em timestamptz,reembolsado boolean,fonte text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $pay$
WITH elegiveis AS MATERIALIZED (
 SELECT s.* FROM public.subscriptions s
 WHERE NOT coalesce(s.is_trial,false)
 AND s.duplicate_of_subscription_id IS NULL AND s.status NOT IN ('duplicate','blocked','test','sandbox')
 AND coalesce(s.provider,'') !~* '(test|sandbox|manual|courtesy|cortesia|free)'
 AND coalesce(s.payment_method,'') !~* '(test|sandbox|manual|courtesy|cortesia|free)'
), eventos AS MATERIALIZED (
 SELECT e.*,coalesce(e.amount,public.fluxo_numero(e.payload#>>'{currentCycle,amount}')) AS valor,
 coalesce(public.fluxo_timestamp(e.payload#>>'{currentCycle,paidAt}'),public.fluxo_timestamp(e.payload->>'paidAt'),e.created_at) AS quando
 FROM public.validapay_webhook_events e
 WHERE e.processed AND e.error IS NULL AND e.status='PAID'
 AND e.event IN ('subscription.activated','payment.success','oneoff.payment.success')
 AND coalesce(public.fluxo_numero(e.payload#>>'{currentCycle,cycleNumber}'),public.fluxo_numero(e.payload->>'currentCycleNumber'),1)<=1
 AND coalesce(e.payload->>'test','false') NOT IN ('true','1')
 AND coalesce(e.payload->>'sandbox','false') NOT IN ('true','1')
 AND coalesce(e.payload#>>'{metadata,test}','false') NOT IN ('true','1')
 AND coalesce(e.payload#>>'{metadata,sandbox}','false') NOT IN ('true','1')
), vinculados AS (
 SELECT e.id,e.quando,m.sid
 FROM eventos e CROSS JOIN LATERAL (
   SELECT min(s.id::text)::uuid AS sid,count(*) AS n FROM elegiveis s
   WHERE CASE WHEN public.fluxo_uuid(e.payload#>>'{metadata,velo_purchase_id}') IS NOT NULL
     THEN s.id=public.fluxo_uuid(e.payload#>>'{metadata,velo_purchase_id}')
     ELSE (s.validapay_charge_id=e.charge_id AND nullif(e.charge_id,'') IS NOT NULL)
       OR (s.validapay_subscription_id=e.subscription_id AND nullif(e.subscription_id,'') IS NOT NULL)
       OR (s.mp_payment_id=e.payment_id AND nullif(e.payment_id,'') IS NOT NULL)
     END
 ) m WHERE e.valor>0 AND m.n=1
), primeiros AS (
 SELECT sid,min(quando) AS quando FROM vinculados GROUP BY sid
), pagos AS (
 SELECT s.id,s.user_id,coalesce(p.quando,s.origin_paid_at,s.current_period_start,s.created_at) AS quando,
 s.status='refunded' OR EXISTS (
   SELECT 1 FROM public.validapay_webhook_events e
   WHERE e.event='refund.confirmed' AND e.processed AND e.error IS NULL
   AND (e.charge_id=s.validapay_charge_id OR e.subscription_id=s.validapay_subscription_id
     OR public.fluxo_uuid(e.payload#>>'{metadata,velo_purchase_id}')=s.id)
 ) AS reembolsado,
 CASE WHEN p.sid IS NOT NULL THEN 'webhook' ELSE 'status' END AS fonte
 FROM elegiveis s LEFT JOIN primeiros p ON p.sid=s.id
 WHERE p.sid IS NOT NULL OR (s.status IN ('active','paid') AND coalesce(s.amount,0)>0 AND NOT EXISTS (
  SELECT 1 FROM public.validapay_webhook_events e
  WHERE e.event IN ('subscription.activated','payment.success','oneoff.payment.success')
  AND e.error IS NOT NULL AND (e.charge_id=s.validapay_charge_id OR e.subscription_id=s.validapay_subscription_id
    OR public.fluxo_uuid(e.payload#>>'{metadata,velo_purchase_id}')=s.id)
 ))
)
SELECT id,user_id,quando,reembolsado,fonte FROM pagos WHERE quando<=now();
$pay$;
REVOKE ALL ON FUNCTION public.fluxo_primeiros_pagamentos() FROM PUBLIC,anon,authenticated;
CREATE FUNCTION public.admin_fluxo_telas(
 p_from timestamptz,p_to timestamptz,p_device text DEFAULT NULL,
 p_telas text[] DEFAULT ARRAY['landing','email','conta','planos','pagamento'])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $flow$
DECLARE v_result jsonb;
BEGIN
 IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'Acesso restrito a administradores' USING ERRCODE='42501'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to THEN RAISE EXCEPTION 'Período inválido'; END IF;
 IF p_device IS NOT NULL AND p_device NOT IN ('mobile','desktop') THEN RAISE EXCEPTION 'Aparelho inválido: use mobile ou desktop'; END IF;
 IF p_telas IS NULL OR cardinality(p_telas)=0 OR EXISTS(SELECT 1 FROM unnest(p_telas) t WHERE t IS NULL OR t NOT IN ('landing','email','conta','planos','pagamento')) THEN
   RAISE EXCEPTION 'Tela desconhecida: use landing, email, conta, planos ou pagamento'; END IF;
 IF cardinality(p_telas)<>(SELECT count(DISTINCT t) FROM unnest(p_telas)t) THEN RAISE EXCEPTION 'Telas repetidas não são permitidas'; END IF;
 WITH visitas AS MATERIALIZED (
   SELECT * FROM public.fluxo_visitas_classificadas(p_from,p_to)
 ), primeiras AS MATERIALIZED (
   SELECT DISTINCT ON (public.fluxo_uuid(visitor_id)) public.fluxo_uuid(visitor_id) AS vid,visitor_id,created_at,device
   FROM visitas WHERE tipo='real' AND public.fluxo_uuid(visitor_id) IS NOT NULL ORDER BY public.fluxo_uuid(visitor_id),created_at,id
 ), ligacoes AS MATERIALIZED (
   SELECT visitor_id,user_id FROM public.visitor_accounts
   UNION SELECT public.fluxo_uuid(visitor_id),user_id FROM public.landing_events WHERE user_id IS NOT NULL AND public.fluxo_uuid(visitor_id) IS NOT NULL AND created_at<=now()
 ), candidatos AS MATERIALIZED (
   SELECT f.*,a.user_id,a.created_at AS conta_em,a.signup_source,
     EXISTS(SELECT 1 FROM ligacoes l JOIN public.profiles p ON p.user_id=l.user_id WHERE l.visitor_id=f.vid AND (p.created_at<f.created_at OR coalesce(p.is_admin,false)))
     OR EXISTS(SELECT 1 FROM public.landing_events e JOIN public.profiles p ON p.user_id=e.user_id WHERE e.visitor_id=f.visitor_id AND e.created_at<f.created_at) AS ja_cliente,
     EXISTS(SELECT 1 FROM public.landing_events e WHERE e.visitor_id=f.visitor_id AND e.created_at>=f.created_at AND e.created_at<=now() AND e.event='login_success') AND a.user_id IS NULL AS login_antigo,
     (SELECT count(*) FROM ligacoes l WHERE l.visitor_id=f.vid)>1 AS compartilhado
   FROM primeiras f LEFT JOIN LATERAL (
     SELECT p.user_id,p.created_at,p.signup_source FROM ligacoes l JOIN public.profiles p ON p.user_id=l.user_id
     WHERE l.visitor_id=f.vid AND p.created_at>=f.created_at AND p.created_at<=now()
     ORDER BY p.created_at,p.user_id LIMIT 1
   ) a ON true
 ), pessoas AS MATERIALIZED (
   SELECT DISTINCT ON (coalesce(user_id::text,vid::text)) coalesce(user_id::text,vid::text) AS pessoa,
     vid,visitor_id,user_id,created_at,device,conta_em,signup_source
   FROM candidatos WHERE NOT ja_cliente AND NOT login_antigo
   ORDER BY coalesce(user_id::text,vid::text),created_at,vid
 ), coorte AS MATERIALIZED (
   SELECT * FROM pessoas WHERE p_device IS NULL OR device=p_device
 ), visitantes_pessoa AS MATERIALIZED (
   SELECT c.pessoa,c.visitor_id FROM coorte c
   UNION SELECT c.pessoa,l.visitor_id::text FROM coorte c JOIN ligacoes l ON l.user_id=c.user_id
   WHERE NOT EXISTS(SELECT 1 FROM ligacoes outro WHERE outro.visitor_id=l.visitor_id AND outro.user_id<>l.user_id)
   UNION SELECT c.pessoa,k.visitor_id FROM coorte c JOIN candidatos k ON k.user_id=c.user_id WHERE NOT k.ja_cliente AND NOT k.login_antigo
 ), eventos AS MATERIALIZED (
   SELECT c.pessoa,e.event,e.created_at FROM coorte c JOIN visitantes_pessoa vp ON vp.pessoa=c.pessoa
   JOIN public.landing_events e ON e.visitor_id=vp.visitor_id
   WHERE e.created_at>=c.created_at AND e.created_at<=now() AND coalesce(e.trafego,'real')='real'
     AND (e.user_id IS NULL OR e.user_id=c.user_id)
   UNION SELECT c.pessoa,e.event,e.created_at FROM coorte c JOIN public.landing_events e ON e.user_id=c.user_id
   WHERE e.created_at>=c.created_at AND e.created_at<=now() AND coalesce(e.trafego,'real')='real'
 ), pagos AS MATERIALIZED (
   SELECT * FROM public.fluxo_primeiros_pagamentos()
 ), pagantes AS MATERIALIZED (
   SELECT DISTINCT ON (p.user_id) p.user_id,p.pago_em,p.reembolsado
   FROM pagos p JOIN public.profiles pr ON pr.user_id=p.user_id WHERE NOT coalesce(pr.is_admin,false)
   ORDER BY p.user_id,p.pago_em,p.subscription_id
 ), provas AS MATERIALIZED (
   SELECT c.pessoa,'landing'::text AS tela,c.created_at AS quando FROM coorte c
   UNION SELECT pessoa,'email',created_at FROM eventos WHERE event='signup_view' OR event LIKE 'signup_%'
   UNION SELECT pessoa,'conta',created_at FROM eventos WHERE event IN ('signup_form_view','signup_start','signup_submit','signup_success')
   UNION SELECT pessoa,'planos',created_at FROM eventos WHERE event='plans_view'
   UNION SELECT pessoa,'pagamento',created_at FROM eventos WHERE event='checkout_open'
   UNION SELECT pessoa,'conta',conta_em FROM coorte WHERE user_id IS NOT NULL
   UNION SELECT c.pessoa,'planos',v.viewed_at FROM coorte c JOIN public.user_page_views v ON v.user_id=c.user_id
     WHERE v.path IN ('/planos','/dashboard/planos') AND v.viewed_at>=c.created_at AND v.viewed_at<=now()
   UNION SELECT c.pessoa,'pagamento',s.created_at FROM coorte c JOIN public.subscriptions s ON s.user_id=c.user_id
     WHERE s.created_at>=c.created_at AND s.created_at<=now()
 ), etapas AS (SELECT t.id,t.ord::int AS ord FROM unnest(p_telas) WITH ORDINALITY t(id,ord)),
 progresso AS MATERIALIZED (
   SELECT c.pessoa,c.user_id,
     greatest(coalesce((SELECT max(t.ord) FROM provas p JOIN etapas t ON t.id=p.tela WHERE p.pessoa=c.pessoa),0),
       CASE WHEN pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at THEN cardinality(p_telas) ELSE 0 END) AS ultima,
     pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at AS pagou,
     pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at AND pg.reembolsado AS reembolsou
   FROM coorte c LEFT JOIN pagantes pg ON pg.user_id=c.user_id
 ), numeros AS (
   SELECT t.id,t.ord,count(p.pessoa) FILTER(WHERE p.ultima>=t.ord) AS chegaram,
     count(p.pessoa) FILTER(WHERE p.ultima>t.ord OR (t.ord=cardinality(p_telas) AND p.pagou)) AS passaram,
     count(p.pessoa) FILTER(WHERE p.ultima=t.ord AND NOT p.pagou) AS sairam,
     (SELECT count(DISTINCT pr.pessoa) FROM provas pr WHERE pr.tela=t.id) AS vistas
   FROM etapas t LEFT JOIN progresso p ON true GROUP BY t.id,t.ord
 ), medicoes AS (
   SELECT 'landing'::text AS tela,min(created_at) AS desde FROM public.landing_events WHERE event='landing_view' AND coalesce(trafego,'real')='real'
   UNION ALL SELECT 'email',min(created_at) FROM public.landing_events WHERE (event='signup_view' OR event LIKE 'signup_%') AND coalesce(trafego,'real')='real'
   UNION ALL SELECT 'conta',least((SELECT min(created_at) FROM public.landing_events WHERE event IN ('signup_form_view','signup_start','signup_submit','signup_success') AND coalesce(trafego,'real')='real'),(SELECT min(created_at) FROM public.profiles WHERE NOT coalesce(is_admin,false)))
   UNION ALL SELECT 'planos',least((SELECT min(created_at) FROM public.landing_events WHERE event='plans_view' AND coalesce(trafego,'real')='real'),(SELECT min(viewed_at) FROM public.user_page_views WHERE path IN ('/planos','/dashboard/planos')))
   UNION ALL SELECT 'pagamento',least((SELECT min(created_at) FROM public.landing_events WHERE event='checkout_open' AND coalesce(trafego,'real')='real'),(SELECT min(created_at) FROM public.subscriptions))
 )
 SELECT jsonb_build_object('atualizado_em',now(),
 'telas',(SELECT jsonb_agg(jsonb_build_object('id',n.id,'chegaram',n.chegaram,'passaram',n.passaram,'sairam',n.sairam,'vistas',n.vistas,'medicao_desde',m.desde) ORDER BY n.ord) FROM numeros n JOIN medicoes m ON m.tela=n.id),
 'pagaram',(SELECT count(*) FROM progresso WHERE pagou),'reembolsaram',(SELECT count(*) FROM progresso WHERE reembolsou),
 'qualidade',jsonb_build_object(
   'robos',(SELECT count(*) FROM visitas WHERE tipo='automatico' AND (p_device IS NULL OR device=p_device)),
   'internos',(SELECT count(*) FROM visitas WHERE tipo='interno' AND (p_device IS NULL OR device=p_device)),
   'ja_clientes',(SELECT count(*) FROM candidatos WHERE (ja_cliente OR login_antigo) AND (p_device IS NULL OR device=p_device)),
   'sem_identificador',(SELECT count(*) FROM visitas WHERE tipo='real' AND public.fluxo_uuid(visitor_id) IS NULL AND (p_device IS NULL OR device=p_device)),
   'contas_criadas',(SELECT count(*) FROM public.profiles WHERE created_at>=p_from AND created_at<p_to AND NOT coalesce(is_admin,false)),
   'contas_ligadas',(SELECT count(DISTINCT user_id) FROM coorte WHERE conta_em>=p_from AND conta_em<p_to),
   'assinaturas_pagas',(SELECT count(*) FROM pagantes WHERE pago_em>=p_from AND pago_em<p_to),
   'assinaturas_pagas_ligadas',(SELECT count(*) FROM pagantes p WHERE p.pago_em>=p_from AND p.pago_em<p_to AND EXISTS(SELECT 1 FROM coorte c WHERE c.user_id=p.user_id AND c.created_at<=p.pago_em)),
   'pelo_google',(SELECT count(*) FROM coorte c WHERE c.signup_source ~* 'google' OR EXISTS(SELECT 1 FROM eventos e WHERE e.pessoa=c.pessoa AND e.event='signup_google_click')),
   'visitantes_com_varias_contas',(SELECT count(*) FROM candidatos WHERE compartilhado AND (p_device IS NULL OR device=p_device)),
   'periodo_mistura_fluxo_antigo',p_from<'2026-12-30 16:00:00+00'::timestamptz
 )) INTO v_result;
 RETURN v_result;
END $flow$;
REVOKE ALL ON FUNCTION public.admin_fluxo_telas(timestamptz,timestamptz,text,text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_fluxo_telas(timestamptz,timestamptz,text,text[]) TO authenticated;
