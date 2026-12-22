-- Consultas SÓ DE LEITURA para conferir o dia do lançamento da compra pela API (Rodada 4).
-- Nenhuma muda dados. Rodar no SQL Editor do Supabase (ou pedir à Lovable / ao Claude
-- do chat para rodar). Não ficam em drizzle/migrations: não são migration.
-- Datas no fuso de São Paulo.

-- 0) Interruptores de uma vez (rodar antes e depois de cada etapa).
-- Público (0108): compra_api_grupos (admin/base/pro/business) + vendedores escolhidos.
SELECT compra_api_grupos, cardinality(compra_api_usuarios) AS vendedores_escolhidos, compra_api,
       usar_preco_vip, criar_produtos_api, scraper_so_reserva,
       retirada_nao_ligados_em, reembolso_automatico, credito_automatico,
       reserva_ativa, falhas_seguidas, ultimo_completo_em, conferencia_em
FROM public.c7_sync_state WHERE id = 1;

-- 1) Bot de compra (precisa estar enabled = false).
SELECT id, enabled FROM public.dropship_worker_settings;

-- 2) Preço VIP: quantos ligados tiveram o custo atualizado nas últimas 2 horas.
SELECT count(*) AS ligados_atualizados_2h
FROM public.catalog_products
WHERE source = 'c7drop' AND c7_link_status = 'ligado' AND updated_at > now() - interval '2 hours';

-- 3) Produtos criados pela API (c7-<id>): total, hoje, ativos e bloqueados.
SELECT count(*) AS total,
       count(*) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo') AS criados_hoje,
       count(*) FILTER (WHERE is_active AND NOT coalesce(is_blocked, false)) AS ativos_visiveis,
       count(*) FILTER (WHERE is_blocked) AS bloqueados
FROM public.catalog_products
WHERE source = 'c7drop' AND external_id LIKE 'c7-%';

-- 4) Catálogo C7 por situação da ligação (depois da retirada, ativo + não ligado deve ser 0).
SELECT coalesce(c7_link_status, 'sem_ligacao') AS ligacao, is_active, count(*)
FROM public.catalog_products
WHERE source = 'c7drop'
GROUP BY 1, 2 ORDER BY 1, 2;

-- 5) Retirada: produtos retirados e anúncios pausados por velo_fora_do_catalogo.
SELECT count(*) AS produtos_retirados, max(c7_retirado_em) AS ultima_retirada
FROM public.catalog_products WHERE source = 'c7drop' AND c7_retirado_em IS NOT NULL;

SELECT count(*) AS anuncios_pausados_fora_do_catalogo, count(DISTINCT user_id) AS vendedores
FROM public.user_publications
WHERE status = 'paused' AND paused_reason = 'velo_fora_do_catalogo';

-- 5b) Anúncios de produto retirado que ainda estão ativos (o ml-sync-stock deve zerar isso em minutos).
SELECT count(*) AS ainda_ativos
FROM public.user_publications up
JOIN public.catalog_products cp ON cp.external_id = up.catalog_product_id OR cp.id::text = up.catalog_product_id
WHERE cp.c7_retirado_em IS NOT NULL AND up.status IN ('active', 'published');

-- 5c) Avisos "Produto saiu do catálogo" enviados hoje.
SELECT count(*) AS avisos_hoje
FROM public.notifications
WHERE title = 'Produto saiu do catálogo'
  AND created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';

-- 6) FAQ: o artigo principal já tem as regras novas? (true = aplicado) e a cópia de segurança.
SELECT slug,
       content ILIKE '%valor mínimo de saque%' AND content LIKE '%7 dias%' AS faq_novo,
       updated_at
FROM public.help_articles WHERE slug = 'pos-venda-fluxo';
SELECT count(*) AS artigos_no_backup FROM public.help_articles_backup_rodada4;  -- 14 depois de aplicar

-- 7) Compras do dia por estado (cotada → aguardando_pix → na_fila → enviando → feita).
SELECT estado, count(*) AS compras, sum(coalesce(valor_pago, valor_reservado, total)) AS valor
FROM public.c7_compras
WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
GROUP BY estado ORDER BY estado;

-- 7b) Compras com erro ou paradas há mais de 30 min na fila/enviando.
SELECT id, estado, tentativas, lote_em, updated_at, erro->>'mensagem' AS erro
FROM public.c7_compras
WHERE (estado IN ('na_fila', 'enviando') AND updated_at < now() - interval '30 minutes' AND (lote_em IS NULL OR lote_em < now()))
   OR (estado = 'recusada' AND updated_at > now() - interval '1 day')
ORDER BY updated_at DESC LIMIT 50;

-- 7c) Situação na C7 das compras feitas hoje.
SELECT coalesce(c7_status, 'sem_status') AS c7_status, count(*)
FROM public.c7_compras
WHERE estado = 'feita'
  AND feita_em >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
GROUP BY 1 ORDER BY 2 DESC;

-- 8) Recargas (Colocar dinheiro / PIX do Pagar) de hoje por status.
SELECT status, count(*) AS recargas, sum(valor) AS valor, sum(valor_creditado) AS creditado
FROM public.c7_recargas
WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
GROUP BY status ORDER BY status;

-- 9) Vendedores que usaram a compra pela API hoje.
SELECT count(DISTINCT user_id) AS vendedores_hoje
FROM public.c7_compras
WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo';

-- 10) Dinheiro: saldos, saques em aberto e conferência do livro (deve vir divergentes = []).
SELECT sum(saldo) AS soma_disponivel, count(*) FILTER (WHERE saldo > 0) AS vendedores_com_saldo FROM public.c7_saldos;
SELECT status, count(*), sum(valor) FROM public.c7_reembolsos WHERE tipo = 'saldo' GROUP BY status ORDER BY status;
SELECT public.c7_conferir_livro();  -- função só de leitura (0107), rodar no SQL Editor (service role)

-- 11) Reembolsos de venda de hoje (0108): status, aprovados sozinhos, parciais e abertos pela Velo.
SELECT status, count(*) AS qtd, sum(valor) AS total,
       count(*) FILTER (WHERE automatico) AS aprovados_sozinhos,
       count(*) FILTER (WHERE parcial) AS parciais,
       count(*) FILTER (WHERE aberto_pela_velo) AS abertos_pela_velo
FROM public.c7_reembolsos_venda
WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo'
GROUP BY status ORDER BY status;

-- 11b) Números do alerta (pedidos do dia, total, média de 14 dias, aprovados sozinhos).
SELECT public.c7_reembolsos_venda_numeros(NULL);  -- só leitura (0108), SQL Editor (service role)

-- 12) Trava da 0108: compra com produto guardado E crédito vivo (deve vir vazio).
SELECT c.id, c.c7_status, c.guardado_ate, k.status AS credito, k.valor
FROM public.c7_compras c JOIN public.c7_creditos k ON k.compra_id = c.id
WHERE c.guardado_ate IS NOT NULL AND k.status IN ('a_entrar', 'creditado');
