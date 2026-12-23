ALTER TABLE public.landing_events
  ADD COLUMN IF NOT EXISTS trafego text
  CHECK (trafego IS NULL OR trafego IN ('real','automatico','interno'));

COMMENT ON COLUMN public.landing_events.trafego IS
  'Tipo do acesso: real, automatico (robô/navegador automatizado) ou interno (teste da equipe). NULL = registro anterior à separação.';

CREATE INDEX IF NOT EXISTS landing_events_visitor_idx ON public.landing_events (visitor_id);

-- Decide o tipo do acesso: o que o navegador informou, reforçado pelo user-agent visto no servidor.
CREATE OR REPLACE FUNCTION public.landing_tipo_trafego(p_trafego text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $function$
DECLARE
  v_ua text := '';
BEGIN
  IF p_trafego IN ('automatico','interno') THEN
    RETURN p_trafego;
  END IF;
  BEGIN
    v_ua := coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'user-agent', '');
  EXCEPTION WHEN OTHERS THEN
    v_ua := '';
  END;
  IF v_ua ~* '(bot/|googlebot|bingbot|crawler|spider|headlesschrome|lighthouse|pagespeed|playwright|puppeteer|selenium|phantomjs|gtmetrix|pingdom|uptimerobot|statuscake|datadog)' THEN
    RETURN 'automatico';
  END IF;
  RETURN 'real';
END;
$function$;

REVOKE ALL ON FUNCTION public.landing_tipo_trafego(text) FROM PUBLIC, anon, authenticated;

DROP FUNCTION IF EXISTS public.rpc_landing_track(text, text, text, text, text, text, text, text);

CREATE FUNCTION public.rpc_landing_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_utm_medium text DEFAULT NULL::text, p_utm_campaign text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_trafego text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_event NOT IN (
    'landing_view','cta_offer_click','cta_header_login_click','cta_hero_signup_click',
    'cta_how_it_works_click','cta_sticky_signup_click','cta_steps_signup_click',
    'cta_profit_signup_click','cta_final_signup_click','cta_primary_click',
    'how_it_works_click','login_link_click'
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.landing_events (event, visitor_id, device, referrer, origem, utm_medium, utm_campaign, browser_kind, trafego)
  VALUES (p_event, left(coalesce(p_visitor_id,''),64), left(coalesce(p_device,''),20),
          left(coalesce(p_referrer,''),300), left(nullif(p_origem,''),80),
          left(nullif(p_utm_medium,''),80), left(nullif(p_utm_campaign,''),80),
          left(nullif(p_browser,''),20), public.landing_tipo_trafego(p_trafego));
  RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_landing_track(text, text, text, text, text, text, text, text, text) TO anon, authenticated;

DROP FUNCTION IF EXISTS public.rpc_signup_track(text, text, text, text, text, text, text);

CREATE FUNCTION public.rpc_signup_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_detail text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_browser text DEFAULT NULL::text, p_trafego text DEFAULT NULL::text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF p_event NOT IN (
    'signup_view','signup_start','signup_submit','signup_success','signup_error',
    'signup_google_click','signup_inapp_browser','login_submit','login_success','login_error',
    'onboarding_view','onboarding_start','onboarding_question_view','onboarding_answer',
    'onboarding_skip','onboarding_back','onboarding_complete','onboarding_ml_guide',
    'onboarding_first_product_view',
    'vender_etapa','vender_vsl','vender_plano'
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.landing_events (event, visitor_id, device, referrer, detail, origem, browser_kind, trafego)
  VALUES (p_event, left(coalesce(p_visitor_id,''),64), left(coalesce(p_device,''),20),
          left(coalesce(p_referrer,''),300), left(coalesce(p_detail,''),120),
          left(nullif(p_origem,''),80), left(nullif(p_browser,''),20), public.landing_tipo_trafego(p_trafego));
  RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_signup_track(text, text, text, text, text, text, text, text) TO anon, authenticated;

-- Visitas à página inicial no período, já classificadas. Só admins.
-- Formato compacto: lista de [visitor_id, device, created_at, tipo].
CREATE OR REPLACE FUNCTION public.admin_rastreio_visitas(p_from timestamptz, p_to timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_result jsonb;
BEGIN
  IF NOT public.is_admin(auth.uid()) THEN
    RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
  END IF;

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
  SELECT coalesce(jsonb_agg(jsonb_build_array(
           v.visitor_id, v.device, v.created_at,
           CASE
             WHEN v.trafego IN ('automatico','interno') THEN v.trafego
             WHEN v.referrer ~* '^https?://(localhost|127\.0\.0\.1|[^/]*preview--[^/]*\.lovable\.app|[^/]*\.lovableproject\.com)' THEN 'interno'
             WHEN v.origem = 'localhost' THEN 'interno'
             WHEN r.id IS NOT NULL THEN 'automatico'
             ELSE 'real'
           END
         ) ORDER BY v.created_at, v.id), '[]'::jsonb)
  INTO v_result
  FROM v
  LEFT JOIN r ON r.id = v.id
  WHERE v.created_at >= p_from AND v.created_at < p_to;

  RETURN v_result;
END;
$function$;

REVOKE ALL ON FUNCTION public.admin_rastreio_visitas(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_rastreio_visitas(timestamptz, timestamptz) TO authenticated;