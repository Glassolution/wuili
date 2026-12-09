CREATE TABLE public.publication_image_generations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  product_key text NOT NULL,
  reference_url text NOT NULL,
  reference_hash text NOT NULL,
  attempt integer NOT NULL DEFAULT 1,
  variation integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'processing' CHECK (status IN ('processing', 'completed', 'failed', 'uncertain', 'rejected')),
  image_url text,
  model text NOT NULL,
  provider text,
  credits_used numeric(12,6) NOT NULL DEFAULT 0,
  lease_owner uuid,
  lease_expires_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  CONSTRAINT publication_image_generations_attempt_positive CHECK (attempt > 0),
  CONSTRAINT publication_image_generations_variation_valid CHECK (variation BETWEEN 0 AND 3)
);

GRANT ALL ON public.publication_image_generations TO service_role;

ALTER TABLE public.publication_image_generations ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX publication_image_generations_attempt_key
  ON public.publication_image_generations (user_id, product_key, reference_hash, attempt);

CREATE INDEX publication_image_generations_lookup
  ON public.publication_image_generations (user_id, product_key, reference_hash, created_at DESC);

CREATE INDEX publication_image_generations_lease
  ON public.publication_image_generations (status, lease_expires_at)
  WHERE status = 'processing';