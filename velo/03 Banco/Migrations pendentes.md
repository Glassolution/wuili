---
atualizado: 2026-12-12
---
# Migrations pendentes

Migrations que estão no repositório e **ainda não foram aplicadas** no Supabase. Quem aplica é a Lovable, pela pasta `drizzle/migrations/`.


- `drizzle/migrations/0091_admin_work_notes_drawing.sql`: coluna `drawing jsonb` (lista de traços, até ~2 MB, CHECK de formato) em `admin_work_notes` e `GRANT UPDATE (drawing)`; as policies da 0087 valem igual. Para o desenho da nota (pincel, lápis, marca-texto). Depois de aplicada: regenerar o `types.ts` e trocar `drawingDb` por `db` em `src/lib/adminWork.ts`.
- `drizzle/migrations/0092_admin_work_notes_live.sql`: duas policies em `realtime.messages` (SELECT e INSERT, só `broadcast`/`presence`) que abrem o canal privado `admin-work-note:<id>` para o admin que pode ler aquela nota (dono ou nota pública). A `realtime_deny_all` (20260715210641) continua barrando todo o resto. Para a nota ao vivo (cursores, escrita e desenho na hora). Sem tabela nova; sem ela a nota funciona como antes, sem cursores.

**Já aplicadas (Lovable, 12/12):** notas públicas e favoritos do Workspace: `0087_admin_work_notes_public.sql` (coluna `is_public`; RLS: lê e edita quem criou ou qualquer admin se for pública, só quem criou cria/apaga, UPDATE só em `title`/`body`/`is_public`, quem não é dono não torna a nota privada; Realtime), `0088_admin_work_note_favorites.sql` (tabela `admin_work_note_favorites`, `user_id` aponta para `profiles`), `0089` (policy com `(select auth.uid())`) e `0090` (`authenticated` só com SELECT/INSERT/DELETE). Commit da Lovable `21f47d725`, `types.ts` regenerado; o código já usa o cliente tipado.

**Já aplicadas (Lovable, 11/12):** notas do Workspace como `0086_admin_work_notes.sql` (commit da Lovable `698fe9bcf`, `types.ts` regenerado). Modo Work do admin como `drizzle/migrations/0085_admin_work_mode.sql` (o número 0083 já era de `0083_create_publication_image_generations.sql`; a cópia 0083 do Work foi apagada). Inclui GRANT explícitos: `authenticated` com SELECT/INSERT/UPDATE/DELETE em reuniões e tarefas e SELECT/INSERT/DELETE em atualizações; `anon` sem nada. O `authenticated` ainda tem os privilégios padrão do Supabase (TRUNCATE, TRIGGER, REFERENCES, UPDATE em atualizações); o RLS barra o que importa, como nas outras tabelas. Conferido: RLS nas 3, 5 policies, Realtime nas 3, `admin_work_members()` SECURITY DEFINER.

**Já aplicadas (Lovable, 08/11):** coleções novas da Central como `drizzle/migrations/0049_help_center_new_collections.sql`; reembolso pela Central como `drizzle/migrations/0050_refund_help_center.sql` (cópia da `20261107120000`). Conferido: artigo `pedir-reembolso` com 9.334 caracteres e o link do atendimento, 5 colunas novas em `refund_requests`, 525 eventos para 263 pedidos e nenhuma policy de INSERT para clientes.

Quando aplicar: remova a linha daqui, atualize [[Tabelas - Reembolsos]] e [[Próximos passos]].
