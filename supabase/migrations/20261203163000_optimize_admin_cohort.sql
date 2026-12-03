-- Covering indexes avoid reading large event payloads for long date windows.
CREATE INDEX IF NOT EXISTS user_page_views_cohort_catalog_idx
  ON public.user_page_views (viewed_at, user_id) INCLUDE (device)
  WHERE path LIKE '/dashboard/catalogo%';
CREATE INDEX IF NOT EXISTS mobile_home_events_cohort_range_idx
  ON public.mobile_home_events (created_at, user_id)
  INCLUDE (event_name, detail, device, browser_kind)
  WHERE event_name IN ('home_view','product_detail_view','import_flow_open','product_detail_action',
    'ml_connect_open','ml_connect_result','import_flow_advance','plans_open','plan_checkout_clicked','publish_result');
CREATE INDEX IF NOT EXISTS landing_events_cohort_range_idx
  ON public.landing_events (created_at)
  INCLUDE (visitor_id, event, device, browser_kind, origem, referrer)
  WHERE event = 'landing_view' OR event LIKE 'cta_%signup%' OR event IN ('cta_primary_click','cta_offer_click');

-- Rastreio admin: preserve signatures, labels, time windows and historical visitor matches.
-- Existing profiles/date, mobile/user/date, page_views/user/date, publication/user/date
-- and session indexes already cover their filters; these RPCs do not read sessions.
CREATE INDEX IF NOT EXISTS landing_events_landing_visitor_idx
  ON public.landing_events (visitor_id) WHERE event = 'landing_view';
CREATE INDEX IF NOT EXISTS landing_events_onboarding_visitor_idx
  ON public.landing_events (visitor_id) WHERE event = 'onboarding_complete';
CREATE INDEX IF NOT EXISTS landing_events_onboarding_created_idx
  ON public.landing_events (created_at) WHERE event LIKE 'onboarding%';

CREATE OR REPLACE FUNCTION public.rpc_admin_cohort_funnel(p_days integer DEFAULT 30, p_offset_days integer DEFAULT 0, p_origem text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_browser text DEFAULT NULL::text)
 RETURNS TABLE(ordem integer, etapa text, definicao text, pessoas bigint, nao_precisava bigint, medicao_desde timestamp with time zone)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH adm AS (SELECT public.is_admin(auth.uid()) AS ok),
