---
atualizado: 2026-12-11
---
# Migrations pendentes

Migrations que estão no repositório e **ainda não foram aplicadas** no Supabase. Quem aplica é a Lovable, pela pasta `drizzle/migrations/`.

- **`drizzle/migrations/0083_admin_work_mode.sql`** (11/12/2026) — modo Work do admin: tabelas `admin_work_meetings`, `admin_work_tasks`, `admin_work_updates` (RLS só admin via `private.has_role`; atualização só o autor apaga), função `admin_work_members()` e Realtime nas três. Sem ela, as telas `/admin/work/*` mostram o aviso "ainda não está ligado no banco". Depois de aplicar, regenerar `types.ts` e tirar o `as any` de `src/lib/adminWork.ts` → [[Painel admin]].

**Já aplicadas (Lovable, 08/11):** coleções novas da Central como `drizzle/migrations/0049_help_center_new_collections.sql`; reembolso pela Central como `drizzle/migrations/0050_refund_help_center.sql` (cópia da `20261107120000`). Conferido: artigo `pedir-reembolso` com 9.334 caracteres e o link do atendimento, 5 colunas novas em `refund_requests`, 525 eventos para 263 pedidos e nenhuma policy de INSERT para clientes.

Quando aplicar: remova a linha daqui, atualize [[Tabelas - Reembolsos]] e [[Próximos passos]].
