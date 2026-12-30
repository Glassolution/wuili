-- 0124: foto criada pela IA vale para todos os vendedores do produto e cada
-- vendedor guarda a própria combinação de fotos. Nenhuma policy existente muda.

-- 1) Criação interrompida (servidor caiu no meio) não pode prender o produto.
UPDATE public.publication_image_generations
   SET status = 'failed', last_error = 'Criação interrompida antes de terminar', lease_expires_at = NULL, updated_at = now()
 WHERE status = 'processing' AND (lease_expires_at IS NULL OR lease_expires_at < now());

UPDATE public.publication_image_generations g
   SET status = 'failed', last_error = 'Outra criação do mesmo produto já estava em andamento', lease_expires_at = NULL, updated_at = now()
 WHERE g.status = 'processing' AND EXISTS (
   SELECT 1 FROM public.publication_image_generations o
    WHERE o.status = 'processing' AND o.product_key = g.product_key AND o.reference_hash = g.reference_hash
      AND (o.created_at, o.id) > (g.created_at, g.id));

-- Uma criação por vez para o mesmo produto e a mesma foto de referência.
CREATE UNIQUE INDEX IF NOT EXISTS publication_image_generations_uma_por_produto
  ON public.publication_image_generations (product_key, reference_hash) WHERE status = 'processing';
CREATE INDEX IF NOT EXISTS publication_image_generations_produto
  ON public.publication_image_generations (product_key, created_at DESC);

-- 2) Combinação de fotos de cada vendedor em cada produto: a primeira escolhida continua valendo.
CREATE TABLE IF NOT EXISTS public.publication_photo_choices (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  product_key text NOT NULL,
  photos jsonb NOT NULL CHECK (jsonb_typeof(photos) = 'array'),
  main_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, product_key)
);
CREATE INDEX IF NOT EXISTS publication_photo_choices_produto ON public.publication_photo_choices (product_key);
ALTER TABLE public.publication_photo_choices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.publication_photo_choices FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.publication_photo_choices TO service_role;
COMMENT ON TABLE public.publication_photo_choices IS 'Fotos e ordem de cada vendedor por produto. Só o servidor lê e grava (RLS sem policies de propósito).';
