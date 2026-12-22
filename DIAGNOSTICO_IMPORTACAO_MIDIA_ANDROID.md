# Diagnóstico — importação de fotos/PDFs no Android (Feature 7)

Data: 2026-12-22  
Branch: `main`  
Último commit: `3770cb5` (`fix: instrumentar importacao de midia e endurecer FS no Android`)  
Dispositivo de teste: Samsung Galaxy A05 (`SM_A055M`, Android 15), pacote `com.nomande.app`, ADB `192.168.0.6:41011`.

## Resumo (estado atual)

**O pipeline de importação/cópia privada funciona no aparelho real.**  
**O que ainda não funciona:** fotos e PDFs importados como anexos **não aparecem no chat como notas/cartões** na timeline.

Evidência nova (validação física, 2026-12-22, APK instrumentado):

- ✅ **Mudar fundo do chat funciona** (imagem do aparelho).
- ✅ **Mudar foto de perfil do chat funciona** (imagem do aparelho).
- ❌ **Fotos e PDFs importados como anexos não ficam à mostra no chat** (usuário: “não ficam amostra no chat, me refiro elas enquanto notas”).

Isso separa o problema em duas camadas:

1. **Pipeline de importação/armazenamento local (OK para imagem):** seleção nativa → leitura do `content://` → validação por assinatura → mkdir/write no armazenamento privado → manifesto/appearance atualizados.
2. **Exibição de anexos como “notas” na timeline do chat (quebrada/pendente):** o registro salvo não aparece como card na conversa após a importação (ou não é lido/renderizado no fluxo esperado).

## O que essa evidência elimina (hipóteses improváveis)

Como avatar/fundo funcionam no mesmo aparelho/build, fica improvável que a causa principal seja:

- `plugin:dialog|open` não retornar referência utilizável.
- falha geral ao ler URI `content://` do Photo Picker/SAF.
- falha geral de permissão/escopo do FS para `$APPLOCALDATA/nomande/**/*`.
- `joinPath()` gerando caminho relativo (corrigido na F7.14 e agora validado indiretamente pelo fluxo de aparência).
- validação por assinatura rejeitando imagem válida.
- `mkdir`/`write_file`/manifesto inviáveis no armazenamento privado.

Observação: avatar/fundo validaram **imagem**. PDF como anexo ainda precisa confirmação específica de leitura/validação/exibição; mas o sintoma reportado inclui “fotos e os pdfs”.

## O que permanece em aberto (foco atual)

O problema provável está após o `store.save()` do anexo, no contrato entre:

- `actions.chatAttachments.importSelected()` (salva e dispara refresh)
- `chatScreen.refreshAttachments()/loadAttachments()` (lê e decide re-render)
- `messagesView.render()` / `renderAttachment()` (desenha o card)
- navegação/overlay (`attachMenu` → `chat`) e timing de refresh

## Fluxo relevante

### Importação (action) — salva e tenta atualizar UI

`src-tauri/dist/js/actions/chatAttachments.js`

```js
const record = await store.save({ userId, chatId, bytes, originalName: picked.name, ...validated, ctx });
logMedia(ctx, "store.saved", { id: record?.id, storagePath: record?.storagePath, sizeBytes: record?.sizeBytes });
showToast(kind === "pdf" ? "PDF importado." : "Imagem importada.");
try {
  await onImported?.(record);
  logMedia(ctx, "ui.refreshed", { id: record?.id });
} catch (error) {
  logMedia(ctx, "ui.refresh_failed", { message: error?.message || String(error) }, "error");
  // A importação já foi persistida; a UI será atualizada no próximo refresh.
}
```

Pontos:
- Se o usuário viu toast de importado, o save provavelmente concluiu.
- Mesmo que o refresh falhe, o registro deveria existir no manifesto e aparecer em reentrada/listagem.
- Com a instrumentação nova, o log `store.saved` / `ui.refreshed` / `ui.refresh_failed` confirma essa etapa.

### Wiring (main)

`src-tauri/dist/js/main.js`

