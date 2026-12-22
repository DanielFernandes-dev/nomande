# Diagnóstico — importação de fotos/PDFs no Android (Feature 7)

Data: 2026-12-22  
Branch: `main` (local com alterações não commitadas da F7.14)  
Dispositivo de teste: Samsung Galaxy A05 (`SM_A055M`, Android 15), pacote `com.nomande.app`.

## Resumo

As funções novas de mídia **ainda não importam arquivos no aparelho**:

- foto de perfil da conversa;
- fundo da conversa;
- anexo de imagem;
- anexo de PDF.

O seletor nativo (Photo Picker/SAF) abre e o usuário consegue selecionar o arquivo, mas ao confirmar a seleção nada é importado. A folha volta ao estado anterior/vazio.

Isso afeta todas as funções que dependem de copiar um arquivo externo para o armazenamento privado do app.

## Histórico

### Estado observado antes da F7.13

- Build com F7 instalada abria os botões de foto/fundo/arquivos.
- Photo Picker/SAF abria.
- Após selecionar 1 foto e tocar “Concluir”, a folha voltava com:
  - avatar/fundo vazio (`K`, “Nenhuma imagem importada nesta conversa.”);
  - botão “Remover foto” desabilitado.
- O toast de erro some rápido (~2,5 s), o que dificulta ver a causa no aparelho.

### F7.13 (`177fd8a`, commitado/push)

Correções aplicadas:

- leitura binária via `plugin:fs|read_file` passou a aceitar `ArrayBuffer` (Tauri 2);
- escrita passou a usar `plugin:fs|write_file` com body binário + header `path`;
- validação passou a inferir tipo por assinatura quando o URI/nome não tem extensão;
- normalização do retorno do dialog.

Resultado: **ainda falhou no aparelho**.

### F7.14 (local, não commitado)

Diagnóstico adicional:

- `joinPath()` removia a barra inicial de todos os segmentos.
- `baseDir()` retorna caminho absoluto no Android (`/data/user/0/com.nomande.app/files`).
- O path final virava relativo (`data/user/0/.../nomande/...`), quebrando `mkdir/read_file/write_file`.

Correção aplicada localmente:

- `joinPath()` passou a preservar a raiz absoluta do primeiro segmento (`/data/...`, `C:/...`).
- teste headless passou a exigir caminho absoluto no mock Android.
- action passou a logar `console.error("[nomande] Falha ao importar arquivo:", error)`.

Build release gerado e instalado via `adb install -r` no `SM_A055M` (porta `192.168.0.6:41011`).  
Resultado: **ainda não importa fotos/PDFs**.

## O que já foi validado em testes

- `npm test`: 104/104 passando.
- `npm run check:imports`: 83 arquivos, 0 violações.

Importante: os testes são headless e usam mock de `__TAURI__`. Eles **não validam** o comportamento real do Photo Picker/SAF/FS no Android.

## Fluxo atual (código)

### 1) UI dispara importação

`src-tauri/dist/js/ui/overlays/attachments.js` (anexos do chat):

```js
function choose(kind, event, chatId) {
  Promise.resolve(actions.chatAttachments.importSelected(kind))
    .catch(() => {
      // A action já mostra o erro ao usuário; aqui só garantimos o retorno.
    })
    .finally(() => nav.dispatch(event, { chatId }));
}
```

`src-tauri/dist/js/ui/appearanceSheet.js` (foto/fundo):

```js
sheet.querySelector("[data-device]")?.addEventListener("click", async () => {
  sheet.innerHTML = `<div class="appearance-busy">Abrindo seletor de arquivos…</div>`;
  try {
    const record = await state.onDevice?.();
    if (record?.id) state.draft = { type: "attachment", attachmentId: record.id };
  } catch {
    // A action de importação já mostrou o motivo ao usuário.
  }
  await render();
});
```

`src-tauri/dist/js/ui/overlays/appearance.js`:

```js
onDevice: () => actions.chatAttachments.importSelected("image"),
```

### 2) Action importa

`src-tauri/dist/js/actions/chatAttachments.js`:

```js
async function importSelected(kind) {
  const chatId = getChatId?.();
  const userId = getUserId?.();
  if (!chatId || !userId) {
    showToast("Abra uma conversa antes de anexar arquivos.");
    return null;
  }

  let picked;
  try {
    picked = await picker.pick(kind);
  } catch {
    showToast("Não foi possível abrir o seletor de arquivos.");
    return null;
  }
  if (!picked) return null;

  try {
    const bytes = await picker.read(picked);
    const validated = validator.validate({
      name: picked.name,
      mimeType: picked.mimeType,
      size: picked.size,
      bytes,
    });
    const record = await store.save({
      userId,
      chatId,
      bytes,
      originalName: picked.name,
      ...validated,
    });
    showToast(kind === "pdf" ? "PDF importado." : "Imagem importada.");
    try {
      await onImported?.(record);
    } catch {
      // A importação já foi persistida; a UI será atualizada no próximo refresh.
    }
    return record;
  } catch (error) {
    console.error("[nomande] Falha ao importar arquivo:", error);
    showToast(error?.message || "Não foi possível importar o arquivo.");
    return null;
  }
}
```

