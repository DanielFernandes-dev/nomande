# Varredura — sistema de edição de conversa

**Data:** 2026-12-17 (atualizada após o recebimento do plano da Feature 7)  
**Base analisada:** `main` em `235af73` (`docs: consolidar auditoria da F6 no TODO e README`)  
**Natureza:** leitura do código-fonte e consolidação do plano recebido, sem alteração funcional  
**Objetivo:** mapear a arquitetura atual do chat, os fluxos de edição já existentes, os pontos de extensão/riscos e a arquitetura alvo da **Feature 7 — Personalização e arquivos das conversas**. O checklist executável está em `TODO.md` (Feature 7); este documento é o diagnóstico de apoio.

---

## 1. Resumo executivo

Hoje, no código, “editar conversa” significa apenas **renomear a conversa**:

- `actions.chats.update(chatId, name)` altera `chat.name` e `chat.updated_at`, grava `nomande.data*` e enfileira `chats/upsert`.
- A UI abre o overlay `editChat`, que é um modal de **um único campo de texto** preenchido com o nome atual.
- O acesso acontece por **toque longo na lista de conversas** (`menuChat → editChat`), pelo botão de lápis inline no desktop (`chat-edit-btn`) e pelo botão de excluir inline/toque longo (`confirmChat`).

A edição de **notas** é um fluxo separado e já mais rico (`actions.messages.edit`, overlay `editNote`, modal multilinha com Markdown/prévia/toolbar). Não existe hoje:

- seleção múltipla de notas para editar/excluir em lote (a seleção atual serve apenas para compartilhar, encaminhar e fixar);
- edição de conteúdo da conversa como um todo;
- reordenação de notas, posição persistida ou agrupamento/estrutura dentro da conversa;
- mover notas entre conversas sem criar cópias (o encaminhamento cria notas novas);
- histórico de edições, “editado em” ou desfazer;
- campos extras persistidos em `chats`/`messages` além do schema atual;
- foto de perfil, fundo personalizado, anexos de arquivos ou biblioteca de arquivos por conversa.

**O plano recebido define o escopo da Feature 7:** não é uma reformulação do Markdown nem uma edição em lote de notas. A frente entrega (1) foto de perfil por conversa, (2) fundo por conversa, (3) anexos de fotos/PDFs no histórico e (4) biblioteca de arquivos reutilizável por chat. Notas e anexos coexistem em ordem cronológica; arquivos são recursos independentes, com storage próprio e fila de upload separada da outbox JSON.

Qualquer expansão precisa respeitar os invariantes existentes: `content` como Markdown puro, `nomande.data` v1, IDs estáveis por registro, outbox por tabela/registro, LWW por `updated_at`, tombstones remotos (`deleted_at`), RLS e compatibilidade com importação/exportação. Somam-se os invariantes de mídia: nenhum binário em `localStorage`/outbox/banco como base64, nenhum HTML persistido, bucket privado e isolamento por usuário.

---

## 2. Mapa do código relevante

