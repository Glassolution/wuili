-- Etapa 2, rodada 1: dinheiro da compra pela API da C7 (18/12/2026).
--
-- A carteira da C7 é UMA só para todos os vendedores. Cada real dela tem dono:
--   • c7_saldos      Saldo Velo de cada vendedor (troco das recargas). Pode ficar
--                    negativo depois do estorno de uma recarga (MED/contestação):
--                    aí nenhum pedido dele sai até cobrir.
--   • c7_movimentos  livro-caixa (só recebe linhas novas). Toda mudança de saldo
--                    passa por public.c7_lancar, que trava a linha do saldo
--                    (SELECT ... FOR UPDATE), recusa débito sem saldo e nunca
--                    lança a mesma referência duas vezes.
--   • c7_recargas    PIX de recarga da carteira C7 gerado para um vendedor.
--   • c7_compras     uma compra na C7 por ENVIO do Mercado Livre (carrinho/pack =
--                    um envio, uma etiqueta, todos os itens). chave_envio =
--                    'ml-envio-<shipment_id>' (sem envio: 'ml-pack-<pack_id>',
--                    senão 'ml-pedido-<order_id>'). Idempotency-Key do POST
--                    /pedidos = 'velo-' || chave_envio, com o corpo guardado em
--                    corpo_pedido (repetir o mesmo corpo nunca cobra 2x).
--   • c7_reembolsos  PIX (ValidaPay) da Velo para o vendedor:
--                      tipo 'pedido'  pedido pago na C7 que não saiu (cancelado,
--                                     estornado...). O dinheiro ficou preso na C7:
--                                     é um ADIANTAMENTO, a C7 deve à Velo até o saque.
--                      tipo 'saldo'   devolução do Saldo Velo (pedido do vendedor
--                                     ou compra recusada). Debita o saldo na criação.
--   • c7_saques      o que o fundador sacou da carteira da C7 (manual, com o contato).
--   • c7_webhook_eventos  avisos da C7 já recebidos (idempotência por C7-Entrega).
--
-- Interruptores em c7_sync_state:
--   compra_api              'desligada' | 'admin' (só admin vê "Pagar") | 'todos'
--   reembolso_automatico    false = todo reembolso espera o admin aprovar
--   reembolso_teto_diario   com o automático ligado, o que passar disso no dia
--                           (fuso de São Paulo) fica pendente para o admin
--   compra_trava_ate        vez da fila de pedidos (UPDATE atômico; vence sozinha)
--
-- RLS: tabelas novas, todas com RLS. O vendedor só LÊ as linhas dele; o admin lê
-- tudo; só as Edge Functions (service role) escrevem. Nenhuma tabela existente
-- tem RLS alterado.

-- ── Interruptores ───────────────────────────────────────────────────────────
ALTER TABLE public.c7_sync_state
  ADD COLUMN IF NOT EXISTS compra_api text NOT NULL DEFAULT 'desligada',
  ADD COLUMN IF NOT EXISTS reembolso_automatico boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reembolso_teto_diario numeric(12,2) NOT NULL DEFAULT 300,
  ADD COLUMN IF NOT EXISTS compra_trava_ate timestamptz;

ALTER TABLE public.c7_sync_state DROP CONSTRAINT IF EXISTS c7_sync_state_compra_api_check;
ALTER TABLE public.c7_sync_state
  ADD CONSTRAINT c7_sync_state_compra_api_check CHECK (compra_api IN ('desligada', 'admin', 'todos'));
ALTER TABLE public.c7_sync_state DROP CONSTRAINT IF EXISTS c7_sync_state_reembolso_teto_check;
ALTER TABLE public.c7_sync_state
  ADD CONSTRAINT c7_sync_state_reembolso_teto_check CHECK (reembolso_teto_diario >= 0);

GRANT SELECT (compra_api, reembolso_automatico, reembolso_teto_diario, compra_trava_ate)
  ON TABLE public.c7_sync_state TO authenticated;

