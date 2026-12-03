# AGENTS.md — Guia do Projeto Velo

## Visão Geral
Velo ("Apenas venda."): plataforma de dropshipping com IA para iniciantes brasileiros. O usuário escolhe produtos do catálogo (scraping C7Drop), personaliza com IA e publica no Mercado Livre e Shopee.
Stack: React + TypeScript + Tailwind (frontend); Supabase/Lovable Cloud (Postgres, Auth, Edge Functions Deno, Storage); Gemini via Edge Functions; deploy Lovable Cloud + Vercel.

## Padrões
- Share provider price config to preserve old contracts.
- Cohort RPCs preserve historical visitor matches; aggregate events after the dated cohort and use partial covering indexes to avoid payload scans. Compare all outputs in one snapshot.
- Tilo agent mutations confirm only a server-held proposal ID, with owner checks, expiry, live seller GET before proposal/confirmation and after mutation, snapshot revalidation and CAS; GET governs local state and success, review/pending blocks proposals. Uncertain proposals are GET-reconciled before the next confirmation and never resent; only executing reserves the listing, so old uncertainty cannot freeze new explicit proposals. Verified recovery preserves the prior result and uses CAS. Agent closure retains the local row and uses a single closed PUT so its result can be verified before claiming success.
- Tilo scoped test windows use server-owned structured configuration with account, listing and a maximum two-hour expiry; guards run before proposals and immediately before PUT, and allow only pause/reactivate. Sanitized GET and mutation-phase logs retain evidence without relying on a running assistant or timer.
- Agent tool evidence logs allowlisted identifiers and numeric facts only; this makes real-data responses auditable without buyer details or credentials.
- Agent action availability is checked independently of advertised tools and the rollout flag, including old-card confirmation; this prevents a removed tool from executing through stale history. Recheck rollout immediately before each mutation, because disabling must stop new sends as well as route new messages to legacy Tilo.
- Tilo ML pending classification uses explicit review/correction/processing markers, never arbitrary sub_status or tags; paused_by_seller is ordinary seller pause. ver_anuncio reads live state and prompts never infer a cause, because lifecycle metadata and prior replies do not prove a restriction.
- Monthly purchase disclosures share `_shared/monthlyRenewal.ts` across UI and confirmation emails, using the cancellation policy destination; this prevents inconsistent billing notices and lifetime renewal warnings.
- Admin courtesy refunds use an explicit charge/user/subscription/amount confirmation and durable charge reservation in the existing direct-admin function; skip cooldown/identity penalties and never resend an uncertain refund, because courtesy is not standard refund eligibility.
- Image reviews parse legacy/current evidence before a CAS claim to prevent false busy states. Only Gemini analyzes requested publications; direct Google backs up credit failures. Preserve evidence; technical failures stay inconclusive (two attempts, then 24h), never budget-block. Queue lookup resolves UUID/supplier keys; recovery preserves attempts and suppresses customer notices.
- Catalog recovery uses atomic snapshot/CAS with a separate tested policy; an ordered URL-only gallery hash trigger enqueues changed galleries manually without unblocking or a worker. No content hashing or importer changes; this preserves independent restrictions and approval-gated recovery.
- Catalog image program evidence is append-only in `catalog_image_analysis_results`, including raw responses and technical failures, and must be committed before advancing a batch; temporary files are never the system of record.
- Recurring cancellation uses `_shared/providerCancellation.ts` with durable requests and provider confirmation; payment activation and retries share `_shared/subscriptionLifecycle.ts`, and a database guard prevents terminal-contract reactivation. Post-cancellation charges are review-only incidents; never sweep historical cancellations or refund without per-transaction confirmation, because local cancellation does not stop provider billing.
- Admin Support list uses the role-guarded `admin_support_tickets_page` RPC (open tickets + 50 latest closed, all tickets when searching; last message, unread and counts computed in SQL) and loads full history only for the opened ticket; polling pauses when the tab is hidden — avoids downloading every message and per-user lookups.
- Admin Users uses profiles-based server pagination and role-guarded SQL page/count functions; keep requested-ID admin-users compatibility for other screens, aggregate orders only for page users, and share one SQL segment rule between page and counts to prevent inconsistent totals.
- Lifetime purchases use dedicated ONE_TIME ValidaPay prices and a server-owned purchase_kind marker; verified amounts grant non-expiring access, while legacy recurring contracts remain unchanged. Database period enforcement prevents reconciliation jobs from adding expiry or renewal dates.
- UI sempre em português brasileiro; preços em BRL; USD → BRL multiplica por 5.0.
- RLS ativo em todas as tabelas; revisar policies existentes antes de mudar schema.
- Secrets só via `Deno.env.get`; nunca no código-fonte.
- `any` só com comentário justificando.
- Regras de Edge Functions: ver `supabase/functions/AGENTS.md`.
- Reembolso da assinatura tem um único caminho: o formulário no fim do artigo da Central de Ajuda `/ajuda/pagamentos-e-planos/como-solicitar-reembolso` (marcador `[[formulario-reembolso]]` no Markdown do artigo, componente `RefundRequestForm`). Exige login na conta cobrada, mostra o resumo de elegibilidade (data da cobrança, valor, prazo) e a confirmação de fim de acesso, que o `request-refund` também exige (`access_end_acknowledged`). O cancelamento da renovação fica na página Gerenciar assinatura (`/dashboard/configuracoes/central-da-assinatura`, `SubscriptionManageSection`), que, como a Central, não tem botão nem link no app (saiu da aba Plano): o link vai só nas respostas fixas do `support-assistant` (`ORIENTAR_CANCELAMENTO` e, dentro do prazo, `ORIENTAR_REEMBOLSO`), via `CANCEL_PAGE_PATH`; a página só mostra o plano, cancela a renovação e diz em texto, sem link, que o reembolso é pela Central de Ajuda. A Central de Ajuda (`/ajuda`) não tem botão nem link em lugar nenhum do app (menus, Configurações, Pedidos) e a IA nunca manda link dela; só se chega pelo endereço direto, e não é indexada (meta robots + X-Robots-Tag no vercel.json); `/dashboard/ajuda` redireciona. O único caminho para o formulário é a resposta fixa `ORIENTAR_REEMBOLSO` do `support-assistant`, enviada quando o cliente pede reembolso dentro do prazo — nunca texto livre da IA. O cliente não grava em `refund_requests` (só a função, via service role); o histórico fica em `refund_request_events`, preenchido por gatilho a cada criação/mudança de status e pelo `admin-refund-action` (approve, reject com mensagem obrigatória, respond, note interna). A regra (7 dias, status aceitos, sem reembolso repetido), os textos de prazo e o caminho (`REFUND_PAGE_PATH`/`REFUND_PAGE_HOW`) ficam em `supabase/functions/_shared/refundPolicy.ts`, usado pelo site, pela IA de suporte e pelo `request-refund`. O chat não faz nem nega reembolso: só diz em texto onde fica, sem link.
- Atualização (08/11): o formulário do artigo virou o **atendimento de reembolso** em `/ajuda/reembolso` (`RefundSupportPage` + `RefundChat`). O link fica discreto no texto do artigo `pedir-reembolso` (passo 2 de 'Como funciona o atendimento de reembolso'), sem cartão; os marcadores `[[atendimento-reembolso]]`/`[[formulario-reembolso]]` viram uma frase simples com link. O `RefundRequestForm` foi removido. A IA (função `refund-assistant`, regras em `_shared/refundAssistant.ts`) recebe do servidor a situação da conta, explica as regras e, dentro do prazo, só *propõe* o pedido (ferramenta `preparar_pedido`). O cliente revisa num cartão, marca a ciência do fim do acesso e toca em "Enviar pedido", que chama o `request-refund` com `source: "refund_chat"`; a função confere tudo de novo. A IA nunca envia, aprova ou nega o pedido.
- Support navigation uses a verified public-page map shared by both support conversation paths; navigation-only questions do not require seller diagnostics or human escalation. This avoids invented menus and unnecessary AI tool calls.