| Arquivo | Papel para a edição de conversa |
|---|---|
| `src-tauri/dist/index.html` | Markup do header do chat (`#chat-detail-title`, `#chat-share-btn`, `#chat-pinned-btn`), lista de mensagens, barra de fixadas, barra de seleção, composer, modal único (`#modal-overlay`/`#modal-input`) e folhas de ação. |
| `src-tauri/dist/js/flows/appFlow.js` | FSM declarativa de telas/overlays. Contém os nós `menuChat`, `editChat`, `confirmChat`, `menuNote`, `editNote`, `confirmNote`, `pinNotes`, `pinnedNotes`, `selectNotes`, `forwardNotes`, etc. |
| `src-tauri/dist/js/core/navigate.js` | Executa transições, histórico, abertura/fechamento de overlays; lança erro para evento não declarado. Overlays sem DOM próprio são suportados. |
| `src-tauri/dist/js/main.js` | Composição de `storage`, `actions`, `ui`, `screens`, `overlays`, `nav` e `sync`; `changes.record` enfileira operações; `onApplied` do pull chama `screens.chat.refreshFromSync()`. |
| `src-tauri/dist/js/screens/chatsScreen.js` | Lista de conversas, busca, ordenação por `updated_at` desc, botão de editar/excluir inline e toque longo (`openChatMenu`). |
| `src-tauri/dist/js/screens/chatScreen.js` | Orquestra a tela do chat: entrada/reentrada, rolagem, seleção (`share`/`pin`), compartilhar, encaminhar, fixar, viewport/teclado e refresh pós-sync. |
| `src-tauri/dist/js/screens/chat/messagesView.js` | Renderização paginada (janela de 50 notas), seleção, destaque, botões inline `Editar`/`Excluir` e toque longo (`openNoteMenu`). |
| `src-tauri/dist/js/screens/chat/composer.js` | Compositor, rascunho por conversa, autosize e envio (`Ctrl/Cmd+Enter` ou botão). |
| `src-tauri/dist/js/screens/chat/pinnedBar.js` | Barra de notas fixadas; lê o `content` atual da nota referenciada e navega por `goToMessage`. |
| `src-tauri/dist/js/actions/chats.js` | `create`, `update` (renomear) e `delete` (cascata local + outbox). |
| `src-tauri/dist/js/actions/messages.js` | `send`, `edit`, `delete` (com cascata de fixações) e `forward` (cópia não destrutiva). |
| `src-tauri/dist/js/actions/pins.js` | `pin`, `pinMany`, `unpin`, `toggle`, `list`; fixação é referência por `message_id`. |
| `src-tauri/dist/js/actions/tags.js` | Ações de tags; a tabela `tags` segue no modelo/sync, mas não há UI de tags no chat atual. |
| `src-tauri/dist/js/ui/overlays/chats.js` | Overlays `newChat`, `menuChat`, `editChat`, `confirmChat`. |
| `src-tauri/dist/js/ui/overlays/notes.js` | Overlays `menuNote`, `editNote`, `confirmNote`. |
| `src-tauri/dist/js/ui/overlays/share.js` | `shareSheet`, `selectNotes`, `forwardNotes`. |
| `src-tauri/dist/js/ui/overlays/pins.js` | `pinNotes`, `pinnedNotes` (inclui resumo rápido e fixações órfãs). |
| `src-tauri/dist/js/ui/overlayController.js` | Fachada `menu`/`confirm`/`form` sobre action sheet e modal. |
| `src-tauri/dist/js/ui/modal.js` | Modal genérico de um campo (linha única ou textarea Markdown multilinha com abas/prévia/toolbar). Fecha antes/depois do callback. |
| `src-tauri/dist/js/ui/markdownEditor.js` | Editor Markdown compartilhado entre composer e modal; prévia via renderer sanitizado. |
| `src-tauri/dist/js/ui/actionSheet.js` | Folha de ações com título, ações, cancelar opcional, foco/rolagem restaurados por `viewKey`. |
| `src-tauri/dist/js/ui/longPress.js` | Toque longo de 500 ms com supressão do clique seguinte e cancelamento por movimento. |
| `src-tauri/dist/js/core/storage/model.js` | Schema lógico v1, normalização, merge LWW, tombstones, outbox v2, conflitos, revisões. |
| `src-tauri/dist/js/core/storage.js` + `storage/*` | Fachada e stores por conta: dados, outbox, revisões, conflitos, cursores, rascunhos, recuperação, migração, importação. |
| `src-tauri/dist/js/core/storage/importIds.js` | Remapeamento de colisões de IDs na importação e descarte de fixações órfãs. |
| `src-tauri/dist/js/core/sync.js` | Ciclo push/pull, compactação da outbox, conflitos por `revision`, `onApplied`, reconciliação pós-importação. |
| `src-tauri/dist/js/core/sync/mergeResolver.js` | LWW do pull por `updated_at`; tombstones removem a linha e cascata da conversa. |
| `src-tauri/dist/js/core/sync/pushService.js` | Ordem de envio e payloads remotos por tabela. |
| `src-tauri/dist/js/core/sync/remoteAdapter.js` | Push condicional por `revision`, tombstone e pull paginado. |
| `src-tauri/dist/css/screens.css` | Layout fixo do `#chat-detail` com `--vv-*`, header 44×44, bolhas, seleção, barra de fixadas; esconde botões inline em `(hover: none) and (pointer: coarse)`. |
| `src-tauri/dist/css/components.css` | Estilos de modal, editor Markdown, action sheet, folha de encaminhamento, toast. |
| `TODO.md` / `README.md` | Decisões consolidadas das fases P0–P6/P8 e F4/F5/F6; roteiro manual e pendências físicas. |

---

## 3. Modelo de dados local e invariantes

### 3.1 Armazenamento

- Chave por conta: `nomande.data.<uid>` (sem namespace = `nomande.data`).
- Formato versionado (`DATA_VERSION = 1`): `{ version, chats, messages, tags, pinned_messages }`.
- Backup/exportação usa o mesmo formato com JSON indentado.
- `chats`: array de `{ id, name, created_at, updated_at }`.
- `messages`: mapa `chatId → [ { id, content, is_own, created_at, updated_at } ]`; `content` é Markdown puro, nunca HTML.
- `pinned_messages`: mapa `chatId → [ { id, message_id, created_at, updated_at } ]`; a fixação referencia a nota, não copia conteúdo.
- `tags`: mapa `chatId → [ { id, name, created_at, updated_at } ]` (legado/manutenção; fora da UI atual do chat).
- IDs são strings geradas por `uid()`; a importação recusa IDs duplicados dentro do arquivo e remapeia IDs que colidem com outras contas locais.
- `normalizeData` preenche timestamps ausentes, preserva campos extras desconhecidos em `chats`/`messages`/`tags` (spread), mas reconstrui fixações apenas com `id`, `message_id`, `created_at`, `updated_at`. `replaceAll` e `import` normalizam antes de gravar; `save*` grava via snapshot verificado e relido.

