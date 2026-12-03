CREATE TABLE public.tilo_action_confirmations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 publication_id uuid NOT NULL,
 action text NOT NULL CHECK (action IN ('editar_anuncio','pausar_anuncio','reativar_anuncio','encerrar_anuncio')),
 params jsonb NOT NULL,
 snapshot jsonb NOT NULL,
 state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','executing','completed','rejected','uncertain')),
 result jsonb,
 expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes'),
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.tilo_action_confirmations TO service_role;
REVOKE ALL ON public.tilo_action_confirmations FROM anon, authenticated;
ALTER TABLE public.tilo_action_confirmations ENABLE ROW LEVEL SECURITY;
CREATE UNIQUE INDEX tilo_action_one_running_per_publication ON public.tilo_action_confirmations (publication_id) WHERE state IN ('executing','uncertain');
CREATE INDEX tilo_action_confirmations_owner ON public.tilo_action_confirmations (user_id, created_at DESC);
COMMENT ON TABLE public.tilo_action_confirmations IS 'Server-only frozen proposals, owner-bound confirmation and one-shot reservation; never retry uncertain external mutations.';