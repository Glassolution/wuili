CREATE OR REPLACE FUNCTION public.rpc_signup_track(p_event text, p_visitor_id text DEFAULT NULL::text, p_device text DEFAULT NULL::text, p_detail text DEFAULT NULL::text, p_referrer text DEFAULT NULL::text, p_origem text DEFAULT NULL::text, p_browser text DEFAULT NULL::text)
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

  INSERT INTO public.landing_events (event, visitor_id, device, referrer, detail, origem, browser_kind)
  VALUES (p_event, left(coalesce(p_visitor_id,''),64), left(coalesce(p_device,''),20),
          left(coalesce(p_referrer,''),300), left(coalesce(p_detail,''),120),
          left(nullif(p_origem,''),80), left(nullif(p_browser,''),20));
  RETURN true;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.rpc_signup_track(text, text, text, text, text, text, text) TO anon, authenticated, service_role;

CREATE INDEX IF NOT EXISTS landing_events_vender_created_idx ON public.landing_events (created_at, visitor_id) WHERE event IN ('vender_etapa','vender_vsl','vender_plano');