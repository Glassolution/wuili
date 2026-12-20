-- Ajuste final do reembolso e compras em lote (20/12/2026), com as respostas da C7.
--
--   • Saldo Velo em dois:
--       disponível = c7_saldos.saldo (usa nos pedidos e saca por PIX, como sempre);
--       a entrar   = c7_creditos com status 'a_entrar': dinheiro que a C7 ainda vai
--                    creditar na carteira (venda cancelada/reembolsada no ML depois da
--                    compra, C7 cancelou, produto errado ou indisponível). NÃO entra em
--                    c7_saldos: a conferência e a trava da fila nunca contam com ele.
--     Quando o Caio (C7) credita, o admin marca "C7 creditou" (c7_credito_creditar) e o
--     valor passa para o disponível pelo livro-caixa (c7_lancar, ref 'credito:<id>').
--   • Compras em lote: pagar (clique ou automático) RESERVA o total no Saldo Velo na hora
--     (c7_compra_reservar, ref '<compra>:<n>', a mesma da fila) e a compra espera o lote
--     (c7_compras.lote_em: FLEX 11h, normal 12h, dia útil). Cancelada no ML antes do lote
--     → c7_compra_soltar_reserva devolve a reserva ao disponível.
--   • Devolução sem defeito: não gera dinheiro; c7_compras.guardado_ate = produto guardado
--     na C7 (60 dias), mostrado no pedido do vendedor.
--
-- RLS: c7_creditos é tabela nova (vendedor lê as dele, admin lê tudo, só service role
-- grava). Nenhuma policy existente muda.

-- ── Compras: lote e produto guardado ────────────────────────────────────────
ALTER TABLE public.c7_compras
  ADD COLUMN IF NOT EXISTS lote_em timestamptz,
  ADD COLUMN IF NOT EXISTS prazo_despacho timestamptz,
  ADD COLUMN IF NOT EXISTS guardado_ate date,
  ADD COLUMN IF NOT EXISTS guardado_em timestamptz,
  ADD COLUMN IF NOT EXISTS guardado_obs text;
CREATE INDEX IF NOT EXISTS c7_compras_lote_idx ON public.c7_compras (lote_em) WHERE estado = 'na_fila';

-- ── Créditos que a C7 deve (saldo "a entrar") ───────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_creditos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  compra_id uuid NOT NULL REFERENCES public.c7_compras(id) ON DELETE RESTRICT,
  reembolso_venda_id uuid UNIQUE REFERENCES public.c7_reembolsos_venda(id) ON DELETE RESTRICT,
  origem text NOT NULL CHECK (origem IN ('reembolso_venda', 'c7_cancelou', 'produto_errado', 'indisponivel')),
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  status text NOT NULL DEFAULT 'a_entrar' CHECK (status IN ('a_entrar', 'creditado', 'cancelado')),
  observacao text,
  prova jsonb NOT NULL DEFAULT '{}'::jsonb,
  aberto_por uuid,
  creditado_por uuid,
  creditado_em timestamptz,
  cancelado_motivo text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Um crédito vivo por compra (envio). Cancelado libera para abrir outro.
CREATE UNIQUE INDEX IF NOT EXISTS c7_creditos_um_por_compra
  ON public.c7_creditos (compra_id) WHERE status IN ('a_entrar', 'creditado');
CREATE INDEX IF NOT EXISTS c7_creditos_status_idx ON public.c7_creditos (status, created_at);
CREATE INDEX IF NOT EXISTS c7_creditos_user_idx ON public.c7_creditos (user_id, created_at DESC);

ALTER TABLE public.c7_creditos ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Vendedor lê as próprias linhas" ON public.c7_creditos;
CREATE POLICY "Vendedor lê as próprias linhas" ON public.c7_creditos FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "Admin lê tudo" ON public.c7_creditos;
CREATE POLICY "Admin lê tudo" ON public.c7_creditos FOR SELECT TO authenticated USING (public.is_admin(auth.uid()));
REVOKE ALL ON TABLE public.c7_creditos FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.c7_creditos TO authenticated;
GRANT ALL ON TABLE public.c7_creditos TO service_role;