### 3.2 Semântica de `updated_at` e ordenação

- A lista de conversas é ordenada por `chat.updated_at` desc.
- `actions.chats.update` (renomear) atualiza `chat.updated_at` → a conversa sobe para o topo da lista.
- `actions.messages.send` atualiza `chat.updated_at` da conversa dona.
- `actions.messages.edit` e `actions.messages.delete` **não** alteram `chat.updated_at` (por decisão registrada no TODO); editar/excluir nota não reordena a lista de conversas.
- Fixar/desafixar também não altera `chat.updated_at` nem `message.updated_at`.
- Dentro da conversa, a ordem é derivada de `created_at` (merge/pull ordena; compartilhar e encaminhar ordenam por `created_at`). Não existe campo de posição, ordem manual ou agrupamento.

### 3.3 Rascunhos

- Rascunhos ficam fora de `nomande.data`: `nomande.drafts.<uid>`, mapa `chatId → Markdown`.
- São removidos no logout/limpeza de namespace (`clearNamespace`), não sincronizam e não entram na outbox.
- `actions.chats.delete` **não** limpa o rascunho do `chatId` excluído; a entrada pode permanecer no mapa até logout/ações futuras.

---

## 4. Fluxos de UI e navegação já existentes

### 4.1 Renomear conversa (edição atual)

1. Lista (`chatsScreen`): toque longo no item → `openChatMenu` → overlay `menuChat`; ou botão `.chat-edit-btn` → `editChat`.
2. `menuChat` mostra “Editar conversa” e “Excluir conversa”; escolher editar faz `nav.dispatch("editChat", { chatId })` (substitui o overlay atual).
3. `editChat` busca a conversa no storage; se sumiu, dispacha `dismiss`. Abre `overlays.form` com título “Editar Conversa”, valor `chat.name`, botão “Salvar”.
4. Confirmar chama `actions.chats.update(chatId, name)`:
   - rejeita nome vazio/só espaços (`false`);
   - faz trim, altera `name` e `updated_at`;
   - `storage.saveChats(chats)` (snapshot verificado);
   - `changes.record("chats", "upsert", chatId, chat.updated_at)`;
   - toast “Conversa atualizada”.
5. Sucesso → `nav.dispatch("saved")` → volta para `chats` (reexecuta `chatsScreen.onEnter`, rerenderiza lista/busca/rolagem). Falha → `dismiss`, sem toast específico além do erro de gravação do storage.
6. Modal: Enter confirma (linha única); Escape cancela; backdrop/“Cancelar” cancela. O modal não impede nome vazio na UI; a action rejeita e o overlay fecha.

### 4.2 Criar e excluir conversa

- Criar: FAB → `newChat` → modal “Nova Conversa” → `actions.chats.create`.
  - Sucesso usa `nav.dispatch("created", { chatId })`, que abre a tela `chat` já na conversa nova.
- Excluir: menu/botão inline → `confirmChat` (confirmação com o nome) → `actions.chats.delete`.
  - `delete` remove a conversa de `chats`, esvazia `messages/tags/pinned_messages` daquele `chatId` em uma única gravação (`replaceAll`).
  - Depois grava local, enfileira exclusões na ordem: pins → messages → tags → chat (`delete`).
  - Toast “Conversa excluida”. A lista volta a renderizar.

### 4.3 Editar e excluir nota

- Toque longo na bolha (`menuNote`) ou botão inline “Editar”/“Excluir”: `editNote` / `confirmNote`.
- `editNote` abre o mesmo modal em modo `multiline: true` (textarea, abas Escrever/Prévia, toolbar Markdown). O valor inicial é `message.content` cru.
- Confirmar → `actions.messages.edit(chatId, messageId, newContent)`:
  - rejeita conteúdo vazio/só espaços;
  - faz trim, atualiza `content` e `updated_at` só da nota;
  - `storage.saveMessages(chatId, messages)`;
  - enfileira `messages/upsert`;
  - toast “Nota atualizada”.
- Sucesso → `nav.dispatch("saved")` → reentrada na tela `chat` (preserva rolagem; barra de fixadas é rerenderizada porque a prévia lê o `content` atual).
- Excluir nota → `actions.messages.delete`:
  - remove a mensagem e todas as fixações cujo `message_id` seja ela, numa gravação;
  - enfileira `messages/delete` e `pinned_messages/delete` para cada fixação removida.

### 4.4 Envio, rascunho e composer

