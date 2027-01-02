# Diagnóstico — abertura de PDF no Android (Nômade)

**Data:** 31/12/2026
**Base analisada:** `main` em `d9e2b7c` (`feat: gerenciar anexos e corrigir fotos de perfil na lista de conversas`); correções implementadas sobre `46dfe00`
**Natureza:** varredura somente leitura do código-fonte e dos artefatos gerados pelo build (Tauri 2.13.0 / Android 15, Samsung Galaxy A05), seguida da implementação das correções abaixo
**Escopo:** caminho completo de abertura de anexos PDF (UI → ações → IPC Rust → plugin Kotlin → FileProvider/Intent)
**Documentos relacionados:** `DIAGNOSTICO_ANEXOS_E_AVATARES.md`, `DIAGNOSTICO_IMPORTACAO_MIDIA_ANDROID.md`, `TODO.md` (Plano de implementação — Correção da abertura de arquivos PDF no Android)

---

## 1. Resumo executivo

A abertura de PDF tinha **três causas raiz independentes e suficientes para bloquear a operação** no APK anterior. Qualquer uma delas, sozinha, impedia que o arquivo abrisse; corrigir apenas uma não resolve o problema.

| # | Causa raiz | Onde | Efeito |
|---|---|---|---|
| **R1 (crítica)** | A permissão `nomande-files:default` **não existe** no plugin; a capability autoriza um conjunto vazio | `src-tauri/capabilities/default.json:14`, `src-tauri/plugins/tauri-plugin-nomande-files/permissions/`, `src-tauri/gen/schemas/acl-manifests.json` | `invoke("plugin:nomande-files|open_pdf")` é **rejeitado pelo ACL do Tauri antes de chegar ao Rust/Kotlin** (`nomande-files.open_pdf not allowed`) |
| **R2 (crítica)** | O gravador e o plugin nativo usam **diretórios diferentes** | `src-tauri/dist/js/core/media/localFileStore.js:143-149` vs `OpenFilePlugin.kt:42` e `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml:5` | Mesmo após R1, o plugin procurava o PDF em `filesDir/nomande`, enquanto os bytes foram gravados em `dataDir/nomande` → `Arquivo não encontrado.` / `Failed to find configured root` |
| **R5 (crítica)** | Validação nativa exigia **5 segmentos**, mas o `relativePath` real tem **6** | `lib.rs:validate_relative_path` e `OpenFilePlugin.kt` vs `localFileStore.js:311` | Todo caminho válido (`users/<uid>/chats/<chatId>/attachments/att_<id>.pdf`) era rejeitado com `Caminho de anexo inválido.` |

**Causas agravantes:**
- **R3:** `invoke.resolve()` é chamado logo após `startActivity(chooser)` (`OpenFilePlugin.kt`), sem tratar cancelamento ou falha do visualizador externo; a UI não podia distinguir chooser iniciado de documento realmente lido.
- **R4:** Assimetria de validação de caminho entre JS (case-insensitive para extensão), Rust e Kotlin (`.pdf` minúsculo obrigatório), uso de `applicationContext` no `Intent` e falta de tratamento de `ActivityNotFoundException`.
- **R6 (descoberta na validação física):** `Intent.CATEGORY_OPENABLE` é uma categoria de `ACTION_GET_CONTENT`, não de `ACTION_VIEW`. Adicioná-la ao Intent de abertura fez o chooser do Android exibir **"Nenhum app pode realizar esta ação."** mesmo com visualizadores de PDF instalados (por exemplo `PdfViewerActivity` do Google Docs declara `ACTION_VIEW` + `CATEGORY_DEFAULT` + `application/pdf`, sem `OPENABLE`). Correção: usar `Intent.CATEGORY_DEFAULT` no `ACTION_VIEW`.
- **R7 (descoberta ao conectar ao Google Drive):** com `targetSdk=36` e sem `<queries>` no manifest gerado, a package visibility do Android 11+ oculta outros apps das consultas do `PackageManager` feitas por `com.nomande.app` (`cmd package query-activities -p com.nomande.app -a VIEW -t application/pdf` retorna 0 atividades), embora o `intentresolver` do sistema veja o Drive. Por isso `drive.resolveActivity(packageManager) != null` era falso e o app caía no chooser. Correção: tentar `activity.startActivity(drive)` diretamente (com `setPackage("com.google.android.apps.docs")`), sem consulta prévia, tratando `ActivityNotFoundException` para o fallback.
- **R8 (causa da não exibição do arquivo, confirmada no Drive):** `Intent(ACTION_VIEW, uri).apply { type = "application/pdf" }` atribui `type` **depois** do URI; `Intent.setType()` limpa `mData` (`getData() == null`), deixando somente `ClipData` com o `content://`. O `ActivityTaskManager` registrava `START ... typ=application/pdf ... clip={application/pdf {U(content)}}` **sem `dat=`**, e o `PdfViewerActivity` do Drive abortava em `onCreate` com `E ErrorLog: extractFileInfo: Null intent data`, exibia um toast de erro e terminava. Correção: `Intent(ACTION_VIEW).apply { setDataAndType(uri, "application/pdf") }`, que preserva URI e MIME simultaneamente.

