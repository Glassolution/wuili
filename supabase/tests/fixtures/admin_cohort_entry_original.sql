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
)
SELECT count(*),
       count(*) FILTER (WHERE nullif(c.visitor_id,'') IS NOT NULL AND EXISTS (
         SELECT 1 FROM public.landing_events e WHERE e.visitor_id = c.visitor_id AND e.event = 'landing_view')),
       count(*) FILTER (WHERE nullif(c.visitor_id,'') IS NULL OR NOT EXISTS (
         SELECT 1 FROM public.landing_events e WHERE e.visitor_id = c.visitor_id AND e.event = 'landing_view'))
FROM coorte c;
$function$;