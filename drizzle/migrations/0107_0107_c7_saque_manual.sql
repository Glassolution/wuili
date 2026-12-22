-- 0107 — Saques manuais e travas de segurança (22/12/2026, pedido do dono)
--
-- A ValidaPay confirmou: PIX de saída só para a própria conta da Velo. Os saques do Saldo
-- Velo passam a ser pagos à mão pelo admin (banco) e marcados como pagos com o ID E2E do
-- comprovante. Travas:
--   • estado único: pendente/enviando ("em saque") → enviado ("pago") ou recusado ("não
--     pago"), uma vez só (linha travada com FOR UPDATE; status final não muda);
--   • valor travado no pedido (marcar como pago não recebe valor);
--   • E2E obrigatório, formato do BCB, único no banco; guarda quem marcou e quando;
--   • chave Pix do momento do pedido (pix_chave + pix_chave_tipo); trocar a chave avisa o
--     vendedor e bloqueia novos saques por 24 h (c7_chave_pix_trocas, via trigger);
--   • recarga só pode ser sacada 7 dias depois (proteção contra PIX contestado / MED);
--   • saque acima de R$ 500 pede confirmação extra no admin;
--   • mínimo de R$ 20 no saque pedido pelo vendedor;
--   • checagem diária: saldo de cada vendedor = soma do livro-caixa, e cada saque em
--     aberto tem o débito no livro (c7_conferir_livro).
-- Automações: reembolso de venda aprovado sozinho dentro do teto diário
-- (c7_reembolso_venda_aprovar_auto) e "C7 creditou" automático (interruptor
-- credito_automatico, desligado; totais em c7_totais_carteira).
-- Nenhuma policy existente muda. Tabelas novas com RLS ligado e sem policy (só service_role).

-- ── Colunas ─────────────────────────────────────────────────────────────────
ALTER TABLE public.c7_reembolsos
  ADD COLUMN IF NOT EXISTS pix_chave_tipo text,
  ADD COLUMN IF NOT EXISTS e2e_id text,
  ADD COLUMN IF NOT EXISTS pago_por uuid,
  ADD COLUMN IF NOT EXISTS pago_em timestamptz,
  ADD COLUMN IF NOT EXISTS confirmado_valor_alto boolean NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS c7_reembolsos_e2e_unico
  ON public.c7_reembolsos (upper(e2e_id)) WHERE e2e_id IS NOT NULL;

ALTER TABLE public.c7_reembolsos_venda
  ADD COLUMN IF NOT EXISTS automatico boolean NOT NULL DEFAULT false;

ALTER TABLE public.c7_creditos
  ADD COLUMN IF NOT EXISTS creditado_automatico boolean NOT NULL DEFAULT false;

ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS credito_automatico boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS carteira_base numeric(14,2),
  ADD COLUMN IF NOT EXISTS carteira_sobra_anterior numeric(14,2);

-- ── Trocas de chave Pix ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_chave_pix_trocas (
  id bigserial PRIMARY KEY,
  user_id uuid NOT NULL,
  trocada_em timestamptz NOT NULL DEFAULT now(),
  final_antiga text,
  final_nova text
);
CREATE INDEX IF NOT EXISTS c7_chave_pix_trocas_user_idx ON public.c7_chave_pix_trocas (user_id, trocada_em DESC);
ALTER TABLE public.c7_chave_pix_trocas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.c7_chave_pix_trocas FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.c7_chave_pix_trocas TO service_role;
GRANT USAGE, SELECT ON SEQUENCE public.c7_chave_pix_trocas_id_seq TO service_role;

-- Retiradas da ValidaPay para a conta bancária da Velo (mesma titularidade), uma por semana.
CREATE TABLE IF NOT EXISTS public.c7_validapay_retiradas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semana date NOT NULL UNIQUE,
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  status text NOT NULL DEFAULT 'enviando' CHECK (status IN ('enviando', 'processando', 'enviado', 'falhou')),
  withdrawal_id text,
  resposta jsonb,
  erro text,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.c7_validapay_retiradas ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.c7_validapay_retiradas FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.c7_validapay_retiradas TO service_role;

-- Mesma chave escrita de outro jeito não conta como troca (máscara, +55 no telefone).
CREATE OR REPLACE FUNCTION public.c7_chave_norm(t text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE v text := lower(btrim(coalesce(t, '')));
BEGIN
  IF position('@' in v) > 0 THEN RETURN regexp_replace(v, '\s', '', 'g'); END IF;
  v := regexp_replace(v, '[^a-z0-9]', '', 'g');
  IF v ~ '^55[0-9]{10,11}$' THEN v := substr(v, 3); END IF;
  RETURN v;
END;
$$;

CREATE OR REPLACE FUNCTION public.c7_profiles_chave_pix_trocou()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.c7_chave_norm(OLD.pix_key) <> '' AND public.c7_chave_norm(NEW.pix_key) <> public.c7_chave_norm(OLD.pix_key) THEN
    INSERT INTO public.c7_chave_pix_trocas (user_id, final_antiga, final_nova)
    VALUES (NEW.user_id, right(public.c7_chave_norm(OLD.pix_key), 4), right(public.c7_chave_norm(NEW.pix_key), 4));
    INSERT INTO public.notifications (user_id, type, title, message, metadata)
    VALUES (NEW.user_id, 'warning', 'Chave Pix alterada',
            'A chave Pix da sua conta Velo foi alterada. Por segurança, novos saques ficam bloqueados por 24 horas. Se não foi você, fale com o suporte agora.',
            jsonb_build_object('origem', 'c7-chave-pix'));
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS c7_chave_pix_trocou ON public.profiles;
CREATE TRIGGER c7_chave_pix_trocou AFTER UPDATE OF pix_key ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.c7_profiles_chave_pix_trocou();

-- ── Quanto pode ser sacado ──────────────────────────────────────────────────
-- Recarga (menos estorno) dos últimos 7 dias fica presa, até o tamanho do saldo (o que se
-- gasta sai primeiro do dinheiro mais antigo). Crédito de reembolso não tem carência.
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
  SELECT coalesce(sum(valor), 0) INTO v_recente FROM public.c7_movimentos
   WHERE user_id = p_user AND tipo IN ('recarga', 'estorno_recarga') AND created_at > now() - interval '7 days';
  v_bloq := greatest(0, least(v_saldo, v_recente));
  v_falta := v_bloq;
  -- Datas: a recarga mais nova é a última a liberar.
  FOR m IN SELECT valor, created_at FROM public.c7_movimentos
            WHERE user_id = p_user AND tipo = 'recarga' AND created_at > now() - interval '7 days'
            ORDER BY created_at DESC LOOP
    EXIT WHEN v_falta <= 0;
    v_lib := jsonb_build_object('valor', least(m.valor, v_falta), 'em', m.created_at + interval '7 days') || '[]'::jsonb || v_lib;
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

-- ── Abrir o saque (em saque) ────────────────────────────────────────────────
-- Tudo numa transação: trava o saldo, confere mínimo, liberado, chave e saque aberto,
-- grava a chave do momento e debita do disponível (devolucao_pix, chave única no livro).
CREATE OR REPLACE FUNCTION public.c7_saque_abrir(
  p_user uuid, p_valor numeric, p_motivo text, p_pedido_pelo_vendedor boolean,
  p_chave text, p_chave_tipo text, p_compra uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_valor numeric(12,2) := round(coalesce(p_valor, 0), 2);
  info jsonb;
  v_id uuid;
  l jsonb;
BEGIN
  IF coalesce(btrim(p_chave), '') = '' THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_chave_pix'); END IF;
  IF v_valor <= 0 THEN RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido'); END IF;
  INSERT INTO public.c7_saldos (user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  PERFORM 1 FROM public.c7_saldos WHERE user_id = p_user FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.c7_reembolsos WHERE user_id = p_user AND tipo = 'saldo' AND status IN ('pendente', 'enviando', 'falhou')) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'saque_aberto');
  END IF;
  info := public.c7_saque_liberado(p_user);
  IF info->>'chave_bloqueada_ate' IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'chave_bloqueada', 'ate', info->'chave_bloqueada_ate');
  END IF;
  IF coalesce(p_pedido_pelo_vendedor, false) AND v_valor < 20 THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'abaixo_do_minimo', 'minimo', 20);
  END IF;
  IF v_valor > (info->>'liberado')::numeric THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'acima_do_liberado', 'liberado', info->'liberado', 'liberacoes', info->'liberacoes');
  END IF;
  INSERT INTO public.c7_reembolsos (user_id, compra_id, tipo, valor, motivo, pedido_pelo_vendedor, pix_chave, pix_chave_tipo)
  VALUES (p_user, p_compra, 'saldo', v_valor, coalesce(nullif(btrim(p_motivo), ''), 'Saque do Saldo Velo'),
          coalesce(p_pedido_pelo_vendedor, false), btrim(p_chave), nullif(btrim(coalesce(p_chave_tipo, '')), ''))
  RETURNING id INTO v_id;
  l := public.c7_lancar(p_user, 'devolucao_pix', -v_valor, v_id::text, true, p_compra, NULL, v_id, p_motivo, NULL);
  IF NOT (l->>'ok')::boolean THEN
    RAISE EXCEPTION 'c7_saque_abrir: %', l->>'erro';
  END IF;
  RETURN jsonb_build_object('ok', true, 'id', v_id, 'valor', v_valor, 'saldo', l->'saldo');