**Conclusão:** o botão "Abrir PDF", o item da biblioteca e a ação "Abrir" do toque longo convergem todos para `actions.chatAttachments.openPdf()`. A correção exige **alterar ACL + alinhar raiz do FileProvider + corrigir a contagem de segmentos**, sem mudar `joinPath()` nem mover os arquivos já gravados do usuário.

---

## 2. Cadeia de chamadas (mapa completo)

```
Timeline: button.attachment-doc-btn "Abrir PDF"
  src-tauri/dist/js/screens/chat/messagesView.js:213-221
  → onOpenAttachment({ kind: "pdf" })          src-tauri/dist/js/screens/chatScreen.js:66-74
  → actions.chatAttachments.openPdf(chatId, attachmentId)

Biblioteca: "PDF · <tamanho>" / Menu: "Abrir"
  src-tauri/dist/js/ui/overlays/attachments.js:59-63
  src-tauri/dist/js/ui/overlays/attachmentActions.js:30-37
  → nav.dispatch("openAttachmentViewer", { kind: "pdf" })   appFlow.js:127-137
  → attachmentViewer.js:137-145
  → actions.chatAttachments.openPdf(chatId, attachmentId)

openPdf  src-tauri/dist/js/actions/chatAttachments.js:163-186
  → resolvePath(chatId, attachmentId)          localFileStore.js:369-377
      → getAttachment() → readManifest()       localFileStore.js:339-344, 209-229
      → safeStoragePath()                      localFileStore.js:359-367
      → relativePath = "users/<uid>/chats/<chatId>/attachments/att_<id>.pdf"
  → invoke("plugin:nomande-files|open_pdf", { relativePath })
      ✗ R1: ACL bloqueia aqui
      → Rust open_pdf                          plugins/.../src/lib.rs
          → validate_relative_path()           ✗ R5 (5 segmentos vs 6 reais)
          → run_mobile_plugin("openPdf", ...)
          → Kotlin OpenFilePlugin.openPdf()    .../OpenFilePlugin.kt
              ✗ R5 (segments.size != 5)
              ✗ R2: File(activity.filesDir, "nomande") não contém o arquivo
              → FileProvider.getUriForFile()   AndroidManifest.xml + file_paths.xml (files-path)
              → ACTION_VIEW + createChooser → applicationContext.startActivity()
              → invoke.resolve() (antes do usuário escolher/abrir)  [R3]
```

---

## 3. Evidências por causa raiz

### R1 — Capability `nomande-files:default` resolve para zero permissões

- `src-tauri/capabilities/default.json:14` solicita `"nomande-files:default"`.
- O plugin `src-tauri/plugins/tauri-plugin-nomande-files/permissions/` **não possui `default.toml`**. Existe apenas `permissions/autogenerated/commands/open_pdf.toml`, que define:
  - `nomande-files:allow-open-pdf` → `commands.allow = ["open_pdf"]`
  - `nomande-files:deny-open-pdf` → `commands.deny = ["open_pdf"]`
