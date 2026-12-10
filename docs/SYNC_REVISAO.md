# Contrato de sincronização — revisão e conflitos (R1 / F2.19)

Este documento congela o contrato de versão da sincronização antes de qualquer
mudança de schema. Ele complementa `ARCHITECTURE.md` e `README.md`; em caso de
divergência, este arquivo descreve o alvo da R1 e o TODO registra o andamento.

## Problema

O motor anterior fazia `upsert` cego e resolvia conflitos por `updated_at` do
cliente (`LWW`). Isso permitia:

- ressuscitar um registro excluído em outro aparelho;
- sobrescrever uma edição remota mais nova com um relógio local adiantado;
- perder a intenção do usuário quando a confirmação de um envio antigo chegava
  depois de uma edição nova;
- apagar a outbox mesmo quando a aplicação remota não havia sido confirmada.

## Invariantes

1. `nomande.data*` continua na versão `1`; nenhum campo de versão remota é
   gravado nos dados, nos backups ou no `content` (que segue Markdown puro).
2. A outbox é versionada por operação e por conta, em
   `nomande.outbox.<uid>`, e só perde uma operação depois da confirmação da
   aplicação remota (ou de um conflito explicitamente registrado).
3. `updated_at` é autoridade do servidor. O cliente não decide sozinho qual
   versão vence quando há uma operação pendente para o mesmo registro.
4. Exclusão é um tombstone (`deleted_at`), nunca um `delete` físico no cliente.
   Um `upsert` de atualização nunca envia `deleted_at: null`.
5. Conflito nunca é silencioso: a versão local permanece ativa no aparelho e a
   versão remota é preservada em `nomande.conflicts.<uid>`.
6. Uma operação antiga confirmada não remove uma operação mais nova do mesmo
   registro.

## Schema remoto

Migration: `supabase/migrations/0002_sync_revision.sql` (não aplicar em produção
sem revisão e backup).

Cada tabela sincronizada (`chats`, `messages`, `tags`) ganha:

```sql
revision bigint not null default 1
```

Regras do trigger `bump_revision` (substitui `touch_updated_at` nessas tabelas):

- `INSERT`: `revision = 1` e `updated_at = now()`.
- `UPDATE`: `revision = old.revision + 1` e `updated_at = now()`.
- O cliente nunca escolhe `revision`; o valor enviado é ignorado/sobrescrito.

`profiles` continua usando `touch_updated_at` (não participa da outbox).

Índices adicionais para o pull estável: `(user_id, updated_at, id)` em cada
tabela sincronizada.

## Outbox v2

Formato gravado em `nomande.outbox.<uid>`:

```json
{
  "version": 2,
  "operations": {
    "op-...": {
      "id": "op-...",
      "table": "chats",
      "recordId": "c1",
      "type": "update",
      "payload": { "id": "c1", "name": "Local" },
      "baseRevision": 3,
      "at": "2026-12-10T12:00:00.000Z"
    }
  }
}
```

- `type`: `create` | `update` | `delete` | `restore`; `upsert` é aceito apenas
  como compatibilidade para operações sem `baseRevision` conhecida (dados
  gravados antes da R1).
- `payload` é o retrato do registro no momento da intenção (Markdown cru). Para
  `delete`, guarda o último estado conhecido para a resolução de conflito.
- `baseRevision` é a revisão em que a edição local se baseou. `null`/ausente
  significa "desconhecida" (formato antigo ou primeira carga após o upgrade).
- Há no máximo uma operação pendente por `(table, recordId)`: uma nova intenção
  compacta a anterior e recebe um `id` novo.

A outbox v1 (`{ "chats": { "c1": { "op": "upsert", "at": "..." } } }`) é migrada
na leitura para operações v2 com `type: "upsert"` e `baseRevision: null`. Nenhuma
operação é descartada.

## Push

O adaptador remoto expõe `pushOperation(op, signal)`; o motor mantém o contrato
antigo `push/tombstone` apenas como compatibilidade para remotos de teste ou
versões anteriores.

