# Diagnóstico e plano — nomes de anexos, ações de foto/PDF e fotos de perfil na lista

**Data:** 2026-12-26
**Base analisada:** `main` em `c00ed5d` (`fix: exibir e abrir anexos importados na timeline (F7.16)`), working tree limpo
**Natureza:** varredura somente leitura do código-fonte (§1–§10) + registro da implementação e validação física (§11)
**Escopo:** Android/Tauri/WebView (Samsung Galaxy A05, `SM_A055M`, Android 15, `com.nomande.app`); desktop fora do escopo
**Documento de apoio:** `DIAGNOSTICO_IMPORTACAO_MIDIA_ANDROID.md`, `VARREDURA_EDICAO_CONVERSA.md`, plano F7 em `TODO.md`

---

## 1. Resumo executivo

1. **Sim, sabemos o nome das imagens e PDFs.** O nome exibido hoje vem do campo `originalName` (com alias legado `original_name`) gravado no manifesto local de cada conversa. Quando o Photo Picker/SAF não fornece nome, `displayName()` em `localFileStore.js:74-83` gera `imagem.<ext>` (ex.: `imagem.jpg`, `imagem.jpeg`) para fotos e `documento.pdf` para PDFs. O nome **não** é o nome do arquivo físico em disco.
2. **Onde ficam os bytes e os metadados:** `$APPLOCALDATA/nomande/users/<uid>/chats/<chatId>/attachments/att_<id>.<ext>` (bytes), `.../attachments/manifest.json` (registros de anexos) e `.../attachments/appearance.json` (foto de perfil/fundo). O WebView só recebe caminho relativo `users/<uid>/chats/<chatId>/attachments/att_<id>.<ext>` e URLs `blob:` temporárias.
3. **Hoje não existe excluir, renomear nem fixar anexo.** A timeline trata anexos como itens somente leitura (`renderAttachment`); só há "Abrir" (imagem ampliada / PDF nativo). Notas têm edição/exclusão/fixação em `actions/messages.js`, `actions/pins.js`, `ui/overlays/notes.js`, `ui/overlays/pins.js`, `chat/pinnedBar.js`, todos acoplados a `storage.getMessages()` e `message.content`.
4. **Causa raiz das fotos de perfil ausentes na lista de conversas:** `chatsScreen.js` chama `storage.getChatAppearance()` / `storage.setChatAppearance()`, **métodos que não existem em nenhum arquivo do repositório** (as únicas ocorrências são as duas chamadas em `chatsScreen.js:18` e `:120`). Além disso, `refreshAppearance()` em `chatsScreen.js:146` usa uma variável `appearances` não declarada, cujo `ReferenceError` é engolido por `catch {}`. Por isso a lista sempre desenha a letra inicial, enquanto o cabeçalho do chat funciona (usa `actions.chatAppearance` diretamente).

---

## 2. Onde o nome do arquivo aparece hoje

| Ponto | Arquivo:linha | O que mostra |
|---|---|---|
| Card compacto da foto na timeline | `src-tauri/dist/js/screens/chat/messagesView.js:168, 177-179, 197` | `<div class="attachment-name">${name}</div>`, `aria-label="Abrir imagem ${name}"`, `alt="${name}"` |
| Card do PDF na timeline | `messagesView.js:181-186` | `aria-label="Abrir PDF ${name}"`, `<div class="attachment-name">${name}</div>` e `Imagem/PDF • <tamanho>` |
| Biblioteca "Arquivos da conversa" | `src-tauri/dist/js/ui/overlays/attachments.js:58` | `label: "${kind} · ${originalName} · ${size}"` |
| Visualizador ampliado | `src-tauri/dist/js/ui/overlays/attachmentViewer.js:101-104` | `#attachment-viewer-title` = `originalName`; `#attachment-viewer-meta` = `Imagem/PDF · <tamanho>` |
| Editor de aparência (foto/fundo) | `src-tauri/dist/js/ui/appearanceSheet.js:88` | `.appearance-library-name` = `item.originalName || "Imagem"` |
| Geração do nome padrão | `src-tauri/dist/js/core/media/localFileStore.js:74-83, 98-99, 114, 277` | `displayName(originalName, ext, kind)`; salva `originalName` e alias `original_name` no manifesto |
| Origem do nome na importação | `src-tauri/dist/js/actions/chatAttachments.js:62-79` | `picked.name` do seletor nativo repassado como `originalName` |
| Instrumentação `[nomande][media]` | `chatAttachments.js:62-64`, `localFs.js`, `localFileStore.js`, `attachmentViewer.js` | logs incluem `name`; **devem ser preservados** até o fim dos testes |