- O manifesto ACL gerado pelo build (`src-tauri/gen/schemas/acl-manifests.json`) registra:
  ```
  "nomande-files": { "default_permission": null, "permissions": { "allow-open-pdf": ..., "deny-open-pdf": ... }, "permission_sets": {} }
  ```
  Os schemas gerados `android-schema.json` e `mobile-schema.json` (linhas 6416/6422) só listam `nomande-files:allow-open-pdf` e `nomande-files:deny-open-pdf`.
- No Tauri 2.13.0 (`tauri-utils-2.11.0/src/acl/resolved.rs:414-419`), ao expandir `<plugin>:default`:
  ```rust
  if permission_name == "default" {
    manifest.default_permission.as_ref()
      .map(|default| get_permission_set_permissions(...))
      .unwrap_or_else(|| Ok(Default::default()))   // <- vetor vazio, sem erro
  }
  ```
  Ou seja, o build **não acusa erro**: a entrada `nomande-files:default` simplesmente não concede nenhum comando.
- `tauri-2.13.0/src/ipc/authority.rs:222-245, 430` (`RuntimeAuthority::resolve_access` / `resolve_access_message`) rejeita o invoke com `nomande-files.open_pdf not allowed` — antes de `open_pdf` em Rust e, portanto, antes do Kotlin.
- O JS captura essa rejeição em `chatAttachments.js:181-185`, exibindo `Não foi possível abrir o PDF: nomande-files.open_pdf not allowed...` e registrando `pdf.open_failed` no `mediaDebug`.

**Correção recomendada (uma das duas):**
1. Trocar `"nomande-files:default"` por `"nomande-files:allow-open-pdf"` em `src-tauri/capabilities/default.json` (menor diff), **ou**
2. Criar `src-tauri/plugins/tauri-plugin-nomande-files/permissions/default.toml` com um conjunto `default` que inclua `allow-open-pdf`, mantendo a capability como está.

Após alterar, recompilar para que `gen/schemas/acl-manifests.json`, `capabilities.json` e os schemas Android sejam regenerados.

### R2 — Divergência de diretório entre escrita e FileProvider

**Onde os bytes são gravados (JS / plugin `fs`):**
- `localFileStore.js:143-149`: `baseDir()` retorna `globalThis.__TAURI__.path.appLocalDataDir()`.
- `localFileStore.js:289, 311`: `storagePath = users/<owner>/chats/<chatId>/attachments/att_<id>.pdf` e `absolutePath = joinPath(base, "nomande", storagePath)`.
- No Android, `tauri-2.13.0/src/path/android.rs:160-162` resolve `app_local_data_dir()` chamando `getDataDir`; `PathPlugin.kt:64-70` (presente em `.tauri/tauri-api` usado no build) retorna `activity.dataDir.absolutePath` → `/data/user/0/com.nomande.app` (sem `/files`).
- A capability `fs:allow-write-file` / `fs:allow-mkdir` usa `$APPLOCALDATA/nomande/**/*`, que expande para `/data/user/0/com.nomande.app/nomande/**/*` — compatível com a escrita.
- Portanto o PDF real fica em:
  `/data/user/0/com.nomande.app/nomande/users/<uid>/chats/<chatId>/attachments/att_<id>.pdf`

**Onde o plugin nativo procura (Kotlin / FileProvider):**
- `OpenFilePlugin.kt:42-46`:
  ```kotlin
  val root = File(activity.filesDir, "nomande").canonicalFile
  val target = File(root, relative).canonicalFile
  if (!target.path.startsWith(root.path + File.separator) || !target.isFile) {
      throw IllegalArgumentException("Arquivo não encontrado.")
  }
  ```
  `activity.filesDir` = `/data/user/0/com.nomande.app/files` → raiz `/data/user/0/com.nomande.app/files/nomande`.
- `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml:5`:
  ```xml
  <files-path name="nomande_files" path="nomande/" />
  ```
  `<files-path>` também tem como raiz `filesDir`, confirmado no APK instalado (o `classes.dex` contém `getFilesDir` e `Abrir PDF`).

**Resultado:** `target.isFile` é `false` para todo PDF gravado pelo app → `invoke.reject("Arquivo não encontrado.")`. Se `root` fosse alterado apenas no Kotlin para `dataDir`, `FileProvider.getUriForFile()` lançaria `Failed to find configured root that contains /data/user/0/com.nomande.app/nomande/...`, pois `file_paths.xml` não declara essa raiz.

