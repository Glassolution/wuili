---
atualizado: 2026-12-18
---
# Migrations pendentes

Migrations que estão no repositório e **ainda não foram aplicadas** no Supabase. Quem aplica é a Lovable, pela pasta `drizzle/migrations/`.

**Como a Lovable aplica (18/12/2026):** a ferramenta dela não roda um arquivo pronto; ela cria a própria migration com o mesmo SQL e, ao aplicar, registra sozinha a entrada no `meta/_journal.json` e o `meta/00xx_snapshot.json` (foi assim na 0091 e na 0092). Por isso: commitar só o `.sql`, **sem** mexer no journal, e no prompt autorizar que ela crie a migration própria com o SQL do arquivo, mantendo o mesmo nome. A Lovable também não tem a service role: para ela disparar uma function por SQL (`net.http_post`), use a anon key que os crons usam + um token de uso único guardado no banco (exemplo: `c7_novo_token_diagnostico()`).

- `drizzle/migrations/0094_c7_sku_ligacao.sql` (18/12/2026): coluna `c7_sku` em `catalog_products` e métodos `gtin`/`sku`/`gtin_sku`/`manual` em `c7_link_method` → [[C7Drop]]. **Aplicar antes de publicar o novo `scrape-c7drop`** (ele grava `c7_sku`).

**Já aplicada (Lovable, 18/12, commit `cfd8411e`):** a migration da API da C7, que a Lovable registrou como `0093_c7_api_catalogo.sql` (o arquivo era `0094_c7_api_catalogo.sql`; ela renumerou para o próximo número do journal **do GitHub**). Colunas de ligação, `c7_sync_state` com GRANTs e o token do diagnóstico. **Lição:** numerar a migration nova com o próximo número do journal no GitHub, não o do repositório local.

**Já aplicadas (Lovable, 12/12, commits `39c597532` e `db9935cc8`):** `0091_admin_work_notes_drawing.sql` (coluna `drawing jsonb` em `admin_work_notes`, CHECK de formato, `GRANT UPDATE (drawing)`; `types.ts` regenerado e o código já grava pelo cliente tipado) e `0092_admin_work_notes_live.sql` (policies `admin_work_note_live_read`/`_write` em `realtime.messages` para o canal privado `admin-work-note:<id>`). Conferido em 12/12 só com leitura: a coluna responde, o canal da nota do dono abre e o de uma nota que não existe é recusado.

**Já aplicadas (Lovable, 12/12):** notas públicas e favoritos do Workspace: `0087_admin_work_notes_public.sql` (coluna `is_public`; RLS: lê e edita quem criou ou qualquer admin se for pública, só quem criou cria/apaga, UPDATE só em `title`/`body`/`is_public`, quem não é dono não torna a nota privada; Realtime), `0088_admin_work_note_favorites.sql` (tabela `admin_work_note_favorites`, `user_id` aponta para `profiles`), `0089` (policy com `(select auth.uid())`) e `0090` (`authenticated` só com SELECT/INSERT/DELETE). Commit da Lovable `21f47d725`, `types.ts` regenerado; o código já usa o cliente tipado.

**Já aplicadas (Lovable, 11/12):** notas do Workspace como `0086_admin_work_notes.sql` (commit da Lovable `698fe9bcf`, `types.ts` regenerado). Modo Work do admin como `drizzle/migrations/0085_admin_work_mode.sql` (o número 0083 já era de `0083_create_publication_image_generations.sql`; a cópia 0083 do Work foi apagada). Inclui GRANT explícitos: `authenticated` com SELECT/INSERT/UPDATE/DELETE em reuniões e tarefas e SELECT/INSERT/DELETE em atualizações; `anon` sem nada. O `authenticated` ainda tem os privilégios padrão do Supabase (TRUNCATE, TRIGGER, REFERENCES, UPDATE em atualizações); o RLS barra o que importa, como nas outras tabelas. Conferido: RLS nas 3, 5 policies, Realtime nas 3, `admin_work_members()` SECURITY DEFINER.

**Já aplicadas (Lovable, 08/11):** coleções novas da Central como `drizzle/migrations/0049_help_center_new_collections.sql`; reembolso pela Central como `drizzle/migrations/0050_refund_help_center.sql` (cópia da `20261107120000`). Conferido: artigo `pedir-reembolso` com 9.334 caracteres e o link do atendimento, 5 colunas novas em `refund_requests`, 525 eventos para 263 pedidos e nenhuma policy de INSERT para clientes.

Quando aplicar: remova a linha daqui, atualize [[Tabelas - Reembolsos]] e [[Próximos passos]].