```js
actions.chatAttachments = createAttachmentActions({
  picker: filePicker,
  validator: { validate: validateMedia },
  store: localFileStore,
  getUserId: () => currentUid,
  getChatId: () => nav.current().params?.chatId || null,
  onImported: async record => {
    await screens.chat?.refreshAttachments?.({ preserveScroll: true });
    await screens.chats?.refreshAppearance?.(record?.chatId);
  },
});
```

Risco a confirmar: `getChatId()` depende de `nav.current().params?.chatId` no momento da importação.

### UI do menu de anexos

`src-tauri/dist/js/ui/overlays/attachments.js`

```js
function choose(kind, event, chatId) {
  Promise.resolve(actions.chatAttachments.importSelected(kind))
    .catch(() => {
      // A action já mostra o erro ao usuário; aqui só garantimos o retorno.
    })
    .finally(() => nav.dispatch(event, { chatId }));
}
```

- O import é disparado e, ao final, navega com `importImage/importPdf` para o estado `chat`.
- `chatId` é capturado no `onEnter` (`attachChatId`), mas `importSelected()` usa `getChatId()` interno (não recebe o `chatId` capturado).

### Carregamento/renderização no chat

`src-tauri/dist/js/screens/chatScreen.js`

```js
async function loadAttachments() {
  let loaded = [];
  if (chatId) {
    try {
      loaded = await actions.chatAttachments.list(chatId);
    } catch {
      loaded = [];
    }
  }
  if (!Array.isArray(loaded)) loaded = [];
  const changed = !sameAttachments(attachments, loaded);
  attachments = loaded;
  return changed;
}

async function refreshAttachments(options = {}) {
  const changed = await loadAttachments();
  // Evita redesenhar sem necessidade...
  if (changed) renderMessages(options);
}
```

Observações:
- `sameAttachments()` compara `size_bytes/created_at` (snake_case), mas o store salva `sizeBytes/createdAt` (camelCase). Isso não impede o primeiro render (mudança de length), mas é inconsistência de contrato.
- `onEnter()` chama `renderMessages()` e depois `refreshAttachments({ preserveScroll: true })`.
- O chat usa `attachments` em memória; não há persistência dos anexos no storage de mensagens.

### Render da timeline

`src-tauri/dist/js/screens/chat/messagesView.js`

```js
const attachments = Array.isArray(input?.attachments) ? input.attachments : [];
const merged = [...messages.map(...), ...attachments.map((attachment, index) => ({ ...attachment, type: "attachment", _order: messages.length + index }))];
// Sem anexos, mantém a ordem original das notas...
if (attachments.length === 0) return merged;
merged.sort((a, b) => {
  const ta = Date.parse(itemTime(a)) || 0;
  const tb = Date.parse(itemTime(b)) || 0;
  if (ta !== tb) return ta - tb;
  return a._order - b._order;
});
```

E o card:

```js
function renderAttachment(item) {
  const kind = item.kind === "image" ? "image" : "pdf";
  return `
    <div class="message-bubble own attachment-bubble" data-attachment-id="..." data-attachment-kind="...">
      <div class="attachment-card"> ... ${name} ... ${label} ${size} ... </div>
      <div class="message-meta"><span class="message-time">${formatTime(itemTime(item))}</span></div>
    </div>`;
}
```

Observações:
- A timeline só mostra anexos se `list()` retornar itens e `renderMessages()` receber `attachments`.
- O anexo é renderizado como bolha/card (não como texto Markdown em `messages[]`), o que é compatível com a regra “`messages[].content` permanece Markdown puro”.
- Para o usuário isso equivale a “aparecer no chat como nota/item”, mas tecnicamente é um card de anexo separado.

## Hipóteses principais (ordenadas pelo novo sintoma)

1. **A importação do anexo salva, mas o refresh da timeline não exibe o item.**
   - `onImported` chama `refreshAttachments`, mas pode haver condição de corrida com a navegação `attachMenu -> chat` (`onEnter` também carrega). Precisa confirmar pelos logs `store.saved` / `ui.refreshed`.

2. **`list()` não retorna o anexo recém-salvo no contexto do chat.**
   - Diferença de `chatId`/`userId` entre save e list; ou leitura de manifesto falhando após escrita (menos provável porque aparência funciona e save atualiza memória).