Observação: a causa real depende do `error.message`/console. No aparelho, o toast some rápido e não temos o console webview capturado nesse fluxo.

### 3) Picker (dialog + leitura)

`src-tauri/dist/js/core/media/filePicker.js`:

```js
const ACCEPT = Object.freeze({
  image: "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp",
  pdf: "application/pdf,.pdf",
});

function normalizeNativeSelection(selected) {
  if (selected == null) return null;
  const value = Array.isArray(selected) ? selected[0] : selected;
  if (value == null) return null;
  if (typeof value === "string") return { path: value, name: baseName(value) };
  if (typeof value === "object") {
    const path = value.path || value.file || value.uri || value.url || "";
    if (!path) return null;
    return {
      path: String(path),
      name: String(value.name || baseName(path)),
      mimeType: String(value.mimeType || value.mime_type || ""),
      size: Number.isFinite(Number(value.size)) ? Number(value.size) : null,
    };
  }
  return null;
}

async function pick(kind) {
  const run = invoke();
  if (typeof run !== "function") return pickWithInput(kind);

  const selected = await run("plugin:dialog|open", {
    options: {
      title: kind === "pdf" ? "Selecionar documento PDF" : "Selecionar imagem",
      multiple: false,
      directory: false,
      filters: PICKER_FILTERS[kind] || [],
    },
  });
  const normalized = normalizeNativeSelection(selected);
  if (!normalized) return null;
  const name = normalized.name || (kind === "pdf" ? "documento.pdf" : "imagem");
  return {
    source: "native",
    path: normalized.path,
    name,
    mimeType: normalized.mimeType || mimeFromName(name),
    size: normalized.size ?? null,
  };
}

async function read(picked) {
  if (!picked) return new Uint8Array(0);
  if (picked.source === "file" && picked.file) {
    return new Uint8Array(await picked.file.arrayBuffer());
  }
  if (typeof localFs?.readBytes === "function") {
    return toBytes(await localFs.readBytes(picked.path));
  }
  if (typeof store?.readBytes === "function") return toBytes(await store.readBytes(picked.path));
  return new Uint8Array(0);
}
```

Pontos em aberto:

- O formato real retornado pelo `plugin:dialog|open` no Android pode não ser o esperado.
- `fileAccessMode: "copy"` foi removido no código atual (era ignorado no Android segundo docs do plugin), mas isso não resolve o problema por si só.
- A leitura depende de `localFs.readBytes(path)` aceitar o caminho/URI retornado.

### 4) Leitura/escrita FS

`src-tauri/dist/js/core/media/localFs.js`:

```js
export function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(0);
}

export function createLocalFs() {
  async function readBytes(path) {
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.readFile === "function") {
      return toBytes(await fs.readFile(String(path)));
    }
    const run = invoke();
    if (typeof run !== "function") return new Uint8Array(0);
    return toBytes(await run("plugin:fs|read_file", { path: String(path) }));
  }

  async function writeBytes(path, bytes) {
    const data = toBytes(bytes);
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.writeFile === "function") {
      return fs.writeFile(String(path), data);
    }
    const run = invoke();
    if (typeof run !== "function") return;
    return run("plugin:fs|write_file", data, {
      headers: { path: encodeURIComponent(String(path)) },
    });
  }

  return { readBytes, writeBytes };
}
```

Pontos em aberto:

- No device real, `__TAURI__.fs` pode existir mas ter comportamento diferente do esperado.
- `readFile` do plugin FS no Android suporta `content://` via implementação nativa, mas isso depende do formato exato do path/URI e de como o WebView/Tauri passa o argumento.
- O fallback de `writeBytes` usa header `path` (formato esperado pelo plugin FS v2).

### 5) Store local (destino privado)

`src-tauri/dist/js/core/media/localFileStore.js` (partes relevantes):

