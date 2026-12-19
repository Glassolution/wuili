-- Etapa 2, rodada 3: página Carteira C7 do admin (18/12/2026).
--
-- Reembolso por PIX em 3 passos, cada um atômico (trava a linha do reembolso):
--   c7_reembolso_iniciar  → confere e marca 'enviando' (só então a function manda o PIX)
--   c7_reembolso_concluir → 'enviado' (lança no livro) ou 'falhou'
--   c7_reembolso_recusar  → 'recusado' (devolução de saldo: o valor volta ao Saldo Velo)
-- Tipo 'saldo': o valor já saiu do Saldo Velo quando o pedido de devolução abriu.
-- Tipo 'pedido' (pedido pago que não saiu): a Velo adianta; no livro entram
-- pedido_volta (+) e devolucao_pix (−), que se anulam, para o vendedor ver o caminho.

-- Última conferência carteira C7 × soma dos Saldos Velo (cron diário e botão da página).
ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS conferencia_em timestamptz,
  ADD COLUMN IF NOT EXISTS conferencia jsonb;

CREATE OR REPLACE FUNCTION public.c7_reembolso_iniciar(p_id uuid, p_admin uuid, p_valor numeric, p_pix_chave text, p_automatico boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos%ROWTYPE;
  v_valor numeric(12,2);
  v_pago numeric(12,2);
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status NOT IN ('pendente', 'falhou') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status);
  END IF;
  IF coalesce(btrim(p_pix_chave), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'sem_chave_pix');
  END IF;

  v_valor := round(coalesce(p_valor, r.valor), 2);
  IF v_valor <= 0 THEN RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido'); END IF;
  IF r.tipo = 'saldo' AND v_valor <> r.valor THEN
    -- O valor já saiu do Saldo Velo: não muda aqui.
    RETURN jsonb_build_object('ok', false, 'erro', 'valor_fixo');
  END IF;
  IF r.tipo = 'pedido' THEN
    SELECT valor_pago INTO v_pago FROM public.c7_compras WHERE id = r.compra_id;
    IF v_pago IS NULL OR v_valor > v_pago THEN
      RETURN jsonb_build_object('ok', false, 'erro', 'acima_do_pago', 'valor_pago', v_pago);
    END IF;
  END IF;

  UPDATE public.c7_reembolsos
     SET status = 'enviando', valor = v_valor, pix_chave = btrim(p_pix_chave),
         aprovado_por = p_admin, aprovado_em = now(), automatico = coalesce(p_automatico, false),
         erro = NULL, updated_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'id', r.id, 'user_id', r.user_id, 'tipo', r.tipo, 'valor', v_valor,
                            'compra_id', r.compra_id, 'pix_chave', btrim(p_pix_chave));
END;
$$;

CREATE OR REPLACE FUNCTION public.c7_reembolso_concluir(p_id uuid, p_enviado boolean, p_ref text, p_resposta jsonb, p_erro text, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos%ROWTYPE;
  l jsonb;
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status <> 'enviando' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status);
  END IF;

  IF NOT p_enviado THEN
    UPDATE public.c7_reembolsos
       SET status = 'falhou', erro = left(coalesce(p_erro, 'falhou'), 500), validapay_resposta = p_resposta, updated_at = now()
     WHERE id = p_id;
    RETURN jsonb_build_object('ok', true, 'status', 'falhou');
  END IF;

  IF r.tipo = 'pedido' THEN
    l := public.c7_lancar(r.user_id, 'pedido_volta', r.valor, 'reembolso:' || r.id::text, false,
                          r.compra_id, NULL, r.id, 'Pedido não saiu na C7: reembolso', p_admin);
    l := public.c7_lancar(r.user_id, 'devolucao_pix', -r.valor, r.id::text, false,
                          r.compra_id, NULL, r.id, 'Reembolso enviado por PIX', p_admin);
  END IF;
  UPDATE public.c7_reembolsos
     SET status = 'enviado', enviado_em = now(), validapay_ref = p_ref, validapay_resposta = p_resposta,
         erro = NULL, updated_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', 'enviado');
END;
$$;

CREATE OR REPLACE FUNCTION public.c7_reembolso_recusar(p_id uuid, p_admin uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos%ROWTYPE;
  l jsonb;
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status NOT IN ('pendente', 'falhou') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status);
  END IF;
  IF r.tipo = 'saldo' THEN
    l := public.c7_lancar(r.user_id, 'devolucao_volta', r.valor, r.id::text, false,
                          r.compra_id, NULL, r.id, 'Devolução recusada: valor de volta ao Saldo Velo', p_admin);
  END IF;
  UPDATE public.c7_reembolsos
     SET status = 'recusado', aprovado_por = p_admin, aprovado_em = now(),
         erro = left(coalesce(nullif(btrim(p_motivo), ''), 'recusado pelo admin'), 500), updated_at = now()
   WHERE id = p_id;
  RETURN jsonb_build_object('ok', true, 'status', 'recusado', 'saldo_devolvido', r.tipo = 'saldo');
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_reembolso_iniciar(uuid, uuid, numeric, text, boolean)',
    'public.c7_reembolso_concluir(uuid, boolean, text, jsonb, text, uuid)',
    'public.c7_reembolso_recusar(uuid, uuid, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
