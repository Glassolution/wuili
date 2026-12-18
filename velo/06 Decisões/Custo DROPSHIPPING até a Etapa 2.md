---
fontes: [supabase/functions/c7-sync-catalogo, supabase/functions/scrape-c7drop, supabase/functions/_shared/c7Sync.ts, drizzle/migrations/0096_c7_preco_vip.sql]
atualizado: 2026-12-18
---
# Custo DROPSHIPPING até a Etapa 2

**Decisão (dono, 18/12/2026):** o custo do catálogo continua sendo o preço DROPSHIPPING da C7 Drop (o do scraper), também nos produtos ligados à API. O preço da API (faixa Grupo VIP, mais barata) só passa a valer quando o interruptor `c7_sync_state.usar_preco_vip` for ligado, e ele só liga quando a Etapa 2 (pagar o pedido dentro da Velo) estiver pronta.
**Por quê:** até a Etapa 2 o vendedor compra no site da C7 Drop, pelo preço DROPSHIPPING. Com o custo VIP no catálogo, a margem mostrada ficava errada.

**Como funciona:**
- Desligado (padrão): a `c7-sync-catalogo` e a ligação manual (`c7-ligacao-admin`) cuidam só de estoque, ativo/inativo e ligação; não gravam `cost_price`, `suggested_price` nem preço de variação, não criam revisão de preço e limpam a que existir. O `scrape-c7drop` grava custo, preço sugerido e o `cost_price` das variações (DROPSHIPPING) também nos ligados, sem mexer no estoque nem nos ids de variação que vieram da API (`precosDoScraperNasVariantes`). Fora da reserva, o estoque dos ligados continua vindo só da API.
- Ligado: o preço dos ligados é o da API (regras de revisão >30% e trava em massa, ver [[C7Drop]]) e o scraper não toca neles.
- Ligar: `UPDATE public.c7_sync_state SET usar_preco_vip = true WHERE id = 1;`

**Efeito colateral do dia 18/12:** nas horas em que o custo VIP valeu, o `ml-sync-stock` subiu o preço dos anúncios onde a API era mais cara que o DROPSHIPPING (ex.: suporte de celular para moto, R$ 30 → R$ 31). Nada foi desfeito; ver [[Bugs conhecidos]].
