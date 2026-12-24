-- 0110 — Colchão da Velo para os reembolsos de venda (24/12/2026, pedido do dono)
--
-- A C7 não tem estorno pela API e ainda não confirmou se estorna sozinha quando a venda é
-- cancelada no ML antes do despacho. A Velo adianta o reembolso ao vendedor com dinheiro dela
-- guardado na carteira da C7 (o "colchão") e recupera depois.
--
--   • c7_colchao             saldo do colchão (uma linha; CHECK saldo >= 0: nunca negativo).
--   • c7_colchao_movimentos  livro do colchão, separado do livro dos vendedores:
--       aporte (+)          recarga PIX gerada pelo admin (c7_recargas.destino = 'colchao')
--       estorno_aporte (−)  o PIX do aporte voltou para quem pagou
--       adiantamento (−)    reembolso de venda pago ao vendedor na hora
--       recuperacao (+)     a C7 devolveu o valor (automático ou marcado à mão)
--   • c7_adiantamentos       um por compra: aberto (a C7 deve) → recuperado ou perdido.
--
-- O dinheiro do vendedor continua passando só por c7_lancar (tipo 'reembolso_venda', ref
-- 'credito:<id>'), então o crédito daquela compra fica 'creditado' e não abre outro.
-- Carteira da C7 = saldos + reservado + em saque + colchão. Adiantar tira do colchão e põe no
-- vendedor: a soma não muda. Recuperar: a carteira sobe e o colchão sobe junto.
-- Saque do valor pago pelo colchão: só 7 dias depois (como o depósito).
--
-- RLS: tabelas novas com RLS ligado e sem policy (só service_role). Nenhuma policy muda.

ALTER TABLE public.c7_recargas ADD COLUMN IF NOT EXISTS destino text NOT NULL DEFAULT 'vendedor';
ALTER TABLE public.c7_recargas DROP CONSTRAINT IF EXISTS c7_recargas_destino_check;
ALTER TABLE public.c7_recargas ADD CONSTRAINT c7_recargas_destino_check
  CHECK (destino = 'vendedor' OR (destino = 'colchao' AND compra_id IS NULL));

