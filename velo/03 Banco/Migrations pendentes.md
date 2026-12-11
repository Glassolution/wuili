---
atualizado: 2026-12-11
---
# Migrations pendentes

Migrations que estão no repositório e **ainda não foram aplicadas** no Supabase. Quem aplica é a Lovable, pela pasta `drizzle/migrations/`.

- `drizzle/migrations/0086_admin_work_notes.sql`: tabela `admin_work_notes` (notas privadas do Workspace no modo Work). RLS: admin e só a própria nota (`owner_id = auth.uid()`); GRANT explícitos como na 0085; sem Realtime (só o dono edita). Prompt enviado à Lovable em 11/12/2026. Depois de aplicada: regenerar o `types.ts` e trocar `notesDb` por `db` em `src/lib/adminWork.ts`.

**Já aplicadas (Lovable, 11/12):** modo Work do admin como `drizzle/migrations/0085_admin_work_mode.sql` (o número 0083 já era de `0083_create_publication_image_generations.sql`; a cópia 0083 do Work foi apagada). Inclui GRANT explícitos: `authenticated` com SELECT/INSERT/UPDATE/DELETE em reuniões e tarefas e SELECT/INSERT/DELETE em atualizações; `anon` sem nada. O `authenticated` ainda tem os privilégios padrão do Supabase (TRUNCATE, TRIGGER, REFERENCES, UPDATE em atualizações); o RLS barra o que importa, como nas outras tabelas. Conferido: RLS nas 3, 5 policies, Realtime nas 3, `admin_work_members()` SECURITY DEFINER.

**Já aplicadas (Lovable, 08/11):** coleções novas da Central como `drizzle/migrations/0049_help_center_new_collections.sql`; reembolso pela Central como `drizzle/migrations/0050_refund_help_center.sql` (cópia da `20261107120000`). Conferido: artigo `pedir-reembolso` com 9.334 caracteres e o link do atendimento, 5 colunas novas em `refund_requests`, 525 eventos para 263 pedidos e nenhuma policy de INSERT para clientes.

Quando aplicar: remova a linha daqui, atualize [[Tabelas - Reembolsos]] e [[Próximos passos]].
