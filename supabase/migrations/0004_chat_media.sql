-- Nômade — mídia e personalização das conversas (F7 / 0004)
--
-- NÃO APLICAR EM PRODUÇÃO sem:
--   1. backup do banco;
--   2. revisão desta migration;
--   3. validação em desenvolvimento (inclusive acesso cruzado entre usuários);
--   4. autorização explícita.
--
-- A migration 0003_pinned_messages.sql precisa ter o estado confirmado antes
-- desta. Os bytes dos arquivos ficam no bucket privado `chat-media`; aqui só
-- existem metadados e referências. Nenhuma chave service_role é usada pelo app.
--
-- Reversão (executar manualmente, com backup):
--   drop policy if exists chat_media_delete_own on storage.objects;
--   drop policy if exists chat_media_update_own on storage.objects;
--   drop policy if exists chat_media_insert_own on storage.objects;
--   drop policy if exists chat_media_select_own on storage.objects;
--   delete from storage.buckets where id = 'chat-media';
--   drop policy if exists chat_appearance_delete_own on public.chat_appearance;
--   drop policy if exists chat_appearance_update_own on public.chat_appearance;
--   drop policy if exists chat_appearance_insert_own on public.chat_appearance;
--   drop policy if exists chat_appearance_select_own on public.chat_appearance;
--   drop trigger if exists chat_appearance_bump_revision on public.chat_appearance;
--   drop index if exists chat_appearance_user_updated_id_idx;
--   revoke all on public.chat_appearance from authenticated;
--   drop table if exists public.chat_appearance;
--   drop policy if exists chat_attachments_delete_own on public.chat_attachments;
--   drop policy if exists chat_attachments_update_own on public.chat_attachments;
--   drop policy if exists chat_attachments_insert_own on public.chat_attachments;
--   drop policy if exists chat_attachments_select_own on public.chat_attachments;
--   drop trigger if exists chat_attachments_bump_revision on public.chat_attachments;
--   drop index if exists chat_attachments_chat_idx;
--   drop index if exists chat_attachments_user_updated_id_idx;
--   revoke all on public.chat_attachments from authenticated;
--   drop table if exists public.chat_attachments;

-- ---------------------------------------------------------------------------
-- Anexos: um registro por arquivo, referenciado por ID interno.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_attachments (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null,
  original_name text not null default '',
  mime_type text not null check (
    mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')
  ),
  size_bytes bigint not null check (size_bytes >= 0),
  storage_path text not null check (
    storage_path like user_id::text || '/%' and
    storage_path like user_id::text || '/' || chat_id || '/%'
  ),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null default 1,
  constraint chat_attachments_chat_owner_fk
    foreign key (chat_id, user_id)
    references public.chats (id, user_id)
    on delete cascade,
  constraint chat_attachments_id_user_key unique (id, user_id),
  constraint chat_attachments_id_chat_user_key unique (id, chat_id, user_id)
);

create index if not exists chat_attachments_user_updated_id_idx
  on public.chat_attachments (user_id, updated_at, id);
create index if not exists chat_attachments_chat_idx
  on public.chat_attachments (chat_id);

drop trigger if exists chat_attachments_bump_revision on public.chat_attachments;
create trigger chat_attachments_bump_revision
before insert or update on public.chat_attachments
for each row execute function public.bump_revision();

-- ---------------------------------------------------------------------------
-- Aparência: no máximo uma linha por usuário/conversa.
-- As FKs impedem que um anexo de outro chat (ou de outro usuário) seja usado.
-- ---------------------------------------------------------------------------

create table if not exists public.chat_appearance (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null,
  avatar_attachment_id text,
  background_type text not null default 'default' check (
    background_type in ('default', 'color', 'image')
  ),
  background_attachment_id text,
  background_color text check (
    background_color is null or background_color ~ '^#[0-9A-Fa-f]{6}$'
  ),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null default 1,
  constraint chat_appearance_chat_owner_fk
    foreign key (chat_id, user_id)
    references public.chats (id, user_id)
    on delete cascade,
  constraint chat_appearance_chat_user_key unique (chat_id, user_id),
  constraint chat_appearance_avatar_fk
    foreign key (avatar_attachment_id, chat_id, user_id)
    references public.chat_attachments (id, chat_id, user_id)
    on delete set null,
  constraint chat_appearance_background_fk
    foreign key (background_attachment_id, chat_id, user_id)
    references public.chat_attachments (id, chat_id, user_id)
    on delete set null
);

create index if not exists chat_appearance_user_updated_id_idx
  on public.chat_appearance (user_id, updated_at, id);
create index if not exists chat_appearance_chat_idx
  on public.chat_appearance (chat_id);