**Correção recomendada (preserva os dados já gravados; **não** alterar `baseDir()` nem `joinPath()`):**
- Em `OpenFilePlugin.kt:42`, usar `File(activity.dataDir, "nomande").canonicalFile` (mesma raiz do `$APPLOCALDATA` do JS), mantendo a checagem `startsWith(root.path + File.separator)` e `target.isFile`.
- Em `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml`, declarar a raiz correspondente, por exemplo `<root-path name="nomande_data" path="." />` ou `<root-path name="nomande_data" path="data/user/0/com.nomande.app/nomande" />`. Como o Kotlin continua validando que `target` está estritamente dentro de `dataDir/nomande` e só gera URI para esse arquivo específico, o escopo efetivo permanece limitado aos anexos do app.
- Alternativa mais restritiva (porém exige migrar arquivos existentes): fazer `baseDir()` retornar `filesDir` no Android e ampliar a capability para `$APPLOCALDATA/files/nomande/**/*`. **Não recomendada** nesta etapa, pois deslocaria todos os anexos, manifestos e aparências já salvos.

### R3 — Abertura resolvida antes da escolha do visualizador (sem feedback)

- `OpenFilePlugin.kt:53-61`: cria `ACTION_VIEW` com `type = "application/pdf"`, `FLAG_GRANT_READ_URI_PERMISSION` e `FLAG_ACTIVITY_NEW_TASK`, envolve em `Intent.createChooser(view, "Abrir PDF")`, chama `activity.applicationContext.startActivity(chooser)` e **já** chama `invoke.resolve()`.
- `attachmentViewer.js:137-145`: ao receber `true`, dispara `dismiss("pdfOpened")`, fechando o overlay do app antes de o usuário escolher o app ou de o visualizador carregar o arquivo.
- Se o chooser for cancelado, se não houver visualizador ou se o app escolhido não conseguir ler a URI, nenhum erro volta para a UI: o usuário vê o retorno ao chat e interpreta como "não abriu".
- Observação no Galaxy A05: há múltiplos apps com `ACTION_VIEW` para `application/pdf` (`com.google.android.apps.docs.editors.docs`, `com.google.android.apps.docs`, `pdfreader.pdfviewer.free.officetool`, `pdfreader.pdfviewer.officetool.pdfscanner`), então `cmd package resolve-activity` retorna `ResolverActivity` — o chooser sempre aparece.
- Melhoria recomendada após R1/R2: usar `activity` (em vez de `applicationContext`) para `startActivity`, declarar `Intent.CATEGORY_DEFAULT` no `ACTION_VIEW` (**não** `CATEGORY_OPENABLE`, ver R6), e considerar manter o overlay/estado até confirmar que a atividade externa iniciou (ou, no mínimo, tratar `ActivityNotFoundException` e `reject` com mensagem clara).

### R4 — Assimetrias e casos de borda

- **Extensão:** `localFileStore.js:365` aceita `att_*.(png|jpe?g|webp|gif|pdf)` com flag `i`; `lib.rs:32-38` e `OpenFilePlugin.kt:36-38` exigem `.pdf` **minúsculo** e `att_<id>` com `[A-Za-z0-9_-]+`. Importações novas sempre gravam `pdf` minúsculo (`mediaValidator.js:16, 23, 100-103`), mas um manifesto legado com `.PDF` passaria no JS e falharia no nativo.
- **Formato do caminho:** ver R5 abaixo. `getAttachment` lê `manifest.json`; se a leitura falhar, `readManifest()` devolve `[]` e `openPdf` mostra `PDF não encontrado no armazenamento local.`, sem diferenciar erro de leitura de ausência de registro.

### R5 — Validação nativa esperava 5 segmentos; o caminho real tem 6

