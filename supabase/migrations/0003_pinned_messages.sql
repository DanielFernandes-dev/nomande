-- Nômade — notas fixadas (F5 / 0003)
--
-- Aplicar somente depois de:
--   1. backup do banco;
--   2. revisão desta migration;
--   3. autorização explícita (não aplicar em produção por conta própria).
--
-- A fixação é uma referência à nota (`message_id`), não uma cópia do conteúdo.
-- Não há FK composta para `messages` nesta rodada: a tabela não tem
-- `unique (id, user_id)`, então a integridade fica com a RLS (o dono da nota e
-- o dono do chat precisam ser o mesmo usuário) e com a limpeza local.
-- Alternativa futura: adicionar `unique (id, user_id)` em `messages` e uma FK
-- composta `(message_id, user_id)` com `on delete cascade`.
--
-- Reversão (executar manualmente, com backup):
--   drop policy if exists pinned_messages_select_own on public.pinned_messages;
--   drop policy if exists pinned_messages_insert_own on public.pinned_messages;
--   drop policy if exists pinned_messages_update_own on public.pinned_messages;
--   drop policy if exists pinned_messages_delete_own on public.pinned_messages;
--   drop trigger if exists pinned_messages_bump_revision on public.pinned_messages;
--   drop index if exists pinned_messages_user_updated_id_idx;
--   drop index if exists pinned_messages_chat_idx;
--   revoke all on public.pinned_messages from authenticated;
--   drop table if exists public.pinned_messages;

create table if not exists public.pinned_messages (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null,
  message_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null default 1,
  constraint pinned_messages_chat_owner_fk
    foreign key (chat_id, user_id)
    references public.chats (id, user_id)
    on delete cascade
);

-- Pull estável por (updated_at, id) e limpeza por conversa.
create index if not exists pinned_messages_user_updated_id_idx
  on public.pinned_messages (user_id, updated_at, id);
create index if not exists pinned_messages_chat_idx
  on public.pinned_messages (chat_id);

-- Mesmo contrato de revisão das demais tabelas sincronizadas (`0002`).
drop trigger if exists pinned_messages_bump_revision on public.pinned_messages;
create trigger pinned_messages_bump_revision
before insert or update on public.pinned_messages
for each row execute function public.bump_revision();

alter table public.pinned_messages enable row level security;

drop policy if exists pinned_messages_select_own on public.pinned_messages;
create policy pinned_messages_select_own on public.pinned_messages
  for select using (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = pinned_messages.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists pinned_messages_insert_own on public.pinned_messages;
create policy pinned_messages_insert_own on public.pinned_messages
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = pinned_messages.chat_id and c.user_id = auth.uid()
    )
    and exists (
      select 1 from public.messages m
      where m.id = pinned_messages.message_id and m.user_id = auth.uid()
    )
  );

drop policy if exists pinned_messages_update_own on public.pinned_messages;
create policy pinned_messages_update_own on public.pinned_messages
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = pinned_messages.chat_id and c.user_id = auth.uid()
    )
    and exists (
      select 1 from public.messages m
      where m.id = pinned_messages.message_id and m.user_id = auth.uid()
    )
  );

drop policy if exists pinned_messages_delete_own on public.pinned_messages;
create policy pinned_messages_delete_own on public.pinned_messages
  for delete using (user_id = auth.uid());

grant select, insert, update, delete on public.pinned_messages to authenticated;
revoke all on public.pinned_messages from anon;
