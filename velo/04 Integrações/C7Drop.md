---
atualizado: 2026-12-18
fontes: [supabase/functions/scrape-c7drop, supabase/functions/c7-api-diagnostico, _shared/c7Api.ts, _shared/c7Link.ts, _shared/c7dropBotDispatch.ts, dropship-worker]
---
# C7Drop

Fornecedor brasileiro único do catálogo atual.

## Catálogo (scraping)
- `scrape-c7drop` lê o catálogo público. Em **jul/2026 a C7 migrou de WooCommerce para Next.js + Prisma**; URLs `wp-content` antigas morreram (imagens antigas em `catalog_products.images` podem estar quebradas).
- Atualiza `cost_price`/estoque; `ml-sync-stock` repassa ao ML.
- ⚠️ Em ago/2026 não havia agendamento automático do scraper → [[Bugs conhecidos]].

## API da C7 Integra (18/12/2026, em implantação)
- Docs: https://www.c7integra.com.br/developers. Secret `C7_API_KEY` (já cadastrado na Lovable). 120 req/min por chave. Mesmo catálogo da C7 Drop (~1.400), mas o preço é o da faixa do plano do dono (Grupo VIP), mais barato que a faixa DROPSHIPPING que o scraper usa. **Esse preço depende do plano da C7 do dono, que vence em 14/01/2027.**
- Cliente: `_shared/c7Api.ts` (só leitura + cotação; não tem `POST /pedidos` nem recargas). Regras de ligação: `_shared/c7Link.ts` (testes em `c7Link.test.ts`, rodam no vitest).
- Ligação produto Velo ↔ API sem recriar produto (anúncio aponta para o `external_id`). **Os ids da C7 Drop e da API NÃO são iguais** (conferido em 18/12: `cmrnvohfs…` × `cm9aab3c…`), então `c7drop_id` (gravado pelo scraper) não liga nada. A ligação é só por **GTIN único dos dois lados** e **SKU** (`c7_sku` do produto, gravado pelo scraper desde a `0094_c7_sku_ligacao`, + `variants[].sku`), conferindo um contra o outro: os dois concordam → `gtin_sku`; divergem → revisão. Nome + preço **nunca** liga; só aparece como `sugestao_por_nome` na revisão. Produto da API ligado a dois produtos Velo → os dois vão para revisão. Variação: `variants[].c7_variation_id` (SKU único, depois dimensão + valor). **Variações falsas de faixa de preço ("Compra: Atacado/Dropshipping/Grupo Vip") nunca entram na ligação.**
- Na C7 Drop cada variação vem 3 vezes (uma por faixa), cada linha com id próprio; o diagnóstico mostra qual bate com a API.
- O scraper reescreve o JSON `variants` inteiro: ele preserva o `c7_variation_id` (`preservarIdsDeVariacao`).
- `c7-api-diagnostico` (admin ou service role, só leitura): cruza API × catálogo, simula a ligação, compara preço/estoque, conta anúncios órfãos e faz 3 cotações (não cobram). Guarda o relatório (inclusive erro) em `c7_sync_state.ultimo_diagnostico`. Disparo sem chave: `SELECT public.c7_novo_token_diagnostico();` + `net.http_post` com a anon key e o cabeçalho `x-c7-diagnostico-token` lido da tabela; a função apaga o token ao aceitar (uso único, vale 1 h). **Atenção: `c7_novo_token_diagnostico()` devolve `void`** (só grava o token): gere antes e leia de `c7_sync_state` no header; nunca use a função direto no `jsonb_build_object` (header vazio → 403; erro de 18/12/2026). Formato: `select public.c7_novo_token_diagnostico();` e depois `net.http_post(..., headers := jsonb_build_object('Content-Type','application/json','x-c7-diagnostico-token',(select diagnostico_token from public.c7_sync_state where id = 1)), ...)`.
- **Sync (`c7-sync-catalogo`, rodada B, 18/12/2026):** incremental a cada 10 min (`atualizado_desde`, 5 min de folga) e completo diário (e sozinho se nunca rodou ou passou de 30 h). Regras em `_shared/c7Sync.ts` (testes `c7Sync.test.ts`):
  - grava só ligações `gtin`/`gtin_sku`/`sku`; o resto fica `revisao` e segue 100% no scraper. Produto da API disputado por dois produtos Velo → revisão.
  - **preço só com `c7_sync_state.usar_preco_vip` ligado** (migration 0096; desligado até a Etapa 2, ver [[Custo DROPSHIPPING até a Etapa 2]]). Desligado: a sync não grava custo, preço sugerido nem preço de variação e não cria revisão; o scraper grava o DROPSHIPPING também nos ligados. As regras abaixo valem com ele ligado.
  - custo = preço da API (faixa GRUPO_VIP do plano do dono, que vence em 14/01/2027). Com variações: `variants[].cost_price` de cada uma e custo do produto = o **maior**; o `ml-sync-stock` usa o custo da variação nos anúncios-irmãos.
  - custo >30% diferente: não atualiza, grava `c7_preco_revisao` e avisa os admins (notificação no app). Aprovar: `c7_preco_revisao || '{"aprovar": true}'`.
  - trava em massa: ≥30 produtos e ≥15% da rodada mudando 8–30% → segura todos os custos e avisa; vale só para produtos cujo custo já veio da API (a 1ª sincronização, DROPSHIPPING → VIP, não trava). Liberar: `precos_liberados_ate = now() + interval '1 day'`.
  - trava de estoque em massa: mais de 100 ligados, ou mais de 15% deles, indo de "com estoque" para zero (ou saindo do ar / sumindo da API) na mesma rodada → esses estoques ficam como estavam, não vão ao `ml-sync-stock`, o cursor do incremental fica parado e os admins são avisados. Não conta produto ainda não sincronizado (a 1ª sincronização zera ~344 de propósito). Liberar: `estoque_liberado_ate = now() + interval '1 hour'`.
  - PAUSADO/ESGOTADO = estoque 0; INATIVO/RASCUNHO = `is_active=false`; ligado que sumiu da listagem completa (≥80% do total anterior) → `is_active=false` + `c7_ausente_desde`.
  - produtos que mudaram vão para o `ml-sync-stock` (`{ externalIds }`, sem a guarda dos 20%). A conferência completa do ML continua sendo o cron de hora em hora do `ml-sync-stock` (600 por vez, ~14 mil por dia), agora com o prazo contando do início da chamada.
  - reserva: 3 falhas seguidas → `reserva_ativa`, aviso; o scraper atualiza estoque/status dos ligados. Com o interruptor VIP desligado ele também grava o preço DROPSHIPPING dos ligados (no modo normal e na reserva); ligado, no modo normal pula os ligados.
  - trava de execução atômica em `c7_sync_state.rodando_ate` (não usar `job_locks`).
  - updates contam só o que gravaram (`.select()` + `afetouUmaLinha`); `ultimo_resumo.ligacoes_nao_gravadas` mostra ligação que não entrou. Filtro de "não ligado" = `FILTRO_NAO_LIGADO` (NULL não casa com `neq`; bug da 1ª sync, 18/12 → [[Bugs conhecidos]]).