- `localFileStore.js:311` gera `users/${owner}/chats/${chatId}/attachments/att_${id}.${ext}` → **6 segmentos** ao dividir por `/`: `["users", "<uid>", "chats", "<chatId>", "attachments", "att_<id>.pdf"]`.
- A versão anterior de `lib.rs:validate_relative_path` e de `OpenFilePlugin.kt` verificava `len() != 5` / `segments.size != 5` e tratava o nome do arquivo no índice `4` — que na prática era a pasta literal `"attachments"`. Por isso **todo** `relativePath` válido era rejeitado com `Caminho de anexo inválido.` / `Arquivo de anexo inválido.`, inclusive o próprio caso de teste `aceita_caminho_de_anexo_pdf` em `lib.rs`.
- Correção aplicada: exigir 6 segmentos, `parts[0] == "users"`, `parts[2] == "chats"`, `parts[4] == "attachments"`, `parts[1]`/`parts[3]` em `[A-Za-z0-9_-]+` e `parts[5]` no formato `att_<id>.pdf` (com `<id>` não vazio), sem `..` nem barras invertidas.
- **Outras superfícies:** todos os caminhos de abertura (timeline, biblioteca, menu de toque longo e visualizador) usam o mesmo `openPdf`; não há divergência de lógica entre eles. O drag/drop de "Ir para anexo · PDF" (`pinnedBar.js:104`, `chatScreen.js:536-544`, `messagesView.js:522-524`) apenas rola até o item e o destaca — **não abre** o PDF; isso é comportamento esperado, mas pode ser confundido com falha de abertura.

---

## 4. Validação observada e limitações

- Na rodada física de 29–30/12/2026 no Galaxy A05 (`192.168.0.6:38471`), o cenário `A5` ("PDF abre em visualizador nativo") falhou: após tocar em `Abrir PDF`, o foco permaneceu em `com.nomande.app` (`/tmp/opencode/a05-validation.log`, `[FAIL] A5`). Em outra sessão foi visto `KixEditorActivity` (Google Docs) com conteúdo de PDF, porém sem confirmação de que a URI veio do `open_pdf` do APK atual — o comportamento inconsistente é compatível com R1/R2 e com o fechamento precoce do overlay (R3).
- O aparelho `192.168.0.6:38471` ficou indisponível (`adb connect` → `Connection refused`) durante a implementação; por isso a validação física do APK corrigido ainda está pendente.
- A suíte anterior (`tests/attachment-display.test.mjs`, `tests/attachment-management.test.mjs`) **mocka** `plugin:nomande-files|open_pdf` (`tests/helpers/mockTauri.mjs:45`); por isso ela valida que o `relativePath` correto é passado, mas **não detecta** R1, R2 nem R5. Foi adicionado `tests/pdf-android-native.test.mjs` com testes de contrato para ACL, raiz do armazenamento/FileProvider, 6 segmentos, Intent e tratamento de falha da UI.

---

## 5. Correções aplicadas e validação