END;
$$;

-- ── Marcar como pago (PIX feito à mão) ──────────────────────────────────────
-- E2E do BCB: "E" + ISPB (8) + data/hora AAAAMMDDHHMM (12) + 11 letras/números = 32.
CREATE OR REPLACE FUNCTION public.c7_saque_marcar_pago(p_id uuid, p_e2e text, p_admin uuid, p_confirmar_alto boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos%ROWTYPE;
  e text := upper(regexp_replace(coalesce(p_e2e, ''), '\s', '', 'g'));
  l jsonb;
BEGIN
  IF p_admin IS NULL THEN RETURN jsonb_build_object('ok', false, 'erro', 'sem_admin'); END IF;
  IF e !~ '^E[0-9]{8}[0-9]{12}[A-Z0-9]{11}$' THEN RETURN jsonb_build_object('ok', false, 'erro', 'e2e_invalido'); END IF;
  SELECT * INTO r FROM public.c7_reembolsos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status NOT IN ('pendente', 'enviando') THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  IF r.valor > 500 AND NOT coalesce(p_confirmar_alto, false) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'confirmar_valor_alto', 'valor', r.valor);
  END IF;
  IF EXISTS (SELECT 1 FROM public.c7_reembolsos WHERE upper(e2e_id) = e AND id <> r.id) THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'e2e_repetido');
  END IF;
  IF r.tipo = 'pedido' THEN
    -- Fluxo antigo (adiantamento): o mesmo par de lançamentos do c7_reembolso_concluir.
    l := public.c7_lancar(r.user_id, 'pedido_volta', r.valor, 'reembolso:' || r.id::text, false,
                          r.compra_id, NULL, r.id, 'Pedido não saiu na C7: reembolso', p_admin);
    l := public.c7_lancar(r.user_id, 'devolucao_pix', -r.valor, r.id::text, false,
                          r.compra_id, NULL, r.id, 'Reembolso pago por PIX', p_admin);
  END IF;
  UPDATE public.c7_reembolsos
     SET status = 'enviado', e2e_id = e, pago_por = p_admin, pago_em = now(), enviado_em = now(),
         aprovado_por = coalesce(aprovado_por, p_admin), aprovado_em = coalesce(aprovado_em, now()),
         confirmado_valor_alto = r.valor > 500, erro = NULL, updated_at = now()
   WHERE id = r.id;
  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  VALUES (r.user_id, 'success', 'Saque pago',
          'O PIX de ' || to_char(r.valor, 'FM999G999G990D00') || ' foi enviado para a sua chave Pix. Pode levar alguns minutos para aparecer no seu banco.',
          jsonb_build_object('origem', 'c7-saque', 'reembolso_id', r.id));
  RETURN jsonb_build_object('ok', true, 'status', 'enviado', 'valor', r.valor, 'user_id', r.user_id);
