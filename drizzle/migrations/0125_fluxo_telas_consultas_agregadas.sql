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
 bool_or(e.error IS NOT NULL AND e.event<>'refund.confirmed') AS erro
 FROM unicos u JOIN eventos e ON e.id=u.id GROUP BY u.sid
)
SELECT s.id,s.user_id,coalesce(e.quando,s.origin_paid_at,s.created_at),
 s.status='refunded' OR coalesce(e.reembolsado,false),CASE WHEN e.quando IS NOT NULL THEN 'webhook' ELSE 'status' END
FROM elegiveis s LEFT JOIN evidencias e ON e.sid=s.id
WHERE (e.quando IS NOT NULL OR (s.status IN ('active','paid') AND coalesce(s.amount,0)>0 AND NOT coalesce(e.erro,false)))
 AND coalesce(e.quando,s.origin_paid_at,s.created_at)<=now();
$pay$;
ALTER POLICY visitor_accounts_admin_read ON public.visitor_accounts USING ((SELECT public.is_admin((SELECT auth.uid()))));
CREATE OR REPLACE FUNCTION public.admin_fluxo_telas(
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

-- Planos de execução mostraram leitura extensa de eventos sem conta e busca da primeira tela de planos por filtro.
CREATE INDEX landing_events_account_created_idx ON public.landing_events(user_id,created_at) INCLUDE(visitor_id,event,trafego) WHERE user_id IS NOT NULL;
CREATE INDEX user_page_views_plans_date_idx ON public.user_page_views(viewed_at,user_id) WHERE path IN ('/planos','/dashboard/planos');