- `actions.messages.send(chatId, content)` cria nota com `is_own: true`, timestamps iguais, atualiza `chat.updated_at` e enfileira `messages/upsert` + `chats/upsert`.
- Composer salva rascunho com debounce de 250 ms e ao sair da tela (`saveDraft`); restaura ao entrar (`restoreDraft`).
- `Ctrl/Cmd+Enter` ou botão enviam; Enter simples quebra linha. Foco só abre teclado por toque explícito; enviar mantém foco se o campo já estava focado.
- `append` de notas antigas é por paginação: janela inicial de 50, botão “Carregar N nota(s) anterior(es)”; tamanho de janela é memorizado por conversa em `messagesView`.

### 4.5 Seleção, compartilhamento, encaminhamento e fixação

- `chatScreen` mantém `selectionMode` (`"share"` ou `"pin"`). Ativar seleção esconde composer/barra de fixadas/botões do header e mostra `#chat-selection-bar`.
- Em `share`: “Todas”, “Compartilhar”, “Encaminhar”; em `pin`: “Todas”, “Fixar” (notas já fixadas ficam travadas e não selecionáveis).
- “Compartilhar” usa `shareText` com Markdown puro da conversa ou das notas selecionadas, ordenado por `created_at` e juntado por `\n\n`.
- “Encaminhar” abre `forwardNotes` (folha com busca); confirmação chama `actions.messages.forward(sourceChatId, messageIds, targetChatIds)`:
  - cria cópias com **IDs novos**, `is_own: true`, timestamps do momento, nas conversas destino;
  - atualiza `updated_at` dos destinos;
  - grava local antes de enfileirar `messages/upsert` e `chats/upsert`;
  - origem não muda.
- Fixações:
  - `actions.pins.pin/pinMany/unpin` gravam `pinned_messages` e enfileiram upsert/delete;
  - IDs canônicos são `pin-<messageId>`, mas um re-pin após revisão remota existente (ex.: tombstone) usa `pin-<uid()>` para não ressuscitar exclusão;
  - leitura (`list`) deduplica por `message_id` com desempate estável; mutações usam a lista crua para tombstonar todas as duplicatas;
  - fixações órfãs (nota ausente) não aparecem na barra, mas aparecem na folha “Gerenciar fixadas” para remoção.

### 4.6 Navegação, overlays e teclado

- `appFlow` declara todas as transições; evento não declarado lança erro. Overlays atuais têm profundidade máxima 1: abrir outro overlay estando em overlay usa `replaceOverlay`.
- `Escape`/Voltar do Android fecham overlay primeiro; em modo de seleção, `Escape`/botão voltar cancelam a seleção sem sair do chat.
- Overlays de compartilhar/fixadas chamam `screens.chat.hideKeyboard()` antes de abrir; `menuNote`/seleção também borram o composer via `beforeOverlay`.
- `viewportManager` mantém `#chat-detail` sobre `visualViewport`; `chatScreen` re-scrola ao fim se o usuário estava perto do fim ao redimensionar/focar o campo.
- Em dispositivos `(hover: none) and (pointer: coarse)`, botões inline de editar/excluir somem e o toque longo é a via principal.

---

## 5. Sincronização, conflitos e importação/exportação

### 5.1 Tabelas e payloads

- `SYNC_TABLES = ["chats", "messages", "tags", "pinned_messages"]`.
- Payload remoto é montado por `pushService.remoteRow` e tem **colunas explícitas**:
  - `chats`: `id`, `user_id`, `name`, `created_at`, `updated_at`;
  - `messages`: `id`, `user_id`, `chat_id`, `content`, `is_own`, `created_at`, `updated_at`;
  - `tags`: `id`, `user_id`, `chat_id`, `name`, `created_at`, `updated_at`;
  - `pinned_messages`: `id`, `user_id`, `chat_id`, `message_id`, `created_at`, `updated_at`.
- `chats`/`messages` não enviam `deleted_at` em upsert (omissão preserva tombstone remoto); exclusão é operação `delete`.
- Ordem de push: upserts de chats → messages → tags → pinned_messages; depois deletes de pinned_messages → messages → tags → chats (para satisfazer FKs e evitar que tombstone de conversa derrube filhos pendentes).
- `record(table, op, recordId, at)` remove operações anteriores do mesmo registro, monta `{ id, table, recordId, type, payload, baseRevision, at }` e salva a outbox. `type` é `delete` ou `upsert`/`update` conforme `baseRevision`. Só enfileira se houver sync/remoto e namespace.
- Outbox é versionada (`version: 2`), compactada por registro (vence o `at` mais recente e, no empate, o `id` maior); formato legado v1 é migrado na leitura.

### 5.2 Pull, merge e conflitos