-- ── Saldo Velo ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_saldos (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  saldo numeric(12,2) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ── Recargas ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_recargas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  compra_id uuid,
  idempotency_key text NOT NULL UNIQUE,
  c7_recarga_id text UNIQUE,
  valor numeric(12,2) NOT NULL CHECK (valor >= 10 AND valor <= 10000),
  status text NOT NULL DEFAULT 'criando'
    CHECK (status IN ('criando', 'pendente', 'pago', 'expirado', 'cancelado', 'estornado', 'erro')),
  copia_e_cola text,
  qr_code_url text,
  expira_em timestamptz,
  pago_em timestamptz,
  valor_creditado numeric(12,2) NOT NULL DEFAULT 0,
  valor_estornado numeric(12,2) NOT NULL DEFAULT 0,
  erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS c7_recargas_user_idx ON public.c7_recargas (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS c7_recargas_pendentes_idx ON public.c7_recargas (status) WHERE status IN ('criando', 'pendente');

-- ── Compras (uma por envio do ML) ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_compras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  chave_envio text NOT NULL UNIQUE,
  idempotency_key text NOT NULL UNIQUE,
  ml_order_ids text[] NOT NULL DEFAULT '{}',
  ml_pack_id text,
  ml_shipment_id text,
  dropship_order_ids uuid[] NOT NULL DEFAULT '{}',
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  flex boolean NOT NULL DEFAULT false,
  cotacao jsonb,
  total numeric(12,2),
  corpo_pedido jsonb,
  estado text NOT NULL DEFAULT 'cotada'
    CHECK (estado IN ('cotada', 'aguardando_pix', 'na_fila', 'enviando', 'feita', 'recusada', 'ja_paga_fora', 'cancelada')),
  valor_reservado numeric(12,2) NOT NULL DEFAULT 0,
  c7_pedido_id text UNIQUE,
  c7_status text,
  c7_etiqueta jsonb,
  rastreio text,
  rastreio_url text,
  valor_pago numeric(12,2),
  feita_em timestamptz,
  ultima_consulta_em timestamptz,
  tentativas integer NOT NULL DEFAULT 0,
  erro jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS c7_compras_user_idx ON public.c7_compras (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS c7_compras_ml_orders_gin ON public.c7_compras USING gin (ml_order_ids);
CREATE INDEX IF NOT EXISTS c7_compras_fila_idx ON public.c7_compras (estado, updated_at)
  WHERE estado IN ('na_fila', 'enviando', 'feita');

ALTER TABLE public.c7_recargas DROP CONSTRAINT IF EXISTS c7_recargas_compra_fk;
ALTER TABLE public.c7_recargas
  ADD CONSTRAINT c7_recargas_compra_fk FOREIGN KEY (compra_id) REFERENCES public.c7_compras(id) ON DELETE SET NULL;

-- ── Reembolsos ──────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_reembolsos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  compra_id uuid REFERENCES public.c7_compras(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('pedido', 'saldo')),
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  motivo text NOT NULL,
  pedido_pelo_vendedor boolean NOT NULL DEFAULT false,
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'enviando', 'enviado', 'falhou', 'recusado')),
  pix_chave text,
  aprovado_por uuid,
  aprovado_em timestamptz,
  automatico boolean NOT NULL DEFAULT false,
  validapay_ref text,
  validapay_resposta jsonb,
  erro text,
  enviado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (tipo <> 'pedido' OR compra_id IS NOT NULL)
);
-- Um adiantamento por compra; devolução de saldo pode haver várias.
CREATE UNIQUE INDEX IF NOT EXISTS c7_reembolsos_um_por_compra
  ON public.c7_reembolsos (compra_id) WHERE tipo = 'pedido';
CREATE INDEX IF NOT EXISTS c7_reembolsos_status_idx ON public.c7_reembolsos (status, created_at);
CREATE INDEX IF NOT EXISTS c7_reembolsos_user_idx ON public.c7_reembolsos (user_id, created_at DESC);

-- ── Livro-caixa ─────────────────────────────────────────────────────────────
-- valor > 0 entra no saldo, < 0 sai. Tipos:
--   recarga (+)          PIX de recarga pago
--   estorno_recarga (−)  PIX da recarga voltou para quem pagou
--   pedido (−)           reserva do total antes do POST /pedidos
--   pedido_volta (+)     o pedido não saiu e a C7 não cobrou: a reserva volta
--   devolucao_pix (−)    Saldo Velo devolvido por PIX (reembolso tipo 'saldo')
--   devolucao_volta (+)  a devolução falhou ou foi recusada: o valor volta
--   ajuste (±)           correção do admin, com observação
CREATE TABLE IF NOT EXISTS public.c7_movimentos (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  tipo text NOT NULL
    CHECK (tipo IN ('recarga', 'estorno_recarga', 'pedido', 'pedido_volta', 'devolucao_pix', 'devolucao_volta', 'ajuste')),
  valor numeric(12,2) NOT NULL CHECK (valor <> 0),
  saldo_depois numeric(12,2) NOT NULL,
  ref text NOT NULL,
  compra_id uuid REFERENCES public.c7_compras(id) ON DELETE RESTRICT,
  recarga_id uuid REFERENCES public.c7_recargas(id) ON DELETE RESTRICT,
  reembolso_id uuid REFERENCES public.c7_reembolsos(id) ON DELETE RESTRICT,
  observacao text,
  criado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, ref)
);
CREATE INDEX IF NOT EXISTS c7_movimentos_user_idx ON public.c7_movimentos (user_id, id DESC);

