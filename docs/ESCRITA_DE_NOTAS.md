# Escrita de notas nos chats

Este documento descreve como uma nota ("mensagem" no código) nasce, é editada,
excluída, persistida e sincronizada. O foco é o caminho de **escrita** feito
dentro de uma conversa. Para o funcionamento geral de contas e sincronização,
veja o `README.md`.

## Resumo em uma olhada

O app é **local-first**: a nota é gravada no `localStorage` de forma síncrona e a
nuvem é atualizada depois, de forma assíncrona. A UI sempre lê e escreve no
armazenamento local; ela nunca espera o Supabase.

```
[textarea + Ctrl/Cmd+Enter/botão]
        │
        ▼
actions.messages.send(chatId, markdown)
        │  cria { id, content, is_own, created_at, updated_at }
        │  storage.saveMessages(chatId, [...])
        │  changes.record("messages", "upsert", id)
        │  atualiza chat.updated_at + changes.record("chats", "upsert", chatId)
        ▼
renderMessages()  ← relê do storage, renderiza Markdown e sanitiza o HTML
        │
        ▼ (assíncrono, fora do clique)
outbox (debounce 1,2 s) → push → Supabase
        │
        ▼
pull → merge LWW → replaceAll (convergência com outros aparelhos)
```

O `content` continua sendo **Markdown puro** em todas as etapas. O HTML
renderizado existe apenas no DOM da tela; nunca é gravado no `localStorage` nem
enviado ao Supabase.

## Mapa de arquivos

| Arquivo | Papel na escrita |
|---|---|
| `src-tauri/dist/index.html` | Composer (`#message-input`, abas, toolbar e `#send-btn`) e container `#chat-messages`. |
| `src-tauri/dist/js/screens/chatScreen.js` | Captura o texto, chama a ação, renderiza o Markdown, mantém rascunho por conversa e trata editar/excluir. |
| `src-tauri/dist/js/actions/messages.js` | Regra de negócio de criar, editar e excluir uma nota. |
| `src-tauri/dist/js/core/markdown/markdownRenderer.js` | Porta única: Markdown → HTML sanitizado. |
| `src-tauri/dist/js/core/markdown/markdownParser.js` | marked isolado; HTML bruto vira texto literal e imagens ficam desabilitadas. |
| `src-tauri/dist/js/core/markdown/markdownSanitizer.js` | DOMPurify com allowlist e protocolos `http:`/`https:`. |
| `src-tauri/dist/js/core/markdown/markdownConfig.js` | Opções, tags/atributos permitidos e protocolos. |
| `src-tauri/dist/js/core/openExternal.js` | Abre links fora do WebView (Tauri opener + fallback). |
| `src-tauri/dist/js/ui/markdownEditor.js` | Abas, toolbar e prévia compartilhadas pelo composer e pela edição. |
| `src-tauri/dist/js/core/storage.js` | Persistência local, versionamento, outbox e cursores. |
| `src-tauri/dist/js/core/storage/model.js` | Validação/normalização dos dados e merge de snapshots. |
| `src-tauri/dist/js/core/storage/serializer.js` | Converte objeto ↔ texto do `localStorage`. |
| `src-tauri/dist/js/core/sync.js` | Orquestra outbox, debounce, push, pull e status. |
| `src-tauri/dist/js/core/sync/pushService.js` | Traduz a outbox para linhas enviadas ao Supabase. |
| `src-tauri/dist/js/core/sync/pullService.js` | Baixa páginas, aplica o merge e avança cursores. |
| `src-tauri/dist/js/core/sync/mergeResolver.js` | Regras de LWW e tombstones. |
| `src-tauri/dist/js/ui/overlays/notes.js` | Fluxos de menu, edição e confirmação de exclusão da nota. |
| `src-tauri/dist/js/vendor/marked.esm.js` | marked 18.4.1 (MIT), vendorizado. |
| `src-tauri/dist/js/vendor/purify.esm.js` | DOMPurify 3.5.1 (MPL-2.0 OR Apache-2.0), vendorizado. |
| `supabase/migrations/0001_accounts_and_sync.sql` | Tabela `messages`, trigger de `updated_at`, FK e RLS. |