- Pull paginado (1000 linhas/página, até 50 páginas por tabela) com cursor composto `{ updated_at, id }` e sobreposição de 10 s.
- `mergeChats`/`mergeList`:
  - não sobrescrevem registro com operação pendente na outbox (`isPending`);
  - tombstone remoto de chat remove a conversa e limpa `messages/tags/pinned_messages` locais, **salvo** se houver operação pendente em filho do mesmo chat (`hasPendingChild`);
  - conflitos registrados em `nomande.conflicts` também protegem o registro/chat de sobrescrita;
  - caso contrário, vence o maior `updated_at` (LWW); notas/pins/tags são ordenados por `created_at` após o merge.
- O merge é aplicado sobre o estado relido no fim do pull (protege edição local durante pull) e a gravação dos dados acontece antes de avançar cursores/revisões.
- `onApplied` da UI chama `screens.chat.refreshFromSync()`: rerenderiza mensagens preservando rolagem e barra de fixadas; se o overlay atual for `pinnedNotes`, reabre/atualiza com `refresh`. Não cria operações na outbox.
- Push usa `revision` monotônica do servidor (`baseRevision`) e retorna `applied`/`skipped`/`conflicts`. Conflito preserva a versão local visível, registra o conflito e remove da fila a operação conflitante; edições posteriores do mesmo registro são reenfileiradas/ajustadas para a revisão remota. O Perfil exibe contagem de conflitos.
- Após importação, `handleImport` enfileira todo o estado local e marca `importPending`; a reconciliação coleta o servidor e enfileira `delete` para linhas existentes só na nuvem, tornando o backup autoritativo.

### 5.3 Implicações diretas para edição de conversa

- Não existe operação “editar conversa” no sync: toda mudança precisa ser expressa como mutações em `chats`, `messages`, `tags` e/ou `pinned_messages`, com um `record` por registro afetado.
- Se a feature criar, remover ou mover notas/fixações em lote, o padrão seguro é copiado de `forward`/`chats.delete`: uma única gravação local confirmada (`replaceAll` ou `save*`) e **somente depois** os `changes.record(...)` na ordem correta (pais/upserts antes de filhos; deletes de filhos antes de pais).
- Se a feature mover uma nota de conversa (`chat_id` muda), o modelo local indexa por `chatId` e o remoto tem `chat_id` na linha. Seria preciso decidir entre:
  - **cópia + exclusão** (novo ID na origem/destino, como `forward`; simples para LWW/tombstones, porém quebra fixações/referências e histórico de ID);
  - **mudar `chat_id` do mesmo ID** (preserva ID, mas exige atualizar maps locais, fixações do chat destino/origem, payloads e merge; `mergeList` ignora linha cujo `chat_id` não esteja em `chats`, e fixações continuam indexadas no chat antigo até serem movidas).
- Qualquer campo novo persistido em `chats`/`messages` (ex.: posição, título alternativo, resumo, `edited_at`, estado de edição):
  - precisa entrar em `normalizeData` (se obrigatório/validado), no formato v1/versão (avaliar se bump de `DATA_VERSION` é necessário), no shape/validação de importação;
  - precisa ser incluído em `rowPayload` (clona a linha, então já carrega campos extras localmente), **mas** será descartado no push por `remoteRow` e no pull por `mergeChats`/`mergeList` (ambos reconstroem objetos com campos explícitos);
  - exige migration SQL/trigger de `revision` e revisão de RLS antes de produção — `0003_pinned_messages.sql` continua não aplicada e qualquer nova migration segue a mesma regra (backup, revisão e autorização explícita).
- Não há UI de resolução de conflitos no chat; conflitos são preservados localmente e apenas contados no Perfil. Edições destrutivas em lote podem gerar conflitos e deixar versões divergentes entre aparelhos.

---

## 6. Achados e riscos para a futura feature

