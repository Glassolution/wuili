---
atualizado: 2026-12-03
---
# Bugs conhecidos

Formato: **problema** — onde — origem/data. Ao corrigir, mova para "Resolvidos" com a data.

## Abertos (confirmados)
- Tilo agente: validação real de pausa/reativação ainda pendente de autorização para novo anúncio oficial e de estado active/paused sem pendências no ML. A falha de confirmação otimista foi corrigida e testada com cliente falso; flag continua desligada, anúncio anterior excluído e nenhum preexistente alterado — 2026-12-03.
- Recuperação de 26/11: 24 solicitações continuam pendentes (11 restrições de publicação do ML, 4 sem fotos conformes suficientes, 8 análise visual inconclusiva/formato inválido ou espera, 1 HTTP 400). Avisos diretos foram suprimidos, mas a sincronização gerou 16 avisos de pausa/ativação nos anúncios recuperados; silêncio total não foi cumprido. Nenhum aviso apagado, nenhuma foto aprovada por dúvida.
- ValidaPay: 34 linhas da auditoria ficaram inalteradas por PAID recente (15) ou estado não confirmado (22, com sobreposição de três); revisão individual necessária. A correção de acesso e auditoria horária tem 52 testes aprovados, mas ainda não foi publicada — 2026-11-23.
- **`README.md` é a spec antiga "Wuili"** com dados mock (contradiz "sem dados mock"). Não usar como referência. — nov/2026.
- **Check Deno do `ml-publish` com erros preexistentes.** — roadmap, nov/2026.
- **Stripe: 2 assinaturas ativas cobrando sem sincronizar período**; **MP: 2 preapprovals** pedem conferência manual. — roadmap (auditoria out/2026).
- **Central de Ajuda, coleção `pos-venda`:** card sem descrição (correção no `PROMPT_LOVABLE_COLECOES_AJUDA.md`, ainda não aplicada); resumo do artigo "Cliente comprou mas o fornecedor sumiu" mostra link Markdown cru com âncora antiga (`#pos-venda-fluxo`). — 2026-11-08.
- **`validapay-overdue-check`** é diagnóstico temporário: apagar depois do uso. — nov/2026.

## Achados de ago/2026 — status não reconferido
Fonte: `00_maestro_relatorio.md` (18–19/08/2026). Verificar no código antes de agir.
- Função das lojas públicas devolve `user_id` do dono a visitantes sem login → [[Lojas públicas e páginas de venda]]
- Descrição de produto renderizada sem sanitizar em 3 telas (2 públicas) — risco de XSS.
- Comissão de afiliado: código paga 20% recorrente; comentário de migration diz "30% uma vez" → [[Afiliados]]
- Scraper C7Drop sem agendamento automático (preços podem congelar) → [[C7Drop]]
- `ml-publish` não reconfere no banco se o produto continua liberado.
- Plano calculado de dois jeitos (`usePlan` vs cota de imagens IA) em quem tem 2 assinaturas: unificado no código em 23/11/2026, sem publicação.
- Botão "Simular Venda" grava pedidos falsos no banco real.
- "Fikri Store" (nome de kit de UI) na tela de detalhe de publicação.
- Restrição do "Start Mode" aparentemente desligada sem querer.
- 4 botões sem ação (3 em Saldos, 1 no chat de fornecedores); avisos de aprovar/rejeitar afiliado não aparecem.
- Muito código morto (páginas `*Old`, `DashboardRedesignPage`, ~37 componentes, ~34 pacotes).

