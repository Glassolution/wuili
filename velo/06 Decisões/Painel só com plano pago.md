---
atualizado: 2026-12-30
fontes: [src/components/ExigePlano.tsx, src/lib/acessoPago.ts, drizzle/migrations/0123_acesso_ao_painel.sql]
---
# Painel só com plano pago

**Decisão (30/12/2026, pedido do dono):** sem plano pago ninguém abre o painel. Login sem plano cai em `/planos`; pagamento confirmado abre o `/dashboard` sozinho.

**Ordem do cadastro:** criar conta → `/planos` → pagamento → painel → quiz → [[Landing e cadastro]].

**O que fica atrás da trava:** `/dashboard/*`, `/colecoes`, `/minha-loja/editor`. Única exceção: `/dashboard/configuracoes/central-da-assinatura` (cancelar a renovação).

**Quem entra:** `readAccessPlan` diferente de grátis, ou `tenho_acesso_ao_painel()` (0123; mesma regra do [[Fim da assinatura pausa os anúncios]]: 3 dias de tolerância e período já pago), ou papel admin, moderator ou influencer.

**Cuidados:**
- Falha ao ler a assinatura mostra "tentar de novo", nunca manda o cliente para os planos.
- Sem a 0123 no banco (`PGRST202`), vale só a regra do `readAccessPlan`.
- A trava é da tela. A do servidor depende das edge functions → [[Próximos passos]].
- Quem está sem plano perde também pedidos em aberto e Saldo Velo: o caminho é o WhatsApp do suporte.

Ver também: [[Assinatura e checkout]], [[Planos e preços]].