EXCEPTION WHEN unique_violation THEN
  RETURN jsonb_build_object('ok', false, 'erro', 'e2e_repetido');
END;
$$;

-- ── Marcar como não pago: o valor volta ao disponível, com aviso ────────────
CREATE OR REPLACE FUNCTION public.c7_saque_marcar_nao_pago(p_id uuid, p_admin uuid, p_motivo text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos%ROWTYPE;
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.tipo <> 'saldo' THEN RETURN jsonb_build_object('ok', false, 'erro', 'so_saque'); END IF;
  IF r.status NOT IN ('pendente', 'enviando') THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  UPDATE public.c7_reembolsos SET status = 'falhou', updated_at = now() WHERE id = r.id;
  RETURN public.c7_reembolso_falha_definitiva(r.id, coalesce(nullif(btrim(p_motivo), ''), 'marcado como não pago pelo admin'), NULL, p_admin);
END;
$$;

-- O PIX automático pela ValidaPay não vale para saque (só para terceiros, que não existe).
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
  IF r.tipo = 'saldo' THEN RETURN jsonb_build_object('ok', false, 'erro', 'saque_manual'); END IF;
  IF r.status NOT IN ('pendente', 'falhou') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status);
  END IF;
  IF coalesce(btrim(p_pix_chave), '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'sem_chave_pix');
  END IF;
  v_valor := round(coalesce(p_valor, r.valor), 2);
  IF v_valor <= 0 THEN RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido'); END IF;
  SELECT valor_pago INTO v_pago FROM public.c7_compras WHERE id = r.compra_id;
  IF v_pago IS NULL OR v_valor > v_pago THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'acima_do_pago', 'valor_pago', v_pago);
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

