-- 0112 — O colchão da Velo passa a ser o Saldo Velo de uma conta (28/12/2026, pedido do dono)
--
-- Antes (0110): saldo separado em c7_colchao, com aporte próprio. Agora: o colchão É o disponível
-- (c7_saldos) da conta em c7_sync_state.colchao_user_id. Recarga normal dessa conta = aporte.
-- Compras e saques dela continuam normais e usam o mesmo saldo.
--
--   • colchao_adiantamento (−)  reembolso de venda pago ao vendedor, sai do disponível da conta
--   • colchao_recuperacao  (+)  a C7 devolveu (automático ou à mão), volta para a conta que pagou
--
-- Os dois passam por c7_lancar (trava da linha, UNIQUE (tipo, ref), livro). Como o dinheiro já
-- está dentro de c7_soma_saldos, c7_colchao_resumo devolve 'saldo' = 0 (chave antiga, só o que
-- estivesse no colchão separado) e o valor de verdade em 'disponivel': quem soma o 'saldo' antigo
-- na trava da fila não conta duas vezes.
--
-- As tabelas da 0110 ficam (histórico). Nenhuma policy muda; nenhum interruptor muda.

ALTER TABLE public.c7_sync_state ADD COLUMN IF NOT EXISTS colchao_user_id uuid
  REFERENCES auth.users(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.c7_sync_state.colchao_user_id IS
  'Conta cujo Saldo Velo disponível é o colchão dos reembolsos de venda. Nulo = sem colchão (tudo fica "a entrar").';
UPDATE public.c7_sync_state SET colchao_user_id = '2af69ba1-536e-42a9-970f-ef69508b7880'
 WHERE id = 1 AND colchao_user_id IS NULL
   AND EXISTS (SELECT 1 FROM auth.users WHERE id = '2af69ba1-536e-42a9-970f-ef69508b7880');

-- Conta que pagou o adiantamento (nulo = pago pelo colchão separado da 0110).
ALTER TABLE public.c7_adiantamentos ADD COLUMN IF NOT EXISTS conta_user_id uuid;

ALTER TABLE public.c7_movimentos DROP CONSTRAINT IF EXISTS c7_movimentos_tipo_check;
ALTER TABLE public.c7_movimentos ADD CONSTRAINT c7_movimentos_tipo_check CHECK (tipo IN (
  'recarga', 'estorno_recarga', 'pedido', 'pedido_volta', 'devolucao_pix', 'devolucao_volta', 'ajuste', 'reembolso_venda',
  'colchao_adiantamento', 'colchao_recuperacao'
));

-- Sobrou dinheiro no colchão separado: passa para a conta, uma vez só.
DO $$
DECLARE
  v_saldo numeric(12,2);
  v_conta uuid;
  l jsonb;
BEGIN
  SELECT colchao_user_id INTO v_conta FROM public.c7_sync_state WHERE id = 1;
  SELECT saldo INTO v_saldo FROM public.c7_colchao WHERE id = 1 FOR UPDATE;
  IF coalesce(v_saldo, 0) > 0 AND v_conta IS NOT NULL THEN
    l := public.c7_colchao_lancar('estorno_aporte', -v_saldo, 'migra-0112', NULL, NULL, 'Colchão virou o Saldo Velo da conta', NULL);
    IF (l->>'ok')::boolean AND NOT (l->>'repetido')::boolean THEN
      PERFORM public.c7_lancar(v_conta, 'ajuste', v_saldo, 'colchao-migra-0112', false, NULL, NULL, NULL, 'Saldo do colchão antigo', NULL);
    END IF;
  END IF;
END $$;

-- ── Recarga paga / estornada ────────────────────────────────────────────────
-- PIX de aporte antigo (destino 'colchao') pago depois da mudança: cai na conta do colchão.
CREATE OR REPLACE FUNCTION public.c7_recarga_paga(p_c7_recarga_id text, p_valor numeric, p_pago_em timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_recargas%ROWTYPE;
  v_lanc jsonb;
  v_user uuid;
  v_antigo boolean;
BEGIN
  SELECT * INTO r FROM public.c7_recargas WHERE c7_recarga_id = p_c7_recarga_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'recarga_desconhecida');
  END IF;
  IF coalesce(p_valor, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido');
  END IF;

  v_user := r.user_id;
  v_antigo := false;
  IF r.destino = 'colchao' THEN
    -- Já creditado no colchão antigo (aviso repetido da C7): não credita de novo.
    v_antigo := EXISTS (SELECT 1 FROM public.c7_colchao_movimentos WHERE tipo = 'aporte' AND ref = p_c7_recarga_id);
    v_user := coalesce((SELECT user_id FROM public.c7_movimentos WHERE tipo = 'recarga' AND ref = p_c7_recarga_id),
                       (SELECT colchao_user_id FROM public.c7_sync_state WHERE id = 1), r.user_id);
  END IF;
  IF v_antigo THEN
    v_lanc := jsonb_build_object('ok', true, 'repetido', true);
  ELSE
    v_lanc := public.c7_lancar(v_user, 'recarga', p_valor, p_c7_recarga_id, false, r.compra_id, r.id, NULL,
      CASE WHEN round(p_valor, 2) <> r.valor THEN format('valor pedido %s, valor pago %s', r.valor, round(p_valor, 2)) END, NULL);
  END IF;

  UPDATE public.c7_recargas
     SET status = CASE WHEN status = 'estornado' THEN status ELSE 'pago' END,
         pago_em = coalesce(pago_em, p_pago_em, now()),
         valor_creditado = round(p_valor, 2),
         copia_e_cola = NULL,
         qr_code_url = NULL,
         updated_at = now()
   WHERE id = r.id;

  RETURN v_lanc || jsonb_build_object('user_id', v_user, 'compra_id', r.compra_id, 'recarga_id', r.id, 'destino', r.destino);
END;
$$;

CREATE OR REPLACE FUNCTION public.c7_recarga_estornada(p_c7_recarga_id text, p_valor_estornado_total numeric, p_status text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_recargas%ROWTYPE;
  v_total numeric(12,2) := round(coalesce(p_valor_estornado_total, 0), 2);
  v_delta numeric(12,2);
  v_user uuid;
  v_lanc jsonb := jsonb_build_object('ok', true, 'repetido', true);
BEGIN
  SELECT * INTO r FROM public.c7_recargas WHERE c7_recarga_id = p_c7_recarga_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'recarga_desconhecida');
  END IF;
  v_user := r.user_id;
  IF r.destino = 'colchao' THEN
    v_user := coalesce((SELECT user_id FROM public.c7_movimentos WHERE tipo = 'recarga' AND ref = p_c7_recarga_id),
                       (SELECT colchao_user_id FROM public.c7_sync_state WHERE id = 1), r.user_id);
  END IF;
  v_delta := v_total - r.valor_estornado;
  IF v_delta > 0 THEN
    v_lanc := public.c7_lancar(v_user, 'estorno_recarga', -v_delta, p_c7_recarga_id || ':' || v_total::text,
      false, r.compra_id, r.id, NULL, 'PIX da recarga voltou para quem pagou', NULL);
  END IF;
  UPDATE public.c7_recargas
     SET valor_estornado = greatest(valor_estornado, v_total),
         status = CASE WHEN p_status = 'estornado' THEN 'estornado' ELSE status END,
         updated_at = now()
   WHERE id = r.id;
  RETURN v_lanc || jsonb_build_object('user_id', v_user, 'delta', greatest(v_delta, 0), 'destino', r.destino, 'a_cobrir', 0);
END;
$$;

-- ── Adiantar: sai do disponível da conta do colchão, entra no do vendedor ───
-- Mesmas travas da 0110: crédito a entrar de reembolso de venda, C7 consultada há menos de
-- 10 min, não despachado, um adiantamento por compra. Não cobre → nada muda (segue a entrar).
CREATE OR REPLACE FUNCTION public.c7_credito_adiantar(p_credito uuid, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.c7_creditos%ROWTYPE;
  c public.c7_compras%ROWTYPE;
  v_conta uuid;
  l jsonb;
  v_id uuid;
BEGIN
  SELECT * INTO k FROM public.c7_creditos WHERE id = p_credito FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF k.status <> 'a_entrar' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || k.status); END IF;
  IF k.origem <> 'reembolso_venda' THEN RETURN jsonb_build_object('ok', false, 'erro', 'so_reembolso_venda'); END IF;
  SELECT * INTO c FROM public.c7_compras WHERE id = k.compra_id;
  IF public.c7_compra_ja_enviada(c) THEN RETURN jsonb_build_object('ok', false, 'erro', 'ja_enviado'); END IF;
  IF c.ultima_consulta_em IS NULL OR c.ultima_consulta_em < now() - interval '10 minutes' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'sem_consulta_c7');
  END IF;
  IF EXISTS (SELECT 1 FROM public.c7_adiantamentos WHERE compra_id = c.id) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'ja_adiantado');
  END IF;
  SELECT colchao_user_id INTO v_conta FROM public.c7_sync_state WHERE id = 1;
  IF v_conta IS NULL THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_conta_colchao'); END IF;
  -- Venda da própria conta do colchão: adiantar para si mesma não paga nada. Espera a C7.
  IF v_conta = k.user_id THEN RETURN jsonb_build_object('ok', false, 'erro', 'propria_conta'); END IF;
  l := public.c7_lancar(v_conta, 'colchao_adiantamento', -k.valor, c.id::text, true, c.id, NULL, NULL,
                        'Reembolso de venda adiantado a um vendedor', p_admin);
  IF NOT (l->>'ok')::boolean THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'colchao_insuficiente', 'saldo', greatest(0, (l->>'saldo')::numeric));
  END IF;
  -- Só com débito novo: um lançamento antigo da mesma compra nunca paga outra vez.
  IF coalesce((l->>'repetido')::boolean, false) THEN RETURN jsonb_build_object('ok', false, 'erro', 'ja_adiantado'); END IF;
  INSERT INTO public.c7_adiantamentos (compra_id, credito_id, user_id, valor, conta_user_id)
  VALUES (c.id, k.id, k.user_id, k.valor, v_conta) RETURNING id INTO v_id;
  PERFORM public.c7_lancar(k.user_id, 'reembolso_venda', k.valor, 'credito:' || k.id::text, false, c.id, NULL, NULL,
                           'Reembolso de venda (adiantado pela Velo)', p_admin);
  UPDATE public.c7_creditos SET status = 'creditado', creditado_por = p_admin, creditado_em = now(), updated_at = now() WHERE id = k.id;
  RETURN jsonb_build_object('ok', true, 'adiantamento_id', v_id, 'user_id', k.user_id, 'valor', k.valor, 'colchao', l->'saldo');