1. **R1 — ACL:** `src-tauri/capabilities/default.json:14` passou a usar `"nomande-files:allow-open-pdf"` (sem criar `permissions/default.toml`, para não duplicar estratégias).
2. **R2 — Raiz:** `OpenFilePlugin.kt` usa `File(activity.dataDir, "nomande").canonicalFile`, preservando `startsWith(root.path + File.separator)` e `target.isFile`. `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml` trocou `<files-path name="nomande_files" path="nomande/" />` por `<root-path name="nomande_data" path="data/user/0/com.nomande.app/nomande/" />`, restrito ao diretório de anexos do app (`applicationId = "com.nomande.app"`). **Nota:** `gen/android` é gerado pelo CLI Tauri (que cria `file_paths.xml` apenas com `my_images` e `my_cache_images`) e é ignorado pelo git; a entrada `nomande_data` precisa ser reaplicada se o projeto Android for regenerado com `tauri android init`. `baseDir()`/`joinPath()` não foram alterados e nenhum arquivo foi movido.
3. **R5 — 6 segmentos:** Rust e Kotlin agora validam `users/<uid>/chats/<chatId>/attachments/att_<id>.pdf` (6 segmentos), com extensão `.pdf`/`.PDF` aceita de forma consistente e ID não vazio; `lib.rs` ganhou casos de teste adicionais.
4. **R3/R4/R6/R7/R8 — Intent e UI:** `OpenFilePlugin.kt` usa `activity.startActivity`, `setDataAndType(uri, "application/pdf")` (R8 — preserva `getData()` e o MIME), `Intent.CATEGORY_DEFAULT` (removido `CATEGORY_OPENABLE` após R6), `FLAG_GRANT_READ_URI_PERMISSION` + `ClipData.newUri`, tenta abrir diretamente no **Google Drive** (`setPackage("com.google.android.apps.docs")` → `com.google.android.apps.viewer.PdfViewerActivity`) sem consulta prévia ao `PackageManager` (R7), com `Intent.createChooser("Escolha um aplicativo para abrir o documento")` como fallback, trata `ActivityNotFoundException` e falhas do `FileProvider`, e rejeita com mensagem clara em vez de resolver sucesso indevido. `chatAttachments.js` e `attachmentViewer.js` exibem mensagens amigáveis e não fecham o visualizador na falha, preservando `pdf.open_failed` no `mediaDebug`.
5. **Testes:** `tests/pdf-android-native.test.mjs` cobre R1, R2, R5, R4/R6/R7/R8 e o caminho de falha da UI; `npm test`, `npm run check:imports` e `git diff --check` são executados para regressão.
6. **Validação física (01/01/2027, Galaxy A05, `192.168.0.6:45571`):** APK release compilado e instalado com `adb install -r` sobre os dados existentes (assinatura compatível; sem desinstalação nem limpeza). Sequência observada no aparelho:
   - Com `CATEGORY_OPENABLE`: chooser abriu com `Nenhum app pode realizar esta ação.` → **R6** confirmado (`cmd package query-activities -c OPENABLE` não retorna visualizadores; `PdfViewerActivity` declara `CATEGORY_DEFAULT`).
   - Com `drive.resolveActivity(packageManager)`: chooser ainda aparecia, embora o Drive estivesse instalado → **R7** confirmado (`cmd package query-activities -p com.nomande.app -a VIEW -t application/pdf` retorna 0 atividades por package visibility; `targetSdk=36` sem `<queries>`).
   - Com `startActivity(drive)` direto: `START u0 {act=VIEW cat=[DEFAULT] typ=application/pdf ... pkg=com.google.android.apps.docs cmp=.../PdfViewerActivity clip={... {U(content)}}}` sem `dat=`; o Drive exibiu toast e fechou (`E ErrorLog: extractFileInfo: Null intent data` em `PdfViewerActivity.onCreate`) → **R8** confirmado. O processo do Drive depois foi recuperado pelo LMK (`oom_score_adj 905`, cached), sem relação com a falha de abertura.
   - Após `setDataAndType(uri, "application/pdf")`: novo APK gerado para confirmar a renderização do PDF no Drive e concluir os cenários A–E.

---

## 6. Arquivos inspecionados

- `src-tauri/capabilities/default.json`
- `src-tauri/gen/schemas/acl-manifests.json`, `capabilities.json`, `android-schema.json`, `mobile-schema.json`
- `src-tauri/plugins/tauri-plugin-nomande-files/`: `src/lib.rs`, `build.rs`, `Cargo.toml`, `android/build.gradle.kts`, `android/src/main/java/OpenFilePlugin.kt`, `permissions/autogenerated/commands/open_pdf.toml`, `permissions/autogenerated/reference.md`
- `src-tauri/gen/android/app/src/main/AndroidManifest.xml`, `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml`, `src-tauri/gen/android/app/src/main/java/com/nomande/app/MainActivity.kt`
- `src-tauri/src/lib.rs`, `src-tauri/tauri.conf.json`, `src-tauri/Cargo.lock`
- `src-tauri/dist/js/actions/chatAttachments.js`, `flows/appFlow.js`, `core/media/localFileStore.js`, `core/media/localFs.js`, `core/media/mediaValidator.js`, `core/media/filePicker.js`, `screens/chatScreen.js`, `screens/chat/messagesView.js`, `screens/chat/pinnedBar.js`, `ui/overlays/attachmentViewer.js`, `ui/overlays/attachmentActions.js`, `ui/overlays/attachments.js`, `ui/overlays/pins.js`
- `tests/helpers/mockTauri.mjs`, `tests/attachment-display.test.mjs`, `tests/attachment-management.test.mjs`
- Dependências Tauri 2.13.0 / tauri-utils 2.11.0 (`path/android.rs`, `path/mod.rs`, `acl/resolved.rs`, `ipc/authority.rs`, `PathPlugin.kt`)