-- ── Checagem diária do livro-caixa por vendedor ─────────────────────────────
-- Disponível (c7_saldos.saldo) = soma do livro. Em saque já está no livro (devolucao_pix);
-- reservado também (pedido); a entrar fica fora do livro até creditar. Também confere que
-- todo saque em aberto tem o débito e não tem a volta, e que saque pago não voltou.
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
  RETURN jsonb_build_object('ok', jsonb_array_length(v_div) = 0 AND jsonb_array_length(v_saq) = 0,
                            'vendedores', v_n, 'divergentes', v_div, 'saques_inconsistentes', v_saq, 'em', now());
END;
$$;

-- ── Reembolso de venda aprovado sozinho (dentro do teto diário) ─────────────
CREATE OR REPLACE FUNCTION public.c7_reembolso_venda_aprovar_auto(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  s record;
  r public.c7_reembolsos_venda%ROWTYPE;
  v_hoje numeric(12,2);
  k jsonb;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('c7_reembolso_venda_auto'));
  SELECT reembolso_automatico, coalesce(reembolso_teto_diario, 0) AS teto INTO s FROM public.c7_sync_state WHERE id = 1;
  IF NOT coalesce(s.reembolso_automatico, false) THEN RETURN jsonb_build_object('ok', false, 'erro', 'desligado'); END IF;
  SELECT * INTO r FROM public.c7_reembolsos_venda WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status <> 'pendente' THEN RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status); END IF;
  SELECT coalesce(sum(valor), 0) INTO v_hoje FROM public.c7_reembolsos_venda
   WHERE automatico AND status = 'aprovado'
     AND (decidido_em AT TIME ZONE 'America/Sao_Paulo')::date = (now() AT TIME ZONE 'America/Sao_Paulo')::date;
  IF v_hoje + r.valor > s.teto THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'acima_do_teto', 'usado_hoje', v_hoje, 'teto', s.teto);
  END IF;
  k := public.c7_reembolso_venda_aprovar(p_id, NULL);
  IF coalesce((k->>'ok')::boolean, false) THEN
    UPDATE public.c7_reembolsos_venda SET automatico = true WHERE id = p_id;
  END IF;
  RETURN k;
END;
$$;

-- ── Totais para o "C7 creditou" automático ──────────────────────────────────
-- carteira − recargas + compras feitas − créditos creditados + retiradas da Velo = constante.
-- O que sobra acima da base é dinheiro que a C7 pôs na carteira sem a Velo saber de onde.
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
    'creditados', (SELECT coalesce(sum(valor), 0) FROM public.c7_creditos WHERE status = 'creditado'),
    'retiradas', (SELECT coalesce(sum(valor), 0) FROM public.c7_saques)
  );
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_chave_norm(text)',
    'public.c7_profiles_chave_pix_trocou()',
    'public.c7_saque_liberado(uuid)',
    'public.c7_saque_abrir(uuid, numeric, text, boolean, text, text, uuid)',
    'public.c7_saque_marcar_pago(uuid, text, uuid, boolean)',
    'public.c7_saque_marcar_nao_pago(uuid, uuid, text)',
    'public.c7_reembolso_iniciar(uuid, uuid, numeric, text, boolean)',
    'public.c7_conferir_livro()',
    'public.c7_reembolso_venda_aprovar_auto(uuid)',
    'public.c7_totais_carteira()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
