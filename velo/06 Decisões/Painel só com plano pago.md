---
atualizado: 2027-01-02
fontes: [src/App.tsx, src/lib/acessoPago.ts, src/components/PlansUpgradeModal.tsx, src/lib/tiloStream.ts, supabase/functions/_shared/exigirPlano.ts]
---
# Painel só com plano pago

> **DESFEITA em 01/01/2027 (pedido do dono, depois da medição no fim desta nota).** O painel voltou a abrir sem plano: criar conta → painel e quiz → catálogo → produto → Publicar abre os planos (`PlansUpgradeModal`) → pagamento → volta ao mesmo produto (`PosPagamentoRetomada`). O texto abaixo é histórico.
> - **02/01/2027 (pedido do dono):** os planos não abrem mais no primeiro clique em Publicar. A pessoa configura o anúncio, clica em publicar, paga e só então conecta o Mercado Livre → [[Publicação no Mercado Livre]]. Ao medir, conte esse fluxo como novo a partir da data em que for ao ar.
> - Saíram `ExigePlano.tsx` e o desvio do cadastro para `/planos`. A página `/planos` continua existindo, mas ninguém é mandado para ela.
> - **O servidor não mudou:** sem plano, Tilo, imagens com IA, conexão do Mercado Livre e publicação seguem respondendo 402 `PLANO_NECESSARIO`. No site, o Tilo abre os planos (`tiloPedePlano`) e a conexão avisa que precisa de plano.
> - `plans_view` agora também sai do modal, para a lousa contar a tela Planos.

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

## Medição de 01/01/2027 (dois dias no ar)
Lida em `admin_fluxo_telas` e `rpc_admin_cohort_funnel` (só leitura). Antigo = 23/12 12:49 a 30/12 16:00 UTC (painel aberto, planos ao publicar); novo = 30/12 16:00 até 01/01 19:36 UTC.
- **Mesmo prazo de 2 dias:** antigo 133 contas → 35 iniciaram o pagamento (26%) → 12 pagaram (9%); novo 33 → 5 (15%) → 2 (6%). A diferença cabe no acaso (p = 0,26 e 0,74).
- No antigo, 95 das 133 contas clicaram em publicar antes de ver o preço; no novo, 3 das 33 abriram o catálogo.
- A queda de visita → conta (38% → 24%) ficou em 30 e 31/12, junto de mais visitas de navegador dentro de aplicativo. Nas visitas do Google a taxa não mudou (49% e 52%).
- **Cuidado:** a mesma ordem (planos ao publicar, antes de conectar o ML) deu 2% de pagantes por conta em 16–23/12 e 9% em 23–30/12. Uma semana sozinha não prova nada.
- Para confirmar 9% contra 6% seriam ~1.200 contas em cada fluxo; para "iniciou o pagamento", ~210.