drop trigger if exists chat_appearance_bump_revision on public.chat_appearance;
create trigger chat_appearance_bump_revision
before insert or update on public.chat_appearance
for each row execute function public.bump_revision();

-- ---------------------------------------------------------------------------
-- RLS das tabelas
-- ---------------------------------------------------------------------------

alter table public.chat_attachments enable row level security;
alter table public.chat_appearance enable row level security;

drop policy if exists chat_attachments_select_own on public.chat_attachments;
create policy chat_attachments_select_own on public.chat_attachments
  for select using (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = chat_attachments.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists chat_attachments_insert_own on public.chat_attachments;
create policy chat_attachments_insert_own on public.chat_attachments
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = chat_attachments.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists chat_attachments_update_own on public.chat_attachments;
create policy chat_attachments_update_own on public.chat_attachments
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = chat_attachments.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists chat_attachments_delete_own on public.chat_attachments;
create policy chat_attachments_delete_own on public.chat_attachments
  for delete using (user_id = auth.uid());

drop policy if exists chat_appearance_select_own on public.chat_appearance;
create policy chat_appearance_select_own on public.chat_appearance
  for select using (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = chat_appearance.chat_id and c.user_id = auth.uid()
    )
  );

drop policy if exists chat_appearance_insert_own on public.chat_appearance;
create policy chat_appearance_insert_own on public.chat_appearance
  for insert with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = chat_appearance.chat_id and c.user_id = auth.uid()
    )
    and (avatar_attachment_id is null or exists (
      select 1 from public.chat_attachments a
      where a.id = chat_appearance.avatar_attachment_id
        and a.chat_id = chat_appearance.chat_id
        and a.user_id = auth.uid()
    ))
    and (background_attachment_id is null or exists (
      select 1 from public.chat_attachments a
      where a.id = chat_appearance.background_attachment_id
        and a.chat_id = chat_appearance.chat_id
        and a.user_id = auth.uid()
    ))
  );

drop policy if exists chat_appearance_update_own on public.chat_appearance;
create policy chat_appearance_update_own on public.chat_appearance
  for update using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.chats c
      where c.id = chat_appearance.chat_id and c.user_id = auth.uid()
    )
    and (avatar_attachment_id is null or exists (
      select 1 from public.chat_attachments a
      where a.id = chat_appearance.avatar_attachment_id
        and a.chat_id = chat_appearance.chat_id
        and a.user_id = auth.uid()
    ))
    and (background_attachment_id is null or exists (
      select 1 from public.chat_attachments a
      where a.id = chat_appearance.background_attachment_id
        and a.chat_id = chat_appearance.chat_id
        and a.user_id = auth.uid()
    ))
  );

drop policy if exists chat_appearance_delete_own on public.chat_appearance;
create policy chat_appearance_delete_own on public.chat_appearance
  for delete using (user_id = auth.uid());

grant select, insert, update, delete on public.chat_attachments to authenticated;
grant select, insert, update, delete on public.chat_appearance to authenticated;
revoke all on public.chat_attachments from anon;
revoke all on public.chat_appearance from anon;

-- ---------------------------------------------------------------------------
-- Storage privado: chat-media/<user_id>/<chat_id>/<attachment_id>
-- Os grants padrão do Supabase para storage.objects já cobrem authenticated;
-- as policies abaixo limitam o acesso ao primeiro segmento do caminho.
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit)
values ('chat-media', 'chat-media', false, 20971520)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit;

do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'storage'
      and table_name = 'buckets'
      and column_name = 'allowed_mime_types'
  ) then
    execute 'update storage.buckets set allowed_mime_types = $1 where id = $2'
      using array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], 'chat-media';
  end if;
end $$;

drop policy if exists chat_media_select_own on storage.objects;
create policy chat_media_select_own on storage.objects
  for select to authenticated using (
    bucket_id = 'chat-media'
    and array_length(storage.foldername(name), 1) >= 3
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists chat_media_insert_own on storage.objects;
create policy chat_media_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id = 'chat-media'
    and array_length(storage.foldername(name), 1) >= 3
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists chat_media_update_own on storage.objects;
create policy chat_media_update_own on storage.objects
  for update to authenticated using (
    bucket_id = 'chat-media'
    and array_length(storage.foldername(name), 1) >= 3
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'chat-media'
    and array_length(storage.foldername(name), 1) >= 3
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists chat_media_delete_own on storage.objects;
create policy chat_media_delete_own on storage.objects
  for delete to authenticated using (
    bucket_id = 'chat-media'
    and array_length(storage.foldername(name), 1) >= 3
    and (storage.foldername(name))[1] = auth.uid()::text
  );