END;
$$;

-- "C7 creditou": volta para o disponível da conta que pagou (ou a configurada, se foi pago pelo
-- colchão antigo), uma vez só.
CREATE OR REPLACE FUNCTION public.c7_adiantamento_recuperar(p_id uuid, p_admin uuid, p_automatico boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a public.c7_adiantamentos%ROWTYPE;
  v_conta uuid;
  l jsonb;
BEGIN
  SELECT * INTO a FROM public.c7_adiantamentos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF a.status = 'recuperado' OR (a.status = 'perdido' AND coalesce(p_automatico, false)) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || a.status);
  END IF;
  v_conta := coalesce(a.conta_user_id, (SELECT colchao_user_id FROM public.c7_sync_state WHERE id = 1));
  IF v_conta IS NULL THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_conta_colchao'); END IF;
  l := public.c7_lancar(v_conta, 'colchao_recuperacao', a.valor, a.id::text, false, a.compra_id, NULL, NULL, 'C7 creditou', p_admin);
  UPDATE public.c7_adiantamentos
     SET status = 'recuperado', recuperado_em = now(), recuperado_por = p_admin,
         recuperado_automatico = coalesce(p_automatico, false), updated_at = now()
   WHERE id = a.id;
  RETURN l || jsonb_build_object('status', 'recuperado', 'valor', a.valor);