1. **Escopo ambíguo de “editar conversa”.** O código atual só oferece renomear. A feature pode significar renomear com mais campos, editar em lote notas selecionadas, editar a conversa inteira (conteúdo/estrutura), mover notas, reordenar, etc. A arquitetura e os testes existentes assumem o formato enxuto de `chats`/`messages`; a decisão de escopo define se há ou não migration.
2. **Schema rígido no sync.** `remoteRow`/`merge*` descartam campos desconhecidos no ciclo nuvem, mesmo que `normalizeData` os preserve localmente/backup. Não adicionar campo persistido sem atualizar todo o caminho local → backup → push → pull → SQL.
3. **Ordenação acoplada a timestamps.** Lista de conversas usa `updated_at`; notas usam `created_at`. Renomear conversa reordena a lista; editar nota não. Reordenação manual exigiria decisão sobre `created_at` sintético, campo `position` (com schema/sync) e impacto no compartilhamento/encaminhamento.
4. **Exclusão é imediata e sem desfazer.** Não há histórico nem comando de restaurar no app (o modelo aceita `restore` na outbox, mas as actions não o usam). Exclusões geram tombstone remoto definitivo. Fluxos de edição destrutiva em lote devem ter confirmação clara e, se houver “desfazer”, ele precisa de estratégia própria (recriar com novos IDs ou manter conteúdo em memória antes de confirmar).
5. **Dependências de fixação e rascunho.** Fixações referenciam `message_id` e são limpas ao excluir nota/conversa; mover/reescrever notas com novos IDs deixa fixações órfãs (tratadas na folha de gerenciamento, mas ruins para UX). Rascunhos são por `chatId` e não são limpos ao excluir conversa nem migrados se o ID da conversa mudar.
6. **Modal genérico é de um campo.** `modal.js` tem um único `#modal-input`, com modo linha única ou Markdown multilinha. Não comporta múltiplos campos, checkbox, lista de seleção ou fluxo em etapas sem criar UI/overlay novo ou estender o componente. A folha de ações também é apenas lista de botões/título.
7. **Overlays têm profundidade máxima 1 hoje.** `openOverlay` em cima de overlay faz `replaceOverlay`; fluxos com menu → seleção → confirmação precisam declarar nós e eventos no `appFlow` (ou concentrar etapas em um overlay próprio, como `forwardSheet` faz).
8. **Seleção atual é acoplada ao chat e a dois modos.** `messagesView` guarda `selected` e `selectionMode`; a seleção é limpa ao entrar/sair e ao mudar de modo. Refresh por sync re-renderiza a lista mantendo IDs selecionados na memória, mas exclusões remotas não saneiam `selected` automaticamente. Uma edição em lote pela seleção precisará integrar/limpar seleção, barra e bloqueios de notas fixadas/foco.
9. **Paginação limita o que está renderizado.** Só as últimas 50 notas (ou janela expandida) estão no DOM. Ações “editar todas”, prévia de conversa inteira ou substituições em massa precisam operar sobre o array do storage, não sobre o DOM, e cuidar de memória/rolagem/perf em conversas longas.
10. **Edição de nota usa trim e validação simples.** `messages.edit` rejeita vazio e faz `trim`; falha fecha o overlay sem mensagem específica (além de erro de storage quando aplicável). Edição em lote deve decidir atomicidade: falha parcial de storage vs. enfileiramento após gravação.
11. **Rascunhos e texto não sincronizam.** Se a feature incluir rascunho/edição inline antes de salvar, é preciso decidir se o estado temporário fica em memória, em `nomande.drafts.*` (que é por conta e some no logout) ou no próprio registro (com implications de sync/outbox e edição concorrente).
12. **Segurança/XSS e Markdown.** Nomes de conversa são inseridos via `escapeHtml`; atributos `data-*` via `escapeAttr`; conteúdo de nota passa pelo renderer sanitizado. Qualquer nova UI de edição/prévia de conversa deve renderizar Markdown apenas pelo renderer e nunca persistir HTML; campos novos que apareçam em folhas/modais precisam de escape.
13. **Teclado/viewport Android.** O app foi endurecido para não abrir teclado automaticamente e para fechar teclado antes de overlays; o `#chat-detail` usa `visualViewport`. Novas telas de edição devem seguir o mesmo padrão (não autofocar em campo de texto sem gesto explícito, fechar/blur ao abrir overlay, respeitar safe areas e rotação).
14. **Testes existentes travam contratos visíveis.** `tests/data.test.mjs` verifica o conjunto exato de chaves de `nomande.data`, `chat` e `message` (ex.: `["created_at","id","name","updated_at"]`); `tests/ui-flows.test.mjs` cobre fluxos de toque longo/edição, seleção, fixadas, teclado e contratos do `appFlow`. Alterar formato/UI exige atualizar testes e manter a suíte verde (`npm test` **100/100** na base atual; `npm run check:imports` em **74 arquivos, 0 violações**).

---

## 7. Pontos de extensão recomendados para a Feature 7

Os encaixes naturais para o plano recebido são:

| Camada | Onde estender |
|---|---|
| Regra de negócio | Novas funções em `actions/chats.js`, `actions/messages.js`, `actions/pins.js` ou um novo `actions/...`; sempre gravar local confirmado antes de `changes.record`, com `record` por registro afetado. |
| Persistência | Preferir APIs existentes (`saveChats`, `saveMessages`, `savePinned`, `replaceAll`). `replaceAll` é o padrão para mutações multi-tabela atômicas; `dataStore` já relê e valida. |
| Navegação | Novo nó `overlay` (ou `screen`, se for uma experiência dedicada) em `appFlow.js` + registro em `ui/overlays.js`/`main.js` + entrada pelo `menuChat`, header ou seleção, com eventos declarados. |
| UI genérica | `overlays.form` para um campo de texto/Markdown; `overlays.menu`/`confirm` para escolhas simples; para editor multi-campo/listas, criar overlay dedicado (como `forwardSheet`/`pinnedNotes`) reutilizando modal/editor/action sheet quando couber. |
| Editor Markdown | `createMarkdownEditor` já serve para edição de texto multilinha; manter abas/prévia/toolbar e `content` cru. |
| Modelo/sync | Só se houver novo campo/estrutura: atualizar `model.js` (normalização/merge), `mergeResolver.js`, `pushService.js` (`remoteRow`), `importIds.js` se IDs forem afetados, versão do formato se incompatível e migration SQL correspondente (não aplicar sem backup/revisão/autorização). |
| Sync de UI | Se a edição puder ocorrer enquanto o chat está aberto, usar/estender `refreshFromSync` para preservar rolagem/seleção/foco e refletir mudanças de nome/estrutura no header, barra de fixadas e mensagens. |
| Testes | Adicionar casos em `tests/data.test.mjs` (formato, backup/importação, IDs, fixações), `tests/sync.test.mjs` (outbox, LWW/tombstones, conflitos, pull durante edição), `tests/ui-flows.test.mjs` (navegação, modal, toque longo, seleção, teclado) e `tests/markdown.test.mjs` se houver edição de Markdown. |
| Ações de mídia | Novos `actions/chatAttachments.js` (registro/remoção de anexos e upload) e `actions/chatAppearance.js` (avatar/fundo por chat), chamando `changes.record` apenas para metadados. |
| Serviços de mídia | `core/media/*`: seletor SAF/Tauri, validação MIME/extensão/assinatura/tamanho, cópia privada, repositório de metadados, miniaturas, fila de upload e download sob demanda. |
| Sync de mídia | `core/sync/mediaSync.js` + `remoteMediaAdapter.js`: status/retry/cancelamento/recuperação da fila de binários, separada da outbox JSON; integrar com `createSync` sem serializar bytes. |
| UI de mídia | `screens/chat/attachmentsView.js` e `mediaViewer.js`; overlays `chatInfo`, `chatProfile`, `chatBackground`, `chatMediaPicker`; biblioteca reutilizada pelos dois editores. |
| Plataforma/Android | Dialog/FS em `Cargo.toml` e `capabilities/default.json`, tratamento de `content://`, CSP para arquivos privados, share de arquivos e SAF sem permissão ampla de armazenamento. |
| Schema/migrations | Novo `0004_chat_media.sql` com `chat_attachments`, `chat_appearance`, RLS, Storage policies e revisões; nada disso é aplicado sem backup/revisão/autorização. |

---

## 8. Arquitetura alvo confirmada para a Feature 7

### 8.1 Quatro entregas

| Entrega | Contrato |
|---|---|
| Foto de perfil da conversa | Imagem própria por chat; origem no aparelho ou na biblioteca; prévia quadrada/crop, exibição circular, remoção para avatar padrão; aparece na lista e no cabeçalho. |
| Fundo da conversa | Padrão, cor sólida ou imagem (aparelho/biblioteca); prévia, enquadramento/preenchimento, contraste e restauração; legibilidade do Markdown e do composer preservada. |
| Anexos de fotos e PDFs | Itens próprios no histórico, cronológicos junto das notas; miniaturas, visualização/ampliação, abertura de PDF, compartilhamento e salvamento de cópia. |
| Biblioteca “Arquivos desta conversa” | Fotos e PDFs do `chatId` atual, abaixo dos editores de perfil e fundo; reutilização de imagem sem duplicação física; PDFs apenas para consulta. |

### 8.2 Camadas de dados e storage

- **Local privado:** `AppLocalData/nomande/users/<user_id>/chats/<chat_id>/attachments/<attachment_id>.<ext>`; nomes físicos usam ID interno, nunca o nome/caminho original.
- **Metadados remotos:** `chat_attachments` (`id`, `user_id`, `chat_id`, `original_name`, `mime_type`, `size_bytes`, `storage_path`, timestamps, `deleted_at`, `revision`) e `chat_appearance` (`id`, `user_id`, `chat_id`, `avatar_attachment_id`, `background_type`, `background_attachment_id`, `background_color`, `updated_at`, `deleted_at`, `revision`, unicidade por usuário+chat).
- **Supabase Storage:** bucket privado `chat-media/<user_id>/<chat_id>/<attachment_id>`, policies em `storage.objects` por `auth.uid()`, URLs assinadas quando necessárias; **nenhuma chave `service_role` no app**.
- **Migração:** `0004_chat_media.sql` é planejada; `0003_pinned_messages.sql` segue não aplicada e precisa de estado confirmado antes de qualquer aplicação da nova migration.
- **Backup:** `nomande.data` v1 e backups antigos continuam aceitos; exportação passa a incluir manifesto de anexos e, opcionalmente, ZIP com caminhos/IDs consistentes.

### 8.3 Fluxo de arquivo e sincronização

