-- 0116 — Fim da assinatura: pausar anúncios e desconectar o Mercado Livre (28/12/2026, pedido do dono)
--
-- A regra de "quem tem plano" mora só aqui; as funções consultam assinatura_situacao / usuarios_com_plano.
-- Quem JÁ estava sem plano nesta data entra como 'antiga' e nada acontece até o dono liberar
-- (assinatura_fim_config.antigas_liberadas_em). Nenhuma policy existente muda.

-- 1) Quando o pagamento falhou: conta os 3 dias para regularizar.
ALTER TABLE public.subscriptions ADD COLUMN IF NOT EXISTS past_due_em timestamptz;
UPDATE public.subscriptions SET past_due_em = updated_at WHERE status = 'past_due' AND past_due_em IS NULL;

CREATE OR REPLACE FUNCTION public.marcar_past_due() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'past_due' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'past_due') THEN
    NEW.past_due_em := now();
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS marcar_past_due ON public.subscriptions;
CREATE TRIGGER marcar_past_due BEFORE INSERT OR UPDATE OF status ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.marcar_past_due();

-- 2) Preço recusado pelo Mercado Livre: aviso com o custo novo e o preço sugerido (o anúncio não é pausado).
ALTER TABLE public.user_publications
  ADD COLUMN IF NOT EXISTS preco_recusado_em timestamptz,
  ADD COLUMN IF NOT EXISTS preco_recusado_custo numeric,
  ADD COLUMN IF NOT EXISTS preco_sugerido numeric;