Versões, licenças, origem e SHA-256 dos dois vendors ficam em
`src-tauri/dist/js/vendor/README.md`. Eles são carregados como módulos ES locais
(`script-src 'self'`), sem CDN e sem bundler.

## 1. Entrada do usuário

No detalhe do chat (`#chat-detail`), a nota é escrita em um `<textarea>`
multilinha (`#message-input`), dentro do compositor `#composer-editor`. O envio
acontece de duas formas:

- botão `#send-btn`;
- **Ctrl+Enter** ou **Cmd+Enter** no campo.

**Enter** e **Shift+Enter** quebram linha (comportamento nativo do `textarea`).
As abas **Escrever/Prévia** alternam entre o campo e o HTML sanitizado; a toolbar
insere a sintaxe Markdown na seleção. O campo cresce até cerca de 32% da altura
da tela e depois rola internamente.

Tudo passa por `sendMessage()` em `chatScreen.js`:

1. Ignora se `chatId` ainda não foi definido.
2. Faz `messageInput.value.trim()`.
3. Se o texto ficar vazio, não faz nada (espaços em branco não criam nota).
4. **Só limpa o campo e o rascunho da conversa depois** que a gravação local confirma (`actions.messages.send` retorna sucesso).
5. Chama `actions.messages.send(chatId, text)`.
6. Chama `renderMessages({ scrollToBottom: true })` — a tela relê o storage em vez
   de confiar no objeto recém-criado.

### Rascunho por conversa

Os rascunhos ficam em `nomande.drafts.<uid>` (Markdown puro), isolados por conta:

- ao sair do chat, o texto atual é salvo;
- durante a digitação, o texto é salvo com debounce;
- ao abrir a conversa, o rascunho é restaurado;
- ao enviar com sucesso, o rascunho daquela conversa é apagado;
- no logout, os rascunhos da conta são removidos junto com o namespace.

## 2. Modelo da nota

Uma nota local tem estes campos:

| Campo | Origem | Uso |
|---|---|---|
| `id` | `uid()` no cliente | Identidade global da linha; chave primária também no servidor. |
| `content` | Texto digitado, já sem espaços nas pontas | Conteúdo exibido e enviado à nuvem. |
| `is_own` | Sempre `true` ao criar | Escolhe o lado/estilo da bolha (`own`/`other`). |
| `created_at` | Relógio do aparelho em ISO 8601 | Hora exibida e ordenação dentro do chat. |
| `updated_at` | Relógio do aparelho em ISO 8601 | Versão usada pelo merge **last-write-wins**. |

`uid()` (`core/dom.js`) é `Date.now().toString(36) + Math.random().toString(36).slice(2)`.
Não é UUID; no servidor a coluna `id` é `text`.

Uma nota não existe isolada: ela mora em `messages[chatId]`, e o `chatId` é o
vínculo com a conversa. Excluir a conversa exclui as notas (ver seção 8).

## 3. Envio: `actions.messages.send`

`actions/messages.js` é a única porta de entrada para criar uma nota. Ela:

```js
const text = content.trim();
if (!text || !chatId) return false;

const now = new Date().toISOString();
const messages = storage.getMessages(chatId);
const message = {
  id: uid(),
  content: text,
  is_own: true,
  created_at: now,
  updated_at: now,
};
messages.push(message);
storage.saveMessages(chatId, messages);
changes.record("messages", "upsert", message.id, now);
```

Depois, ainda dentro de `send`, a conversa é "tocada":

```js
const chats = storage.getChats();
const chat = chats.find(item => item.id === chatId);
if (chat) {
  chat.updated_at = now;
  storage.saveChats(chats);
  changes.record("chats", "upsert", chatId, now);
}
```

Pontos importantes:

- A conversa recebe `updated_at = now` **somente ao enviar uma nota nova** (e ao
  criar/renomear a conversa). Editar ou excluir uma nota **não** atualiza
  `chat.updated_at`.
