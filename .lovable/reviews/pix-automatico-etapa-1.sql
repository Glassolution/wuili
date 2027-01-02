-- DRAFT ONLY. Not registered/applied. Ten-day grace is a proposal awaiting approval.
CREATE TABLE public.validapay_pix_auto_config (id integer PRIMARY KEY CHECK(id=1), enabled boolean NOT NULL DEFAULT false);
GRANT ALL ON public.validapay_pix_auto_config TO service_role;
REVOKE ALL ON public.validapay_pix_auto_config FROM anon, authenticated;
ALTER TABLE public.validapay_pix_auto_config ENABLE ROW LEVEL SECURITY;
INSERT INTO public.validapay_pix_auto_config(id,enabled) VALUES(1,false);
CREATE TABLE public.validapay_paid_cycles (
 charge_id text PRIMARY KEY, subscription_id uuid NOT NULL REFERENCES public.subscriptions(id),
 paid_at timestamptz NOT NULL, period_start timestamptz NOT NULL, period_end timestamptz NOT NULL,
 amount numeric NOT NULL CHECK(amount>0), payment_method text NOT NULL,
 UNIQUE(subscription_id,charge_id));
CREATE INDEX validapay_paid_cycles_subscription_idx ON public.validapay_paid_cycles(subscription_id,period_end);
GRANT ALL ON public.validapay_paid_cycles TO service_role;
REVOKE ALL ON public.validapay_paid_cycles FROM anon,authenticated;
ALTER TABLE public.validapay_paid_cycles ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.validapay_pix_operations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
 subscription_id uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('checkout','switch')),
 state text NOT NULL DEFAULT 'executing' CHECK(state IN ('executing','awaiting','review','completed')),
 checkout_url text, created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX validapay_pix_one_open_operation ON public.validapay_pix_operations(user_id) WHERE state <> 'completed';
