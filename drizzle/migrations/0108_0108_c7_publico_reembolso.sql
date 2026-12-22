-- 0108 — Compra pela API por público e correções do reembolso de venda (22/12/2026, pedido do dono)
--
-- 1. Público da compra pela API: no lugar de compra_api (desligada/admin/todos), quem vê:
--    grupos (admin, base, pro, business) + vendedores escolhidos (compra_api_usuarios).
--    Nenhum = desligada; os três planos = todos. O valor atual é migrado sem mudar nada
--    ('admin' → {admin}; 'todos' → todos os grupos). compra_api continua existindo e é
--    mantida pela c7-carteira-admin (desligada/admin/todos) só para quem ainda a lê.
-- 2. Reembolso automático sem teto diário: o aprovado sozinho vai para "a entrar" e só fica
--    disponível quando a C7 credita. No lugar do teto: resumo diário e alerta fora do normal
--    (números em c7_reembolsos_venda_numeros). Reembolso parcial nunca é aprovado sozinho.
-- 3. Venda com o produto já enviado (C7 ENVIADO/ENTREGUE/DEVOLVIDO, etiqueta UTILIZADA ou
--    produto guardado) não vira reembolso em dinheiro: é devolução.
-- 4. Crédito a entrar (ou creditado) e produto guardado nunca coexistem na mesma compra
--    (checado nas funções e garantido por trigger).
--
-- Nenhuma policy muda. Funções novas: só service_role.

-- ── 1. Público ──────────────────────────────────────────────────────────────
ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS compra_api_grupos text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS compra_api_usuarios uuid[] NOT NULL DEFAULT '{}';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'c7_sync_state_compra_api_grupos_check') THEN
    ALTER TABLE public.c7_sync_state ADD CONSTRAINT c7_sync_state_compra_api_grupos_check
      CHECK (compra_api_grupos <@ ARRAY['admin', 'base', 'pro', 'business']::text[]);
  END IF;
END $$;

-- Migra o valor atual só se o público ainda não foi escolhido (rodar de novo não muda nada).
UPDATE public.c7_sync_state
   SET compra_api_grupos = CASE compra_api
         WHEN 'admin' THEN ARRAY['admin']::text[]
         WHEN 'todos' THEN ARRAY['admin', 'base', 'pro', 'business']::text[]
         ELSE '{}'::text[] END
 WHERE id = 1 AND compra_api_grupos = '{}' AND compra_api_usuarios = '{}';

-- ── Pedido de reembolso: parcial e aberto pela Velo ─────────────────────────
ALTER TABLE public.c7_reembolsos_venda
  ADD COLUMN IF NOT EXISTS parcial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS aberto_pela_velo boolean NOT NULL DEFAULT false;

-- ── 3/4. Compra que já saiu (ou voltou guardada) ────────────────────────────
CREATE OR REPLACE FUNCTION public.c7_compra_ja_enviada(c public.c7_compras)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT upper(coalesce(c.c7_status, '')) IN ('ENVIADO', 'ENTREGUE', 'DEVOLVIDO')
      OR upper(coalesce(c.c7_etiqueta->>'status', '')) = 'UTILIZADA'
      OR c.guardado_ate IS NOT NULL;
$$;

-- Crédito: mesma função da 0104, mais a recusa com o produto guardado.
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
  IF c.guardado_ate IS NOT NULL THEN RETURN jsonb_build_object('ok', false, 'erro', 'produto_guardado'); END IF;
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
  UPDATE public.c7_reembolsos_venda
     SET status = 'recusado', motivo_recusa = 'O valor desta venda já está a entrar no seu Saldo Velo.', decidido_em = now(), updated_at = now()
   WHERE compra_id = c.id AND status = 'pendente' AND id IS DISTINCT FROM p_reembolso_venda;
  RETURN jsonb_build_object('ok', true, 'repetido', false, 'credito_id', v_id, 'valor', v_valor, 'user_id', c.user_id);
END;
$$;

-- Reembolso de venda: mesma função da 0104, mais a recusa com o produto já enviado.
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
  IF public.c7_compra_ja_enviada(c) THEN RETURN jsonb_build_object('ok', false, 'erro', 'ja_enviado'); END IF;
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

-- Trigger: as duas pontas, qualquer caminho (admin, cron, SQL).
CREATE OR REPLACE FUNCTION public.c7_compras_guardado_sem_credito()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.guardado_ate IS NOT NULL AND OLD.guardado_ate IS NULL
     AND EXISTS (SELECT 1 FROM public.c7_creditos WHERE compra_id = NEW.id AND status IN ('a_entrar', 'creditado')) THEN
    RAISE EXCEPTION 'c7_guardado_com_credito: a compra % tem crédito a entrar ou creditado', NEW.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS c7_compras_guardado_sem_credito ON public.c7_compras;