-- 3) Tabelas
CREATE TABLE IF NOT EXISTS public.assinatura_fim_config (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ligado boolean NOT NULL DEFAULT true,
  antigas_liberadas_em timestamptz,
  antigas_liberadas_por uuid
);
INSERT INTO public.assinatura_fim_config (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.assinatura_encerramentos (
  user_id uuid PRIMARY KEY,
  origem text NOT NULL CHECK (origem IN ('nova', 'antiga')),
  -- antiga: esperando o ok do dono · pausando · pausada: esperando os pedidos acabarem · desconectada · voltou
  estado text NOT NULL CHECK (estado IN ('antiga', 'pausando', 'pausada', 'desconectada', 'voltou')),
  motivo text,
  terminou_em timestamptz,
  anuncios_pausados int NOT NULL DEFAULT 0,
  -- token do Mercado Livre não funciona mais: não dá para pausar por aqui
  sem_acesso_ml boolean NOT NULL DEFAULT false,
  pausada_em timestamptz,
  desconectada_em timestamptz,
  voltou_em timestamptz,
  reativacao_em timestamptz,
  tentativas int NOT NULL DEFAULT 0,
  proxima_em timestamptz NOT NULL DEFAULT now(),
  ultimo_erro text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assinatura_encerramentos_fila ON public.assinatura_encerramentos (estado, proxima_em);

CREATE TABLE IF NOT EXISTS public.assinatura_avisos (
  user_id uuid NOT NULL,
  tipo text NOT NULL,
  referencia text NOT NULL,
  email_em timestamptz,
  email_tentativas int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, tipo, referencia)
);

ALTER TABLE public.assinatura_fim_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assinatura_encerramentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assinatura_avisos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assinatura_fim_config, public.assinatura_encerramentos, public.assinatura_avisos FROM anon, authenticated;
GRANT ALL ON public.assinatura_fim_config, public.assinatura_encerramentos, public.assinatura_avisos TO service_role;

-- 4) Situação de cada pessoa que já teve plano.
--    ativo · tolerancia (pagamento falhou há menos de 3 dias) · encerrada
--    termina_em: último dia, só quando há data certa (renovação cancelada, Pix, prazo do pagamento que falhou).
CREATE OR REPLACE FUNCTION public.assinatura_situacao(p_user uuid DEFAULT NULL)
RETURNS TABLE (user_id uuid, situacao text, termina_em timestamptz, motivo text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT s.user_id, lower(s.status) st, s.current_period_end fim, s.purchase_kind = 'lifetime' vitalicio,
           coalesce(s.provider, '') provedor, s.updated_at,
           coalesce(lower(s.payment_method), '') = 'pix' AND s.provider = 'validapay' AND s.purchase_kind IS DISTINCT FROM 'lifetime' pix,
           coalesce(s.past_due_em, s.updated_at) + interval '3 days' prazo,
           EXISTS (SELECT 1 FROM public.refund_requests r WHERE r.subscription_id = s.id AND r.keep_access = false
                     AND r.status IN ('processed', 'approved', 'refunded_by_mp')) reembolsada
      FROM public.subscriptions s
     WHERE (p_user IS NULL OR s.user_id = p_user) AND coalesce(s.provider, '') <> 'sandbox'
  ), linha AS (
    SELECT b.user_id,
      CASE
        WHEN reembolsada OR st IN ('refunded', 'refunded_duplicate') THEN 'encerrada'
        WHEN st IN ('active', 'paid', 'approved', 'trialing', 'trial', 'authorized') THEN
          -- Pix é pagamento único: sem novo pagamento, vence (com os mesmos 3 dias de tolerância do acesso).
          -- Cartão e provedores antigos: o status manda; quem confirma o vencimento é a auditoria de hora em hora.
          CASE WHEN pix AND fim IS NOT NULL AND fim + interval '3 days' <= now() THEN 'encerrada' ELSE 'ativo' END
        WHEN st = 'cancel_scheduled' THEN CASE WHEN fim IS NULL OR fim > now() THEN 'ativo' ELSE 'encerrada' END
        WHEN st = 'pending_regularization' THEN 'tolerancia'
        -- Sem período gravado = nunca foi paga (checkout abandonado): não conta como plano que acabou.
        WHEN fim IS NULL THEN NULL
        WHEN st IN ('cancelled', 'canceled', 'expired') AND fim > now() THEN 'ativo'
        WHEN st = 'past_due' AND greatest(prazo, fim) > now() THEN 'tolerancia'
        WHEN st IN ('cancelled', 'canceled', 'expired', 'past_due', 'cancelled_unpaid', 'regularized') THEN 'encerrada'
      END sit,
      CASE
        WHEN reembolsada OR st IN ('refunded', 'refunded_duplicate') THEN b.updated_at
        WHEN st = 'past_due' THEN greatest(prazo, fim)
        WHEN st = 'pending_regularization' OR (st IN ('active', 'paid', 'approved', 'trialing', 'trial', 'authorized') AND NOT pix) THEN NULL
        ELSE fim
      END ate,
      CASE
        WHEN reembolsada OR st IN ('refunded', 'refunded_duplicate') THEN 'reembolso'
        WHEN st IN ('past_due', 'cancelled_unpaid', 'pending_regularization') THEN 'pagamento_falhou'
        WHEN st IN ('cancel_scheduled', 'cancelled', 'canceled') THEN 'cancelou'
        ELSE 'expirou'
      END mot
    FROM base b
  ), pessoa AS (
    SELECT l.user_id,
      CASE WHEN bool_or(sit = 'ativo') THEN 'ativo' WHEN bool_or(sit = 'tolerancia') THEN 'tolerancia' ELSE 'encerrada' END s
      FROM linha l WHERE sit IS NOT NULL GROUP BY l.user_id
  ), adm AS (
    SELECT DISTINCT ur.user_id FROM public.user_roles ur WHERE ur.role::text = 'admin'
  )
  -- Uma linha por pessoa: a que vale até mais tarde (sem data = sem fim marcado, vem primeiro).
  SELECT DISTINCT ON (p.user_id) p.user_id,
         CASE WHEN adm.user_id IS NOT NULL THEN 'ativo' ELSE p.s END,
         CASE WHEN adm.user_id IS NOT NULL THEN NULL ELSE l.ate END,
         CASE WHEN adm.user_id IS NOT NULL THEN NULL ELSE l.mot END
    FROM pessoa p
    JOIN linha l ON l.user_id = p.user_id AND l.sit = p.s
    LEFT JOIN adm ON adm.user_id = p.user_id
   ORDER BY p.user_id, l.ate DESC NULLS FIRST;
