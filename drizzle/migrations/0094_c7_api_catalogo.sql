-- Integração com a API da C7 Integra (etapa 1, rodada A).
--
-- Ligação produto Velo ↔ C7 sem recriar produtos: os anúncios apontam para
-- catalog_products.external_id (slug), então só acrescentamos colunas.
--   c7drop_id       id do produto no site da C7 Drop (o scraper já lê; passa a gravar)
--   c7_product_id   id do produto na API da C7 Integra (só a ligação validada preenche)
--   c7_link_status  'ligado' | 'revisao' (null = ainda não passou pela ligação)
--   c7_link_method  'id' | 'gtin' | 'nome_preco'
--   gtin, ncm       como a C7 informa (GTIN pode ser gerado: não confiar cegamente)
-- O campo Anatel da C7 NÃO é gravado (41 de 47 números não existem na Anatel).
-- O id da variação na API (c7_variation_id) fica dentro do JSON `variants`.

ALTER TABLE public.catalog_products
  ADD COLUMN IF NOT EXISTS c7drop_id text,
  ADD COLUMN IF NOT EXISTS c7_product_id text,
  ADD COLUMN IF NOT EXISTS c7_link_status text,
  ADD COLUMN IF NOT EXISTS c7_link_method text,
  ADD COLUMN IF NOT EXISTS c7_linked_at timestamptz,
  ADD COLUMN IF NOT EXISTS gtin text,
  ADD COLUMN IF NOT EXISTS ncm text;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catalog_products_c7_link_status_check') THEN
    ALTER TABLE public.catalog_products
      ADD CONSTRAINT catalog_products_c7_link_status_check
      CHECK (c7_link_status IS NULL OR c7_link_status IN ('ligado', 'revisao'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'catalog_products_c7_link_method_check') THEN
    ALTER TABLE public.catalog_products
      ADD CONSTRAINT catalog_products_c7_link_method_check
      CHECK (c7_link_method IS NULL OR c7_link_method IN ('id', 'gtin', 'nome_preco'));
  END IF;
END $$;

-- Um produto da API liga com no máximo um produto Velo.
CREATE UNIQUE INDEX IF NOT EXISTS catalog_products_c7_product_id_uniq
  ON public.catalog_products (c7_product_id) WHERE c7_product_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS catalog_products_c7drop_id_idx
  ON public.catalog_products (c7drop_id) WHERE c7drop_id IS NOT NULL;

-- Estado da sincronização pela API (uma linha só).
CREATE TABLE IF NOT EXISTS public.c7_sync_state (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  cursor_atualizado_desde timestamptz,
  falhas_seguidas integer NOT NULL DEFAULT 0,
  reserva_ativa boolean NOT NULL DEFAULT false,
  reserva_desde timestamptz,
  ultimo_sucesso_em timestamptz,
  ultimo_erro text,
  ultimo_erro_em timestamptz,
  ultimo_diagnostico jsonb,
  ultimo_diagnostico_em timestamptz,
  -- Token de uso único para disparar o c7-api-diagnostico por SQL (net.http_post)
  -- sem expor a service role. Só service role / postgres leem estas colunas.
  diagnostico_token text,
  diagnostico_token_expira_em timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.c7_sync_state (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.c7_sync_state ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins leem o estado da sync C7" ON public.c7_sync_state;
CREATE POLICY "Admins leem o estado da sync C7"
  ON public.c7_sync_state FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));
-- Sem policy de escrita: só as functions (service role) gravam.

-- GRANTs explícitos (mesmo padrão da 0085/0088). O admin lê tudo, MENOS o token.
REVOKE ALL ON TABLE public.c7_sync_state FROM PUBLIC, anon, authenticated;
GRANT SELECT (
  id, cursor_atualizado_desde, falhas_seguidas, reserva_ativa, reserva_desde,
  ultimo_sucesso_em, ultimo_erro, ultimo_erro_em, ultimo_diagnostico,
  ultimo_diagnostico_em, updated_at
) ON TABLE public.c7_sync_state TO authenticated;
GRANT ALL ON TABLE public.c7_sync_state TO service_role;

-- Gera um token novo para o diagnóstico (vale 1 hora, serve uma vez só: a
-- função apaga o token ao aceitar). Só service role / postgres executam.
CREATE OR REPLACE FUNCTION public.c7_novo_token_diagnostico()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.c7_sync_state
     SET diagnostico_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
         diagnostico_token_expira_em = now() + interval '1 hour',
         updated_at = now()
   WHERE id = 1;
$$;
REVOKE ALL ON FUNCTION public.c7_novo_token_diagnostico() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.c7_novo_token_diagnostico() TO service_role;
