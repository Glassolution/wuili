---
atualizado: 2026-12-12
fontes: [src/integrations/supabase/types.ts]
---
# Tabelas — Afiliados, lojas e outros

- Afiliados: `affiliates`, `affiliate_applications`, `affiliate_clicks`, `affiliate_conversions`, `affiliate_settings`, `affiliate_withdrawal_requests`/`_items`, `referrals`, `referral_rewards` → [[Afiliados]]
- Lojas/projetos: `user_projects`, `project_members`, `store_reviews`, `store_orders`, `generated_sales_pages`, `ai_product_pages` → [[Lojas públicas e páginas de venda]]
- IA criativa: `ai_characters`, `ai_image_generations`, `sales_reports`
- Equipe (modo Work do admin, migration 0085, aplicada): `admin_work_meetings`, `admin_work_tasks`, `admin_work_updates`, função `admin_work_members()` → [[Painel admin]]; `admin_work_notes` (notas do Workspace, migration 0086 aplicada; coluna `is_public` na 0087, aplicada; coluna `drawing` (desenho da nota) na 0091, aplicada; canal ao vivo das notas pelas policies da 0092 em `realtime.messages`, aplicada); `admin_work_note_favorites` (favoritos das notas, migrations 0088 a 0090, aplicadas)
- Medição: `tiktok_events` (event_id único) → [[Pixels e medição]]
- Legado: `shopify_*`, `tiktok_shop_*`, `aliexpress_*` → [[Integrações legadas]]
