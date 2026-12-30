CREATE TABLE IF NOT EXISTS public.catalog_variants_backup_0121 AS SELECT id, external_id, variants, now() AS copiado_em FROM public.catalog_products WHERE source='c7drop';
ALTER TABLE public.catalog_variants_backup_0121 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.catalog_variants_backup_0121 FROM PUBLIC, anon, authenticated;