END;
$$;

-- ── Resumo do colchão ───────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.c7_colchao_resumo()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    -- Só o colchão separado da 0110 (0 desde a 0112). O disponível da conta já está em c7_soma_saldos.
    'saldo', (SELECT saldo FROM public.c7_colchao WHERE id = 1),
    'a_cobrir', (SELECT a_cobrir FROM public.c7_colchao WHERE id = 1),
    'conta_user_id', (SELECT colchao_user_id FROM public.c7_sync_state WHERE id = 1),
    'disponivel', coalesce((SELECT greatest(s.saldo, 0) FROM public.c7_saldos s
                             WHERE s.user_id = (SELECT colchao_user_id FROM public.c7_sync_state WHERE id = 1)), 0),
    'minimo', 100,
    'c7_deve', (SELECT coalesce(sum(valor), 0) FROM public.c7_adiantamentos WHERE status = 'aberto'),
    'abertos', (SELECT count(*) FROM public.c7_adiantamentos WHERE status = 'aberto'),
    'antigos', (SELECT count(*) FROM public.c7_adiantamentos WHERE status = 'aberto' AND created_at < now() - interval '30 days'),
    'perdido', (SELECT coalesce(sum(valor), 0) FROM public.c7_adiantamentos WHERE status = 'perdido')
  );
$$;

-- ── Checagem do livro ───────────────────────────────────────────────────────
-- O disponível da conta já entra na soma por vendedor. O bloco 'colchao' confere outra coisa:
-- cada adiantamento tem o débito certo, cada recuperado tem o crédito certo e não sobra
-- lançamento de colchão sem adiantamento.
CREATE OR REPLACE FUNCTION public.c7_conferir_livro()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_div jsonb;
  v_saq jsonb;
  v_n int;
  v_errados int;
  v_esperado numeric(12,2);
  v_livro numeric(12,2);
  v_antigo_ok boolean;