- Isso importa porque a lista de conversas é ordenada por `updated_at` decrescente
  (`chatsScreen.js`). Uma nota nova sobe a conversa para o topo; editar uma nota
  não muda a posição.
- Enviar não mostra toast; criar/editar/excluir conversa e editar/excluir nota
  mostram.
- `changes.record` só funciona quando há conta ativa e adaptador remoto. Sem isso,
  a nota continua local (`storage` fica com a alteração, a outbox não).
- O retorno `true`/`false` de `send` é ignorado pela tela: ela sempre re-renderiza.

## 4. Persistência local

`storage.saveMessages(chatId, messages)` grava a lista no objeto em memória e
chama `save()`:

```js
load().messages[chatId] = messages;
save();
```

`load()` mantém um cache do objeto de dados por namespace e o cria na primeira
leitura. `save()` delega para `persistData(data)`, que:

1. Serializa com `serializeData`, acrescentando `version: 1`.
2. Grava em `nomande.data.<uid>` (ou `nomande.data` antes da migração de conta).
3. **Relê e compara** o texto gravado com o objeto esperado.
4. Se a comparação falhar, restaura o valor anterior e lança erro; se não havia
   valor anterior, remove a chave.

Esse "grava → relê → confere" evita deixar um cache parcial. O formato final é:

```json
{
  "version": 1,
  "chats": [ ... ],
  "messages": { "<chatId>": [ { "id": "...", "content": "...", "is_own": true,
    "created_at": "...", "updated_at": "..." } ] },
  "tags": { "<chatId>": [ ... ] }
}
```

Na normalização (`model.js`), campos ausentes ganham valores padrão:

- `is_own` ausente vira `true` (só `false` explícito cria bolha "other");
- `created_at` ausente vira o instante da normalização;
- `updated_at` ausente herda `created_at`;
- a lista `messages[chatId]` precisa ser um array; conteúdo e `id` precisam ser
  strings, senão o dado inteiro é recusado.

Dados inválidos no `localStorage` não derrubam a UI: o storage cai no estado
padrão (`{ chats: [], messages: {}, tags: {} }`). Backups e importações usam o
mesmo normalizador; versões futuras do formato são recusadas.

### Falha de gravação

Se `writeVerified` falhar (por exemplo, `localStorage` cheio ou adulterado), a
exceção sobe. `send()` não a captura, então a nota pode aparecer em memória até o
próximo carregamento, mas não fica gravada. Não há toast de erro específico para
esse caso. O campo de entrada já foi limpo antes da chamada.

## 5. Renderização

`renderMessages()` sempre parte de `storage.getMessages(chatId)`:

- Lista vazia → estado "Nenhuma nota ainda".
- Cada nota vira uma `.message-bubble` com `data-msg-id`.
- A classe `own`/`other` vem de `is_own`.
- O Markdown cru passa por `render(message.content)` (módulo
  `core/markdown/markdownRenderer.js`), que encadeia:
  1. **marked** com `gfm`, `breaks` e `async: false`;
  2. **HTML bruto** do usuário escapado pelo renderer (vira texto literal);
  3. **imagens** desabilitadas (a sintaxe aparece como texto);
  4. **DOMPurify** com allowlist de tags/atributos e apenas `http:`/`https:`.
  O HTML sanitizado é o único valor entregue a `innerHTML`. O `content` original
  nunca é injetado cru e continua sendo Markdown no storage e na nuvem.
- Links ganham `target="_blank"` e `rel="noopener noreferrer"`; cliques são
  interceptados e delegados a `core/openExternal.js`, sem navegar o WebView. No
  Android, o link abre o navegador do sistema via `ACTION_VIEW`; no desktop sem
  Tauri, o fallback é `window.open`.
- Cada bolha usa `max-width: 88%`, `min-width: 150px`, `padding: 10px 14px` e
  `border-radius: 12px`, com o canto inferior do lado da bolha em `4px` (formato
  de "cauda"). O texto é `16px` com `line-height: 1.6`.