## Resolvidos
- Tilo agente dizia "voltou ao ar" só pelo PUT 200 e decidia propostas pelo estado local. Agora as quatro ações conferem GET vivo antes da proposta e da confirmação, bloqueiam revisão/pendência, reconferem depois do PUT e sincronizam somente o estado lido; divergência fica uncertain sem reenvio. 60 testes Deno + 2 Vitest passaram, incluindo estado local desatualizado, revisão e GET pós PUT sem mudança. Correção de código validada, teste real ainda não aprovado — 2026-12-03.
- Tilo perdia a digitação depois da resposta no chat centralizado: o efeito da home reagia a cada mensagem e devolvia o foco ao input escondido atrás do painel. O foco da home agora ocorre só ao abrir a caixa; o campo visível do painel volta a receber o foco ao fim da resposta. Reproduzido antes/depois no navegador e validado também na tela cheia — 2026-12-02.
- O plano grátis agora é utilizável e inclui 1 publicação no Mercado Livre; Produtos em alta não fica mais borrado/bloqueado e a segunda tentativa abre o modal de planos, inclusive com `FREE_PUBLICATION_USED` do servidor. Testes de regra e fluxo no navegador sem anúncio real — 2026-12-02.
- Dry-run do `utmify-backfill` incluía pedidos já enviados: agora qualquer evento `result='sent'` exclui o pedido da prévia e do envio, e `order_ids` restringe uma execução aos IDs explícitos. Cinco testes e Deno check passaram; commit `b4e496f0`, somente backfill publicado. Dry-run listou os quatro pedidos autorizados e cada envio retornou HTTP 200 — 2026-11-29.
- Reserva de fotos confundia veredito `structured-pt-v3-*` incompatível com análise em andamento: leitura compartilhada com CAS e lease real, preservando reprovações válidas e reanalisando ambiguidades somente por Gemini. UUID/código do catálogo unificados na fila. Migration 0073 e `ml-publish`/`auto-publish-pending` publicadas; 45 testes Deno e 15 Vitest passaram. 160 pedidos reprocessados (159 + Raquete), 136 resolvidos; tentativas preservadas. Fila total 796 → 660, imagens 233 → 98; os 24 restantes estão listados em Abertos — 2026-11-26.
- Configurações não rolava no celular quando aberta a partir do painel: o React reaproveita a `<div>` do layout mobile e ela mantinha o `position: fixed` com a altura da tela, colocado à mão pela trava do Atlas (iOS). A limpeza do efeito em `DashboardLayout.tsx` agora remove esses estilos — 2026-11-23.
- Status ValidaPay ativos com período vencido: 620 confirmados EXPIRED e 222 DEFAULT corrigidos em 23/11/2026, com backup reversível e exclusão de PAID recente/vitalícios/incertos. Nenhum período ou provedor legado alterado. Código de acesso compartilhado pronto, aguardando publicação.
- Publicação com fotos sem veredito quebrava antes da IA (Fire Stick, 16/11): reserva gravava "sem veredito" em coluna que não aceitava vazio; depois, evidência sem data de análise e chave repetida em nova tentativa; a fila automática travava após qualquer análise bem-sucedida (trava lia estado vazio como "bloqueado") e o aviso de 24h usava tipo de chamado inválido, derrubando toda rodada. Reserva da foto (45 s) podia expirar durante a reserva do Google e o resultado pago era descartado sem aviso. Corrigido com migrations 0061–0064; erros internos agora ficam em `ml_publish_errors` como `IMAGE_REVIEW_INTERNAL_ERROR` — 2026-11-17.
- AliExpress podia ser publicado por conta comum e consultado na ficha completa do Atlas; proteção restritiva no banco e autorização no servidor antes de publicar, sem mudar anúncios existentes — 2026-11-12. Ver [[Catálogo]].
- Anúncios AliExpress já no ar: em 2026-11-12 o dono mandou encerrar todos (ML não desfaz). Função admin `admin-close-aliexpress-listings` (preview/inspect/execute com confirmação), log em `aliexpress_listing_closures`. 160 encerrados; 49 o ML não deixou mexer (já fora do ar: em análise/proibido/excluído); 32 de 11 vendedores com conexão ML expirada ficaram sem confirmação. Ver [[Catálogo]].
- Suporte parava ao marcar `needs_human`, antes de um humano responder — removida a interrupção antecipada; resposta pública do admin/pausa manual continuam parando a IA, com conferência antes de enviar. Repetições filtradas e histórico completo — 2026-11-12.
- `CLAUDE.md` §1–2 dizia Next.js 14 e `src/app/` — corrigido para Vite + React Router em 2026-11-08.
- Widget `atlas-search` aceitava identidade informada pelo cliente — corrigido no commit `b5643859` (ago/2026).
