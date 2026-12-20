-- Rodada 5 da compra pela API da C7 (19/12/2026): carteira do vendedor.
--
--   • c7_preferencias        "Pagar automaticamente" por vendedor (padrão desligado).
--   • c7_compras             automatica (a Velo fez sozinha), espera_saldo_desde /
--                            aviso_saldo_em (automático sem saldo: o pedido espera e o
--                            vendedor é avisado uma vez) e devolvida_ao_saldo_em (o
--                            valor pago já voltou ao Saldo Velo: C7 cancelou/estornou
--                            ou reembolso de venda aprovado). Uma compra só volta ao
--                            saldo UMA vez: as duas funções abaixo travam a linha da
--                            compra e conferem essa coluna.
--   • c7_reembolsos_venda    pedido de reembolso de venda cancelada/reembolsada no
--                            Mercado Livre (até 48 h). A verificação é feita na hora
--                            pela c7-compra; aqui fica o resultado e a decisão do admin.
--                            Aprovado → o valor volta ao Saldo Velo (reembolso_venda),
--                            de onde o vendedor saca por PIX quando quiser.
--   • c7_sync_state          interruptores da Rodada 4: criar_produtos_api (produtos
--                            novos da API, c7-<id>) e scraper_so_reserva (o scraper só
--                            roda com a API fora), e a data da retirada dos não ligados.
--
-- RLS: tabelas novas com RLS (vendedor lê as dele, admin lê tudo, só service role
-- grava). Nenhuma policy de tabela existente muda. O CHECK do tipo do livro-caixa
-- ganha 'reembolso_venda' e o de catalog_products.c7_link_method ganha 'api'.

-- ── Interruptores da Rodada 4 ───────────────────────────────────────────────
ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS criar_produtos_api boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS scraper_so_reserva boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS retirada_nao_ligados_em timestamptz;
GRANT SELECT (criar_produtos_api, scraper_so_reserva, retirada_nao_ligados_em) ON TABLE public.c7_sync_state TO authenticated;

-- Produto criado pela API já nasce ligado: método de ligação "api".
ALTER TABLE public.catalog_products
  DROP CONSTRAINT IF EXISTS catalog_products_c7_link_method_check;
ALTER TABLE public.catalog_products
  ADD CONSTRAINT catalog_products_c7_link_method_check
  CHECK (c7_link_method IS NULL OR c7_link_method IN ('gtin', 'sku', 'gtin_sku', 'manual', 'id', 'nome_preco', 'foto', 'variacao', 'api'));

