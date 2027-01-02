-- 0135: a lousa do Trackeamento conta todas as telas do caminho, e não só as cinco primeiras.
-- Só troca a função de leitura admin_fluxo_telas (mesma assinatura). Nenhuma tabela, policy ou dado muda.
CREATE OR REPLACE FUNCTION public.admin_fluxo_telas(
 p_from timestamptz,p_to timestamptz,p_device text DEFAULT NULL,
 p_telas text[] DEFAULT ARRAY['landing','email','conta','planos','pagamento'])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public SET enable_nestloop=off AS $flow$
DECLARE
 v_result jsonb;
 -- Telas que todo mundo atravessa: chegar a uma delas prova as obrigatórias anteriores.
 v_obrigatorias constant text[] := ARRAY['landing','email','conta','planos','pagamento'];
 -- Desde quando quem está sem plano configura o anúncio antes de ver os planos.
 v_publicar_antes constant timestamptz := '2027-01-02 05:30:00+00';
 -- Posição do pagamento na lista; o que vem depois só conta para quem pagou.
 v_pagar int;
BEGIN
 IF NOT coalesce(public.is_admin(auth.uid()),false) THEN RAISE EXCEPTION 'Acesso restrito a administradores' USING ERRCODE='42501'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from>p_to THEN RAISE EXCEPTION 'Período inválido'; END IF;
 IF p_device IS NOT NULL AND p_device NOT IN ('mobile','desktop') THEN RAISE EXCEPTION 'Aparelho inválido: use mobile ou desktop'; END IF;
 IF p_telas IS NULL OR cardinality(p_telas)=0 OR EXISTS(SELECT 1 FROM unnest(p_telas) t WHERE t IS NULL OR NOT (t = ANY(v_obrigatorias) OR t ~ '^quiz-[A-Za-z0-9_]{1,40}$' OR t IN ('boas-vindas','guia-mercado-livre','inicio','catalogo','produto','publicar-detalhes','publicar-revisao','publicar-conexao','publicar-final'))) THEN
   RAISE EXCEPTION 'Tela desconhecida'; END IF;
 IF cardinality(p_telas)<>(SELECT count(DISTINCT t) FROM unnest(p_telas)t) THEN RAISE EXCEPTION 'Telas repetidas não são permitidas'; END IF;
 v_pagar := coalesce(array_position(p_telas,'pagamento'),cardinality(p_telas));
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
   SELECT c.pessoa,e.event,e.detail,e.device,e.created_at FROM coorte c JOIN visitantes_pessoa vp ON vp.pessoa=c.pessoa
   JOIN public.landing_events e ON e.visitor_id=vp.visitor_id
   WHERE e.created_at>=c.created_at AND e.created_at<=now() AND coalesce(e.trafego,'real')='real'
     AND (e.user_id IS NULL OR e.user_id=c.user_id)
   UNION SELECT c.pessoa,e.event,e.detail,e.device,e.created_at FROM coorte c JOIN public.landing_events e ON e.user_id=c.user_id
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
 ), quiz AS MATERIALIZED (
   -- O quiz cobre o painel: página aberta por baixo dele não prova que a pessoa a viu.
   SELECT pessoa,min(created_at) FILTER(WHERE event='onboarding_view') AS abriu,
     min(created_at) FILTER(WHERE event='onboarding_complete' OR (event='onboarding_skip' AND detail='ver_catalogo')) AS fechou
   FROM eventos WHERE event IN ('onboarding_view','onboarding_complete','onboarding_skip') GROUP BY pessoa
 ), paginas AS MATERIALIZED (
   SELECT c.pessoa,v.path,v.viewed_at FROM coorte c JOIN public.user_page_views v ON v.user_id=c.user_id
   LEFT JOIN quiz q ON q.pessoa=c.pessoa
   WHERE (v.path='/dashboard' OR v.path='/dashboard/catalogo' OR v.path LIKE '/dashboard/catalogo/_%')
     AND v.viewed_at>=c.created_at AND v.viewed_at<=now()
     AND (q.abriu IS NULL OR v.viewed_at<q.abriu-interval '30 seconds' OR v.viewed_at>=q.fechou-interval '10 seconds')
 ), publicacao AS MATERIALIZED (
   SELECT c.pessoa,m.event_name,m.detail,m.created_at,
     coalesce(pg.pago_em>=c.created_at AND m.created_at>=pg.pago_em,false) AS depois_de_pagar
   FROM coorte c JOIN public.mobile_home_events m ON m.user_id=c.user_id LEFT JOIN pagantes pg ON pg.user_id=c.user_id
   WHERE m.created_at>=c.created_at AND m.created_at<=now()
     AND m.event_name IN ('import_flow_open','import_flow_step','ml_connect_open','publish_result','pending_publication_published')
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
   UNION SELECT pessoa,'boas-vindas',created_at FROM eventos WHERE event='onboarding_view'
   UNION SELECT pessoa,'quiz-'||detail,created_at FROM eventos WHERE event='onboarding_question_view'
   UNION SELECT pessoa,'guia-mercado-livre',created_at FROM eventos WHERE event='onboarding_ml_guide'
   -- Fim do quiz cai no Início; quem pula também, no celular (no computador vai ao catálogo).
   UNION SELECT pessoa,'inicio',created_at FROM eventos
     WHERE event='onboarding_complete' OR (event='onboarding_skip' AND detail='ver_catalogo' AND device='mobile')
   UNION SELECT pessoa,CASE WHEN path='/dashboard' THEN 'inicio' WHEN path='/dashboard/catalogo' THEN 'catalogo' ELSE 'produto' END,viewed_at FROM paginas
   UNION SELECT pessoa,'publicar-detalhes',created_at FROM publicacao
     WHERE NOT depois_de_pagar AND created_at>=v_publicar_antes AND (event_name='import_flow_open' OR (event_name='import_flow_step' AND detail='1'))
   UNION SELECT pessoa,'publicar-revisao',created_at FROM publicacao
     WHERE NOT depois_de_pagar AND created_at>=v_publicar_antes AND event_name='import_flow_step' AND detail='3'
   UNION SELECT pessoa,'publicar-conexao',created_at FROM publicacao
     WHERE depois_de_pagar AND (event_name='ml_connect_open' OR (event_name='import_flow_step' AND detail='2'))
   UNION SELECT pessoa,'publicar-final',created_at FROM publicacao
     WHERE depois_de_pagar AND (event_name IN ('publish_result','pending_publication_published') OR (event_name='import_flow_step' AND detail='3'))
 ), publicaram AS MATERIALIZED (
   SELECT DISTINCT pessoa FROM publicacao WHERE depois_de_pagar
     AND (event_name='pending_publication_published' OR (event_name='publish_result' AND detail IN ('success','partial')))
 ), etapas AS (SELECT t.id,t.ord::int AS ord FROM unnest(p_telas) WITH ORDINALITY t(id,ord)),
 alcance AS MATERIALIZED (
   SELECT p.pessoa,max(t.ord) FILTER(WHERE t.ord<=v_pagar) AS ultima,max(t.ord) FILTER(WHERE t.ord>v_pagar) AS ultima_pago
   FROM provas p JOIN etapas t ON t.id=p.tela GROUP BY p.pessoa
 ), vistas AS MATERIALIZED (
   SELECT DISTINCT p.pessoa,t.ord FROM provas p JOIN etapas t ON t.id=p.tela
 ), progresso AS MATERIALIZED (
   SELECT c.pessoa,c.user_id,
     greatest(coalesce(a.ultima,0),CASE WHEN pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at THEN v_pagar ELSE 0 END) AS ultima,
     coalesce(a.ultima_pago,0) AS ultima_pago,EXISTS(SELECT 1 FROM publicaram pb WHERE pb.pessoa=c.pessoa) AS publicou,
     pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at AS pagou,
     pg.user_id IS NOT NULL AND pg.pago_em>=c.created_at AND pg.reembolsado AS reembolsou
   FROM coorte c LEFT JOIN alcance a ON a.pessoa=c.pessoa LEFT JOIN pagantes pg ON pg.user_id=c.user_id
 ),
 numeros AS (
   -- Obrigatória: chegou quem foi até ela ou além. As outras dá para pular: chegou quem viu.
   SELECT t.id,t.ord,
     count(p.pessoa) FILTER(WHERE CASE WHEN t.ord<=v_pagar AND t.id=ANY(v_obrigatorias) THEN p.ultima>=t.ord ELSE vi.pessoa IS NOT NULL END) AS chegaram,
     count(p.pessoa) FILTER(WHERE CASE
       WHEN t.ord=v_pagar THEN p.pagou
       WHEN t.ord<v_pagar THEN p.ultima>t.ord AND (t.id=ANY(v_obrigatorias) OR vi.pessoa IS NOT NULL)
       ELSE vi.pessoa IS NOT NULL AND (p.ultima_pago>t.ord OR p.publicou) END) AS passaram,
     count(p.pessoa) FILTER(WHERE CASE
       WHEN t.ord<=v_pagar THEN p.ultima=t.ord AND NOT p.pagou
       ELSE vi.pessoa IS NOT NULL AND p.ultima_pago=t.ord AND NOT p.publicou END) AS sairam,
     count(vi.pessoa) AS vistas
   FROM etapas t LEFT JOIN progresso p ON true LEFT JOIN vistas vi ON vi.pessoa=p.pessoa AND vi.ord=t.ord GROUP BY t.id,t.ord
 ), medicoes AS (
   SELECT 'landing'::text AS tela,min(created_at) AS desde FROM public.landing_events WHERE event='landing_view' AND coalesce(trafego,'real')='real'
   UNION ALL SELECT 'email',min(created_at) FROM public.landing_events WHERE (event='signup_view' OR event LIKE 'signup_%') AND coalesce(trafego,'real')='real'
   UNION ALL SELECT 'conta',least((SELECT min(created_at) FROM public.landing_events WHERE event IN ('signup_form_view','signup_submit','signup_success') AND coalesce(trafego,'real')='real'),(SELECT min(created_at) FROM public.profiles WHERE NOT coalesce(is_admin,false)))
   UNION ALL SELECT 'planos',least((SELECT min(created_at) FROM public.landing_events WHERE event='plans_view' AND coalesce(trafego,'real')='real'),(SELECT min(viewed_at) FROM public.user_page_views WHERE path IN ('/planos','/dashboard/planos')))
   UNION ALL SELECT 'pagamento',least((SELECT min(created_at) FROM public.landing_events WHERE event='checkout_open' AND coalesce(trafego,'real')='real'),(SELECT min(created_at) FROM public.subscriptions))
 )
 SELECT jsonb_build_object('atualizado_em',now(),
 'telas',(SELECT jsonb_agg(jsonb_build_object('id',n.id,'chegaram',n.chegaram,'passaram',n.passaram,'sairam',n.sairam,'vistas',n.vistas,'medicao_desde',m.desde) ORDER BY n.ord) FROM numeros n LEFT JOIN medicoes m ON m.tela=n.id),
 'pagaram',(SELECT count(*) FROM progresso WHERE pagou),'reembolsaram',(SELECT count(*) FROM progresso WHERE reembolsou),
 'publicaram',(SELECT count(*) FROM progresso WHERE publicou),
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