**Decisão de produto implícita no pedido:** ocultar o nome na UI (timeline, biblioteca, visualizador, folha de aparência), **mantendo `originalName` no manifesto** como metadado editável — é exatamente esse campo que a função "editar nome" vai alterar. Não se deve confundir com `storagePath`, que é imutável e validado por expressão regular.

### Contrato de armazenamento (por que renomear não pode mexer no arquivo físico)

- `localFileStore.js:272`: `storagePath = users/<owner>/chats/<chatId>/attachments/att_<id>.<ext>`.
- `localFileStore.js:342-350` (`safeStoragePath`): exige prefixo exato e `/^att_[A-Za-z0-9_-]+\.(png|jpe?g|webp|gif|pdf)$/i`.
- `OpenFilePlugin.kt:26-46` e `plugins/tauri-plugin-nomande-files/src/lib.rs:16-41`: validam exatamente 5 segmentos e nome `att_<id>.pdf`.
- `mediaValidator.js:11-24, 83-130`: `kind`, `ext`, `mimeType` são derivados da assinatura dos bytes, nunca do nome.

**Consequência:** "editar o nome do arquivo" deve ser **renomear o metadado `originalName` no `manifest.json`**, preservando `id`, `kind`, `ext`, `mimeType`, `storagePath` e os bytes. Permitir mudança de extensão no nome exigiria renomear o binário e alterar validação Rust/Kotlin — desnecessário e arriscado. O editor deve impedir extensão fora da `ext` real (ou exibir só o nome base e reaplicar a extensão automaticamente).

---

## 3. Camada de anexos hoje (o que já existe e o que falta)

### Já implementado (F7.16)
- `localFileStore.js`: `save`, `list`, `getAttachment`, `resolvePath`, `readAttachment`, `getAppearance`, `saveAppearance`, `debug*`; `normalizeRecord` aceita camelCase/snake_case; `readJson/writeJson` de `manifest.json` e `appearance.json`.
- `localFs.js`: `readBytes`, `writeBytes`, `mkdirSafe`, `existsSafe`, `removeSafe` (já existe `removeSafe`, usado hoje só no probe de diagnóstico em `localFileStore.js:435`).
- `attachmentUrls.js`: cache LRU de `blob:` (`MAX_CACHE = 24`), `getAttachmentObjectUrl`, `getAttachmentBytes`, `revokeAttachmentUrls` (incrementa `generation`, limpa `src` de `img[data-attachment-img]` e `#attachment-viewer-img` e revoga URLs).
- `chatAttachments.js`: `importSelected`, `list`, `diagnoseStorage`, `getRecord`, `readAttachment`, `resolvePath`, `getUrl`, `openPdf` (`plugin:nomande-files|open_pdf`), `revokeUrls`.
- `messagesView.js`: `normalizeItems` mescla notas + anexos por `createdAt` (sem anexos mantém ordem original); `renderAttachment` (imagem com miniatura `blob:` + card compacto; PDF com card + botão Abrir); `hydrateAttachmentPreviews` carrega sob demanda com `previewGeneration` + `getAttachmentUrlGeneration()`.
- `chatScreen.js`: `loadAttachments`/`refreshAttachments` (com `sameAttachments`), `wiring` de `getAttachmentUrl`/`onOpenAttachment`, `revokeUrls` no `onExit`.
- `attachmentViewer.js` + `index.html:202-220` + `screens.css:897-970`: overlay de imagem com barra de título e botão fechar; PDF delega ao plugin nativo.
- `attachments.js`: `attachMenu` (selecionar imagem/PDF + instrumentação) e `attachmentLibrary` (filtros Todos/Fotos/PDFs, abrir viewer, instrumentação).
- Plugin `tauri-plugin-nomande-files` (Rust + Kotlin `OpenFilePlugin`), `capabilities/default.json`, `file_paths.xml` (`<files-path name="nomande_files" path="nomande/" />`).