CREATE TABLE IF NOT EXISTS public.c7_colchao (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  saldo numeric(12,2) NOT NULL DEFAULT 0 CHECK (saldo >= 0),
  -- Aporte estornado quando o dinheiro já tinha sido usado: os próximos créditos cobrem antes.
  a_cobrir numeric(12,2) NOT NULL DEFAULT 0 CHECK (a_cobrir >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.c7_colchao (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.c7_adiantamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  compra_id uuid NOT NULL UNIQUE REFERENCES public.c7_compras(id) ON DELETE RESTRICT,
  credito_id uuid NOT NULL UNIQUE REFERENCES public.c7_creditos(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL,
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  status text NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto', 'recuperado', 'perdido')),
  recuperado_em timestamptz,
  recuperado_por uuid,
  recuperado_automatico boolean NOT NULL DEFAULT false,
  perdido_em timestamptz,
  perdido_por uuid,
  perdido_motivo text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'perdido' OR coalesce(btrim(perdido_motivo), '') <> '')
);
CREATE INDEX IF NOT EXISTS c7_adiantamentos_status_idx ON public.c7_adiantamentos (status, created_at);

CREATE TABLE IF NOT EXISTS public.c7_colchao_movimentos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tipo text NOT NULL CHECK (tipo IN ('aporte', 'estorno_aporte', 'adiantamento', 'recuperacao')),
  valor numeric(12,2) NOT NULL CHECK (valor <> 0),
  saldo_depois numeric(12,2) NOT NULL CHECK (saldo_depois >= 0),
  ref text NOT NULL,
  recarga_id uuid REFERENCES public.c7_recargas(id) ON DELETE RESTRICT,
  compra_id uuid REFERENCES public.c7_compras(id) ON DELETE RESTRICT,
  observacao text,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, ref)
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['c7_colchao', 'c7_adiantamentos', 'c7_colchao_movimentos'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;

-- ── Lançamento no livro do colchão (atômico, sem repetir, nunca negativo) ───
CREATE OR REPLACE FUNCTION public.c7_colchao_lancar(
  p_tipo text, p_valor numeric, p_ref text, p_recarga uuid DEFAULT NULL, p_compra uuid DEFAULT NULL,
  p_observacao text DEFAULT NULL, p_criado_por uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.c7_colchao%ROWTYPE;
  v_valor numeric(12,2) := round(p_valor, 2);
  v_saldo numeric(12,2);
  v_cobre numeric(12,2);
  v_id bigint;
BEGIN
  IF coalesce(p_ref, '') = '' OR coalesce(v_valor, 0) = 0 THEN RAISE EXCEPTION 'c7_colchao_lancar: argumentos inválidos'; END IF;
  SELECT * INTO k FROM public.c7_colchao WHERE id = 1 FOR UPDATE;
  SELECT id INTO v_id FROM public.c7_colchao_movimentos WHERE tipo = p_tipo AND ref = p_ref;
  IF v_id IS NOT NULL THEN RETURN jsonb_build_object('ok', true, 'repetido', true, 'saldo', k.saldo); END IF;
  v_saldo := k.saldo + v_valor;
  IF v_saldo < 0 THEN RETURN jsonb_build_object('ok', false, 'erro', 'colchao_insuficiente', 'saldo', k.saldo); END IF;
  INSERT INTO public.c7_colchao_movimentos (tipo, valor, saldo_depois, ref, recarga_id, compra_id, observacao, criado_por)
  VALUES (p_tipo, v_valor, v_saldo, p_ref, p_recarga, p_compra, left(p_observacao, 300), p_criado_por)
  RETURNING id INTO v_id;
  -- Dívida de um aporte estornado: o crédito novo cobre antes de ficar livre.
  v_cobre := CASE WHEN v_valor > 0 THEN least(k.a_cobrir, v_saldo) ELSE 0 END;
  IF v_cobre > 0 THEN
    v_saldo := v_saldo - v_cobre;
    INSERT INTO public.c7_colchao_movimentos (tipo, valor, saldo_depois, ref, observacao)
    VALUES ('estorno_aporte', -v_cobre, v_saldo, 'cobertura:' || v_id::text, 'Cobre aporte estornado antes');
  END IF;
  UPDATE public.c7_colchao SET saldo = v_saldo, a_cobrir = a_cobrir - v_cobre, updated_at = now() WHERE id = 1;
  RETURN jsonb_build_object('ok', true, 'repetido', false, 'saldo', v_saldo);
END;
$$;

-- ── Recarga paga / estornada: o aporte vai para o colchão, nunca para o vendedor ──
CREATE OR REPLACE FUNCTION public.c7_recarga_paga(p_c7_recarga_id text, p_valor numeric, p_pago_em timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_recargas%ROWTYPE;
  v_lanc jsonb;
  v_obs text;
BEGIN
  SELECT * INTO r FROM public.c7_recargas WHERE c7_recarga_id = p_c7_recarga_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'recarga_desconhecida');
  END IF;
  IF coalesce(p_valor, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido');
  END IF;

  v_obs := CASE WHEN round(p_valor, 2) <> r.valor THEN format('valor pedido %s, valor pago %s', r.valor, round(p_valor, 2)) END;
  IF r.destino = 'colchao' THEN
    v_lanc := public.c7_colchao_lancar('aporte', p_valor, p_c7_recarga_id, r.id, NULL, v_obs, r.user_id);
  ELSE
    v_lanc := public.c7_lancar(r.user_id, 'recarga', p_valor, p_c7_recarga_id, false, r.compra_id, r.id, NULL, v_obs, NULL);
  END IF;

  UPDATE public.c7_recargas
     SET status = CASE WHEN status = 'estornado' THEN status ELSE 'pago' END,
         pago_em = coalesce(pago_em, p_pago_em, now()),
         valor_creditado = round(p_valor, 2),
         copia_e_cola = NULL,
         qr_code_url = NULL,
         updated_at = now()
   WHERE id = r.id;

  RETURN v_lanc || jsonb_build_object('user_id', r.user_id, 'compra_id', r.compra_id, 'recarga_id', r.id, 'destino', r.destino);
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
  v_tira numeric(12,2);
  v_falta numeric(12,2) := 0;
  v_lanc jsonb := jsonb_build_object('ok', true, 'repetido', true);
BEGIN
  SELECT * INTO r FROM public.c7_recargas WHERE c7_recarga_id = p_c7_recarga_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'recarga_desconhecida');
  END IF;
  v_delta := v_total - r.valor_estornado;
  IF v_delta > 0 AND r.destino = 'colchao' THEN
    -- Tira o que o colchão tem; o que já foi usado vira "a cobrir" (o saldo nunca fica negativo).
    SELECT least(saldo, v_delta) INTO v_tira FROM public.c7_colchao WHERE id = 1 FOR UPDATE;
    v_falta := v_delta - v_tira;
    v_lanc := jsonb_build_object('ok', true, 'repetido', false);
    IF v_tira > 0 THEN
      v_lanc := public.c7_colchao_lancar('estorno_aporte', -v_tira, p_c7_recarga_id || ':' || v_total::text, r.id, NULL,
                                         'PIX do aporte voltou para quem pagou', NULL);
    END IF;
    IF v_falta > 0 THEN UPDATE public.c7_colchao SET a_cobrir = a_cobrir + v_falta, updated_at = now() WHERE id = 1; END IF;
  ELSIF v_delta > 0 THEN
    v_lanc := public.c7_lancar(r.user_id, 'estorno_recarga', -v_delta, p_c7_recarga_id || ':' || v_total::text,
      false, r.compra_id, r.id, NULL, 'PIX da recarga voltou para quem pagou', NULL);
  END IF;
  UPDATE public.c7_recargas
     SET valor_estornado = greatest(valor_estornado, v_total),
         status = CASE WHEN p_status = 'estornado' THEN 'estornado' ELSE status END,
         updated_at = now()
   WHERE id = r.id;
  RETURN v_lanc || jsonb_build_object('user_id', r.user_id, 'delta', greatest(v_delta, 0), 'destino', r.destino, 'a_cobrir', v_falta);
END;
$$;

-- ── Adiantar: o colchão paga o reembolso de venda que está "a entrar" ───────
-- Tudo ou nada. Exige a C7 consultada há menos de 10 min (GET /pedidos/{id}, feita pela
-- Edge Function) e o pedido não despachado. Colchão não cobre → nada muda (segue a entrar).
CREATE OR REPLACE FUNCTION public.c7_credito_adiantar(p_credito uuid, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  k public.c7_creditos%ROWTYPE;
  c public.c7_compras%ROWTYPE;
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
  l := public.c7_colchao_lancar('adiantamento', -k.valor, c.id::text, NULL, c.id, 'Reembolso de venda adiantado ao vendedor', p_admin);
  IF NOT (l->>'ok')::boolean THEN RETURN l; END IF;
  INSERT INTO public.c7_adiantamentos (compra_id, credito_id, user_id, valor)
  VALUES (c.id, k.id, k.user_id, k.valor) RETURNING id INTO v_id;
  PERFORM public.c7_lancar(k.user_id, 'reembolso_venda', k.valor, 'credito:' || k.id::text, false, c.id, NULL, NULL,
                           'Reembolso de venda (adiantado pela Velo)', p_admin);
  UPDATE public.c7_creditos SET status = 'creditado', creditado_por = p_admin, creditado_em = now(), updated_at = now() WHERE id = k.id;
  RETURN jsonb_build_object('ok', true, 'adiantamento_id', v_id, 'user_id', k.user_id, 'valor', k.valor, 'colchao', l->'saldo');
END;
$$;

-- Aprovar: abre o crédito e tenta pagar na hora pelo colchão. Não cobriu → "a entrar".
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
  a jsonb;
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
  -- Outro crédito nasceu no meio (corrida): não é deste reembolso, não paga nada.
  IF coalesce((k->>'repetido')::boolean, false) THEN RETURN jsonb_build_object('ok', false, 'erro', 'ja_devolvido'); END IF;
  UPDATE public.c7_reembolsos_venda
     SET status = 'aprovado', decidido_por = p_admin, decidido_em = now(), updated_at = now()
   WHERE id = r.id;
  a := public.c7_credito_adiantar((k->>'credito_id')::uuid, p_admin);
  RETURN k || jsonb_build_object('status', 'aprovado', 'user_id', r.user_id, 'valor', r.valor,
                                 'pago_pelo_colchao', (a->>'ok')::boolean, 'colchao_erro', a->'erro');
END;
$$;

-- ── Recuperar e perder ──────────────────────────────────────────────────────
-- "C7 creditou": o valor volta ao colchão, uma vez só. Vale também para um que já tinha
-- sido baixado como perdido (a C7 pagou depois).
CREATE OR REPLACE FUNCTION public.c7_adiantamento_recuperar(p_id uuid, p_admin uuid, p_automatico boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a public.c7_adiantamentos%ROWTYPE;
  l jsonb;
BEGIN
  SELECT * INTO a FROM public.c7_adiantamentos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF a.status = 'recuperado' OR (a.status = 'perdido' AND coalesce(p_automatico, false)) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || a.status);
  END IF;
  l := public.c7_colchao_lancar('recuperacao', a.valor, a.id::text, NULL, a.compra_id, 'C7 creditou', p_admin);
  UPDATE public.c7_adiantamentos
     SET status = 'recuperado', recuperado_em = now(), recuperado_por = p_admin,
         recuperado_automatico = coalesce(p_automatico, false), updated_at = now()
   WHERE id = a.id;
  RETURN l || jsonb_build_object('status', 'recuperado', 'valor', a.valor);
END;
$$;

-- "Perdido": a C7 não vai devolver. Prejuízo da Velo; nenhum saldo muda (já saiu do colchão).
CREATE OR REPLACE FUNCTION public.c7_adiantamento_perder(p_id uuid, p_admin uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  a public.c7_adiantamentos%ROWTYPE;
BEGIN
  SELECT * INTO a FROM public.c7_adiantamentos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF a.status <> 'aberto' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || a.status); END IF;
  IF coalesce(btrim(p_motivo), '') = '' THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_motivo'); END IF;
  UPDATE public.c7_adiantamentos
     SET status = 'perdido', perdido_em = now(), perdido_por = p_admin, perdido_motivo = left(btrim(p_motivo), 500), updated_at = now()
   WHERE id = a.id;
  RETURN jsonb_build_object('ok', true, 'status', 'perdido', 'valor', a.valor);
END;
$$;

-- ── Somas para a conferência, a trava da fila e o Resumo ────────────────────
CREATE OR REPLACE FUNCTION public.c7_colchao_resumo()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'saldo', (SELECT saldo FROM public.c7_colchao WHERE id = 1),
    'a_cobrir', (SELECT a_cobrir FROM public.c7_colchao WHERE id = 1),
    'c7_deve', (SELECT coalesce(sum(valor), 0) FROM public.c7_adiantamentos WHERE status = 'aberto'),
    'abertos', (SELECT count(*) FROM public.c7_adiantamentos WHERE status = 'aberto'),
    'antigos', (SELECT count(*) FROM public.c7_adiantamentos WHERE status = 'aberto' AND created_at < now() - interval '30 days'),
    'perdido', (SELECT coalesce(sum(valor), 0) FROM public.c7_adiantamentos WHERE status = 'perdido')
  );
$$;

-- Crédito pago pelo colchão só conta como "a C7 creditou" depois de recuperado.
CREATE OR REPLACE FUNCTION public.c7_totais_carteira()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'recargas', (SELECT coalesce(sum(valor_creditado - valor_estornado), 0) FROM public.c7_recargas),
    'compras', (SELECT coalesce(sum(valor_pago), 0) FROM public.c7_compras WHERE estado = 'feita' AND c7_pedido_id IS NOT NULL),
    'creditados', (SELECT coalesce(sum(k.valor), 0) FROM public.c7_creditos k
                    WHERE k.status = 'creditado'
                      AND NOT EXISTS (SELECT 1 FROM public.c7_adiantamentos a WHERE a.credito_id = k.id AND a.status <> 'recuperado')),
    'retiradas', (SELECT coalesce(sum(valor), 0) FROM public.c7_saques)
  );
$$;

-- ── Quanto pode ser sacado: recarga E reembolso pago pelo colchão, 7 dias ───
CREATE OR REPLACE FUNCTION public.c7_saque_liberado(p_user uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saldo numeric(12,2);
  v_recente numeric(12,2);
  v_bloq numeric(12,2);
  v_falta numeric(12,2);
  v_lib jsonb := '[]'::jsonb;
  v_troca timestamptz;
  m record;
BEGIN
  SELECT coalesce(saldo, 0) INTO v_saldo FROM public.c7_saldos WHERE user_id = p_user;
  v_saldo := coalesce(v_saldo, 0);
  SELECT coalesce(sum(x.valor), 0) INTO v_recente FROM public.c7_movimentos x
   WHERE x.user_id = p_user AND x.created_at > now() - interval '7 days'
     AND (x.tipo IN ('recarga', 'estorno_recarga')
          OR (x.tipo = 'reembolso_venda' AND EXISTS (SELECT 1 FROM public.c7_adiantamentos a WHERE x.ref = 'credito:' || a.credito_id::text)));
  v_bloq := greatest(0, least(v_saldo, v_recente));
  v_falta := v_bloq;
  -- Datas: a entrada mais nova é a última a liberar.
  FOR m IN SELECT x.valor, x.created_at, x.tipo FROM public.c7_movimentos x
            WHERE x.user_id = p_user AND x.created_at > now() - interval '7 days'
              AND (x.tipo = 'recarga'
                   OR (x.tipo = 'reembolso_venda' AND EXISTS (SELECT 1 FROM public.c7_adiantamentos a WHERE x.ref = 'credito:' || a.credito_id::text)))
            ORDER BY x.created_at DESC LOOP
    EXIT WHEN v_falta <= 0;
    v_lib := jsonb_build_object('valor', least(m.valor, v_falta), 'em', m.created_at + interval '7 days',
                                'tipo', CASE WHEN m.tipo = 'recarga' THEN 'recarga' ELSE 'reembolso' END) || '[]'::jsonb || v_lib;
    v_falta := v_falta - least(m.valor, v_falta);
  END LOOP;
  SELECT max(trocada_em) INTO v_troca FROM public.c7_chave_pix_trocas WHERE user_id = p_user;
  RETURN jsonb_build_object(
    'saldo', v_saldo,
    'liberado', v_saldo - v_bloq,
    'bloqueado', v_bloq,
    'liberacoes', (SELECT coalesce(jsonb_agg(x ORDER BY (x->>'em')::timestamptz), '[]'::jsonb) FROM jsonb_array_elements(v_lib) x),
    'chave_bloqueada_ate', CASE WHEN v_troca > now() - interval '24 hours' THEN v_troca + interval '24 hours' END,
    'minimo', 20
  );
END;
$$;

-- ── Checagem do livro: também o colchão (saldo = soma do livro dele) ────────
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
  v_col numeric(12,2);
  v_col_livro numeric(12,2);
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
  SELECT saldo INTO v_col FROM public.c7_colchao WHERE id = 1;
  SELECT coalesce(sum(valor), 0) INTO v_col_livro FROM public.c7_colchao_movimentos;
  RETURN jsonb_build_object('ok', jsonb_array_length(v_div) = 0 AND jsonb_array_length(v_saq) = 0 AND v_col = v_col_livro,
                            'vendedores', v_n, 'divergentes', v_div, 'saques_inconsistentes', v_saq,
                            'colchao', jsonb_build_object('ok', v_col = v_col_livro, 'saldo', v_col, 'livro', v_col_livro), 'em', now());
END;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_colchao_lancar(text, numeric, text, uuid, uuid, text, uuid)',
    'public.c7_recarga_paga(text, numeric, timestamptz)',
    'public.c7_recarga_estornada(text, numeric, text)',
    'public.c7_credito_adiantar(uuid, uuid)',
    'public.c7_reembolso_venda_aprovar(uuid, uuid)',
    'public.c7_adiantamento_recuperar(uuid, uuid, boolean)',
    'public.c7_adiantamento_perder(uuid, uuid, text)',
    'public.c7_colchao_resumo()',
    'public.c7_totais_carteira()',
    'public.c7_saque_liberado(uuid)',
    'public.c7_conferir_livro()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