-- ── Saques da carteira C7 (fundador) ────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_saques (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  valor numeric(12,2) NOT NULL CHECK (valor > 0),
  sacado_em date NOT NULL,
  observacao text,
  registrado_por uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ── Avisos da C7 ────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.c7_webhook_eventos (
  entrega_id text PRIMARY KEY,
  evento text NOT NULL,
  payload jsonb NOT NULL,
  recebido_em timestamptz NOT NULL DEFAULT now(),
  processado_em timestamptz,
  resultado jsonb,
  erro text
);

-- ── RLS e GRANTs ────────────────────────────────────────────────────────────
ALTER TABLE public.c7_saldos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_recargas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_compras ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_reembolsos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_movimentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_saques ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.c7_webhook_eventos ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['c7_saldos', 'c7_recargas', 'c7_compras', 'c7_reembolsos', 'c7_movimentos'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Vendedor lê as próprias linhas" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Vendedor lê as próprias linhas" ON public.%I FOR SELECT TO authenticated USING (user_id = auth.uid())', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['c7_saldos', 'c7_recargas', 'c7_compras', 'c7_reembolsos', 'c7_movimentos', 'c7_saques', 'c7_webhook_eventos'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Admin lê tudo" ON public.%I', t);
    EXECUTE format('CREATE POLICY "Admin lê tudo" ON public.%I FOR SELECT TO authenticated USING (public.is_admin(auth.uid()))', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon, authenticated', t);
    EXECUTE format('GRANT SELECT ON TABLE public.%I TO authenticated', t);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role', t);
  END LOOP;
END $$;
-- Sem policy de escrita: só as Edge Functions (service role) gravam.
-- O vendedor não vê o copia-e-cola de recargas de outros (RLS) e nunca escreve.

-- ── Lançamento no livro-caixa (atômico) ─────────────────────────────────────
-- Devolve {ok, repetido, saldo, movimento_id} ou {ok:false, erro:'saldo_insuficiente', saldo}.
-- p_exigir_saldo: débito só passa se o saldo cobrir (pedido, devolução de saldo).
-- A mesma (tipo, ref) nunca entra duas vezes: a 2ª chamada devolve repetido:true.
CREATE OR REPLACE FUNCTION public.c7_lancar(
  p_user uuid,
  p_tipo text,
  p_valor numeric,
  p_ref text,
  p_exigir_saldo boolean DEFAULT false,
  p_compra uuid DEFAULT NULL,
  p_recarga uuid DEFAULT NULL,
  p_reembolso uuid DEFAULT NULL,
  p_observacao text DEFAULT NULL,
  p_criado_por uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_saldo numeric(12,2);
  v_valor numeric(12,2) := round(p_valor, 2);
  v_id bigint;
BEGIN
  IF p_user IS NULL OR p_tipo IS NULL OR coalesce(p_ref, '') = '' OR v_valor = 0 THEN
    RAISE EXCEPTION 'c7_lancar: argumentos inválidos';
  END IF;

  INSERT INTO public.c7_saldos (user_id) VALUES (p_user) ON CONFLICT (user_id) DO NOTHING;
  SELECT saldo INTO v_saldo FROM public.c7_saldos WHERE user_id = p_user FOR UPDATE;

  SELECT id INTO v_id FROM public.c7_movimentos WHERE tipo = p_tipo AND ref = p_ref;
  IF v_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'repetido', true, 'saldo', v_saldo, 'movimento_id', v_id);
  END IF;

  IF v_valor < 0 AND p_exigir_saldo AND v_saldo + v_valor < 0 THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'saldo_insuficiente', 'saldo', v_saldo);
  END IF;

  v_saldo := v_saldo + v_valor;
  UPDATE public.c7_saldos SET saldo = v_saldo, updated_at = now() WHERE user_id = p_user;
  INSERT INTO public.c7_movimentos
    (user_id, tipo, valor, saldo_depois, ref, compra_id, recarga_id, reembolso_id, observacao, criado_por)
  VALUES
    (p_user, p_tipo, v_valor, v_saldo, p_ref, p_compra, p_recarga, p_reembolso, p_observacao, p_criado_por)
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'repetido', false, 'saldo', v_saldo, 'movimento_id', v_id);
END;
$$;

-- ── Recarga paga (webhook recarga.paga ou consulta de reserva) ──────────────
-- Credita no dono da recarga o valor que a C7 diz que entrou. Idempotente.
CREATE OR REPLACE FUNCTION public.c7_recarga_paga(p_c7_recarga_id text, p_valor numeric, p_pago_em timestamptz)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_recargas%ROWTYPE;
  v_lanc jsonb;