- Ad origin across browsers: `src/lib/origemVisitante.ts` + `visitor_origins` (see vault note).

## Tabelas principais
- `profiles`: dados do usuário (nome, plano, preferências, origem do anúncio).
- `user_integrations`: tokens OAuth do Mercado Livre e Shopee.
- `catalog_products`: produtos coletados só pelo scraping C7Drop.
- `user_publications`: anúncios publicados pelo usuário.
- `cj_token_cache`: legada, não usar.

## Integrações
- ML Client ID `5831446135077053`; redirect `https://nqzpoioxvbqavrtphtoa.supabase.co/functions/v1/ml-callback`.
- Gemini: secret `GEMINI_API_KEY`.

## O que NÃO fazer
- Nunca reintroduzir a API da CJ Dropshipping (descontinuada).
- Nunca usar dados mockados na interface.
- Nunca exibir produtos com `stock_quantity = 0`.
- Nunca criar rotas `src/app/api/`; usar Edge Functions.

## Fluxo principal
Catálogo → importar produto → IA gera título/descrição → usuário revisa → publica no ML (`ml-publish`) → registro em `user_publications`.

## Identidade visual
Azul escuro `#1E3A8A`, azul elétrico `#2563EB`, branco/preto; logo nuvem preta com caixa; fundo da landing gradiente azul/lilás escuro.