```js
function joinPath(...parts) {
  const clean = parts
    .map(part => String(part ?? "").replace(/\\/g, "/"))
    .filter(part => part.length > 0);
  if (clean.length === 0) return "";
  // Preserva raiz absoluta do primeiro segmento (/data/... no Android, C:/... no Windows).
  const first = clean[0].replace(/\/+$/g, "");
  const rest = clean.slice(1).map(part => part.replace(/^\/+|\/+$/g, "")).filter(Boolean);
  return [first, ...rest].join("/");
}

async function baseDir() {
  const pathApi = globalThis.__TAURI__?.path;
  if (typeof pathApi?.appLocalDataDir === "function") {
    return pathApi.appLocalDataDir();
  }
  return "nomande-local";
}

async function ensureDir(userId, chatId) {
  const run = invoke();
  if (typeof run !== "function") return;
  const base = await baseDir();
  const dir = joinPath(
    base,
    "nomande",
    "users",
    safeSegment(userId),
    "chats",
    safeSegment(chatId),
    "attachments"
  );
  await run("plugin:fs|mkdir", { path: dir, recursive: true });
}

async function save({ userId, chatId, bytes, ext, mimeType, sizeBytes, originalName, kind }) {
  // ... valida limites ...
  await ensureDir(owner, chatId);

  const id = `att_${uid()}`;
  const storagePath = `users/${safeSegment(owner)}/chats/${safeSegment(chatId)}/attachments/${id}.${ext}`;
  // ...
  const base = await baseDir();
  const absolutePath = joinPath(base, "nomande", storagePath);
  if (typeof run === "function") {
    await localFs.writeBytes(absolutePath, data);
  }
  fileMemory.set(absolutePath, data);
  records.push(record);
  await writeManifest(owner, chatId, records);
  return record;
}
```

Pontos em aberto:

- `appLocalDataDir()` pode retornar path com trailing slash ou formato inesperado.
- `mkdir`/`write_file` podem falhar por permissão/caminho no device real.
- `localFs.writeBytes()` usa `__TAURI__.fs.writeFile` quando disponível; esse caminho pode se comportar diferente do fallback de invoke.

### 6) Validação

`src-tauri/dist/js/core/media/mediaValidator.js` (partes relevantes):

```js
const TYPES = Object.freeze({
  jpg: { kind: "image", signature: "jpeg", mime: "image/jpeg", limit: MEDIA_LIMITS.imageBytes },
  jpeg: { kind: "image", signature: "jpeg", mime: "image/jpeg", limit: MEDIA_LIMITS.imageBytes },
  png: { kind: "image", signature: "png", mime: "image/png", limit: MEDIA_LIMITS.imageBytes },
  webp: { kind: "image", signature: "webp", mime: "image/webp", limit: MEDIA_LIMITS.imageBytes },
  pdf: { kind: "pdf", signature: "pdf", mime: "application/pdf", limit: MEDIA_LIMITS.pdfBytes },
});

export function validateMedia({ name = "", mimeType = "", size = null, bytes = null } = {}) {
  const ext = extensionFromName(name);
  const typeByExt = ext ? TYPES[ext] : null;
  if (ext && !typeByExt) {
    throw new Error("Tipo não suportado. Use JPEG, PNG, WebP ou PDF.");
  }

  const data = byteArray(bytes);
  const signature = detectSignature(data);
  if (!signature) {
    throw new Error("O conteúdo do arquivo não corresponde a uma imagem ou PDF suportado.");
  }

  if (typeByExt && signature !== typeByExt.signature) {
    throw new Error("O conteúdo do arquivo não corresponde ao tipo informado.");
  }

  const resolved = typeByExt
    ? { ...typeByExt, ext }
    : SIGNATURE_TO_TYPE[signature];
  if (!resolved) {
    throw new Error("Tipo não suportado. Use JPEG, PNG, WebP ou PDF.");
  }

  const declaredMime = normalizeMime(mimeType);
  if (declaredMime && declaredMime !== resolved.mime) {
    throw new Error("O tipo informado pelo aparelho não corresponde ao arquivo.");
  }
  // ... limite de tamanho ...
}
```

Pontos em aberto:

- Se a leitura retornar bytes vazios/errados, cai aqui.
- Se o picker retornar MIME incompatível, cai aqui.
- Para nome sem extensão, a assinatura deveria salvar (foi a intenção da F7.13).

## Wiring/composição

`src-tauri/dist/js/main.js`:

```js
const localFs = createLocalFs();
const localFileStore = createLocalFileStore({ getUserId: () => currentUid, fs: localFs });
const filePicker = createFilePicker({ store: localFileStore, fs: localFs });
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
actions.chatAppearance = createChatAppearanceActions({
  store: localFileStore,
  getUserId: () => currentUid,
  onChanged: () => {
    const chatId = nav.current().params?.chatId || null;
    screens.chat?.refreshAppearance?.();
    screens.chats?.refreshAppearance?.(chatId);
  },
  importImage: () => actions.chatAttachments.importSelected("image"),
});
```