-- ── Pagar = reservar no Saldo Velo e esperar o lote ─────────────────────────
-- Trava a compra; só sai de 'cotada'/'aguardando_pix'. Saldo não cobre → nada muda.
CREATE OR REPLACE FUNCTION public.c7_compra_reservar(p_compra uuid, p_lote_em timestamptz, p_prazo timestamptz, p_automatica boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.c7_compras%ROWTYPE;
  n integer;
  l jsonb;
BEGIN
  SELECT * INTO c FROM public.c7_compras WHERE id = p_compra FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); END IF;
  IF c.estado NOT IN ('cotada', 'aguardando_pix') THEN
    RETURN jsonb_build_object('ok', true, 'repetido', true, 'estado', c.estado, 'lote_em', c.lote_em);
  END IF;
  IF coalesce(c.total, 0) <= 0 OR c.corpo_pedido IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'sem_cotacao');
  END IF;
  n := coalesce(c.reserva_n, 0) + 1;
  l := public.c7_lancar(c.user_id, 'pedido', -c.total, c.id::text || ':' || n::text, true, c.id, NULL, NULL,
                        'Pedido na C7 (' || array_to_string(c.ml_order_ids, ', ') || ')', NULL);
  IF NOT (l->>'ok')::boolean THEN RETURN l; END IF;
  UPDATE public.c7_compras
     SET estado = 'na_fila', valor_reservado = c.total, reserva_n = n,
         lote_em = coalesce(p_lote_em, now()), prazo_despacho = p_prazo,
         automatica = c.automatica OR coalesce(p_automatica, false),
         espera_saldo_desde = NULL, erro = NULL, updated_at = now()
   WHERE id = c.id;
  RETURN l || jsonb_build_object('estado', 'na_fila', 'lote_em', coalesce(p_lote_em, now()), 'reservado', c.total);
END;
$$;

-- Compra que esperava o lote e não vai mais (venda cancelada no ML, envio mudou):
-- a reserva volta ao disponível. Só de 'na_fila'.
CREATE OR REPLACE FUNCTION public.c7_compra_soltar_reserva(p_compra uuid, p_estado text, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.c7_compras%ROWTYPE;
  l jsonb := jsonb_build_object('ok', true, 'repetido', true);
BEGIN
  IF p_estado NOT IN ('cancelada', 'cotada') THEN RAISE EXCEPTION 'c7_compra_soltar_reserva: estado inválido'; END IF;
  SELECT * INTO c FROM public.c7_compras WHERE id = p_compra FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); END IF;
  IF c.estado <> 'na_fila' THEN RETURN jsonb_build_object('ok', false, 'erro', 'estado_' || c.estado); END IF;
  IF c.valor_reservado > 0 THEN
    l := public.c7_lancar(c.user_id, 'pedido_volta', c.valor_reservado, c.id::text || ':' || c.reserva_n::text, false,
                          c.id, NULL, NULL, left(coalesce(nullif(btrim(p_motivo), ''), 'Pedido não foi para a C7'), 300), NULL);
  END IF;
  UPDATE public.c7_compras
     SET estado = p_estado, valor_reservado = 0, lote_em = NULL,
         erro = jsonb_build_object('mensagem', left(coalesce(nullif(btrim(p_motivo), ''), 'Pedido não foi para a C7'), 300)),
         updated_at = now()
   WHERE id = c.id;
  RETURN l || jsonb_build_object('valor', c.valor_reservado, 'user_id', c.user_id);
END;
$$;