$$;

-- Vendedores em que a Velo pode mexer nos anúncios (plano ativo ou nos 3 dias para regularizar) e os admins.
CREATE OR REPLACE FUNCTION public.usuarios_com_plano() RETURNS uuid[]
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(array_agg(u), '{}') FROM (
    SELECT s.user_id u FROM public.assinatura_situacao() s WHERE s.situacao IN ('ativo', 'tolerancia')
    UNION SELECT ur.user_id FROM public.user_roles ur WHERE ur.role::text = 'admin') t;
$$;

CREATE OR REPLACE FUNCTION public.usuario_tem_plano(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.assinatura_situacao(p_user) s WHERE s.situacao IN ('ativo', 'tolerancia'))
      OR EXISTS (SELECT 1 FROM public.user_roles ur WHERE ur.user_id = p_user AND ur.role::text = 'admin');
$$;

-- 5) Pedido em aberto: venda do ML não entregue nem cancelada, compra na C7 em andamento ou aviso de venda na fila.
--    Venda com mais de 60 dias sem status de entrega não conta: até out/2026 a Velo não guardava a entrega.
CREATE OR REPLACE FUNCTION public.pedidos_em_aberto_ml(p_user uuid) RETURNS int
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT (
    (SELECT count(*) FROM public.orders o
      WHERE o.user_id = p_user
        AND lower(coalesce(o.status, '')) NOT IN ('cancelled', 'canceled', 'refunded', 'chargeback', 'delivered', 'completed')
        AND lower(coalesce(o.shipment_status, '')) NOT IN ('delivered', 'not_delivered', 'cancelled')
        AND coalesce(o.ordered_at, o.created_at) > now() - interval '60 days')
    + (SELECT count(*) FROM public.c7_compras c
        WHERE c.user_id = p_user
          AND (c.estado IN ('aguardando_pix', 'na_fila', 'enviando')
            OR (c.estado = 'feita' AND upper(coalesce(c.c7_status, '')) NOT IN ('ENTREGUE', 'CANCELADO', 'DEVOLVIDO', 'ESTORNADO', 'REEMBOLSADO'))))
    + (SELECT count(*) FROM public.ml_webhook_queue q
         JOIN public.user_integrations ui ON ui.user_id = p_user AND ui.platform = 'mercadolivre' AND ui.ml_user_id::text = q.ml_user_id::text
        WHERE q.status <> 'done' AND q.received_at > now() - interval '7 days')
  )::int;
$$;

-- 6) Atualiza a lista: plano que acabou entra uma vez; quem voltou sai da fila.
CREATE OR REPLACE FUNCTION public.assinatura_encerramentos_atualizar() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_novas int; v_voltaram int;
BEGIN
  WITH s AS (SELECT * FROM public.assinatura_situacao())
  INSERT INTO public.assinatura_encerramentos AS e (user_id, origem, estado, motivo, terminou_em)
  SELECT s.user_id, 'nova',
         CASE WHEN EXISTS (SELECT 1 FROM public.user_integrations ui WHERE ui.user_id = s.user_id AND ui.platform = 'mercadolivre')
              THEN 'pausando' ELSE 'desconectada' END,
         s.motivo, s.termina_em
    FROM s WHERE s.situacao = 'encerrada'
  ON CONFLICT (user_id) DO UPDATE SET
         origem = 'nova', estado = EXCLUDED.estado, motivo = EXCLUDED.motivo, terminou_em = EXCLUDED.terminou_em,
         anuncios_pausados = 0, sem_acesso_ml = false, pausada_em = NULL, desconectada_em = NULL, voltou_em = NULL,
         reativacao_em = NULL, tentativas = 0, proxima_em = now(), ultimo_erro = NULL, updated_at = now()
   WHERE e.estado = 'voltou';
  GET DIAGNOSTICS v_novas = ROW_COUNT;

  UPDATE public.assinatura_encerramentos e
     SET estado = 'voltou', voltou_em = now(), reativacao_em = NULL, tentativas = 0, ultimo_erro = NULL, proxima_em = now(), updated_at = now()
   WHERE e.estado <> 'voltou' AND e.user_id = ANY (public.usuarios_com_plano());
  GET DIAGNOSTICS v_voltaram = ROW_COUNT;
  RETURN jsonb_build_object('novas', v_novas, 'voltaram', v_voltaram);