### Falta para o pedido
- `localFileStore.renameAttachment(userId, chatId, attachmentId, nextName)` — atualiza `originalName`/`updatedAt` no manifesto com validação de nome e gravação atômica (mesmo padrão de `writeManifest`).
- `localFileStore.deleteAttachment(userId, chatId, attachmentId)` — remove registro do manifesto **e** bytes via `localFs.removeSafe(path)`, tratando ausência do arquivo como sucesso parcial controlado; remove entradas do cache `fileMemory`.
- `chatAttachments.rename(chatId, attachmentId, name)` e `chatAttachments.remove(chatId, attachmentId)` — com validação de usuário/chat, invalidação seletiva de `blob:`, atualização de referências de aparência e logs `[nomande][media]`.
- Invalidação seletiva de URL por ID em `attachmentUrls.js` (hoje só existe `revokeAttachmentUrls()` global; ao excluir/renomear é preciso revogar a entrada do ID para não servir bytes antigos).
- `actions/pins` (ou novo adaptador) para fixação de anexos — detalhado na §5.
- Overlays/menus para `Editar nome`, `Excluir anexo`, `Fixar/Desafixar anexo`, toque longo na timeline e ações no visualizador/biblioteca.
- Remoção de todos os pontos de exibição do nome listados na §2 e atualização dos 4 testes em `tests/attachment-display.test.mjs` (que hoje asserem `/foto\.png/`, `/contrato\.pdf/`, `"foto.png"` e `/Imagem · foto\.png/`).

---

## 4. Como fixar, editar e excluir funcionam hoje (e os pontos de acoplamento)

| Fluxo | Arquivo:linha | Contrato atual | Acoplamento que quebra com anexos |
|---|---|---|---|
| Fixar (lote) | `actions/pins.js:91-122` | `pinMany(chatId, messageIds)` valida cada ID contra `storage.getMessages(chatId)` e grava `pinned_messages` | Anexos não estão em `messages` → `pinMany` ignoraria todos os IDs |
| Fixar (individual) | `actions/pins.js:67-87, 144-164` | `pin`/`toggle` exigem `storage.getMessages(chatId).some(...)` | Mesma validação |
| Listar fixadas | `actions/pins.js:22-47` | deduplica por `message_id`, ordena por `created_at` | Sem campo de tipo; `message_id` é a única chave |
| Barra de fixadas | `screens/chat/pinnedBar.js:40-91` | `byId = Map(storage.getMessages(chatId))`, `preview(message.content)`, `messages.goToMessage(id)` | Não conhece `attachments`; `goToMessage` em `messagesView.js:438-447` filtra `isMessage(item)` |
| Folha "Notas fixadas" | `ui/overlays/pins.js:44-167` | `messages.some(item => item.id === pin.message_id)`, `preview(message.content)`, "Ir para nota" → `goToMessage` | Órfãos são oferecidos como "Desafixar nota indisponível"; resumo rápido usa só `messages` (`ui/overlays/pins.js:9-28`) |
| Menu de nota | `ui/overlays/notes.js:7-54` | "Fixar nota" / "Editar nota" / "Excluir nota" por `messageId` | Não há `openAttachmentMenu` equivalente |
| Modo seleção | `screens/chat/messagesView.js:282-333, 369-431` | `selecting` só adiciona `selectable`/`role=checkbox` em `.message-bubble[data-msg-id]`; `selectAll()` filtra `isMessage(item)` | Anexos (`renderAttachment`) não recebem marca de seleção nem participam de `selectAll`/`toggleSelection` |
| Barra de seleção | `screens/chatScreen.js:193-216, 293-313` | textos "nota(s) selecionada(s)", `pinSelected()` chama `actions.pins.pinMany` | Se anexos entrarem na seleção mista, `pinMany` os descarta e a contagem fica enganosa |
| Compartilhar/encaminhar | `chatScreen.js:247-291`, `ui/overlays/share.js:55-93`, `actions/messages.js:98-161` | `sortedMessages()` lê `storage.getMessages()` e exporta `markdownFor()` puro | Anexos não podem virar Markdown nem ser copiados como nota; precisam ficar fora ou ter fluxo próprio explícito |
| Excluir nota | `actions/messages.js:61-94` | remove `messages[chatId]`, remove `pinned_messages` do `messageId`, grava `changes.record("messages","delete")` e tombstones de pins, mostra toast | Anexo não está na outbox SQL; exclusão é só armazenamento privado + manifesto + referências de aparência |
| Editar nota | `actions/messages.js:46-59`, `ui/overlays/notes.js:56-82` | `overlays.form` multiline Markdown → `actions.messages.edit` | Renomear anexo deve usar `overlays.form` de **uma linha**, sem Markdown e sem mexer em `messages` |
| Sync / migrations | `core/sync.js:10`, `core/storage/model.js:4`, `actions/pins.js:85,119,133` | `pinned_messages` é tabela sincronizada; `0003_pinned_messages.sql`, `0004_chat_media.sql` **não aplicadas** | Qualquer mudança no schema de `pinned_messages` depende de migration e autorização explícita |

---

## 5. Decisão de arquitetura para "fixar fotos e PDFs"

Há duas opções; a **Recomendada (B)** preserva os portões atuais sem tocar em SQL remoto:

- **Opção A — estender `pinned_messages` com `item_type`/`attachment_id`.** Requer alterar `core/storage/model.js`, `sync.js`, `pushService.js`, `mergeResolver.js`, `importIds.js` e criar/revisar migration (`0003`/`0004`) + RLS. **Bloqueada** sem autorização explícita e sem F7.7/F7.8.
- **Opção B (recomendada) — fixações de anexos locais por conversa.** Novo arquivo `pinned_attachments.json` no mesmo diretório de `manifest.json`/`appearance.json` (fora de `localStorage` e da outbox), gerenciado por `localFileStore` (`getPinnedAttachments`, `savePinnedAttachments`), com um adaptador `attachmentsPinActions` expondo a mesma interface de `actions.pins` (`list`, `find`, `isPinned`, `pin`, `pinMany`, `unpin`, `toggle`, `goToItem`). A UX reutiliza toque longo, barra de fixadas e folha de fixadas via um "registro unificado" que combina pins de notas + pins de anexos, sem alterar o contrato `pinned_messages` nem `messages[].content`.

**Regras de segurança da Opção B:**
- ID da fixação de anexo não pode colidir com `pin-<messageId>`: usar `pin-att-<attachmentId>` ou namespace separado.
- `pinnedBar.js` e `ui/overlays/pins.js` passam a resolver cada pin por tipo (`message` → `storage.getMessages`; `attachment` → `actions.chatAttachments.list/getRecord`), com rótulo "Foto"/"PDF" e sem nome de arquivo (conforme §2).
- `goToMessage` vira `goToItem(itemId, itemType)` ou ganha `goToAttachment(attachmentId)`; a janela de paginação (`messagesView.js:274-275, 443-445`) precisa incluir o anexo na janela visível antes de rolar/destacar.
- Ao excluir um anexo (§6), remover também sua fixação local.
- Se o usuário exigir que fixações de anexos sincronizem entre aparelhos, isso fica como dependência explícita de F7.7 + migration autorizada — **não** improvisar campo novo em `pinned_messages`.

---

## 6. Plano de exclusão e edição de anexos

