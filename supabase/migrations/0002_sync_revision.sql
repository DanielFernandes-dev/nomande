-- Nômade — revisão monotônica para sincronização (R1 / F2.19)
--
-- Aplicar somente depois de:
--   1. backup do banco;
--   2. revisão desta migration;
--   3. validação em desenvolvimento (idealmente com dois clientes).
--
-- Compatibilidade: clientes antigos continuam funcionando; o trigger cuida da
-- `revision` e o `upsert` antigo (sem checagem de base) segue permitido. A
-- detecção de conflito só vale para builds que enviem `baseRevision`.
--
-- Reversão (com backup): recriar os triggers com `touch_updated_at`, remover
-- `bump_revision` e só então remover as colunas `revision`.

-- ---------------------------------------------------------------------------
-- Colunas de revisão
-- ---------------------------------------------------------------------------

alter table public.chats
  add column if not exists revision bigint not null default 1;

alter table public.messages
  add column if not exists revision bigint not null default 1;

alter table public.tags
  add column if not exists revision bigint not null default 1;

-- `ADD COLUMN ... DEFAULT 1` já preenche as linhas existentes. Não rode UPDATE
-- aqui: o trigger antigo de `updated_at` ainda está ativo nesta altura e um
-- UPDATE em massa mudaria o cursor de todos os clientes sem necessidade.

-- ---------------------------------------------------------------------------
-- Trigger: revisão + updated_at controlados pelo servidor
-- ---------------------------------------------------------------------------

create or replace function public.bump_revision()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    new.revision = 1;
  else
    new.revision = old.revision + 1;
  end if;
  new.updated_at = now();
  return new;
end;
$$;

-- Substitui o trigger antigo que só atualizava `updated_at`.
drop trigger if exists chats_touch_updated_at on public.chats;
drop trigger if exists messages_touch_updated_at on public.messages;
drop trigger if exists tags_touch_updated_at on public.tags;

drop trigger if exists chats_bump_revision on public.chats;
create trigger chats_bump_revision
before insert or update on public.chats
for each row execute function public.bump_revision();

drop trigger if exists messages_bump_revision on public.messages;
create trigger messages_bump_revision
before insert or update on public.messages
for each row execute function public.bump_revision();

drop trigger if exists tags_bump_revision on public.tags;
create trigger tags_bump_revision
before insert or update on public.tags
for each row execute function public.bump_revision();

-- ---------------------------------------------------------------------------
-- Índices do pull estável (updated_at, id)
-- ---------------------------------------------------------------------------

create index if not exists chats_user_updated_id_idx
  on public.chats (user_id, updated_at, id);
create index if not exists messages_user_updated_id_idx
  on public.messages (user_id, updated_at, id);
create index if not exists tags_user_updated_id_idx
  on public.tags (user_id, updated_at, id);