END $$;

-- 7) Desconectar: confere tudo de novo na mesma transação. Nunca com plano, pedido em aberto ou anúncio por pausar.
CREATE OR REPLACE FUNCTION public.desconectar_ml_sem_plano(p_user uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE e public.assinatura_encerramentos;
BEGIN
  SELECT * INTO e FROM public.assinatura_encerramentos WHERE user_id = p_user FOR UPDATE;
  IF NOT FOUND OR e.estado NOT IN ('antiga', 'pausada') THEN RETURN 'fora_da_fila'; END IF;
  -- Segura a assinatura da pessoa: um pagamento confirmado agora espera esta decisão ou é visto por ela.
  PERFORM 1 FROM public.subscriptions WHERE user_id = p_user FOR UPDATE;
  IF public.usuario_tem_plano(p_user) THEN RETURN 'tem_plano'; END IF;
  IF e.estado = 'antiga' AND NOT EXISTS (SELECT 1 FROM public.assinatura_fim_config WHERE antigas_liberadas_em IS NOT NULL) THEN
    RETURN 'sem_ok_do_dono';
  END IF;
  IF public.pedidos_em_aberto_ml(p_user) > 0 THEN RETURN 'pedido_em_aberto'; END IF;
  IF e.estado = 'pausada' THEN
    IF NOT e.sem_acesso_ml AND EXISTS (SELECT 1 FROM public.user_publications p WHERE p.user_id = p_user
         AND p.status IN ('active', 'published') AND p.ml_item_id IS NOT NULL) THEN RETURN 'anuncio_no_ar'; END IF;
    -- Um dia depois da pausa: dá tempo de chegar uma venda feita nos últimos minutos.
    IF e.pausada_em IS NULL OR e.pausada_em > now() - interval '24 hours' THEN RETURN 'esperando_24h'; END IF;
  END IF;
  DELETE FROM public.user_integrations WHERE user_id = p_user AND platform = 'mercadolivre';
  UPDATE public.assinatura_encerramentos SET estado = 'desconectada', desconectada_em = now(), ultimo_erro = NULL, updated_at = now()
   WHERE user_id = p_user;
  RETURN 'desconectada';
END $$;

-- 8) Simulação das contas antigas: só conta, não muda nada.
CREATE OR REPLACE FUNCTION public.assinatura_simular_antigas() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH a AS (
    SELECT e.user_id, public.pedidos_em_aberto_ml(e.user_id) abertos,
           (SELECT count(*) FROM public.user_publications p WHERE p.user_id = e.user_id AND p.status IN ('active', 'published')) anuncios,
           ui.id IS NOT NULL ligado, ui.expires_at > now() AND ui.refresh_failed_at IS NULL valido,
           ui.id IS NOT NULL AND ui.expires_at <= now() AND ui.refresh_failed_at IS NULL AND ui.refresh_token IS NOT NULL renovavel
      FROM public.assinatura_encerramentos e
      LEFT JOIN public.user_integrations ui ON ui.user_id = e.user_id AND ui.platform = 'mercadolivre'
     WHERE e.estado = 'antiga')
  SELECT jsonb_build_object(
    'contas', count(*), 'com_anuncio', count(*) FILTER (WHERE anuncios > 0), 'anuncios', coalesce(sum(anuncios), 0),
    'token_valido', count(*) FILTER (WHERE valido), 'token_renovavel', count(*) FILTER (WHERE renovavel),
    'token_vencido', count(*) FILTER (WHERE ligado AND NOT coalesce(valido, false) AND NOT renovavel),
    'com_pedido_em_aberto', count(*) FILTER (WHERE abertos > 0), 'pedidos_em_aberto', coalesce(sum(abertos), 0),
    'desconectaria_agora', count(*) FILTER (WHERE abertos = 0),
    'ja_desconectadas', (SELECT count(*) FROM public.assinatura_encerramentos WHERE origem = 'antiga' AND estado = 'desconectada' AND desconectada_em IS NOT NULL),
    'liberada_em', (SELECT antigas_liberadas_em FROM public.assinatura_fim_config WHERE id = 1)) FROM a;