CREATE TRIGGER c7_compras_guardado_sem_credito BEFORE UPDATE OF guardado_ate ON public.c7_compras
  FOR EACH ROW EXECUTE FUNCTION public.c7_compras_guardado_sem_credito();

CREATE OR REPLACE FUNCTION public.c7_creditos_sem_guardado()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.status IN ('a_entrar', 'creditado')
     AND EXISTS (SELECT 1 FROM public.c7_compras WHERE id = NEW.compra_id AND guardado_ate IS NOT NULL) THEN
    RAISE EXCEPTION 'c7_credito_com_guardado: a compra % tem produto guardado', NEW.compra_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS c7_creditos_sem_guardado ON public.c7_creditos;
CREATE TRIGGER c7_creditos_sem_guardado BEFORE INSERT ON public.c7_creditos
  FOR EACH ROW EXECUTE FUNCTION public.c7_creditos_sem_guardado();

-- ── 2. Aprovado sozinho, sem teto ───────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.c7_reembolso_venda_aprovar_auto(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos_venda%ROWTYPE;
  k jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('c7_reembolso_venda_auto'));
  IF NOT coalesce((SELECT reembolso_automatico FROM public.c7_sync_state WHERE id = 1), false) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'desligado');
  END IF;
  SELECT * INTO r FROM public.c7_reembolsos_venda WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status <> 'pendente' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  IF r.parcial THEN RETURN jsonb_build_object('ok', false, 'erro', 'parcial'); END IF;
  k := public.c7_reembolso_venda_aprovar(p_id, NULL);
  IF coalesce((k->>'ok')::boolean, false) THEN
    UPDATE public.c7_reembolsos_venda SET automatico = true WHERE id = p_id;
  END IF;
  RETURN k;
END;
$$;

-- Números do dia (fuso de São Paulo) para o resumo diário e o alerta fora do normal.
-- p_user: pedidos do vendedor hoje (não recusados). Média: total por dia dos 14 dias
-- anteriores (dias sem pedido contam como zero).
CREATE OR REPLACE FUNCTION public.c7_reembolsos_venda_numeros(p_user uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH d AS (SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date AS hoje),
  v AS (
    SELECT r.*, (r.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS dia,
           (r.decidido_em AT TIME ZONE 'America/Sao_Paulo')::date AS dia_decidido
      FROM public.c7_reembolsos_venda r, d
     WHERE r.created_at >= (d.hoje - 15)::timestamp AT TIME ZONE 'America/Sao_Paulo'
        OR r.decidido_em >= (d.hoje - 1)::timestamp AT TIME ZONE 'America/Sao_Paulo'
  )
  SELECT jsonb_build_object(
    'hoje', (SELECT hoje FROM d),
    'do_vendedor_hoje', (SELECT count(*) FROM v, d WHERE p_user IS NOT NULL AND v.user_id = p_user AND v.dia = d.hoje AND v.status <> 'recusado'),
    'total_hoje', (SELECT coalesce(sum(valor), 0) FROM v, d WHERE v.dia = d.hoje AND v.status <> 'recusado'),
    'media_14d', (SELECT round(coalesce(sum(valor), 0) / 14.0, 2) FROM v, d WHERE v.dia BETWEEN d.hoje - 14 AND d.hoje - 1 AND v.status <> 'recusado'),
    'auto_hoje', (SELECT count(*) FROM v, d WHERE v.automatico AND v.status = 'aprovado' AND v.dia_decidido = d.hoje),
    'auto_total_hoje', (SELECT coalesce(sum(valor), 0) FROM v, d WHERE v.automatico AND v.status = 'aprovado' AND v.dia_decidido = d.hoje),
    'pendentes', (SELECT count(*) FROM public.c7_reembolsos_venda WHERE status = 'pendente')
  );
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_compra_ja_enviada(public.c7_compras)',
    'public.c7_credito_abrir(uuid, numeric, text, text, jsonb, uuid, uuid)',
    'public.c7_reembolso_venda_aprovar(uuid, uuid)',
    'public.c7_reembolso_venda_aprovar_auto(uuid)',
    'public.c7_reembolsos_venda_numeros(uuid)',
    'public.c7_compras_guardado_sem_credito()',
    'public.c7_creditos_sem_guardado()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