- Servidor MCP (Claude etc.): definir ferramentas em `src/lib/mcp/` (o `supabase/functions/mcp` é gerado); só admins, via OAuth e RLS, somente leitura e sem tabelas de tokens — evita exposição de credenciais e ações com dinheiro.
- Vínculo anúncio → catálogo: quando a publicação ou a venda chega sem `catalog_product_id`, as funções usam `_shared/catalogLink.ts` (SELLER_SKU do anúncio = código do catálogo, depois RPC `resolve_catalog_product_for_listing`: título idêntico, foto, início do título; só resultado único) e gravam o vínculo no anúncio — evita vendas com "Fornecedor indisponível".
- Token ML morto: refresh que falha com `invalid_grant`/"client_id does not match" (token emitido pelo app antigo) marca `user_integrations.refresh_failed_at` via `_shared/mlSellerToken.ts` (`markRefreshTokenDead`, que também notifica o usuário 1x/semana); todos os jobs pulam o refresh enquanto a marca existir e a `ml-callback` a limpa na reconexão — evita centenas de chamadas inúteis ao ML a cada cron.
- Bolinha de não lido no suporte admin: existe mensagem não interna do cliente mais nova que `support_tickets.admin_last_seen_at` (ou qualquer uma se nulo), independente de IA/needs_human; calculada só no banco (`support_ticket_is_unread`, usada pela lista e por `admin_support_unread_count`), espelhada em `src/lib/supportUnread.ts` para testes. Só clique ou resposta do admin chamam `admin_mark_support_ticket_seen`, a tela nunca abre ticket sozinha, e mensagem do cliente reabre ticket fechado (gatilho), que entra na lista mesmo fora dos 50 fechados — evita marcar como lido sem o admin ver.
- Conta ML conectada: apelido salvo em `user_integrations.ml_nickname` na `ml-callback` e completado/reconferido (7 dias) pela função `ml-account-info`, que devolve só o ID com aviso quando o token falha — evita chamar o ML a cada abertura da tela.
- Mercado Envios: o campo status.mercadoenvios de /users/me NÃO é confiável sozinho (31 contas com etiqueta gerada constam not_accepted; o sinal real de ME2 ativo é logistic_type=xd_drop_off nas shipping_preferences). Por isso o ml-publish NÃO bloqueia nem avisa o vendedor: logistic_type=drop_off também é comum e gera etiqueta normalmente (7 de 33 contas com etiqueta verificadas), então não há sinal confiável — após publicar, só registra SHIPPING_WITHOUT_ME2 em ml_publish_errors para análise interna. O status fica em ml_seller_readiness.mercadoenvios para a IA de suporte, e o MlMissingInfoModal tem "Já fiz, verificar de novo".
