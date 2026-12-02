-- Memória do Tilo (02/12/2026, pedido do dono): o que o Tilo sabe de cada
-- lojista entre conversas e dias diferentes, como a memória do ChatGPT.
-- Uma linha por pessoa, com poucos tópicos de fatos duráveis (o que vende,
-- nicho, loja, marca, público…). Quem escreve é a função `atlas-chat` com a
-- service role (_shared/atlas-memoria.ts). A pessoa só lê e apaga a própria
-- memória, pelo chat ("Memória do Tilo").

create table if not exists public.atlas_user_memory (
  user_id uuid primary key references auth.users (id) on delete cascade,
  memoria text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.atlas_user_memory enable row level security;

drop policy if exists "Lojista lê a própria memória do Tilo" on public.atlas_user_memory;
create policy "Lojista lê a própria memória do Tilo"
  on public.atlas_user_memory
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "Lojista apaga a própria memória do Tilo" on public.atlas_user_memory;
create policy "Lojista apaga a própria memória do Tilo"
  on public.atlas_user_memory
  for delete
  to authenticated
  using (auth.uid() = user_id);

-- Sem policy de insert/update para `authenticated`: só a service role grava.
