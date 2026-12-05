-- Nômade — contas e sincronização
-- Execute este arquivo no SQL Editor do Supabase (ou via `supabase db push`).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Perfis
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text,
  email text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Dados sincronizados
-- ---------------------------------------------------------------------------

create table if not exists public.chats (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (id, user_id)
);

create table if not exists public.messages (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null,
  content text not null,
  is_own boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint messages_chat_owner_fk
    foreign key (chat_id, user_id)
    references public.chats (id, user_id)
    on delete cascade
);

create table if not exists public.tags (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint tags_chat_owner_fk
    foreign key (chat_id, user_id)
    references public.chats (id, user_id)
    on delete cascade
);

create index if not exists chats_user_updated_idx on public.chats (user_id, updated_at);
create index if not exists messages_user_updated_idx on public.messages (user_id, updated_at);
create index if not exists messages_chat_idx on public.messages (chat_id);
create index if not exists tags_user_updated_idx on public.tags (user_id, updated_at);
create index if not exists tags_chat_idx on public.tags (chat_id);
create index if not exists profiles_updated_idx on public.profiles (updated_at);

-- ---------------------------------------------------------------------------
-- updated_at controlado pelo servidor (referência de versão)
-- ---------------------------------------------------------------------------

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists chats_touch_updated_at on public.chats;
create trigger chats_touch_updated_at
before insert or update on public.chats
for each row execute function public.touch_updated_at();

drop trigger if exists messages_touch_updated_at on public.messages;
create trigger messages_touch_updated_at
before insert or update on public.messages
for each row execute function public.touch_updated_at();

drop trigger if exists tags_touch_updated_at on public.tags;
create trigger tags_touch_updated_at
before insert or update on public.tags
for each row execute function public.touch_updated_at();

drop trigger if exists profiles_touch_updated_at on public.profiles;
create trigger profiles_touch_updated_at
before insert or update on public.profiles
for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Perfil criado automaticamente no primeiro login Google
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, name, email, avatar_url)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'avatar_url', new.raw_user_meta_data ->> 'picture', '')
  )
  on conflict (id) do update set
    name = excluded.name,
    email = excluded.email,
    avatar_url = excluded.avatar_url,
    updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert or update on auth.users
for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.messages enable row level security;
alter table public.tags enable row level security;

drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select using (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert with check (id = auth.uid());

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists chats_select_own on public.chats;
create policy chats_select_own on public.chats
  for select using (user_id = auth.uid());

drop policy if exists chats_insert_own on public.chats;
create policy chats_insert_own on public.chats
  for insert with check (user_id = auth.uid());

drop policy if exists chats_update_own on public.chats;
create policy chats_update_own on public.chats
  for update using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists chats_delete_own on public.chats;
create policy chats_delete_own on public.chats
  for delete using (user_id = auth.uid());

drop policy if exists messages_select_own on public.messages;
create policy messages_select_own on public.messages
  for select using (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists messages_insert_own on public.messages;
create policy messages_insert_own on public.messages
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists messages_update_own on public.messages;
create policy messages_update_own on public.messages
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = messages.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists messages_delete_own on public.messages;
create policy messages_delete_own on public.messages
  for delete using (user_id = auth.uid());

drop policy if exists tags_select_own on public.tags;
create policy tags_select_own on public.tags
  for select using (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = tags.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists tags_insert_own on public.tags;
create policy tags_insert_own on public.tags
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = tags.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists tags_update_own on public.tags;
create policy tags_update_own on public.tags
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = tags.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists tags_delete_own on public.tags;
create policy tags_delete_own on public.tags
  for delete using (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Permissões (a anon key não recebe acesso direto às tabelas)
-- ---------------------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.chats to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update, delete on public.tags to authenticated;

revoke all on public.profiles from anon;
revoke all on public.chats from anon;
revoke all on public.messages from anon;
revoke all on public.tags from anon;