-- ── Abrir crédito "a entrar" (o Caio ainda vai creditar na carteira da C7) ───
-- Só compra feita (paga na C7), valor até o pago, um crédito vivo por compra.
-- Já existe crédito vivo → repetido (não abre outro).
CREATE OR REPLACE FUNCTION public.c7_credito_abrir(
  p_compra uuid, p_valor numeric, p_origem text, p_observacao text, p_prova jsonb, p_admin uuid, p_reembolso_venda uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.c7_compras%ROWTYPE;
  v_valor numeric(12,2);
  v_id uuid;
BEGIN
  SELECT * INTO c FROM public.c7_compras WHERE id = p_compra FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); END IF;
  SELECT id INTO v_id FROM public.c7_creditos WHERE compra_id = c.id AND status IN ('a_entrar', 'creditado');
  IF v_id IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'repetido', true, 'credito_id', v_id); END IF;
  IF c.estado <> 'feita' OR c.valor_pago IS NULL THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_paga_na_c7'); END IF;
  IF EXISTS (SELECT 1 FROM public.c7_reembolsos WHERE compra_id = c.id AND tipo = 'pedido' AND status <> 'recusado') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'reembolso_pix_aberto');
  END IF;
  v_valor := round(coalesce(p_valor, c.valor_pago), 2);
  IF v_valor <= 0 THEN RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido'); END IF;
  IF v_valor > c.valor_pago THEN RETURN jsonb_build_object('ok', false, 'erro', 'acima_do_pago', 'valor_pago', c.valor_pago); END IF;

  INSERT INTO public.c7_creditos (user_id, compra_id, reembolso_venda_id, origem, valor, observacao, prova, aberto_por)
  VALUES (c.user_id, c.id, p_reembolso_venda, p_origem, v_valor, left(nullif(btrim(p_observacao), ''), 500), coalesce(p_prova, '{}'::jsonb), p_admin)
  RETURNING id INTO v_id;
  UPDATE public.c7_compras SET devolvida_ao_saldo_em = now(), updated_at = now() WHERE id = c.id;
  -- Pedido de reembolso do vendedor ainda aberto para a mesma compra: já está coberto.
  UPDATE public.c7_reembolsos_venda
     SET status = 'recusado', motivo_recusa = 'O valor desta venda já está a entrar no seu Saldo Velo.', decidido_em = now(), updated_at = now()
   WHERE compra_id = c.id AND status = 'pendente' AND id IS DISTINCT FROM p_reembolso_venda;
  RETURN jsonb_build_object('ok', true, 'repetido', false, 'credito_id', v_id, 'valor', v_valor, 'user_id', c.user_id);
END;
$$;

-- "C7 creditou": o valor passa do "a entrar" para o disponível (uma vez só).
CREATE OR REPLACE FUNCTION public.c7_credito_creditar(p_id uuid, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.c7_creditos%ROWTYPE;
  l jsonb;
BEGIN
  SELECT * INTO k FROM public.c7_creditos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF k.status <> 'a_entrar' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || k.status); END IF;
  l := public.c7_lancar(k.user_id, CASE WHEN k.origem = 'reembolso_venda' THEN 'reembolso_venda' ELSE 'pedido_volta' END,
                        k.valor, 'credito:' || k.id::text, false, k.compra_id, NULL, NULL, 'C7 creditou', p_admin);
  UPDATE public.c7_creditos SET status = 'creditado', creditado_por = p_admin, creditado_em = now(), updated_at = now() WHERE id = k.id;
  RETURN l || jsonb_build_object('status', 'creditado', 'user_id', k.user_id, 'valor', k.valor);
END;
$$;

-- A C7 não vai creditar (decisão do admin, com motivo): sai do "a entrar".
CREATE OR REPLACE FUNCTION public.c7_credito_cancelar(p_id uuid, p_admin uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.c7_creditos%ROWTYPE;
BEGIN
  SELECT * INTO k FROM public.c7_creditos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF k.status <> 'a_entrar' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || k.status); END IF;
  IF coalesce(btrim(p_motivo), '') = '' THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_motivo'); END IF;
  UPDATE public.c7_creditos SET status = 'cancelado', cancelado_motivo = left(btrim(p_motivo), 500), creditado_por = p_admin, updated_at = now() WHERE id = k.id;
  UPDATE public.c7_compras SET devolvida_ao_saldo_em = NULL, updated_at = now() WHERE id = k.compra_id;
  RETURN jsonb_build_object('ok', true, 'status', 'cancelado', 'user_id', k.user_id, 'valor', k.valor);