### 6.1 Editar nome (foto ou PDF)
1. Acionar de três lugares: toque longo no card da timeline, menu do visualizador ampliado e item da biblioteca (ou folha de ações por anexo).
2. Overlay `renameAttachment` com `overlays.form` de linha única (título "Renomear arquivo", valor = `originalName` atual, confirmar "Salvar"), sem Markdown.
3. Validação: nome não vazio, até 180 caracteres, sem path separators (`/`, `\`), sem caracteres de controle; extensão deve permanecer compatível com `record.ext` (reaplicar `.ext` se o usuário apagar/trocar). Nunca alterar `storagePath`, `kind`, `ext`, `mimeType`.
4. `localFileStore.renameAttachment`: lê manifesto → valida existência do ID → atualiza `originalName`, `updatedAt` (e aliases) → `writeManifest`.
5. `attachmentUrls.js`: incrementar `generation` ou invalidar apenas o ID renomeado para forçar re-hidratação dos rótulos sem recarregar bytes desnecessariamente (os bytes não mudam; para evitar `blob:` obsoleto após exclusão, a invalidação por ID é obrigatória no delete).
6. Atualizar timeline, barra de fixadas, folha de fixadas, biblioteca e folha de aparência; toast "Nome atualizado".

### 6.2 Excluir anexo (foto ou PDF)
1. Confirmação `confirmDeleteAttachment` (`overlays.confirm`, título "Excluir este arquivo?", label "Excluir arquivo", `danger: true`).
2. `localFileStore.deleteAttachment`: `resolvePath` validando usuário/chat/ID → remover do `manifest.json` → `localFs.removeSafe(absolutePath)` → `fileMemory.delete(absolutePath)`. Se o binário já estiver ausente, concluir remoção do registro com aviso em log `[nomande][media]`, sem quebrar a UI.
3. **Referências de aparência:** ler `appearance.json`; se `avatarAttachmentId === id` → `avatarAttachmentId = null`; se `backgroundType === "image" && backgroundAttachmentId === id` → voltar para `backgroundType: "default"`, `backgroundAttachmentId: null`; salvar via `saveAppearance`.
4. **Referências de fixação (Opção B):** remover entrada correspondente de `pinned_attachments.json`.
5. **URLs:** revogar entrada do ID em `attachmentUrls.js`, em `chatAppearance.urls` e no `urls` de `chatsScreen.js`; atualizar lista de conversas (avatar) e chat aberto (fundo/cabeçalho/timeline).
6. Nenhum `changes.record(...)` na outbox: anexos não são linhas SQL nesta fase; excluir é operação local de armazenamento privado + manifesto.

### 6.3 Toque longo e ações na timeline
- Hoje `bindActions()` em `messagesView.js:82-132` só liga `.msg-edit-btn`, `.msg-delete-btn`, `[data-open-attachment]` e `attachLongPress` em `.message-bubble[data-msg-id]`.
- `renderAttachment` passa a emitir `.attachment-bubble[data-attachment-id]` com botões de ação (ou toque longo via `attachLongPress` no container do anexo) abrindo `openAttachmentMenu` com: **Abrir** (imagem ampliada / PDF nativo), **Renomear arquivo**, **Fixar/Desafixar arquivo**, **Excluir arquivo**.
- No visualizador ampliado (`attachmentViewer.js` + `index.html:202-220`), barra superior ganha ações de renomear/excluir/fixar sem exibir o nome no título; na biblioteca (`attachments.js`), cada item ganha ações além de abrir.
- Novos nós no `appFlow.js` (parent `chat`): `openAttachmentMenu`, `renameAttachment`, `confirmDeleteAttachment`, com arestas `saved`/`confirmed`/`dismiss` → `chat` (e/ou `attachmentViewer`/`attachmentLibrary` conforme origem).

### 6.4 Seleção em lote: decisão necessária
Hoje a seleção mista quebraria compartilhamento/encaminhamento. Duas alternativas:
- **B1 (recomendada):** manter "Selecionar notas" restrito a notas (`messagesView.selectAll()` continua `isMessage`), e criar modo separado "Selecionar arquivos" (ou "Fixar arquivos") com seleção só de anexos, reutilizando os mesmos botões da barra de seleção e `pinMany` do adaptador. Evita tocar em `shareSelected`/`forwardSelected`/`markdownFor`.
- **B2:** seleção mista com filtros por tipo no compartilhar/encaminhar (só notas vão para Markdown; anexos só para fixar/excluir em lote). Mais alterações em `chatScreen.js` e mais risco de regressão em notas fixadas.

---

## 7. Diagnóstico detalhado — fotos de perfil não aparecem na lista de conversas

### Evidência no código

`src-tauri/dist/js/screens/chatsScreen.js`:

```js
// linha 10
let urls = new Map();

// linhas 17-27
async function avatarMarkup(chat) {
  const id = storage.getChatAppearance?.(chat.id)?.avatarAttachmentId; // ← método inexistente
  if (!id) return `<span class="chat-avatar-fallback" ...>${escapeHtml(initial(chat.name))}</span>`;
  ...
}

// linhas 115-123
async function loadAppearance() {
  const chats = storage.getChats();
  await Promise.all(chats.map(async chat => {
    try {
      const appearance = await actions.chatAppearance?.get?.(chat.id);
      storage.setChatAppearance?.(chat.id, appearance); // ← método inexistente (no-op)
    } catch {}
  }));
}

// linhas 142-151
async function refreshAppearance(chatId) {
  ...
  appearances.set(chatId, appearance); // ← variável NÃO declarada → ReferenceError → catch {}
  if (appearance?.avatarAttachmentId) urls.delete(appearance.avatarAttachmentId);
  if (nav.current().screen === "chats") await render();
}
```

Varredura global (`grep -rn "setChatAppearance|getChatAppearance" .`): **apenas as duas chamadas em `chatsScreen.js`**, nenhuma definição. Portanto:

- `avatarMarkup()` sempre recebe `id === undefined` → **sempre** renderiza `.chat-avatar-fallback` com a inicial do nome.
- `loadAppearance()` busca `appearance` corretamente, mas o resultado é descartado porque `setChatAppearance` não existe.
- `refreshAppearance()` lança `ReferenceError` em `appearances.set(...)` dentro do `try`, engolido por `catch {}`, então `urls.delete(...)` e `render()` **nunca** rodam — a lista não atualiza nem quando a foto é trocada dentro do chat.

### Por que funciona dentro do chat
`chatScreen.js:103-148` (`refreshAppearance`) chama `actions.chatAppearance.get(chatId)` e `actions.chatAppearance.imageUrl(chatId, avatarId)` diretamente e aplica `headerAvatar.style.backgroundImage`. `appearanceSheet.js` também usa `actions.chatAppearance` direto. Ou seja, **o armazenamento da foto e a leitura dos bytes estão corretos**; o defeito é exclusivo da ligação entre `chatsScreen.js` e `actions.chatAppearance`.

### Riscos colaterais encontrados
- `actions/chatAppearance.js:15` mantém um `urls` Map próprio (`urlKey = userId/chatId/attachmentId`) **sem revogação**; `main.js:241` no logout chama apenas `actions.chatAttachments.revokeUrls?.()` (que revoga só `attachmentUrls.js`). Após logout/troca de conta no mesmo WebView, `blob:` antigos podem sobreviver em memória.
- `chatsScreen.js:10` `urls` também nunca é limpo no `onExit`/logout.
- `chatAppearance.imageUrl` duplica o cache de bytes com `attachmentUrls.js` (que já limita a 24 entradas); convém convergir para uma única fonte de URLs com chave por `userId::chatId::attachmentId::updatedAt` e revogação coordenada.

### Plano de correção (Fase 4)
1. Em `chatsScreen.js`, substituir `storage.getChatAppearance?.(chat.id)` por um cache local em memória alimentado por `actions.chatAppearance.get(chat.id)` (ou expor `getAppearance` no `storage` se for o padrão desejado — mas o caminho mais curto e coerente é usar `actions.chatAppearance`, que já é a fonte da verdade).
2. Guardar essas aparências em um `Map` local declarado (`const appearances = new Map()`), eliminando o `ReferenceError`, e remover chamadas a `storage.setChatAppearance`.
3. `avatarMarkup`: usar `appearances.get(chat.id)?.avatarAttachmentId` e `actions.chatAppearance.imageUrl(chat.id, id)`; invalidar a URL do ID quando a foto mudar; fallback mantido se leitura falhar.
4. `refreshAppearance(chatId)`: atualizar `appearances`, invalidar URL do avatar anterior, e chamar `render()` se a tela `chats` estiver visível (corrigindo o bug de `catch {}` silencioso).
5. Coordenar revogação: limpar `actions.chatAppearance.urls` e `chatsScreen.urls` no logout (`main.js:241`) e/ou unificar com `revokeAttachmentUrls()`.
6. CSS `.chat-avatar` / `.chat-avatar-image` (`screens.css:765-774`) já está pronto (`object-fit: cover`, `overflow: hidden`) — **não precisa mudar**.

---

## 8. Etapas de planejamento (ordem recomendada)

| Fase | Objetivo | Arquivos previstos | Portão / critério de aceite |
|---|---|---|---|
| **F0 — Linha de base e decisões** | Confirmar com o usuário as decisões abertas (§10); registrar o plano no `TODO.md` (sem commit sem pedido) | `TODO.md` | Escopo aprovado; instrumentação `[nomande][media]`, `globalThis.__nomandeMediaDebug`, "Diagnosticar armazenamento (teste)" e "Ver último erro de importação" preservados; `joinPath()` intocado |
| **F1 — Ocultar nomes** | Remover `originalName` de toda a UI (timeline, biblioteca, viewer, folha de aparência), trocando por rótulos "Foto"/"PDF" + tamanho/horário; ajustar `aria-label`/`alt` e CSS de cards | `messagesView.js`, `attachments.js`, `attachmentViewer.js`, `appearanceSheet.js`, `index.html`, `screens.css`, `tests/attachment-display.test.mjs` | Nenhum nome de arquivo visível na timeline, biblioteca, viewer ou folha de aparência; nome continua gravado no `manifest.json`; acessibilidade sem nome de arquivo; 4 testes atualizados |
| **F2 — Renomear e excluir anexos** | `renameAttachment`/`deleteAttachment` no store; invalidação de `blob:` por ID; limpeza de `appearance.json`, cache e referências; overlays `renameAttachment`/`confirmDeleteAttachment`; toque longo/ações na timeline e no viewer | `localFileStore.js`, `attachmentUrls.js`, `chatAttachments.js`, `chatAppearance.js`, `messagesView.js`, `attachmentViewer.js`, `attachments.js`, `appFlow.js`, `index.html`, `screens.css`, novos testes | Renomear foto e PDF persiste após reiniciar e não muda bytes nem `storagePath`; excluir remove registro + arquivo, revoga URL, restaura avatar/fundo padrão quando aplicável; sem órfãos; `messages[].content` intacto |
| **F3 — Fixar fotos e PDFs** | Opção B (fixações locais de anexos) com adaptador de interface compatível; barra de fixadas e folha "Notas fixadas" passam a resolver notas **e** anexos; "Ir para" expande janela e destaca o item; desafixar em lote e órfãos | `localFileStore.js`, `actions/attachmentsPins.js` (novo), `chat/pinnedBar.js`, `ui/overlays/pins.js`, `messagesView.js`, `chatScreen.js`, `appFlow.js`, testes | Foto/PDF fixados aparecem na barra e na folha sem exibir nome; "Ir para" rola até o anexo; desafixar e excluir limpam referência; notas fixadas e `pinned_messages`/sync sem regressão |
| **F4 — Avatares na lista** | Corrigir `chatsScreen.js` (métodos inexistentes + `appearances` não declarada); carregar/apresentar fotos de perfil na lista de conversas; coordenar revogação de URLs no logout | `screens/chatsScreen.js`, `actions/chatAppearance.js`, `main.js`, testes | Foto de perfil aparece na lista ao abrir o app **sem entrar em nenhum chat**; trocar foto em um chat atualiza a lista imediatamente; fallback com inicial preservado; logout não deixa `blob:` obsoleto |
| **F5 — Ações em lote e polimento** | Decidir B1/B2 (§6.4); implementar seleção de anexos se aprovada; ações de renomear/excluir/fixar também no visualizador e na biblioteca com foco/rolagem e teclado preservados | `messagesView.js`, `chatScreen.js`, `appFlow.js`, `ui/overlays/attachments.js`, `attachmentViewer.js`, `index.html`, `screens.css` | Sem regressão de paginação, rolagem, notas fixadas, encaminhamento, compartilhamento Markdown puro e teclado |
| **F6 — Testes e validação física** | `npm test`, `npm run check:imports`, `git diff --check`; build APK e instalação via ADB (**confirmar porta antes de usar**, última conhecida `192.168.0.6:46737`) | `tests/*.test.mjs` | 100% dos testes verdes; Galaxy A05: nome oculto, foto e PDF abrem, renomear/excluir/fixar funcionam, avatar aparece na lista, persistência após reinício, perfil/fundo/biblioteca/Markdown/fixadas intactos |
| **F7 — Documentação e entrega** | Atualizar `TODO.md`/diagnóstico com resultados; `git commit`/`git push` **somente se pedido** | `TODO.md`, `DIAGNOSTICO_ANEXOS_E_AVATARES.md` | Nenhum commit/push sem autorização explícita; nenhum secrets/keystore/`config.js`; migrations `0003`/`0004` e F7.7/F7.8 continuam bloqueados |

---

## 9. Guardrails e invariantes a preservar

- **Nunca** gravar bytes, `blob:`, `storagePath` ou nome de arquivo em `messages[].content`, `localStorage`, `nomande.data` ou outbox. `content` permanece Markdown puro.
- **Não** desfazer as correções de foto de perfil/fundo (F7.13–F7.15); **não** alterar `joinPath()` sem evidência nova.
- **Manter** até o fim dos testes: logs `[nomande][media]`, `globalThis.__nomandeMediaDebug`, "Diagnosticar armazenamento (teste)" e "Ver último erro de importação" (a instrumentação temporária de `DISMISS:`/`showToast`/`popstate` já foi removida no commit `c00ed5d`).
- Anexos continuam sendo itens próprios recuperados por ID, com `blob:` temporário sob demanda e revogação; não carregar todos os anexos de uma vez.
- Preservar notas fixadas, encaminhamento, paginação/rolagem e biblioteca; sem refatorações gerais.
- **Não aplicar** `0003_pinned_messages.sql` nem `0004_chat_media.sql` sem revisão, backup e autorização explícita; confirmar `0003` antes de `0004`.
- Sem `git commit` ou `git push` sem pedido explícito; sem secrets, keystore ou `config.js`.

---

## 10. Decisões abertas para confirmação antes de implementar

1. **Fixar anexos:** aceita guardar as fixações de fotos/PDFs **apenas localmente no aparelho** (Opção B, sem migration), ou é requisito que sincronizem entre dispositivos (o que dependerá de F7.7 + migration autorizada)?
2. **Ocultar nomes:** aplicar a ocultação em **todas** as superfícies (timeline, biblioteca, visualizador e folha de aparência) ou só na timeline/visualizador? O nome editado continua visível **somente** no modal de renomear — confirmado?
3. **Renomear:** o campo deve editar só a parte sem extensão (mantendo `.jpg`/`.pdf` automático), ou o usuário digita o nome completo e o app valida/reaplica a extensão real?
4. **Excluir anexo usado como foto de perfil ou fundo:** restaurar automaticamente o padrão (recomendado) ou impedir a exclusão até que outro arquivo seja escolhido?
5. **Seleção em lote:** modo separado "Selecionar arquivos" (B1, recomendado) ou seleção mista com filtros por tipo (B2)?

---

## 11. Implementação e resultados (Fases 0–11, 26–30/12/2026)

**Decisões confirmadas na execução:** Opção B (fixações locais em `attachments/pinned_attachments.json`, namespace `pin-att-<attachmentId>`); ocultação de nomes em todas as superfícies, com `originalName` editável somente no formulário "Renomear arquivo"; a extensão real derivada dos bytes é reaplicada automaticamente; exclusão de anexo usado como perfil/fundo restaura o padrão após confirmação; modo separado "Selecionar arquivos" (B1).

**Arquivos principais alterados/criados:**
- `src-tauri/dist/js/core/media/localFileStore.js`: `renameAttachment`, `deleteAttachment`, `getPinnedAttachments`, `savePinnedAttachments`, `safeStoragePath` e limpeza de referências de `appearance.json`/`pinned_attachments.json`.
- `src-tauri/dist/js/core/media/attachmentUrls.js`: `revokeAttachmentUrl` seletivo por ID.
- `src-tauri/dist/js/actions/chatAttachments.js`, `chatAppearance.js`, `attachmentsPins.js` (novo), `src-tauri/dist/js/ui/overlays/attachmentActions.js` (novo), `appFlow.js`, `chat/pinnedBar.js`, `ui/overlays/pins.js`, `ui/overlays/attachments.js`, `attachmentViewer.js`, `appearanceSheet.js`, `screens/chatsScreen.js`, `screens/chatScreen.js`, `screens/chat/messagesView.js`, `index.html`, `css/screens.css`, `main.js`.
- Ajuste final pedido pelo usuário: remoção do card textual `.attachment-card-compact` / `Foto •` em `messagesView.js` e `screens.css`, deixando só a miniatura/botão com retângulo.
- Testes: `tests/attachment-display.test.mjs`, `tests/attachment-management.test.mjs` (novo, 7 subtests), `tests/ui-flows.test.mjs`, `tests/helpers/mockTauri.mjs` (novo).

**Automação:** `npm test` **115/115**; `npm run check:imports` **88 arquivos / 0 violações**; `git diff --check` limpo.

**Validação física (Galaxy A05, `192.168.0.6:38471`):** APK release (`npm run tauri -- android build --apk --target aarch64`) instalado com `adb install -r` sobre assinatura idêntica (`f3af4558…`), preservando dados. Confirmado no aparelho:
- Timeline da conversa `Kkkk` (4 fotos + 1 PDF) sem nomes originais e sem `Foto •`; itens identificados por `Abrir foto`/`Abrir PDF`.
- Visualizador de foto (`Foto`, `Renomear`, `Fixar`, `Excluir`, `Mais ações`, `Fechar visualizador`) e PDF no visualizador nativo (Google Docs).
- Toque longo abrindo `Foto · Gerenciar arquivo` / `PDF · Gerenciar arquivo` com `Abrir`, `Renomear arquivo`, `Fixar/Desafixar arquivo`, `Excluir arquivo`, `Voltar`.
- Renomeação de foto persistida (`validacao_foto.jpg`) e restaurada (`imagem.jpg`); overlay de PDF preenchido com `documento.pdf`; persistência de PDF coberta headless.
- Fixar foto e PDF → barra `2 notas fixadas; abrir lista` + chips `Ir para anexo fixado: PDF`/`Foto`, folha `Fixadas (0 notas · 2 arquivos)`, navegação até o PDF e desafixação com estado restaurado (0 fixações).
- Biblioteca `Todos (5) / Fotos (4) / PDFs (1)`, rótulos `Foto · <tamanho>` / `PDF · <tamanho>`; composer `Escrever`, `Prévia`, `Anexar arquivo`, `Enviar` íntegros.
- Lista de conversas com foto de perfil visível sem abrir chat (215 cores quantizadas no avatar de `Kkkk` vs 17 no fallback).

**Limitações e pendências:**
- Para não alterar dados reais do usuário, não foram executados no aparelho: exclusão de fotos/PDFs e de perfil/fundo, troca de foto de perfil e logout, edição/envio/encaminhamento/compartilhamento de notas. Todos esses caminhos são cobertos pela suíte headless (115/115).
- Fixações de anexos são locais ao dispositivo; sincronização entre aparelhos depende de F7.7/F7.8 e migration autorizada (`0003_pinned_messages.sql`, `0004_chat_media.sql`), que permanecem bloqueadas.
- A instrumentação `[nomande][media]`, `globalThis.__nomandeMediaDebug`, "Diagnosticar armazenamento (teste)" e "Ver último erro de importação" foi preservada conforme guardrail. Logs `BuildConfig.DEBUG` não aparecem no APK release.
- Nenhum commit/push realizado; nenhum segredo, keystore ou `config.js` adicionado ao repositório.