3. **Anexo é salvo com metadados em formato que não bate com a renderização/filtro.**
   - Campos esperados pela UI: `id`, `kind`, `originalName`, `sizeBytes`, `createdAt/created_at`. O store salva esses campos; parece ok. `sameAttachments` usa campos snake_case (inconsistência menor).

4. **O item entra na lista mas não aparece visualmente.**
   - CSS/posição/overflow/ordenação; improvável, mas verificável com contagem de `.attachment-bubble` no DOM.

5. **PDF específico falha antes do save, imagem salva mas não renderiza.**
   - Usuário reportou fotos e PDFs; avatar/fundo confirmam imagem. É preciso separar: toast “PDF importado.” apareceu? há log `store.saved` para PDF?

## Instrumentação disponível (build já instalada)

A build `3770cb5` instalada no aparelho inclui diagnóstico:

- Console/log: `[nomande][media][<id>][<etapa>] ...`
- Estado global: `globalThis.__nomandeMediaDebug` (`lastImport`, `lastError`, `logs`)
- Menu de anexos:
  - **Diagnosticar armazenamento (teste)**: probe write/read/remove em `$APPLOCALDATA/nomande/...`
  - **Ver último erro de importação**: mostra etapa/mensagem do último erro
- Toast de falha: `Importação falhou (<etapa>): <mensagem>` (8s)

Etapas esperadas no sucesso de anexo:
`start -> precondition.ok -> picker.open/result/normalized -> read.start/done -> validate.start/ok -> store.paths/mkdir/write/manifest -> store.saved -> ui.refreshed -> done`

## O que coletar no próximo teste físico (mínimo)

1. Abrir conversa de teste.
2. Importar **uma foto** pelo menu de anexos.
3. Observar se apareceu toast “Imagem importada.”.
4. Se não aparecer card no chat, abrir menu de anexos → **Ver último erro de importação**.
5. Capturar `globalThis.__nomandeMediaDebug.lastImport`/`lastError` (via inspeção WebView) e/ou `adb logcat` filtrando `nomande`.
6. Repetir com **um PDF**.
7. Abrir **Arquivos da conversa** (biblioteca) e verificar se o item está listado.
8. Reabrir a conversa/app e verificar persistência.

Isso responde rapidamente:
- save aconteceu? (`store.saved`)
- refresh rodou? (`ui.refreshed`/`ui.refresh_failed`)
- item está no manifesto/lista? (biblioteca)
- falha é de exibição na timeline ou de persistência/listagem.

## Arquivos relevantes

- `src-tauri/dist/js/actions/chatAttachments.js` — importação, toast, refresh, diagnóstico
- `src-tauri/dist/js/core/media/filePicker.js` — picker SAF/dialog + leitura
- `src-tauri/dist/js/core/media/localFs.js` — read/write/mkdir/exists/remove com fallback
- `src-tauri/dist/js/core/media/localFileStore.js` — baseDir/joinPath/manifest/save/list
- `src-tauri/dist/js/core/media/mediaValidator.js` — validação por assinatura
- `src-tauri/dist/js/core/media/mediaDebug.js` — logs por tentativa
- `src-tauri/dist/js/ui/overlays/attachments.js` — menu anexos/biblioteca/diagnóstico
- `src-tauri/dist/js/screens/chatScreen.js` — load/refresh/render de anexos
- `src-tauri/dist/js/screens/chat/messagesView.js` — merge/render de cards de anexo
- `src-tauri/dist/js/main.js` — wiring de actions/screens
- `src-tauri/dist/js/flows/appFlow.js` — transição `attachMenu -> chat`
- `src-tauri/capabilities/default.json` — permissões FS/dialog
- `tests/ui-flows.test.mjs` — cobertura headless (não reproduz Android real)

## Conclusão prática

A falha original de importação no Android (path/protocolo FS/SAF) foi mitigada para o fluxo de imagem: **perfil/fundo funcionam no aparelho**. O problema remanescente está no **caminho de anexos como itens da conversa** (não aparecem na timeline). O próximo passo é usar a instrumentação já instalada para confirmar se o anexo foi salvo (`store.saved`) e se a UI foi atualizada (`ui.refreshed`), então corrigir a causa comprovada (listagem, refresh, render ou navegação).