per AS (
  SELECT (now() - make_interval(days => greatest(p_days,1) + greatest(coalesce(p_offset_days,0),0))) AS ini,
         (now() - make_interval(days => greatest(coalesce(p_offset_days,0),0))) AS fim
),
src AS (
  SELECT
    (SELECT min(created_at) FROM public.landing_events WHERE event = 'landing_view') AS landing_ini,
    (SELECT min(created_at) FROM public.landing_events WHERE event LIKE 'onboarding%') AS onb_ini,
    (SELECT min(created_at) FROM public.mobile_home_events) AS app_ini
),
le AS (
  SELECT e.visitor_id, e.event FROM public.landing_events e, per, adm
  WHERE adm.ok AND e.created_at >= per.ini AND e.created_at < per.fim
    AND (e.event = 'landing_view' OR e.event LIKE 'cta_%signup%' OR e.event IN ('cta_primary_click','cta_offer_click'))
    AND (p_device IS NULL OR e.device = p_device)
    AND (p_origem IS NULL OR coalesce(nullif(e.origem,''), nullif(e.referrer,''), 'direto') ILIKE '%'||p_origem||'%')
    AND (p_browser IS NULL OR coalesce(e.browser_kind,'normal') = p_browser)
),
-- Coorte: contas criadas DENTRO do período, sem assinatura paga anterior ao período.
coorte AS MATERIALIZED (
  SELECT p.user_id, p.visitor_id, p.onboarding_completed
  FROM public.profiles p, per, adm
  WHERE adm.ok AND p.user_id IS NOT NULL
    AND p.created_at >= per.ini AND p.created_at < per.fim
    AND (p_origem IS NULL OR coalesce(nullif(p.utm_source,''), nullif(p.signup_source,''), 'direto') ILIKE '%'||p_origem||'%')
    AND NOT EXISTS (
      SELECT 1 FROM public.subscriptions s, per p2
      WHERE s.user_id = p.user_id AND s.status IN ('active','paid') AND s.created_at < p2.ini
    )
),
ev AS MATERIALIZED (
  SELECT m.user_id,
    bool_or(m.event_name = 'home_view') AS home_view,
    bool_or(m.event_name = 'product_detail_view') AS product_detail_view,
    bool_or(m.event_name = 'import_flow_open' OR (m.event_name = 'product_detail_action' AND m.detail LIKE 'publish%')) AS publish_clicked,
    bool_or(m.event_name = 'ml_connect_open') AS ml_connect_open,
    bool_or(m.event_name = 'ml_connect_result' AND m.detail = 'success') AS ml_success,
    bool_or(m.event_name = 'import_flow_advance' AND m.detail IN ('2_to_3','3_to_4')) AS review_advance,
    bool_or(m.event_name = 'plans_open') AS plans_open,
    bool_or(m.event_name = 'plan_checkout_clicked') AS plan_checkout_clicked,
    bool_or(m.event_name = 'publish_result' AND m.detail IN ('success','partial')) AS publish_success
  FROM public.mobile_home_events m JOIN coorte c ON c.user_id = m.user_id CROSS JOIN per
  WHERE m.created_at >= per.ini AND m.created_at < per.fim
    AND (p_device IS NULL OR m.device IS NULL OR m.device = p_device)
    AND (p_browser IS NULL OR coalesce(m.browser_kind,'normal') = p_browser)
    AND m.event_name IN ('home_view','product_detail_view','import_flow_open','product_detail_action',
      'ml_connect_open','ml_connect_result','import_flow_advance','plans_open','plan_checkout_clicked','publish_result')
  GROUP BY m.user_id
),
pv AS (
  SELECT v.user_id FROM public.user_page_views v JOIN coorte c ON c.user_id = v.user_id CROSS JOIN per
  WHERE v.viewed_at >= per.ini AND v.viewed_at < per.fim
    AND (p_device IS NULL OR v.device IS NULL OR v.device = p_device)
    AND v.path LIKE '/dashboard/catalogo%'
),
-- quem já tinha Mercado Livre ligado antes do período (não precisa conectar de novo)
ja_ml AS (
  SELECT count(DISTINCT i.user_id) n
  FROM public.user_integrations i, per
  WHERE i.platform = 'mercadolivre' AND i.created_at < per.ini
    AND i.user_id IN (SELECT user_id FROM coorte)
)
SELECT 1, 'Visitou a landing', 'Visitantes diferentes que abriram a página inicial no período',
  (SELECT count(DISTINCT visitor_id) FROM le WHERE event = 'landing_view'), 0::bigint,
  (SELECT greatest(per.ini, coalesce(src.landing_ini, per.ini)) FROM per, src)
UNION ALL SELECT 2, 'Clicou em criar conta', 'Visitante que tocou em algum botão de criar conta na landing',
  (SELECT count(DISTINCT visitor_id) FROM le WHERE event LIKE 'cta_%signup%' OR event IN ('cta_primary_click','cta_offer_click')), 0::bigint,
  (SELECT greatest(per.ini, coalesce(src.landing_ini, per.ini)) FROM per, src)
UNION ALL SELECT 3, 'Conta criada', 'Contas novas criadas no período (a coorte deste funil)',
  (SELECT count(*) FROM coorte), 0::bigint, (SELECT ini FROM per)
UNION ALL SELECT 4, 'Onboarding concluído', 'Concluiu as perguntas iniciais (evento de conclusão ou marca no perfil)',
  (SELECT count(DISTINCT c.user_id) FROM coorte c
    WHERE c.onboarding_completed
       OR EXISTS (SELECT 1 FROM public.landing_events e WHERE e.event = 'onboarding_complete' AND e.visitor_id = c.visitor_id AND nullif(c.visitor_id,'') IS NOT NULL)),
  0::bigint, (SELECT greatest(per.ini, coalesce(src.onb_ini, per.ini)) FROM per, src)