CREATE INDEX validapay_pix_operations_subscription_idx ON public.validapay_pix_operations(subscription_id);
GRANT ALL ON public.validapay_pix_operations TO service_role;
REVOKE ALL ON public.validapay_pix_operations FROM anon,authenticated;
ALTER TABLE public.validapay_pix_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ADD COLUMN pix_auto_due_at timestamptz,
 ADD COLUMN pix_auto_retry_at timestamptz, ADD COLUMN pix_auto_event_at timestamptz,
 ADD COLUMN pix_auto_failed boolean NOT NULL DEFAULT false,
 ADD COLUMN pix_auto_checkout boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.validapay_reserve_pix_operation(p_user uuid,p_subscription uuid,p_kind text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF p_kind NOT IN ('checkout','switch') THEN RAISE EXCEPTION 'invalid_operation'; END IF;
 INSERT INTO validapay_pix_operations(user_id,subscription_id,kind) VALUES(p_user,p_subscription,p_kind);
 RETURN true;
EXCEPTION WHEN unique_violation THEN RETURN false;
END $$;
REVOKE ALL ON FUNCTION public.validapay_reserve_pix_operation(uuid,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validapay_reserve_pix_operation(uuid,uuid,text) TO service_role;
CREATE FUNCTION public.validapay_record_paid_cycle(p_subscription uuid,p_charge text,p_provider_subscription text,p_method text,
 p_amount numeric,p_paid_at timestamptz,p_start timestamptz,p_end timestamptz)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.subscriptions%ROWTYPE; prior public.validapay_paid_cycles%ROWTYPE; changed boolean;
BEGIN
 SELECT * INTO s FROM subscriptions WHERE id=p_subscription FOR UPDATE;
 IF NOT FOUND OR s.provider <> 'validapay' OR s.purchase_kind='lifetime' OR
   s.status IN ('cancelled','canceled','refunded','refunded_duplicate','cancel_scheduled') OR
   coalesce(s.cancel_at_period_end,false) OR s.cancelled_at IS NOT NULL THEN RAISE EXCEPTION 'paid_cycle_blocked'; END IF;
 IF p_charge IS NULL OR p_charge NOT LIKE 'cha_%' OR p_amount IS NULL OR p_amount<=0 OR p_paid_at IS NULL OR
    p_start IS NULL OR p_end IS NULL OR p_end<=p_start OR p_method <> 'pix_automatico'
    THEN RAISE EXCEPTION 'paid_cycle_invalid'; END IF;
 IF p_provider_subscription IS NOT NULL AND s.validapay_subscription_id LIKE 'sub_%' AND s.validapay_subscription_id<>p_provider_subscription
   THEN RAISE EXCEPTION 'paid_cycle_contract_mismatch'; END IF;
 SELECT * INTO prior FROM validapay_paid_cycles WHERE charge_id=p_charge;
 IF FOUND THEN
   IF prior.subscription_id<>p_subscription THEN RAISE EXCEPTION 'paid_cycle_claimed'; END IF;
   RETURN jsonb_build_object('advanced',false,'duplicate',true);
 END IF;
 INSERT INTO validapay_paid_cycles(charge_id,subscription_id,paid_at,period_start,period_end,amount,payment_method)
   VALUES(p_charge,p_subscription,p_paid_at,p_start,p_end,p_amount,p_method);
 changed := (s.current_period_end IS NULL OR p_end>s.current_period_end) AND
   NOT (s.validapay_charge_id IS NOT DISTINCT FROM p_charge AND s.current_period_end IS NOT NULL);
 IF changed THEN
   UPDATE subscriptions SET status='active',payment_method=p_method,validapay_charge_id=p_charge,
     validapay_subscription_id=coalesce(p_provider_subscription,validapay_subscription_id), amount=p_amount,
     current_period_start=p_start,current_period_end=p_end,pix_auto_due_at=NULL,pix_auto_retry_at=NULL,pix_auto_failed=false,
     pix_auto_event_at=greatest(p_paid_at,pix_auto_event_at),updated_at=now() WHERE id=p_subscription;
 END IF;
 UPDATE validapay_pix_operations SET state='completed' WHERE subscription_id=p_subscription AND (kind='checkout' OR p_method='pix_automatico');
 RETURN jsonb_build_object('advanced',changed,'duplicate',false);
END $$;
REVOKE ALL ON FUNCTION public.validapay_record_paid_cycle(uuid,text,text,text,numeric,timestamptz,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validapay_record_paid_cycle(uuid,text,text,text,numeric,timestamptz,timestamptz,timestamptz) TO service_role;
CREATE FUNCTION public.validapay_record_pix_retry(p_subscription uuid,p_event_at timestamptz,p_due_at timestamptz,p_retry_at timestamptz)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.subscriptions%ROWTYPE;
BEGIN
 SELECT * INTO s FROM subscriptions WHERE id=p_subscription FOR UPDATE;
 IF NOT FOUND OR s.provider <> 'validapay' OR s.purchase_kind='lifetime' OR
 s.current_period_end IS NULL OR s.status NOT IN ('active','past_due') OR
 coalesce(s.cancel_at_period_end,false) OR s.cancelled_at IS NOT NULL OR p_event_at IS NULL OR
 p_event_at<=coalesce(s.pix_auto_event_at,'-infinity') THEN RETURN false; END IF;
 UPDATE subscriptions SET payment_method='pix_automatico',pix_auto_failed=true,pix_auto_due_at=p_due_at,pix_auto_retry_at=p_retry_at,
 pix_auto_event_at=p_event_at,updated_at=now() WHERE id=p_subscription;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.validapay_record_pix_retry(uuid,timestamptz,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validapay_record_pix_retry(uuid,timestamptz,timestamptz,timestamptz) TO service_role;
-- This SQL helper matches pixAutomaticoAccessUntil: actual bank dueDate/retry + 1 day; cap at paid period + 10 days.
CREATE FUNCTION public.validapay_pix_auto_ate(p_end timestamptz,p_due timestamptz,p_retry timestamptz)
RETURNS timestamptz LANGUAGE sql IMMUTABLE SET search_path=public AS $$
 SELECT CASE WHEN p_end IS NULL THEN NULL ELSE least(p_end+interval '10 days',greatest(p_end+interval '3 days',p_due+interval '1 day',p_retry+interval '1 day')) END;
$$;
REVOKE ALL ON FUNCTION public.validapay_pix_auto_ate(timestamptz,timestamptz,timestamptz) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validapay_pix_auto_ate(timestamptz,timestamptz,timestamptz) TO service_role;

-- Signature and grants of existing RPC unchanged; legacy-provider branches unchanged.
CREATE OR REPLACE FUNCTION public.assinatura_situacao(p_user uuid DEFAULT NULL)
RETURNS TABLE (user_id uuid, situacao text, termina_em timestamptz, motivo text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH base AS (
    SELECT s.user_id, lower(s.status) st, s.current_period_end fim, s.purchase_kind = 'lifetime' vitalicio,
           coalesce(s.provider, '') provedor, s.updated_at, s.pix_auto_failed,
           s.provider='validapay' AND s.purchase_kind IS DISTINCT FROM 'lifetime' AND lower(coalesce(s.payment_method,''))='pix_automatico' auto_pix,
           public.validapay_pix_auto_ate(s.current_period_end,s.pix_auto_due_at,s.pix_auto_retry_at) auto_ate,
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
        WHEN auto_pix AND st IN ('active','paid','approved','past_due') THEN CASE WHEN fim IS NULL THEN NULL WHEN auto_ate>now() THEN CASE WHEN fim>now() THEN 'ativo' ELSE 'tolerancia' END ELSE 'encerrada' END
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
        WHEN auto_pix AND st IN ('active','paid','approved','past_due') THEN auto_ate
        WHEN st = 'past_due' THEN greatest(prazo, fim)
        WHEN st = 'pending_regularization' OR (st IN ('active', 'paid', 'approved', 'trialing', 'trial', 'authorized') AND NOT pix) THEN NULL
        ELSE fim
      END ate,
      CASE
        WHEN reembolsada OR st IN ('refunded', 'refunded_duplicate') THEN 'reembolso'
        WHEN auto_pix AND pix_auto_failed THEN 'pagamento_falhou_pix_automatico'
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
-- Only called after verified terminal session/contract, or a proved failure BEFORE the provider request.
CREATE FUNCTION public.validapay_release_pix_checkout(p_operation uuid,p_user uuid,p_subscription uuid,p_before_provider boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE s public.subscriptions%ROWTYPE; op public.validapay_pix_operations%ROWTYPE;
BEGIN
 SELECT * INTO s FROM subscriptions WHERE id=p_subscription FOR UPDATE;
 IF NOT FOUND AND NOT p_before_provider THEN RETURN false; END IF;
 IF s.id IS NOT NULL AND (s.user_id<>p_user OR s.status<>'pending' OR s.current_period_end IS NOT NULL) THEN RETURN false; END IF;
 SELECT * INTO op FROM validapay_pix_operations WHERE id=p_operation AND user_id=p_user AND subscription_id=p_subscription
 AND kind='checkout' AND state<>'completed' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF s.id IS NOT NULL THEN UPDATE subscriptions SET status='expired',updated_at=now() WHERE id=s.id AND status='pending'; END IF;
 UPDATE validapay_pix_operations SET state='completed' WHERE id=op.id;
 RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.validapay_release_pix_checkout(uuid,uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.validapay_release_pix_checkout(uuid,uuid,uuid,boolean) TO service_role;