- A hora é `formatTime(message.created_at)` (apenas `HH:MM`).
- A ordem é a ordem do array local; o merge ordena por `created_at` crescente.
- Os botões "Editar"/"Excluir" são recriados a cada render e recebem listeners
  novos. Em telas de celular eles ficam ocultos por CSS e o **toque longo** na
  bolha abre a folha de ações.
- Após enviar, a lista rola para o fim.

## 6. Edição

Dois caminhos chegam ao mesmo overlay:

- botão inline "Editar";
- toque longo → "Editar nota".

A navegação despacha `editNote` com `{ chatId, messageId }`. O overlay
(`ui/overlays/notes.js`) busca a nota atual, abre o modal já preenchido **em modo
Markdown** (multilinha, abas de prévia e toolbar) e, ao confirmar:

```js
actions.messages.edit(chatId, messageId, content);
nav.dispatch("saved", { chatId });
```

`edit` faz:

1. Rejeita conteúdo vazio/espaços (retorna `false`).
2. Busca a nota pelo `id`; se não existir, retorna `false`.
3. Atualiza `content` e `updated_at` (novo ISO).
4. Salva a lista e registra `messages/upsert` na outbox.
5. Mostra o toast "Nota atualizada".

Detalhes:

- O modal já faz `trim()` no valor antes de chamar o callback.
- Em modo Markdown, **Enter/Shift+Enter** quebram linha e **Ctrl/Cmd+Enter**
  confirma; em modo de nome de conversa, Enter confirma.
- A prévia do modal usa o mesmo `markdownRenderer`, então também é sanitizada.
- O overlay **sempre** despacha `saved`, mesmo se `edit` retornar `false`. Editar
  para vazio simplesmente fecha o modal sem alterar nada e sem toast.
- Editar não toca em `chat.updated_at`, nem em `created_at`.
- O que é salvo é o Markdown original digitado, nunca o HTML da prévia.

## 7. Exclusão

Caminhos: botão inline "Excluir" ou toque longo → "Excluir nota". Ambos passam
por uma folha de confirmação (`confirmNote`) antes de chamar:

```js
actions.messages.delete(chatId, messageId);
```

`delete`:

1. Registra `messages/delete` na outbox **antes** de remover o registro local,
   para que o payload guarde o último estado conhecido (usado no log de conflito).
2. Filtra a lista removendo a nota pelo `id`.
3. `storage.saveMessages(chatId, restantes)` — a chave do chat permanece, agora
   com um array vazio.
4. Mostra o toast "Nota excluida".

A exclusão é **lógica na nuvem**, não física: o push não remove a linha; ele grava
`deleted_at` (tombstone). Localmente a nota some da lista imediatamente. O
`chat.updated_at` também não é atualizado aqui.

## 8. Exclusão da conversa (cascata)

`actions.chats.delete` percorre as notas e tags da conversa e enfileira um
`delete` para cada uma, além do `delete` da própria conversa. Depois grava listas
vazias para o chat. No servidor, a FK composta `(chat_id, user_id)` com
`on delete cascade` garante a limpeza; no pull, um tombstone de conversa remove
também `messages[chatId]` e `tags[chatId]` locais.

## 9. Caminho assíncrono: outbox e push

A outbox é separada do cache de dados, em `nomande.outbox.<uid>`. O formato é:

```json
{
  "version": 2,
  "operations": {
    "op-...": {
      "id": "op-...",
      "table": "messages",
      "recordId": "<id>",
      "type": "upsert" | "update" | "delete" | "create" | "restore",
      "payload": {},
      "baseRevision": 3,
      "at": "ISO"
    }
  }
}
```

Regras:

- **Migração:** a outbox v1 (`{ tabela: { id: { op, at } } }`) é convertida na
  leitura para operações `upsert`/`delete` com `baseRevision: null`; nenhuma
  intenção é descartada.
- **Compactação:** no máximo uma operação por `(tabela, id)`. A última intenção
  substitui a anterior e recebe um `opId` novo; o `at` é o horário local da
  mudança. Uma confirmação antiga não apaga uma edição mais nova.
- **Payload:** retrato do registro no momento da intenção (Markdown cru). Em
  `delete`, guarda o último estado conhecido para o log de conflito.