1. Seleção via SAF (somente arquivos escolhidos), com Dialog/FS no Tauri.
2. Validação de MIME, extensão, assinatura real e tamanho.
3. Cópia para o armazenamento privado e geração de ID interno.
4. Persistência de metadados e exibição no chat.
5. Fila **separada** de upload (pendente, processando, concluída, falha, tentativas, cancelamento, recuperação) — bytes nunca entram na outbox JSON.
6. Upload para Storage, confirmação e sincronização dos metadados.
7. Em outros aparelhos: metadados primeiro, verificação de cache e download somente do arquivo necessário.
8. Offline: anexos locais continuam visíveis; novas importações/personalizações ficam pendentes e retomam ao reconectar.

### 8.4 Integração com o código atual

- `messagesView` passa a mesclar notas e anexos na janela de 50, mantendo rolagem e sem carregar todos os binários.
- `composer` ganha botão de clipe; `chatScreen` coordena editores, biblioteca, visualizador e refresh pós-sync.
- `appFlow` recebe novos nós/arestas; modal de um campo e folha de ações continuam úteis, mas editores com prévia/crop/biblioteca exigem fluxos próprios.
- `pushService`/`mergeResolver` precisam de payloads explícitos para as novas tabelas; `model.js`, cursores, revisões, conflitos e `importIds` precisam acompanhar.
- Tauri: `Cargo.toml` e `capabilities/default.json` ainda não declaram Dialog/FS; `tauri.conf.json` tem `img-src 'self' data: https:` e precisa de avaliação de `blob:`/asset protocol para arquivos privados.

### 8.5 Segurança, desempenho e limites

- MIME/assinatura/tamanho validados no import; extensão nunca é prova suficiente; nada de HTML arbitrário ou execução de arquivos.
- Miniaturas e carregamento sob demanda; cache local limpável sem apagar a nuvem; pdf somente aberto quando solicitado.
- Antes de excluir um binário, verificar referências de anexo/avatar/fundo; exclusão de chat limpa referências e arquivos de forma controlada.
- Limites a definir antes do código: tamanho máximo de imagem e PDF, quantidade por conversa, cache local e retenção.

---

## 9. Decisões recebidas e pontos ainda a definir

**Decisões já respondidas pelo plano:**

1. **Escopo:** personalização visual + arquivos por conversa, sem alterar o formato Markdown das notas.
2. **Entrada:** clipe no composer e folha para imagem/PDF; edições de perfil/fundo em fluxos independentes, com biblioteca abaixo de ambos.
3. **Ordem:** notas e anexos são cronológicos; paginação e rolagem precisam ser preservadas.
4. **Dados:** metadados em PostgreSQL, binários em armazenamento privado e Supabase Storage, upload em fila separada da outbox.
5. **Offline:** importações e personalizações locais sobrevivem ao restart e retomam upload ao reconectar.
6. **Isolamento:** RLS + bucket privado + anon key; nenhum `service_role` no cliente.

**Ainda a definir/validar antes da implementação:**

1. Limites numéricos de tamanho, quantidade, cache e retenção.
2. Estratégia exata de crop/enquadramento e formato das miniaturas no ambiente Android.
3. Viabilidade do visualizador PDF interno e fallback para o app padrão no WebView.
4. Formato do manifesto de backup (arquivo separado vs. versão nova) e se o ZIP será obrigatório ou opcional.
5. Provisionamento das policies de Storage na migration e confirmação do estado real da `0003`.
6. Regras detalhadas de recuperação de falha de upload/download e de limpeza de órfãos.
7. Permissões/capabilities mínimas do Tauri e ajuste de CSP para exibir arquivos privados sem ampliar escopo.

---

## 10. Validação da base

- `main` alinhada a `origin/main` em `235af73` no início da varredura.
- Suíte confirmada nesta rodada: `npm test` **100/100**; `npm run check:imports` **74 arquivos, 0 violações**; `git diff --check` limpo.
- Nenhum código, migration, dado, dependência ou configuração foi alterado: somente `TODO.md` (plano da Feature 7) e este documento foram atualizados.

## 11. Regras que não podem ser quebradas

- `content` continua Markdown puro; nunca persistir HTML renderizado.
- Manter local-first, `nomande.data` v1/compatibilidade de versão, outbox/cursores, RLS, LWW/tombstones e backup/importação.
- Nunca gravar binários em `localStorage`, dentro da outbox JSON ou como base64 no banco; fila de arquivos é separada.
- Nunca confiar apenas na extensão/nome do arquivo; validar MIME, assinatura e tamanho; manter bucket privado e isolamento por usuário sem `service_role`.
- Não aplicar migration em produção (incluindo `0003_pinned_messages.sql` e a futura `0004_chat_media.sql`) sem revisão, backup e autorização explícita.
- Não commitar segredos, keystore ou `config.js`.
- Novos commits/push exigem autorização explícita do usuário.
- Prioridade Android/Tauri WebView; desktop fora do escopo visual.