## Configuração Tauri relevante

`src-tauri/tauri.conf.json`:

```json
"app": {
  "withGlobalTauri": true,
  "security": {
    "csp": "default-src 'self'; img-src 'self' data: blob: asset: https:; media-src 'self' blob: asset:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' ipc: http://ipc.localhost https://*.supabase.co wss://*.supabase.co"
  }
}
```

`src-tauri/capabilities/default.json`:

```json
{
  "identifier": "default",
  "windows": ["main"],
  "permissions": [
    "core:default",
    "core:path:default",
    "dialog:default",
    "deep-link:default",
    "opener:default",
    "keyring-store:default",
    "share:default",
    "fs:default",
    "fs:allow-read-file",
    {
      "identifier": "fs:allow-write-file",
      "allow": [{ "path": "$APPLOCALDATA/nomande/**/*" }]
    },
    {
      "identifier": "fs:allow-mkdir",
      "allow": [{ "path": "$APPLOCALDATA/nomande/**/*" }]
    }
  ]
}
```

`src-tauri/src/lib.rs`:

```rust
pub fn run() {
    let builder = tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_share::init())
        .plugin(tauri_plugin_keyring_store::init());
    ...
}
```

`src-tauri/Cargo.toml` inclui `tauri-plugin-dialog = "2"` e `tauri-plugin-fs = "2"`.

## Hipóteses principais (para investigar separadamente)

1. **`plugin:dialog|open` retorna formato não tratado no Android real**  
   Ex.: objeto/shape diferente, array em algum caso, URI em campo inesperado, ou string vazia.

2. **Leitura do URI `content://` falha no device**  
   `__TAURI__.fs.readFile(path)` pode não aceitar o URI retornado pelo picker; ou o invoke cru de `plugin:fs|read_file` pode falhar para esse URI específico. O plugin FS Android suporta content URI internamente, mas o formato/encoding do argumento pode estar incompatível.

3. **`mkdir`/`write_file` no destino privado falha no device**  
   Mesmo com `joinPath` corrigido, pode haver problema de permissão/escopo/path real (`appLocalDataDir()` retornando valor com formato inesperado), ou o plugin exigindo caminho em formato específico.

4. **`__TAURI__.fs.writeFile`/`readFile` existe mas falha silenciosamente/lança erro diferente**  
   O código prefere a API oficial (`__TAURI__.fs`) antes do fallback invoke. Pode valer testar forçando só invoke ou só API oficial.

5. **Validação rejeita por MIME declarado vazio/conflitante**  
   Pouco provável após F7.13, mas possível se o picker fornecer MIME inesperado.

6. **O erro real está sendo engolido pelo toast curto**  
   Hoje só há `console.error` + toast de 2,5s. Sem capturar console/webview logs, a causa exata fica invisível.

## Pontos práticos para depurar no aparelho

- Capturar console da WebView (Chrome inspect / `adb logcat` com mensagens JS) para ver `[nomande] Falha ao importar arquivo: ...`.
- Exibir temporariamente `error.message + error.stack` na UI (toast longo ou modal de debug).
- Testar isoladamente:
  - retorno do `plugin:dialog|open` (logar JSON do valor selecionado);
  - leitura de bytes do URI selecionado (tamanho/primeiros bytes);
  - `appLocalDataDir()` real;
  - `mkdir` + `write_file` de um arquivo pequeno em `$APPLOCALDATA/nomande/...`.
- Confirmar se o URI selecionado começa com `content://` e se o plugin FS consegue lê-lo diretamente.
- Testar com `__TAURI__.fs.readFile` desabilitado (forçar fallback invoke) e vice-versa.

## Arquivos mais relevantes

- `src-tauri/dist/js/core/media/filePicker.js`
- `src-tauri/dist/js/core/media/localFs.js`
- `src-tauri/dist/js/core/media/localFileStore.js`
- `src-tauri/dist/js/core/media/mediaValidator.js`
- `src-tauri/dist/js/actions/chatAttachments.js`
- `src-tauri/dist/js/ui/appearanceSheet.js`
- `src-tauri/dist/js/ui/overlays/appearance.js`
- `src-tauri/dist/js/ui/overlays/attachments.js`
- `src-tauri/dist/js/main.js`
- `src-tauri/capabilities/default.json`
- `src-tauri/tauri.conf.json`
- `src-tauri/src/lib.rs`
- `src-tauri/Cargo.toml`
- `tests/ui-flows.test.mjs`

## Observação importante

O ambiente de teste headless passou, mas ele não reproduz o Android real. O problema atual precisa de diagnóstico com o runtime Tauri/Android real (Photo Picker + `content://` + FS plugin + permissões + path real do app).