-- ── Preferências do vendedor ────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_preferencias (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  pagar_automatico boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS c7_preferencias_auto_idx ON public.c7_preferencias (user_id) WHERE pagar_automatico;

-- ── Compras: automático e devolução ao saldo ────────────────────────────────
ALTER TABLE public.c7_compras
  ADD COLUMN IF NOT EXISTS automatica boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS espera_saldo_desde timestamptz,
  ADD COLUMN IF NOT EXISTS aviso_saldo_em timestamptz,
  ADD COLUMN IF NOT EXISTS devolvida_ao_saldo_em timestamptz;

-- ── Reembolso de venda (cancelada/reembolsada no ML) ────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_reembolsos_venda (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  compra_id uuid NOT NULL REFERENCES public.c7_compras(id) ON DELETE RESTRICT,
  ml_order_id text NOT NULL,
  ml_order_ids text[] NOT NULL DEFAULT '{}',
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  ml_situacao text NOT NULL CHECK (ml_situacao IN ('cancelada', 'reembolsada')),
  ml_mudou_em timestamptz,
  verificacao jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente', 'aprovado', 'recusado')),
  motivo_recusa text,
  decidido_por uuid,
  decidido_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Um pedido aberto ou aprovado por compra (envio). Recusado pode ser pedido de novo.
CREATE UNIQUE INDEX IF NOT EXISTS c7_reembolsos_venda_um_por_compra
  ON public.c7_reembolsos_venda (compra_id) WHERE status IN ('pendente', 'aprovado');
CREATE INDEX IF NOT EXISTS c7_reembolsos_venda_status_idx ON public.c7_reembolsos_venda (status, created_at);
CREATE INDEX IF NOT EXISTS c7_reembolsos_venda_user_idx ON public.c7_reembolsos_venda (user_id, created_at DESC);

-- ── Livro-caixa: novo tipo reembolso_venda (+) ──────────────────────────────
DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT con.conname FROM pg_constraint con
     WHERE con.conrelid = 'public.c7_movimentos'::regclass AND con.contype = 'c'
       AND pg_get_constraintdef(con.oid) ILIKE '%estorno_recarga%'
  LOOP
    EXECUTE format('ALTER TABLE public.c7_movimentos DROP CONSTRAINT %I', c);
  END LOOP;
END $$;
ALTER TABLE public.c7_movimentos
  ADD CONSTRAINT c7_movimentos_tipo_check CHECK (tipo IN (
    'recarga', 'estorno_recarga', 'pedido', 'pedido_volta', 'devolucao_pix', 'devolucao_volta', 'ajuste', 'reembolso_venda'
  ));

-- ── RLS e GRANTs das tabelas novas ──────────────────────────────────────────
ALTER TABLE public.c7_preferencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_reembolsos_venda ENABLE ROW LEVEL SECURITY;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['c7_preferencias', 'c7_reembolsos_venda'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Vendedor lê as próprias linhas" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Vendedor lê as próprias linhas" ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())', t);
    EXECUTE format('DROP POLICY IF EXISTS "Admin lê tudo" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Admin lê tudo" ON public.%I FOR SELECT TO authenticated USING (public.is_admin(auth.uid()))', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- ── A compra volta ao Saldo Velo (C7 cancelou/estornou um pedido já pago) ────
-- Uma vez só por compra. Se já houver reembolso por PIX do tipo 'pedido' (fluxo
-- antigo) em andamento ou enviado, não devolve (o dinheiro já está indo por lá).
-- Um pedido de reembolso de venda pendente da mesma compra é encerrado.
CREATE OR REPLACE FUNCTION public.c7_compra_devolver_ao_saldo(p_compra uuid, p_valor numeric, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.c7_compras%ROWTYPE;
  v_valor numeric(12,2);
  l jsonb;
BEGIN
  SELECT * INTO c FROM public.c7_compras WHERE id = p_compra FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); END IF;
  IF c.devolvida_ao_saldo_em IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'repetido', true);
  END IF;
  IF EXISTS (SELECT 1 FROM public.c7_reembolsos WHERE compra_id = c.id AND tipo = 'pedido' AND status <> 'recusado') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'reembolso_pix_aberto');
  END IF;
  v_valor := round(least(coalesce(p_valor, c.valor_pago, 0), coalesce(c.valor_pago, p_valor, 0)), 2);
  IF v_valor <= 0 THEN RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido'); END IF;

  l := public.c7_lancar(c.user_id, 'pedido_volta', v_valor, 'devolvida:' || c.id::text, false,
                        c.id, NULL, NULL, left(coalesce(nullif(btrim(p_motivo), ''), 'Pedido não saiu na C7'), 300), NULL);
  UPDATE public.c7_compras SET devolvida_ao_saldo_em = now(), updated_at = now() WHERE id = c.id;
  UPDATE public.c7_reembolsos_venda
     SET status = 'recusado', motivo_recusa = 'O valor desta venda já voltou ao seu Saldo Velo.', decidido_em = now(), updated_at = now()
   WHERE compra_id = c.id AND status = 'pendente';
  RETURN l || jsonb_build_object('valor', v_valor, 'user_id', c.user_id);
END;
$$;

-- ── Reembolso de venda: aprovar (valor volta ao Saldo Velo) ─────────────────
CREATE OR REPLACE FUNCTION public.c7_reembolso_venda_aprovar(p_id uuid, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos_venda%ROWTYPE;
  c public.c7_compras%ROWTYPE;
  l jsonb;
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos_venda WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status <> 'pendente' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  SELECT * INTO c FROM public.c7_compras WHERE id = r.compra_id FOR UPDATE;
  IF NOT FOUND OR c.user_id <> r.user_id THEN RETURN jsonb_build_object('ok', false, 'erro', 'compra_invalida'); END IF;
  IF c.devolvida_ao_saldo_em IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'erro', 'ja_devolvido'); END IF;
  IF EXISTS (SELECT 1 FROM public.c7_reembolsos WHERE compra_id = c.id AND tipo = 'pedido' AND status <> 'recusado') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'reembolso_pix_aberto');
  END IF;
  IF c.valor_pago IS NULL OR r.valor > c.valor_pago THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'acima_do_pago', 'valor_pago', c.valor_pago);
  END IF;

  l := public.c7_lancar(r.user_id, 'reembolso_venda', r.valor, r.id::text, false,
                        c.id, NULL, NULL, 'Reembolso da venda ' || r.ml_order_id || ' aprovado', p_admin);
  UPDATE public.c7_compras SET devolvida_ao_saldo_em = now(), updated_at = now() WHERE id = c.id;
  UPDATE public.c7_reembolsos_venda
     SET status = 'aprovado', decidido_por = p_admin, decidido_em = now(), updated_at = now()
   WHERE id = r.id;
  RETURN l || jsonb_build_object('status', 'aprovado', 'user_id', r.user_id, 'valor', r.valor);
END;
$$;

CREATE OR REPLACE FUNCTION public.c7_reembolso_venda_recusar(p_id uuid, p_admin uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos_venda%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos_venda WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status <> 'pendente' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  IF coalesce(btrim(p_motivo), '') = '' THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_motivo'); END IF;
  UPDATE public.c7_reembolsos_venda
     SET status = 'recusado', motivo_recusa = left(btrim(p_motivo), 500), decidido_por = p_admin, decidido_em = now(), updated_at = now()
   WHERE id = r.id;
  RETURN jsonb_build_object('ok', true, 'status', 'recusado', 'user_id', r.user_id);
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_compra_devolver_ao_saldo(uuid, numeric, text)',
    'public.c7_reembolso_venda_aprovar(uuid, uuid)',
    'public.c7_reembolso_venda_recusar(uuid, uuid, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