END;
$$;

-- ── O que antes voltava direto ao saldo agora fica "a entrar" ───────────────
-- C7 cancelou/estornou um pedido pago: a C7 ainda tem que creditar.
CREATE OR REPLACE FUNCTION public.c7_compra_devolver_ao_saldo(p_compra uuid, p_valor numeric, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c public.c7_compras%ROWTYPE;
BEGIN
  SELECT * INTO c FROM public.c7_compras WHERE id = p_compra;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrada'); END IF;
  RETURN public.c7_credito_abrir(p_compra, least(coalesce(p_valor, c.valor_pago), coalesce(c.valor_pago, p_valor)), 'c7_cancelou',
                                 coalesce(nullif(btrim(p_motivo), ''), 'Pedido não saiu na C7'),
                                 jsonb_build_object('c7_status', c.c7_status, 'em', now()), NULL, NULL);
END;
$$;

-- Reembolso de venda aprovado: o valor vai para "a entrar" (antes ia direto ao saldo).
CREATE OR REPLACE FUNCTION public.c7_reembolso_venda_aprovar(p_id uuid, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos_venda%ROWTYPE;
  c public.c7_compras%ROWTYPE;
  k jsonb;
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos_venda WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status <> 'pendente' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  SELECT * INTO c FROM public.c7_compras WHERE id = r.compra_id;
  IF NOT FOUND OR c.user_id <> r.user_id THEN RETURN jsonb_build_object('ok', false, 'erro', 'compra_invalida'); END IF;
  IF EXISTS (SELECT 1 FROM public.c7_creditos WHERE compra_id = c.id AND status IN ('a_entrar', 'creditado')) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'ja_devolvido');
  END IF;
  k := public.c7_credito_abrir(c.id, r.valor, 'reembolso_venda', 'Reembolso da venda ' || r.ml_order_id,
         jsonb_build_object('ml_situacao', r.ml_situacao, 'ml_mudou_em', r.ml_mudou_em, 'ml', r.verificacao->'ml'), p_admin, r.id);
  IF NOT (k->>'ok')::boolean THEN RETURN k; END IF;
  UPDATE public.c7_reembolsos_venda
     SET status = 'aprovado', decidido_por = p_admin, decidido_em = now(), updated_at = now()
   WHERE id = r.id;
  RETURN k || jsonb_build_object('status', 'aprovado', 'user_id', r.user_id, 'valor', r.valor);
END;
$$;

-- ── Somas para a conferência e a trava da fila ──────────────────────────────
-- Reservado para o lote (ainda está na carteira da C7, mas já tem dono e destino).
CREATE OR REPLACE FUNCTION public.c7_soma_reservada()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(valor_reservado), 0)::numeric(12,2) FROM public.c7_compras WHERE estado IN ('na_fila', 'enviando');
$$;

CREATE OR REPLACE FUNCTION public.c7_soma_a_entrar()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(valor), 0)::numeric(12,2) FROM public.c7_creditos WHERE status = 'a_entrar';
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_compra_reservar(uuid, timestamptz, timestamptz, boolean)',
    'public.c7_compra_soltar_reserva(uuid, text, text)',
    'public.c7_credito_abrir(uuid, numeric, text, text, jsonb, uuid, uuid)',
    'public.c7_credito_creditar(uuid, uuid)',
    'public.c7_credito_cancelar(uuid, uuid, text)',
    'public.c7_compra_devolver_ao_saldo(uuid, numeric, text)',
    'public.c7_reembolso_venda_aprovar(uuid, uuid)',
    'public.c7_soma_reservada()',
    'public.c7_soma_a_entrar()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