| `type` | Operação remota | Conflito |
| --- | --- | --- |
| `create` | `insert` com `user_id` e payload | `23505` (id já existe) |
| `update` | `update ... where id = ? and revision = baseRevision` | 0 linhas |
| `delete` | `update { deleted_at, updated_at } ... where id = ? and revision = baseRevision` | 0 linhas com registro vivo |
| `restore` | `update { ...payload, deleted_at: null } ... where id = ? and revision = baseRevision` | 0 linhas |
| `upsert` | `upsert` sem `deleted_at` (compatibilidade) | não detecta |

Resposta do adaptador:

```js
{ status: "applied", row }                  // row com revision/updated_at do servidor
{ status: "conflict", row, reason }         // row vigente no servidor (ou null)
```

`reason`: `revision`, `exists`, `deleted`, `missing`.

Depois de um `applied`, o motor grava `row.revision` no mapa local de revisões e
remove a operação da outbox. Se uma edição nova entrou durante o envio, a
operação nova recebe a revisão recém-confirmada como base (evita conflito falso).

## Pull

- A ordem continua `updated_at, id`, com cursor composto e sobreposição de 10 s.
- O merge continua LWW por `updated_at` do servidor, **exceto** para registros
  com operação pendente na outbox ou com conflito não resolvido: esses não são
  sobrescritos pelo pull, mesmo que o relógio local esteja atrasado.
- Toda linha recebida (inclusive tombstone) atualiza o mapa de revisões local.
- Tombstone removido do cache ativo, nunca ressuscitado por um upsert.
- Os cursores só avançam depois de `replaceAll` confirmado.

## Conflitos

Chave `nomande.conflicts.<uid>`:

```json
{
  "version": 1,
  "items": [
    {
      "id": "cf-...",
      "table": "chats",
      "recordId": "c1",
      "reason": "revision",
      "local": { "id": "c1", "name": "Local" },
      "remote": { "id": "c1", "name": "Remoto", "revision": 7 },
      "baseRevision": 3,
      "at": "2026-12-10T12:00:00.000Z"
    }
  ]
}
```

- A versão local continua ativa em `nomande.data.<uid>`.
- A operação conflitante sai da outbox (não entra em retry infinito) e não é
  reenviada automaticamente.
- Enquanto o conflito existir, o pull ignora esse `(tabela, registro)`: o
  estado local preservado não é sobrescrito pela versão remota.
- O Perfil mostra a contagem de conflitos.
- Não há tela de resolução na R1. A resolução posterior deve criar uma operação
  explícita (por exemplo, `update` com `baseRevision` = revisão remota, ou
  `restore`), sem apagar o log. Ao resolver, o bloqueio de pull daquele registro
  também deve ser removido e a linha precisa ser relida (o cursor pode já ter
  passado por ela).

## Revisões locais

Chave `nomande.revisions.<uid>`:

```json
{
  "version": 1,
  "chats": { "c1": 4 },
  "messages": { "m1": 2 },
  "tags": {}
}
```

- Alimentada pelo pull e pelas respostas de push.
- Não entra em `nomande.data*` nem nos backups.
- Removida junto com o namespace no logout; dados, outbox, revisões e conflitos
  vão para a área de recuperação quando há pendências ou conflitos não
  resolvidos.

## Recuperação e rollout

Ordem segura:

1. Backup do banco (Supabase) e revisão da migration.
2. Aplicar `0002` em desenvolvimento e validar com dois clientes de teste.
3. Aplicar em produção antes de publicar uma build que envie `baseRevision`.
4. Publicar a build. Clientes antigos continuam funcionando: o trigger cuida da
   revisão e o `upsert` antigo segue permitido (limitação conhecida).
5. Se for necessário reverter a migration: remover os triggers/função novos,
   recriar `touch_updated_at` e só então remover as colunas `revision`
   (guardar backup; a remoção perde a base de conflito).

Validação pendente fora do código: sincronização real entre dois aparelhos,
logout com outbox pendente ou conflito no aparelho e ciclo de vida do keyring no
desktop.