BEGIN
  WITH l AS (SELECT user_id, sum(valor) AS soma FROM public.c7_movimentos GROUP BY user_id),
       t AS (
         SELECT coalesce(s.user_id, l.user_id) AS user_id, coalesce(s.saldo, 0) AS saldo, coalesce(l.soma, 0) AS livro
           FROM public.c7_saldos s FULL OUTER JOIN l ON l.user_id = s.user_id
       )
  SELECT count(*), coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'saldo', saldo, 'livro', livro, 'diferenca', saldo - livro))
                    FILTER (WHERE abs(saldo - livro) >= 0.01), '[]'::jsonb)
    INTO v_n, v_div FROM t;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'user_id', r.user_id, 'valor', r.valor, 'status', r.status,
                                               'problema', CASE WHEN d.id IS NULL THEN 'sem_debito' ELSE 'valor_voltou' END)), '[]'::jsonb)
    INTO v_saq
    FROM public.c7_reembolsos r
    LEFT JOIN public.c7_movimentos d ON d.tipo = 'devolucao_pix' AND d.ref = r.id::text
    LEFT JOIN public.c7_movimentos v ON v.tipo = 'devolucao_volta' AND v.ref = r.id::text
   WHERE r.tipo = 'saldo' AND r.status IN ('pendente', 'enviando', 'enviado')
     AND (d.id IS NULL OR v.id IS NOT NULL);

  -- Esperado pelos adiantamentos × lançado no livro.
  SELECT coalesce(sum(CASE WHEN conta_user_id IS NOT NULL THEN -valor ELSE 0 END
                    + CASE WHEN status = 'recuperado' AND (conta_user_id IS NOT NULL OR NOT EXISTS (
                        SELECT 1 FROM public.c7_colchao_movimentos o WHERE o.tipo = 'recuperacao' AND o.ref = c7_adiantamentos.id::text))
                      THEN valor ELSE 0 END), 0)
    INTO v_esperado FROM public.c7_adiantamentos;
  SELECT coalesce(sum(valor), 0) INTO v_livro FROM public.c7_movimentos WHERE tipo IN ('colchao_adiantamento', 'colchao_recuperacao');
  SELECT count(*) INTO v_errados FROM (
    SELECT 1 FROM public.c7_adiantamentos a
      LEFT JOIN public.c7_movimentos m ON m.tipo = 'colchao_adiantamento' AND m.ref = a.compra_id::text
     WHERE a.conta_user_id IS NOT NULL AND (m.id IS NULL OR m.valor <> -a.valor OR m.user_id <> a.conta_user_id)
    UNION ALL
    SELECT 1 FROM public.c7_adiantamentos a
      JOIN public.c7_movimentos m ON m.tipo = 'colchao_recuperacao' AND m.ref = a.id::text
     WHERE a.status <> 'recuperado' OR m.valor <> a.valor
    UNION ALL
    SELECT 1 FROM public.c7_movimentos m
     WHERE m.tipo = 'colchao_adiantamento' AND NOT EXISTS (SELECT 1 FROM public.c7_adiantamentos a WHERE a.compra_id::text = m.ref)
    UNION ALL
    SELECT 1 FROM public.c7_movimentos m
     WHERE m.tipo = 'colchao_recuperacao' AND NOT EXISTS (SELECT 1 FROM public.c7_adiantamentos a WHERE a.id::text = m.ref)
  ) x;
  SELECT k.saldo = coalesce((SELECT sum(valor) FROM public.c7_colchao_movimentos), 0) INTO v_antigo_ok FROM public.c7_colchao k WHERE k.id = 1;

  RETURN jsonb_build_object(
    'ok', jsonb_array_length(v_div) = 0 AND jsonb_array_length(v_saq) = 0 AND v_errados = 0 AND v_esperado = v_livro AND v_antigo_ok,
    'vendedores', v_n, 'divergentes', v_div, 'saques_inconsistentes', v_saq,
    'colchao', jsonb_build_object('ok', v_errados = 0 AND v_esperado = v_livro AND v_antigo_ok, 'saldo', v_esperado, 'livro', v_livro, 'errados', v_errados),
    'em', now());
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_recarga_paga(text, numeric, timestamptz)',
    'public.c7_recarga_estornada(text, numeric, text)',
    'public.c7_credito_adiantar(uuid, uuid)',
    'public.c7_adiantamento_recuperar(uuid, uuid, boolean)',
    'public.c7_colchao_resumo()',
    'public.c7_conferir_livro()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
