-- signup_start deixa de provar "Criar conta" depois do primeiro signup_form_view real,
-- e a falha ao gravar o vínculo visitante/conta não impede mais a gravação do evento.
CREATE OR REPLACE FUNCTION public.admin_fluxo_telas(
 p_from timestamptz,p_to timestamptz,p_device text DEFAULT NULL,
 p_telas text[] DEFAULT ARRAY['landing','email','conta','planos','pagamento'])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public SET enable_nestloop=off AS $flow$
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
 ), perfis_ligados AS MATERIALIZED (
   SELECT l.visitor_id,p.user_id,p.created_at,p.signup_source,p.is_admin
   FROM ligacoes l JOIN public.profiles p ON p.user_id=l.user_id
 ), contas_por_visita AS MATERIALIZED (
   SELECT f.vid,
     (array_agg(p.user_id ORDER BY p.created_at,p.user_id) FILTER(WHERE p.created_at>=f.created_at AND p.created_at<=now()))[1] AS user_id,
     (array_agg(p.created_at ORDER BY p.created_at,p.user_id) FILTER(WHERE p.created_at>=f.created_at AND p.created_at<=now()))[1] AS conta_em,
     (array_agg(p.signup_source ORDER BY p.created_at,p.user_id) FILTER(WHERE p.created_at>=f.created_at AND p.created_at<=now()))[1] AS signup_source,
     coalesce(bool_or(p.created_at<f.created_at OR coalesce(p.is_admin,false)),false) AS ja_cliente,
     count(DISTINCT p.user_id)>1 AS compartilhado
   FROM primeiras f LEFT JOIN perfis_ligados p ON p.visitor_id=f.vid GROUP BY f.vid
 ), candidatos AS MATERIALIZED (
   SELECT f.*,a.user_id,a.conta_em,a.signup_source,
     a.ja_cliente OR EXISTS(SELECT 1 FROM public.landing_events e JOIN public.profiles p ON p.user_id=e.user_id WHERE e.visitor_id=f.visitor_id AND e.created_at<f.created_at) AS ja_cliente,
     EXISTS(SELECT 1 FROM public.landing_events e WHERE e.visitor_id=f.visitor_id AND e.created_at>=f.created_at AND e.created_at<=now() AND e.event='login_success') AND a.user_id IS NULL AS login_antigo,
     a.compartilhado
   FROM primeiras f JOIN contas_por_visita a ON a.vid=f.vid
 ),
 pessoas AS MATERIALIZED (
   SELECT DISTINCT ON (coalesce(user_id::text,vid::text)) coalesce(user_id::text,vid::text) AS pessoa,
     vid,visitor_id,user_id,created_at,device,conta_em,signup_source
   FROM candidatos WHERE NOT ja_cliente AND NOT login_antigo
   ORDER BY coalesce(user_id::text,vid::text),created_at,vid
 ), coorte AS MATERIALIZED (
   SELECT * FROM pessoas WHERE p_device IS NULL OR device=p_device
 ), ligacoes_unicas AS MATERIALIZED (
   SELECT visitor_id,min(user_id::text) AS pessoa FROM ligacoes GROUP BY visitor_id HAVING count(DISTINCT user_id)=1
 ), visitantes_pessoa AS MATERIALIZED (
   SELECT coalesce(user_id::text,vid::text) AS pessoa,visitor_id FROM candidatos
   WHERE NOT ja_cliente AND NOT login_antigo AND coalesce(user_id::text,vid::text) IN(SELECT pessoa FROM coorte)
   UNION SELECT pessoa,visitor_id::text FROM ligacoes_unicas WHERE pessoa IN(SELECT pessoa FROM coorte)
 ),
 eventos AS MATERIALIZED (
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
 ), primeiro_form_view AS MATERIALIZED (
   -- signup_start dispara ao digitar o e-mail: só prova "conta" antes de signup_form_view existir.
   SELECT min(created_at) AS desde FROM public.landing_events
   WHERE event='signup_form_view' AND coalesce(trafego,'real')='real'
 ), provas AS MATERIALIZED (
   SELECT c.pessoa,'landing'::text AS tela,c.created_at AS quando FROM coorte c
   UNION SELECT pessoa,'email',created_at FROM eventos WHERE event='signup_view' OR event LIKE 'signup_%'
   UNION SELECT pessoa,'conta',created_at FROM eventos
     WHERE event IN ('signup_form_view','signup_submit','signup_success')
        OR (event='signup_start' AND created_at < coalesce((SELECT desde FROM primeiro_form_view),'infinity'::timestamptz))
   UNION SELECT pessoa,'planos',created_at FROM eventos WHERE event='plans_view'
   UNION SELECT pessoa,'pagamento',created_at FROM eventos WHERE event='checkout_open'
   UNION SELECT pessoa,'conta',conta_em FROM coorte WHERE user_id IS NOT NULL
   UNION SELECT c.pessoa,'planos',v.viewed_at FROM coorte c JOIN public.user_page_views v ON v.user_id=c.user_id
     WHERE v.path IN ('/planos','/dashboard/planos') AND v.viewed_at>=c.created_at AND v.viewed_at<=now()
   UNION SELECT c.pessoa,'pagamento',s.created_at FROM coorte c JOIN public.subscriptions s ON s.user_id=c.user_id
     WHERE s.created_at>=c.created_at AND s.created_at<=now()
 ), etapas AS (SELECT t.id,t.ord::int AS ord FROM unnest(p_telas) WITH ORDINALITY t(id,ord)),
 alcance AS MATERIALIZED (
   SELECT p.pessoa,max(t.ord) AS ultima FROM provas p JOIN etapas t ON t.id=p.tela GROUP BY p.pessoa
 ), progresso AS MATERIALIZED (
   SELECT c.pessoa,c.user_id,
     greatest(coalesce(a.ultima,0),CASE WHEN pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at THEN cardinality(p_telas) ELSE 0 END) AS ultima,
     pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at AS pagou,
     pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at AND pg.reembolsado AS reembolsou
   FROM coorte c LEFT JOIN alcance a ON a.pessoa=c.pessoa LEFT JOIN pagantes pg ON pg.user_id=c.user_id
 ),
 numeros AS (
   SELECT t.id,t.ord,count(p.pessoa) FILTER(WHERE p.ultima>=t.ord) AS chegaram,
     count(p.pessoa) FILTER(WHERE p.ultima>t.ord OR (t.ord=cardinality(p_telas) AND p.pagou)) AS passaram,
     count(p.pessoa) FILTER(WHERE p.ultima=t.ord AND NOT p.pagou) AS sairam,
     (SELECT count(DISTINCT pr.pessoa) FROM provas pr WHERE pr.tela=t.id) AS vistas
   FROM etapas t LEFT JOIN progresso p ON true GROUP BY t.id,t.ord
 ), medicoes AS (
   SELECT 'landing'::text AS tela,min(created_at) AS desde FROM public.landing_events WHERE event='landing_view' AND coalesce(trafego,'real')='real'
   UNION ALL SELECT 'email',min(created_at) FROM public.landing_events WHERE (event='signup_view' OR event LIKE 'signup_%') AND coalesce(trafego,'real')='real'
   UNION ALL SELECT 'conta',least((SELECT min(created_at) FROM public.landing_events WHERE event IN ('signup_form_view','signup_submit','signup_success') AND coalesce(trafego,'real')='real'),(SELECT min(created_at) FROM public.profiles WHERE NOT coalesce(is_admin,false)))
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
      -- O vínculo é complementar: falha aqui (ex.: conta ainda sem perfil) não perde o evento.
      BEGIN
        INSERT INTO public.visitor_accounts(visitor_id,user_id,first_linked_at,source)
        VALUES(v_visitor,v_user,now(),'rpc') ON CONFLICT(visitor_id,user_id) DO NOTHING;
      EXCEPTION WHEN query_canceled THEN NULL;
        WHEN OTHERS THEN NULL;
      END;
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
      -- O vínculo é complementar: falha aqui (ex.: conta ainda sem perfil) não perde o evento.
      BEGIN
        INSERT INTO public.visitor_accounts(visitor_id,user_id,first_linked_at,source)
        VALUES(v_visitor,v_user,now(),'rpc') ON CONFLICT(visitor_id,user_id) DO NOTHING;
      EXCEPTION WHEN query_canceled THEN NULL;
        WHEN OTHERS THEN NULL;
      END;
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
