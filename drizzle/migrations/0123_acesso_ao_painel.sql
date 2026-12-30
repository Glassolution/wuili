-- 0123: o site pergunta ao banco se a pessoa logada pode abrir o painel.
-- Mesma regra dos anúncios (0116): plano ativo, 3 dias de tolerância, período já pago ou admin.
-- Só responde sobre quem está logado: não recebe id de usuário. Nenhuma tabela ou policy muda.
CREATE OR REPLACE FUNCTION public.tenho_acesso_ao_painel() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT auth.uid() IS NOT NULL AND public.usuario_tem_plano(auth.uid());
$$;

REVOKE ALL ON FUNCTION public.tenho_acesso_ao_painel() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.tenho_acesso_ao_painel() TO authenticated;