BEGIN
  SELECT * INTO r FROM public.c7_recargas WHERE c7_recarga_id = p_c7_recarga_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'recarga_desconhecida');
  END IF;
  IF coalesce(p_valor, 0) <= 0 THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'valor_invalido');
  END IF;

  v_lanc := public.c7_lancar(r.user_id, 'recarga', p_valor, p_c7_recarga_id, false, r.compra_id, r.id, NULL,
    CASE WHEN round(p_valor, 2) <> r.valor THEN format('valor pedido %s, valor pago %s', r.valor, round(p_valor, 2)) END,
    NULL);

  UPDATE public.c7_recargas
     SET status = CASE WHEN status = 'estornado' THEN status ELSE 'pago' END,
         pago_em = coalesce(pago_em, p_pago_em, now()),
         valor_creditado = round(p_valor, 2),
         copia_e_cola = NULL,
         qr_code_url = NULL,
         updated_at = now()
   WHERE id = r.id;

  RETURN v_lanc || jsonb_build_object('user_id', r.user_id, 'compra_id', r.compra_id, 'recarga_id', r.id);
END;
$$;

-- ── Recarga estornada (webhook recarga.estornada) ───────────────────────────
-- p_valor_estornado_total é o acumulado da C7; lança só a diferença.
-- O saldo pode ficar negativo: nenhum pedido do vendedor sai até cobrir.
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
  v_lanc jsonb := jsonb_build_object('ok', true, 'repetido', true);
BEGIN
  SELECT * INTO r FROM public.c7_recargas WHERE c7_recarga_id = p_c7_recarga_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'recarga_desconhecida');
  END IF;
  v_delta := v_total - r.valor_estornado;
  IF v_delta > 0 THEN
    v_lanc := public.c7_lancar(r.user_id, 'estorno_recarga', -v_delta, p_c7_recarga_id || ':' || v_total::text,
      false, r.compra_id, r.id, NULL, 'PIX da recarga voltou para quem pagou', NULL);
  END IF;
  UPDATE public.c7_recargas
     SET valor_estornado = greatest(valor_estornado, v_total),
         status = CASE WHEN p_status = 'estornado' THEN 'estornado' ELSE status END,
         updated_at = now()
   WHERE id = r.id;
  RETURN v_lanc || jsonb_build_object('user_id', r.user_id, 'delta', greatest(v_delta, 0));
END;
$$;

-- ── Vez da fila de pedidos (um de cada vez) ─────────────────────────────────
-- true = pegou a vez até now() + p_segundos. Soltar: c7_soltar_fila().
CREATE OR REPLACE FUNCTION public.c7_pegar_fila(p_segundos integer)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  WITH t AS (
    UPDATE public.c7_sync_state
       SET compra_trava_ate = now() + make_interval(secs => greatest(10, least(p_segundos, 300)))
     WHERE id = 1 AND (compra_trava_ate IS NULL OR compra_trava_ate < now())
     RETURNING 1
  )
  SELECT EXISTS (SELECT 1 FROM t);
$$;

CREATE OR REPLACE FUNCTION public.c7_soltar_fila()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.c7_sync_state SET compra_trava_ate = NULL WHERE id = 1;
$$;

-- ── Conferência: soma dos saldos (para comparar com GET /carteira) ──────────
-- Saldos negativos não entram: esse dinheiro já saiu da C7 pelo estorno.
CREATE OR REPLACE FUNCTION public.c7_soma_saldos()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(greatest(saldo, 0)), 0)::numeric(12,2) FROM public.c7_saldos;
$$;

-- Total de reembolsos automáticos enviados hoje (fuso de São Paulo), para o teto.
CREATE OR REPLACE FUNCTION public.c7_reembolsos_automaticos_hoje()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(valor), 0)::numeric(12,2)
    FROM public.c7_reembolsos
   WHERE automatico
     AND status IN ('enviando', 'enviado')
     AND (coalesce(enviado_em, updated_at) AT TIME ZONE 'America/Sao_Paulo')::date
         = (now() AT TIME ZONE 'America/Sao_Paulo')::date;
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_lancar(uuid, text, numeric, text, boolean, uuid, uuid, uuid, text, uuid)',
    'public.c7_recarga_paga(text, numeric, timestamptz)',
    'public.c7_recarga_estornada(text, numeric, text)',
    'public.c7_pegar_fila(integer)',
    'public.c7_soltar_fila()',
    'public.c7_soma_saldos()',
    'public.c7_reembolsos_automaticos_hoje()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;