$$;

REVOKE ALL ON FUNCTION public.marcar_past_due(), public.assinatura_situacao(uuid), public.usuarios_com_plano(), public.usuario_tem_plano(uuid),
  public.pedidos_em_aberto_ml(uuid), public.assinatura_encerramentos_atualizar(), public.desconectar_ml_sem_plano(uuid),
  public.assinatura_simular_antigas() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assinatura_situacao(uuid), public.usuarios_com_plano(), public.usuario_tem_plano(uuid),
  public.pedidos_em_aberto_ml(uuid), public.assinatura_encerramentos_atualizar(), public.desconectar_ml_sem_plano(uuid),
  public.assinatura_simular_antigas() TO service_role;

-- 9) Retrato de hoje: quem já está sem plano e tem Mercado Livre ligado fica 'antiga' (parado, esperando o ok).
INSERT INTO public.assinatura_encerramentos (user_id, origem, estado, motivo, terminou_em)
SELECT s.user_id, 'antiga',
       CASE WHEN EXISTS (SELECT 1 FROM public.user_integrations ui WHERE ui.user_id = s.user_id AND ui.platform = 'mercadolivre')
            THEN 'antiga' ELSE 'desconectada' END, s.motivo, s.termina_em
  FROM public.assinatura_situacao() s WHERE s.situacao = 'encerrada'
ON CONFLICT (user_id) DO NOTHING;
-- Tem anúncio no ar e nunca teve plano pago registrado.
INSERT INTO public.assinatura_encerramentos (user_id, origem, estado, motivo)
SELECT DISTINCT p.user_id, 'antiga', 'antiga', 'sem_assinatura'
  FROM public.user_publications p
  JOIN public.user_integrations ui ON ui.user_id = p.user_id AND ui.platform = 'mercadolivre'
 WHERE p.status IN ('active', 'published') AND NOT p.user_id = ANY (public.usuarios_com_plano())
ON CONFLICT (user_id) DO NOTHING;

-- 10) Os 12 anúncios pausados por preço recusado desde 28/12 14:38: marcados para voltar ao ar se tiverem estoque.
UPDATE public.user_publications SET paused_reason = 'velo_preco_reativar'
 WHERE status = 'paused' AND paused_reason = 'velo_price_sync_failed' AND id IN (
  '48eeabcd-cf81-43fe-945f-a86e7711e409', '8c005207-af56-4eb9-a04a-bc89931cb086', 'ed9783e3-b4bc-4710-842d-cc20a2b086ac',
  '35dbc76e-0022-4f2c-8422-82228623a736', '45af9bf1-5317-4cdc-9c17-4e3e546d8aed', '19fb948b-c7d3-422a-8298-fac4aeee1a4a',
  'c84261b1-0572-4200-9bb9-67a9b3ae6f75', '2d4e9a4a-0ee2-4055-851b-013fdd944a06', 'abb546bb-4b63-4d71-a1d2-ec2205fe0a90',
  '8fe3bd06-b313-4b86-839a-989d316986ac', 'd87176d1-3795-4609-b4a2-4da9a12e50ce', '60938020-e7a5-4b50-b35c-8319ed92b3c2');

