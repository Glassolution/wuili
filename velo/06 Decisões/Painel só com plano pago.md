---
atualizado: 2026-12-30
fontes: [src/components/ExigePlano.tsx, src/lib/acessoPago.ts, drizzle/migrations/0123_acesso_ao_painel.sql, supabase/functions/_shared/exigirPlano.ts, supabase/functions/_shared/panelAccessPlan.ts]
---
# Painel só com plano pago

**Decisão (30/12/2026, pedido do dono):** sem plano pago ninguém abre o painel. Login sem plano cai em `/planos`; pagamento confirmado abre o `/dashboard` sozinho.

**Ordem do cadastro:** criar conta → `/planos` → pagamento → painel → quiz → [[Landing e cadastro]].

**O que fica atrás da trava:** `/dashboard/*`, `/colecoes`, `/minha-loja/editor`. Única exceção: `/dashboard/configuracoes/central-da-assinatura` (cancelar a renovação).

**Quem entra:** `readAccessPlan` diferente de grátis, ou `tenho_acesso_ao_painel()` (0123; mesma regra do [[Fim da assinatura pausa os anúncios]]: 3 dias de tolerância e período já pago), ou papel admin, moderator ou influencer.

**Cuidados:**
- Falha ao ler a assinatura mostra "tentar de novo", nunca manda o cliente para os planos.
- Sem a 0123 no banco (`PGRST202`), vale só a regra do `readAccessPlan`.
- A migration foi aplicada e as 13 funções de recursos pagos usam a checagem do servidor após validar o token: sem plano retorna 402 `PLANO_NECESSARIO`; falha de consulta retorna 503. Reparos internos mantêm o caminho autenticado existente.
- Checkout, cancelamento, reembolso, suporte, exclusão de conta, catálogo público, processamento de pedidos, webhooks e crons não foram bloqueados. As cotas gratuitas de imagens, personagens e mensagens são zero; a publicação incluída foi retirada do contexto do Tilo.
- Testes: 43 no site e 25 no servidor passaram; as 13 funções publicadas retornaram 401 sem login. Três entradas autenticadas chegaram à validação de parâmetros (400), sem IA ou publicação. Casos sem plano, tolerância e papéis foram exercitados com clientes simulados, não com contas reais de cada categoria.
- Quem está sem plano perde também pedidos em aberto e Saldo Velo: o caminho é o WhatsApp do suporte.

Ver também: [[Assinatura e checkout]], [[Planos e preços]].
