-- Página "IA do suporte" (/admin/ia-suporte): gasto medido da IA que responde
-- os tickets. O FAQ não tem tabela própria: a página publica artigos na
-- Central de Ajuda (help_articles), que a IA já consulta.

-- Uma linha por chamada ao Gemini da support-assistant (gravada pela function, service role).
CREATE TABLE IF NOT EXISTS public.support_ai_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  origem text NOT NULL CHECK (origem IN ('ticket', 'widget')),
  model text NOT NULL,
  http_status integer NOT NULL,
  prompt_tokens integer NOT NULL DEFAULT 0,
  output_tokens integer NOT NULL DEFAULT 0,
  thinking_tokens integer NOT NULL DEFAULT 0,
  total_tokens integer NOT NULL DEFAULT 0,
  error text
);
CREATE INDEX IF NOT EXISTS support_ai_usage_created_idx ON public.support_ai_usage (created_at DESC);
ALTER TABLE public.support_ai_usage ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Admins leem o gasto da IA do suporte" ON public.support_ai_usage;
CREATE POLICY "Admins leem o gasto da IA do suporte"
  ON public.support_ai_usage FOR SELECT TO authenticated
  USING (public.is_admin(auth.uid()));
-- Sem policy de escrita: só a function (service role) grava.
REVOKE ALL ON TABLE public.support_ai_usage FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.support_ai_usage TO authenticated;
GRANT ALL ON TABLE public.support_ai_usage TO service_role;