-- 11) Segredo do cron da função assinatura-encerramento (o valor nasce no banco e nunca aparece no código).
INSERT INTO public.cron_tokens (name, token)
SELECT 'assinatura-encerramento', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
 WHERE NOT EXISTS (SELECT 1 FROM public.cron_tokens WHERE name = 'assinatura-encerramento');
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname = 'cron') THEN
    PERFORM cron.schedule('assinatura-encerramento-10min', '3-59/10 * * * *', $cron$
      SELECT net.http_post(
        url := 'https://nqzpoioxvbqavrtphtoa.supabase.co/functions/v1/assinatura-encerramento',
        headers := jsonb_build_object('Content-Type', 'application/json',
          'x-cron-secret', (SELECT token FROM public.cron_tokens WHERE name = 'assinatura-encerramento')),
        body := '{"acao":"rodar"}'::jsonb, timeout_milliseconds := 120000);
    $cron$);
  END IF;
END $$;

-- 12) Central de Ajuda
UPDATE public.help_articles SET content = replace(content,
  'você mantém o acesso até a data mostrada na tela e os anúncios que já publicou continuam no Mercado Livre. Não há devolução do valor já pago.',
  'você mantém o acesso até a data mostrada na tela. Não há devolução do valor já pago.' || E'\n\n' ||
  '## O que acontece com os anúncios quando o plano acaba' || E'\n\n' ||
  '1. **3 dias antes do fim** você recebe um aviso no app e por e-mail.' || E'\n' ||
  '2. **No fim do plano, a Velo pausa os seus anúncios** no Mercado Livre. Nenhum anúncio é encerrado ou apagado.' || E'\n' ||
  '3. **Sua conta do Mercado Livre é desconectada da Velo** depois que não houver mais pedido em aberto. Até lá, você continua cuidando das vendas em Pedidos.' || E'\n' ||
  '4. **O Saldo Velo continua seu:** aparece em Pedidos e dá para sacar normalmente.' || E'\n' ||
  '5. **Se você voltar,** assine e conecte o Mercado Livre de novo: a Velo atualiza estoque e preço e reativa os anúncios que ela pausou por esse motivo e que ainda têm estoque.' || E'\n\n' ||
  'Se o pagamento da renovação falhar, você tem 3 dias para regularizar antes de os anúncios serem pausados. Se um reembolso for aprovado, o plano acaba na hora e os anúncios são pausados na hora.'),
  updated_at = now() WHERE slug = 'cancelar-assinatura';
UPDATE public.help_articles SET content = replace(content, 'Os anúncios que você já publicou continuam no Mercado Livre.',
  'Quando o plano acaba, seus anúncios são pausados (nunca apagados). Veja [o que acontece com os anúncios](/ajuda/pagamentos-e-planos/cancelar-assinatura).'),
  updated_at = now() WHERE slug = 'renovacao-automatica';
UPDATE public.help_articles SET content = replace(content, 'os anúncios publicados pela Velo no seu Mercado Livre são **encerrados** e novas',
  'os anúncios publicados pela Velo no seu Mercado Livre são **pausados** e novas'), updated_at = now() WHERE slug = 'pedir-reembolso';
UPDATE public.help_articles SET content = replace(content,
  'Se o Mercado Livre recusar o novo preço, o anúncio é pausado pra você não vender no prejuízo e você é avisado.',
  'Se o Mercado Livre recusar o novo preço, o anúncio continua no ar e a Velo te avisa com o custo novo e um preço sugerido. Ajuste o preço o quanto antes pra não vender com margem menor.'),
  updated_at = now() WHERE slug = 'mudanca-preco-fornecedor';
UPDATE public.help_articles SET content = replace(content,
  '5. Se o custo do produto subiu e o Mercado Livre recusou o novo preço, a Velo pausa o anúncio pra você não vender no prejuízo e te avisa. Veja [Mudança de preço no fornecedor depois de uma venda](/ajuda/pos-venda/mudanca-preco-fornecedor).',
  '5. Se o seu plano da Velo acabou, os anúncios ficam pausados. Assine e conecte o Mercado Livre de novo: os que têm estoque voltam sozinhos. Veja [o que acontece com os anúncios](/ajuda/pagamentos-e-planos/cancelar-assinatura).'),
  updated_at = now() WHERE slug = 'anuncio-pausado';
