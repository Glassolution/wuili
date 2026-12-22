-- Saque do Saldo Velo: dinheiro "em saque" até o PIX sair (22/12/2026).
--
-- Bug do teste de 22/12: o saque tira o valor do disponível quando é pedido
-- (lançamento devolucao_pix, certo: assim ele não é gasto duas vezes), mas quando a
-- ValidaPay recusava o PIX (ex.: 403) o reembolso ficava 'falhou' e o valor nunca
-- voltava; a conferência mostrava uma "sobra sem explicação" do mesmo valor.
--
-- Agora:
--   • pedido de saque (pendente/enviando) = "em saque": fora do disponível, mas conta
--     na conferência e na trava da fila como reservado (c7_soma_em_saque);
--   • PIX confirmado (enviado) = débito definitivo; vira "C7 deve à Velo" (adiantado);
--   • falha definitiva (ValidaPay 4xx ou o admin marca "não saiu"): o valor volta
--     sozinho para o disponível (devolucao_volta), o saque fica 'recusado' com o motivo
--     e o vendedor recebe um aviso (c7_reembolso_falha_definitiva);
--   • sem confirmação (rede/5xx): continua 'enviando' (em saque) até o admin marcar.
-- Reembolso tipo 'pedido' (a Velo adianta) não muda: falha continua 'falhou' para
-- tentar de novo.
-- Saques que já estavam 'falhou' (o caso de R$ 10 do teste) passam pelo mesmo caminho
-- no fim desta migration. Nenhuma policy muda.

CREATE OR REPLACE FUNCTION public.c7_reembolso_falha_definitiva(p_id uuid, p_erro text, p_resposta jsonb, p_admin uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.c7_reembolsos%ROWTYPE;
  l jsonb;
  v_erro text := left(coalesce(nullif(btrim(p_erro), ''), 'PIX não enviado'), 450);
BEGIN
  SELECT * INTO r FROM public.c7_reembolsos WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); END IF;
  IF r.status NOT IN ('enviando', 'falhou') THEN
    RETURN jsonb_build_object('ok', false, 'erro', 'status_' || r.status);
  END IF;

  IF r.tipo <> 'saldo' THEN
    UPDATE public.c7_reembolsos
       SET status = 'falhou', erro = v_erro, validapay_resposta = coalesce(p_resposta, validapay_resposta), updated_at = now()
     WHERE id = p_id;
    RETURN jsonb_build_object('ok', true, 'status', 'falhou', 'saldo_devolvido', false);
  END IF;

  -- Saque: o valor saiu do disponível no pedido; volta agora (uma vez só: chave tipo+ref).
  l := public.c7_lancar(r.user_id, 'devolucao_volta', r.valor, r.id::text, false,
                        r.compra_id, NULL, r.id, 'Saque não enviado: valor de volta ao disponível', p_admin);
  UPDATE public.c7_reembolsos
     SET status = 'recusado', erro = 'PIX não enviado: ' || v_erro,
         validapay_resposta = coalesce(p_resposta, validapay_resposta), updated_at = now()
   WHERE id = p_id;
  INSERT INTO public.notifications (user_id, type, title, message, metadata)
  VALUES (r.user_id, 'warning', 'Saque não enviado',
          'Não conseguimos enviar o PIX do seu saque de R$ ' || replace(to_char(r.valor, 'FM999999990.00'), '.', ',') ||
          '. O valor voltou para o seu saldo disponível. Confira a sua chave Pix e peça o saque de novo quando quiser.',
          jsonb_build_object('origem', 'c7-saque', 'reembolso_id', r.id));
  RETURN jsonb_build_object('ok', true, 'status', 'recusado', 'saldo_devolvido', true, 'saldo', l->'saldo');
END;
$$;

-- "Não enviado" (falha 4xx ou o admin marcou "não saiu") passa pela falha definitiva.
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
    RETURN public.c7_reembolso_falha_definitiva(p_id, coalesce(p_erro, 'falhou'), p_resposta, p_admin);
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

-- Em saque: pedido de saque ainda sem PIX confirmado (o dinheiro continua na carteira da C7).
CREATE OR REPLACE FUNCTION public.c7_soma_em_saque()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(valor), 0)::numeric(12,2) FROM public.c7_reembolsos
   WHERE tipo = 'saldo' AND status IN ('pendente', 'enviando', 'falhou');
$$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.c7_reembolso_falha_definitiva(uuid, text, jsonb, uuid)',
    'public.c7_reembolso_concluir(uuid, boolean, text, jsonb, text, uuid)',
    'public.c7_soma_em_saque()'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f);
  END LOOP;
END $$;

-- Saques que já falharam antes desta correção (ex.: o de R$ 10 com ValidaPay 403):
-- o valor volta ao disponível pelo mesmo caminho, com lançamento e aviso.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT id, erro FROM public.c7_reembolsos WHERE tipo = 'saldo' AND status = 'falhou' ORDER BY created_at LOOP
    PERFORM public.c7_reembolso_falha_definitiva(r.id, coalesce(r.erro, 'PIX recusado pela ValidaPay'), NULL, NULL);
  END LOOP;
END $$;