UNION ALL SELECT 5, 'Viu o catálogo', 'Abriu a home ou a lista de produtos',
  (SELECT count(DISTINCT u) FROM (SELECT user_id u FROM ev WHERE home_view UNION SELECT user_id FROM pv) s),
  0::bigint, (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 6, 'Viu um produto', 'Abriu a tela de detalhes de um produto',
  (SELECT count(DISTINCT user_id) FROM ev WHERE product_detail_view), 0::bigint,
  (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 7, 'Clicou em publicar', 'Tocou no botão de publicar/importar o produto',
  (SELECT count(DISTINCT user_id) FROM ev WHERE publish_clicked),
  0::bigint, (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 8, 'Começou a conexão com o Mercado Livre', 'Abriu a tela de conectar a conta. Quem já estava conectado não precisava passar por aqui.',
  (SELECT count(DISTINCT user_id) FROM ev WHERE ml_connect_open), (SELECT n FROM ja_ml),
  (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 9, 'Conectou o Mercado Livre', 'Conexão concluída com sucesso no fluxo',
  (SELECT count(DISTINCT user_id) FROM ev WHERE ml_success), (SELECT n FROM ja_ml),
  (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 10, 'Concluiu a revisão do anúncio', 'Avançou da revisão para a etapa seguinte',
  (SELECT count(DISTINCT user_id) FROM ev WHERE review_advance),
  0::bigint, (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 11, 'Viu a página de planos', 'Abriu a tela de planos. Quem já assinava não precisava ver.',
  (SELECT count(DISTINCT user_id) FROM ev WHERE plans_open),
  (SELECT count(DISTINCT s.user_id) FROM public.subscriptions s, per WHERE s.status IN ('active','paid') AND s.created_at < per.ini AND s.user_id IN (SELECT user_id FROM coorte)),
  (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 12, 'Iniciou o pagamento', 'Clicou para pagar um plano',
  (SELECT count(DISTINCT user_id) FROM ev WHERE plan_checkout_clicked), 0::bigint,
  (SELECT greatest(per.ini, coalesce(src.app_ini, per.ini)) FROM per, src)
UNION ALL SELECT 13, 'Pagamento confirmado', 'Assinatura paga registrada no período, para gente da coorte',
  (SELECT count(DISTINCT s.user_id) FROM public.subscriptions s, per
    WHERE s.status IN ('active','paid') AND coalesce(s.updated_at, s.created_at) >= per.ini AND coalesce(s.updated_at, s.created_at) < per.fim
      AND s.user_id IN (SELECT user_id FROM coorte)),
  0::bigint, (SELECT ini FROM per)
UNION ALL SELECT 14, 'Mercado Livre conectado', 'Tem conta do Mercado Livre ligada à Velo (não mede aptidão a vender)',
  (SELECT count(DISTINCT i.user_id) FROM public.user_integrations i, per
    WHERE i.platform = 'mercadolivre' AND i.created_at < per.fim AND i.user_id IN (SELECT user_id FROM coorte)),
  0::bigint, (SELECT ini FROM per)
UNION ALL SELECT 15, 'Anúncio publicado', 'Publicou de fato no Mercado Livre — é a prova real de que a conta vende',
  (SELECT count(DISTINCT u) FROM (
     SELECT user_id u FROM ev WHERE publish_success
     UNION
     SELECT p.user_id FROM public.user_publications p, per
      WHERE p.created_at >= per.ini AND p.created_at < per.fim AND p.user_id IN (SELECT user_id FROM coorte)
   ) s),
  0::bigint, (SELECT ini FROM per)
ORDER BY 1;
$function$;

CREATE OR REPLACE FUNCTION public.rpc_admin_cohort_entry(p_days integer DEFAULT 30, p_offset_days integer DEFAULT 0)
 RETURNS TABLE(total bigint, via_landing bigint, direto bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
WITH adm AS (SELECT public.is_admin(auth.uid()) AS ok),
per AS (
  SELECT (now() - make_interval(days => greatest(p_days,1) + greatest(coalesce(p_offset_days,0),0))) AS ini,
         (now() - make_interval(days => greatest(coalesce(p_offset_days,0),0))) AS fim
),
coorte AS (
  SELECT p.user_id, p.visitor_id FROM public.profiles p, per, adm
  WHERE adm.ok AND p.user_id IS NOT NULL AND p.created_at >= per.ini AND p.created_at < per.fim
),
classified AS MATERIALIZED (
  SELECT nullif(c.visitor_id,'') IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.landing_events e
    WHERE e.visitor_id = c.visitor_id AND e.event = 'landing_view'
  ) AS via_landing
  FROM coorte c
)
SELECT count(*), count(*) FILTER (WHERE via_landing), count(*) FILTER (WHERE NOT via_landing)
FROM classified;
$function$;