- **Ligação por foto + nome (rodada C, 18/12/2026):** para os em revisão (235 ativos; os 45 inativos não importam). Regras em `_shared/c7Foto.ts` (testes `c7Foto.test.ts`): foto bate pelo nome do arquivo (sem pasta/extensão, nomes genéricos ignorados) ou, se calculado, pelo SHA-256 do conteúdo; **e** nome parecido (Dice ≥ 0,5 sem palavras vazias). Foto igual com nome diferente, foto igual em vários produtos da API sem vencedor claro (folga 0,2) ou produto da API disputado → não liga. O campo de imagem da API não é documentado: `imagensDaApi` procura URLs de imagem no objeto e o diagnóstico mostra em que campos achou. Diagnóstico de 18/12: 84 dos 235 ligariam, todos pelo conteúdo (hash); campos da API `imagem_principal` e `imagens[]`.
  - **Ligação automática (aprovada pelo dono, 18/12):** `c7-sync-catalogo` com `{"modo":"fotos"}`, cron diário próprio. Compara nome do arquivo e SHA-256 das 2 primeiras fotos de cada lado (`hashesDasFotos`, prazo ~110 s) e **só grava se todas as fotos foram comparadas** (senão não liga nada naquela rodada). Grava `c7_link_method = 'foto'` (migration 0097) e aplica o produto da API com as regras da sync (estoque; preço só com `usar_preco_vip`). Os que sobram vão à tela de ligação manual.
  - Criação de produtos pela API: adiada para a Etapa 2, junto com `usar_preco_vip` (até lá o produto só da API não tem onde ser comprado, e os 236 só da API são em boa parte os mesmos 235 em revisão).
  - Perfil para criar produto (`_shared/c7Perfil.ts`): o diagnóstico também traz `perfil_para_criar` — dos produtos da API que a Velo não tem, quantos têm ≥3 fotos, descrição (e com ≥100 caracteres), categoria, marca, peso e 3 medidas, NCM, e quais campos o produto da API tem. Pré-requisito da etapa "API como fonte de produtos novos".
  - Diagnóstico: `c7-api-diagnostico` com `{"modo":"fotos"}` (rápido) ou o completo trazem `ligacao_por_foto` (ligariam, por arquivo × hash, motivos, exemplos). Usa o banco (revisão ativa, API que nenhuma linha usa); só simula.
  - Tela `/admin/catalogo-c7` + função `c7-ligacao-admin` (só admin): `listar` (candidatos por foto/nome/preço e todos os produtos da API sem ligação, para a busca) e `ligar` (método `manual`, liga variações, aplica o produto da API com as regras da sync — custo >30% vai para revisão de preço — e repassa ao `ml-sync-stock`). Recusa produto da API já usado por outra linha.
- Anatel da API não é usado (bloqueio atual continua). GTIN pode ser gerado: só liga quando é único dos dois lados.

## Compra (dropshipping)
- Venda no ML → `c7dropBotDispatch.ts` resolve o SKU e grava `dropship_orders`.
- SKU real: `catalog_products.variants[].sku`; slug: `external_id`; link: `product_url`. **Nunca** usar o `seller_sku` do ML como SKU da C7.
- Um **bot Node.js externo** (fora deste repo) compra na C7 e gera o Pix no checkout dela (45 min, até 3 renovações). Ele fala com o Supabase só via `dropship-worker` (header `x-worker-token` = `DROPSHIP_WORKER_TOKEN`).

Ver também: [[Pedidos e dropshipping]], [[Catálogo]].