- **Debounce:** cada `record` reagenda um flush para 1,2 s depois. Um novo envio
  reinicia o relógio.
- **Gravação verificada:** a outbox também é relida e conferida antes de valer.
- **Sem conta/remoto:** `record` é descartado; o app fica em estado `local`.

No flush, o push segue a ordem `chats` → `messages` → `tags` (a FK exige a
conversa antes das filhas). Para uma nota:

| Operação | O que é enviado |
|---|---|
| `create` | `insert` de `id`, `user_id` (uid ativo), `chat_id`, `content`, `is_own`, `created_at`, `updated_at`. |
| `update` | `update ... where id = ? and revision = baseRevision`. Zero linhas = conflito. |
| `upsert` (legado) | `upsert` sem checagem de revisão, mantendo compatibilidade. |
| `delete` | `update { deleted_at, updated_at } where id = ? and revision = baseRevision`; zero linhas com registro vivo = conflito. |

Detalhes do push de notas:

- O `user_id` vem do namespace ativo, nunca do registro local.
- O caminho de atualização/upsert **omite `deleted_at`**. Numa linha existente, a
  coluna é preservada e um tombstone remoto não é revivido; numa linha nova,
  assume `null`.
- Notas cujo `chatId` não existe localmente são ignoradas (órfãs de importação não
  satisfazem a FK).
- Cada operação confirmada é removida pelo `opId`, nunca por `(tabela, id)`. Uma
  edição feita durante o flush permanece pendente e sua base avança para a revisão
  recém-confirmada.
- Em conflito, a versão local continua ativa, a remota vai para
  `nomande.conflicts.<uid>` e a operação conflitante sai da outbox.

## 10. Pull e merge

O pull baixa páginas de 1000 linhas por tabela, com cursor composto
`(updated_at, id)` e 10 s de sobreposição. Para notas:

- Linhas com `deleted_at` removem a nota local (salvo se houver operação
  pendente ou conflito não resolvido para ela).
- Linhas sem tombstone são mescladas por **last-write-wins** usando `updated_at`
  estrito: se o remoto não for mais novo, o local permanece.
- Registros com operação pendente na outbox ou conflito não resolvido **não** são
  sobrescritos pelo pull, mesmo com relógio local atrasado.
- A `revision` recebida é gravada em `nomande.revisions.<uid>` e serve de base
  para o próximo push.
- `is_own` é normalizado (`row.is_own !== false`).
- Notas cujo `chat_id` ainda não existe localmente são ignoradas naquele merge;
  a conversa é mesclada antes (a ordem é `chats` → `messages` → `tags`).
- Toda lista é reordenada por `created_at` crescente.
- O merge acontece sobre `storage.getAll()` relido **imediatamente antes** da
  gravação, num trecho síncrono. Assim, uma nota digitada enquanto o pull estava
  em voo não é sobrescrita.
- Os dados são persistidos antes de os cursores avançarem; se a gravação falhar,
  o próximo ciclo refaz a mesma janela.

## 11. Servidor (Supabase)

Tabela `public.messages`:

```sql
id text primary key,
user_id uuid not null references auth.users (id) on delete cascade,
chat_id text not null,
content text not null,
is_own boolean not null default true,
created_at timestamptz not null default now(),
updated_at timestamptz not null default now(),
deleted_at timestamptz,
revision bigint not null default 1,
constraint messages_chat_owner_fk
  foreign key (chat_id, user_id)
  references public.chats (id, user_id)
  on delete cascade
```

- O trigger `messages_bump_revision` (`before insert or update`) força
  `revision = 1` no insert, `revision = old.revision + 1` no update e
  `updated_at = now()` no servidor. O cliente nunca escolhe `revision`.
- RLS: `select`/`update` exigem `user_id = auth.uid()` **e** que a conversa
  pertença ao mesmo usuário; `insert` idem; `delete` usa `user_id = auth.uid()`.
  O pull é filtrado pelo RLS, não por um `user_id` explícito no cliente.
- `id` é PK global por tabela (não por usuário), então importações manuais entre
  contas podem colidir.
- `authenticated` tem grants; `anon` não acessa as tabelas.

## 12. IDs, relógio e ordenação

- O `id` nasce no cliente e é imutável.
- `created_at` é do relógio do aparelho e define a ordem dentro do chat e a hora
  exibida.
- `updated_at` local é do relógio do aparelho e decide o LWW no merge local.
- No servidor, `updated_at` é reescrito por `now()` e `revision` avança a cada
  update. O push confirma a revisão nova e a grava em `nomande.revisions.<uid>`;
  o pull seguinte também traz a linha do servidor e atualiza o cache local.
- Relógio do aparelho adiantado/atrasado pode distorcer ordem e LWW. Mantenha
  data/hora automáticas.

## 13. Invariantes e comportamentos sutis

- Nota vazia ou só com espaços não é criada nem salva.
- O `content` é sempre Markdown puro; o HTML só existe no DOM após renderização
  e sanitização, nunca no `localStorage`, na outbox ou no Supabase.
- HTML bruto digitado, importado ou vindo da nuvem aparece como texto literal;
  scripts, imagens e protocolos perigosos são removidos antes do `innerHTML`.
- `messages` é um objeto `chatId → array`; arrays vazios podem permanecer após
  exclusões (a chave só some se o dado for substituído por um snapshot sem ela).
- Excluir nota não mexe em `chat.updated_at`; enviar nota mexe.
- Editar nota envia `updated_at` novo, então vence o LWW local e remoto.
- Excluir e editar são operações locais-first: a UI não espera a nuvem.
- Um tombstone remoto de nota vence a presença local; um upsert não revive
  tombstone (`deleted_at` nunca é enviado como `null`).
- Um conflito de revisão preserva a versão local, guarda a remota em
  `nomande.conflicts.<uid>` e bloqueia o pull daquele registro até a resolução.
- O merge de dados não realimenta a outbox (não gera eco de sincronização).
- A nota não tem limite de tamanho no cliente; o limite prático é o
  `localStorage` e o campo `text` do Postgres.

## 14. Limitações atuais

- **Sem Realtime:** outro aparelho só vê a nota no próximo ciclo (polling de 30 s
  + foco/rede + debounce). Não roda com o app fechado.
- **LWW por registro inteiro:** não há merge por campo nem tela de resolução.
  Empate de `updated_at` mantém o local. Conflitos de revisão ficam visíveis
  apenas como contagem no Perfil e bloqueiam o pull do registro até a resolução.
- **Relógio do cliente:** a versão local depende do horário do aparelho, mas uma
  operação pendente/conflito não é sobrescrita pelo pull.
- **Paginação de notas:** o chat carrega 50 notas por página e busca as antigas
  sob demanda; a rolagem preservada no retorno do chat continua coberta.
- **Rascunho persistido por conta e conversa:** o texto não enviado fica no
  `localStorage` e sobrevive a reload; ainda não vai para a outbox nem para a
  nuvem.
- **Markdown da v1:** sem imagens, tabelas, task lists, highlight, índice, preview
  de links ou split view. HTML bruto é literal, por segurança.
- **Sem atalhos de formatação:** a toolbar cobre negrito, itálico, riscado,
  título, lista, citação, código e link; atalhos como Ctrl+B/Ctrl+I não existem.
- **Tema único:** o app usa somente o tema escuro atual; não há alternância
  claro/escuro nem `prefers-color-scheme`.
- **Notas antigas:** quem já usava `#`, `*`, `-` etc. como texto passa a vê-los
  formatados; o backup preserva o Markdown original.
- **Sem anexos, menções, reações ou edição colaborativa.**
- **Sem criptografia em repouso:** o conteúdo fica no `localStorage` do WebView,
  protegido pelo sandbox do app.

## 15. Regressões cobertas

Em `tests/*.test.mjs`, os cenários que exercitam este caminho incluem:

- "mantém o formato de `nomande.data` ao criar e editar";
- "cria conversa, abre o chat, envia nota e volta";
- "toque longo na nota edita e exclui com confirmação";
- "conteúdo do usuário é renderizado como texto";
- "Markdown renderiza a sintaxe da v1 e bloqueia XSS";
- "editor aceita multilinha, prévia, toolbar e rascunho por conversa";
- "edição de nota aceita Markdown multilinha";
- "conteúdo remoto ou importado renderiza Markdown sem XSS";
- "exportação e importação preservam Markdown e bloqueiam XSS";
- "rotação para paisagem mantém chat e envio";
- "Voltar fecha modal e preserva rascunho em prévia";
- "abas do editor e folha de ações funcionam por teclado";
- "offline com sessão expirada abre pelo retrato local sem tocar na rede";
- "refresh pendurado não bloqueia o restore online";
- "falha de gravação mostra toast e mantém estado anterior";
- "outbox compacta, merge LWW vence e tombstones removem";
- "edição local durante o pull não é perdida";
- "cursor não avança se a gravação local falhar";
- "flush em voo não grava depois da troca de namespace".

Para rodar: `npm test` (suíte completa com **75 testes**).

## 16. Estado da implementação e validação

A Feature 4 (F4.0–F4.10) está concluída. A suíte `npm test` tem **75 testes**,
todos passando, incluindo os cenários de Markdown, XSS, editor multilinha,
edição, conteúdo importado/remoto e sync. Nenhuma alteração foi feita em
`DATA_VERSION`, chaves, outbox, cursores, LWW, tombstones, RLS, schema ou
migrations: o `content` continua Markdown puro em todas as camadas.

**Android (Galaxy A05, 2026-12-09):** validado no WebView real via CDP. Enter e
Shift+Enter quebram linha sem enviar; Ctrl+Enter envia; prévia e toolbar
funcionam; nota formatada é enviada; Markdown cru fica no `localStorage`;
HTML bruto/XSS são bloqueados; links abrem no navegador do sistema
(`ACTION_VIEW`; Chrome no aparelho de teste) sem navegar o WebView; edição
multilinha preserva o Markdown; exclusão limpa o storage. Persistência
confirmada após reload e após `am force-stop` + relançamento. Nota criada e
removida com a rede desligada (emulação offline).
Com o teclado virtual aberto, composer e textarea de duas linhas permanecem
visíveis acima do teclado. Blocos de código e URLs longas rolam dentro do
próprio elemento, sem overflow horizontal da página. Tema escuro com contraste
confirmado e bolhas curtas em 150×65 px (proporção 2,29:1).

**Desktop (Chromium, 2026-12-09):** validado em 1280×800 e redimensionado para
1024×700, 1440×900 e 900×620. Enter/Shift+Enter, Ctrl+Enter, prévia, edição
multilinha, Markdown cru no storage e exclusão funcionaram sem overflow
horizontal nem erros de console.

**Fora desta validação:** sincronização física entre dois aparelhos, uso
prolongado com muitas notas e validação em outros modelos de Android. A
exportação/importação manual de backup no aparelho também não foi refeita nesta
rodada da Feature 4; o fluxo de backup continua preservando o Markdown cru,
coberto pela suíte headless e pela validação da Feature 2.

## 17. Como estender com segurança

Ao mexer na escrita de notas, preserve estes contratos:

1. **Grave local primeiro** e só depois enfileire a outbox.
2. **Sempre passe por `storage.saveMessages`**; não escreva no `localStorage`
   diretamente.
3. **Mantenha uma entrada por `(tabela, id)`** na outbox e o `at` atualizado a
   cada mudança.
4. **Nunca envie `deleted_at: null`** em upsert; exclusão é `delete`/tombstone.
5. **Renderize Markdown pelo `markdownRenderer`**; nunca injete `content` cru no
   `innerHTML` nem relaxe a allowlist/protocolos.
6. **Atualize `updated_at`** em toda edição; use `created_at` para ordenar.
7. **Leia o estado atual antes do merge** no pull e mantenha a gravação dos dados
   antes do avanço dos cursores.
8. **Adicione uma regressão** para cada mudança de comportamento.
