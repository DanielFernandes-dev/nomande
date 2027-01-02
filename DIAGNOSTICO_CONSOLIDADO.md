# Diagnóstico consolidado — Nômade (estado atual)

**Data da consolidação:** 2027-01-02
**Base:** código-fonte atual em `main` (workspace local) e consolidação dos diagnósticos/varredura anteriores (abertura de PDF, anexos/avatares, importação de mídia Android e edição de conversa).

Este documento reúne os quatro diagnósticos/varreduras em um único lugar. O conteúdo histórico foi mantido apenas quando ainda explica o estado atual; cada item foi confrontado com o código-fonte. Onde não houve revalidação física nesta consolidação, isso está indicado explicitamente.

## Escopo verificado no código

- Permissão/capability do plugin de arquivos: `src-tauri/capabilities/default.json`.
- Abertura nativa de PDF: `src-tauri/plugins/tauri-plugin-nomande-files/src/lib.rs`, `src-tauri/plugins/tauri-plugin-nomande-files/android/src/main/java/OpenFilePlugin.kt`.
- Fluxo JS de anexos/PDF: `src-tauri/dist/js/actions/chatAttachments.js`, `src-tauri/dist/js/ui/overlays/attachmentViewer.js`, `src-tauri/dist/js/core/media/localFileStore.js`.
- Aparência/avatar/fundo: `src-tauri/dist/js/actions/chatAppearance.js`, `src-tauri/dist/js/screens/chatsScreen.js`.
- Fluxo de edição de conversa: `src-tauri/dist/js/ui/overlays/chats.js`, `src-tauri/dist/js/screens/chatsScreen.js`, `src-tauri/dist/js/flows/appFlow.js`.
- Instrumentação de mídia: `src-tauri/dist/js/core/media/mediaDebug.js`, `src-tauri/dist/js/ui/overlays/attachments.js`.
- Reprodutibilidade Android: `scripts/ensure-android-file-provider.mjs`, `package.json` (`android:ensure-file-provider`), `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml` (gerado/local).
- Teste de contrato PDF: `tests/pdf-android-native.test.mjs`.

Validação local registrada nesta sessão (antes desta consolidação): `npm test` 121/121, `npm run check:imports` 88/0, `git diff --check` limpo.

---

## 1) Abertura de PDF no Android

### Estado atual (confirmado)

O caminho de abertura de PDF está implementado e foi validado no aparelho (Galaxy A05, Android 15), com confirmação visual do usuário e evidência de logcat.

- **ACL/R1:** `src-tauri/capabilities/default.json` concede `nomande-files:allow-open-pdf` (não depende de `nomande-files:default` vazio).
- **Raiz de armazenamento/R2:** JS usa `appLocalDataDir()/nomande/...` (`localFileStore.baseDir()`); Kotlin abre a partir de `File(activity.dataDir, "nomande")`; o `file_paths.xml` local expõe `root-path name="nomande_data" path="data/user/0/com.nomande.app/nomande/"`. Não houve mudança em `baseDir()`/`joinPath()` e não houve movimentação de anexos.
- **Contrato de caminho/R5:** JS, Rust e Kotlin validam o mesmo formato real de 6 segmentos: `users/<uid>/chats/<chatId>/attachments/att_<id>.pdf`. IDs/segmentos são restritos a `[A-Za-z0-9_-]+`; extensão `.pdf` é aceita case-insensitive; traversal/absoluto/barra invertida são rejeitados.
- **Intent/R6,R7,R8:** Kotlin usa `ACTION_VIEW` + `setDataAndType(uri, "application/pdf")` (preserva `dat` + MIME), `CATEGORY_DEFAULT` (sem `CATEGORY_OPENABLE`), `FLAG_GRANT_READ_URI_PERMISSION` e `ClipData`. Tenta abrir direto no Google Drive (`com.google.android.apps.docs`) sem `resolveActivity` prévio (evita package visibility no targetSdk 36); em `ActivityNotFoundException` cai para `Intent.createChooser(..., "Escolha um aplicativo para abrir o documento")`.
- **Feedback/UI/R3,R4:** `chatAttachments.openPdf()` registra `pdf.open`/`pdf.opened`/`pdf.open_failed`, mostra mensagem amigável e retorna `false` em falha. `attachmentViewer` só fecha overlay quando a abertura externa foi iniciada com sucesso; em falha mantém o overlay e mostra erro.

### Evidência física (registrada)

- Logcat (02/01/2027): `START ... act=android.intent.action.VIEW dat=content://com.nomande.app.fileprovider/... typ=application/pdf ... cmp=com.google.android.apps.docs/.PdfViewerActivity ... clip={application/pdf ...}`.
- Ausência dos erros anteriores após correção: `nomande-files.open_pdf not allowed`, `Arquivo não encontrado.`, `Caminho de anexo inválido.`, `extractFileInfo: Null intent data`.
- Usuário confirmou abertura/exibição do PDF.

### Pendências não bloqueantes

- Fallback sem Google Drive (chooser) e cancelamento do chooser: não exercitados fisicamente; cobertos por contrato/código.
- Menu toque-longo “Abrir” e ciclo dedicado fechar/reabrir: não exercitados nesta consolidação.
- `src-tauri/gen/android` é gerado/ignorado; após regeneração Android é necessário reaplicar `nomande_data` no `file_paths.xml`.

### Guardrails preservados

- Não alterar `baseDir()`/`joinPath()`.
- Não mover anexos nem limpar/desinstalar app para teste; usar `adb install -r`.
- Não aceitar caminhos livres/traversal.
- Não usar `CATEGORY_OPENABLE` em `ACTION_VIEW` para PDF.
- Não usar `setType()` após definir URI (usar `setDataAndType`).

---

## 2) Importação de mídia no Android (diagnóstico histórico + estado do código)

### Estado atual (confirmado no código)

A instrumentação e os mecanismos de diagnóstico permanecem no código:

- Logs estruturados `[nomande][media]` e buffer em `globalThis.__nomandeMediaDebug` (`core/media/mediaDebug.js`).
- Ações de diagnóstico na UI de anexos: “Diagnosticar armazenamento (teste)” e “Ver último erro de importação” (`ui/overlays/attachments.js`).
- `chatAttachments.diagnoseStorage()` executa probe de diretório + escrita/leitura/remoção de bytes de amostra e registra etapas (`diagnostic.*`, `probePath`, `writeReadRemove`).

O fluxo de importação continua local-first e com validação por bytes: seleção por `filePicker`/plugin, normalização de payload (`core/media/payload.js`), detecção MIME/assinatura (`mediaValidator.js`), gravação privada (`localFileStore.importFile`) e atualização de manifesto/UI.

### Contexto histórico (não revalidado nesta consolidação)

O diagnóstico original de importação de mídia Android registrou, em build anterior, falhas `fs.write_not_found` após o picker retornar URI/bytes (incluindo caso com `arrayBufferLen: 5627220` antes da falha de escrita). Esse incidente específico **não foi reproduzido/retestado nesta consolidação**. Portanto:

- **Não afirmar como corrigido** o incidente histórico de `fs.write_not_found` sem novo teste físico no cenário afetado.
- **Afirmar como presente** a instrumentação necessária para coletar evidência se o sintoma reaparecer.

### O que coletar se reaparecer

- `window.__nomandeMediaDebug.lastError` / logs `stage=write` ou `fs.write_*`.
- Resultado de “Diagnosticar armazenamento (teste)”.
- Tipo (imagem/PDF), origem (Photo Picker/Downloads/Drive) e se `payloadPreview.arrayBufferLen`/`byteLength` > 0.

---

## 3) Anexos, avatares e nomes (estado atual)

### Estado atual (confirmado)

As funcionalidades planejadas no diagnóstico de anexos/avatares estão presentes no código:

- **Armazenamento local por conta/conversa:** `localFileStore` mantém manifesto de anexos, bytes privados, aparência (`appearance`) e fixações de anexos (`pinned_attachments.json`), com resolução segura de caminho (`safeStoragePath`/`resolvePath`).
- **Renomear anexo:** `renameAttachment()` altera apenas metadado (`originalName`/nome exibido) e preserva `storagePath`/bytes/extensão/kind (não regrava binário). UI aciona por `actions.chatAttachments.rename(...)`.
- **Excluir anexo:** `deleteAttachment()` remove bytes/registro e fluxo de UI faz limpeza de referências relacionadas (aparência/fixações/URLs) via ações; revogação de URL por ID é usada (`revokeAttachmentUrl`).
- **Aparência por conversa:** `chatAppearance` suporta avatar/fundo por `attachmentId` (imagem já importada), reaproveita cache de object URL de anexos e limpa referência quando anexo usado some.
- **Foto de perfil na lista:** `chatsScreen` renderiza avatar da conversa quando há `avatarAttachmentId` resolvível; fallback para inicial quando não há imagem.
- **Abrir PDF:** rota única por `actions.chatAttachments.openPdf()` usada pelo visualizador/timeline/biblioteca.
- **Fixações de anexos:** separadas de fixações de notas (`pin-att-<attachmentId>` em `pinned_attachments.json`), conforme código de `attachmentsPins`/`localFileStore`.

### Compatibilidade/invariantes preservadas (código)

- Conteúdo de mensagem continua texto Markdown (`messages[].content` não recebe bytes/path/blob).
- Bytes permanecem fora de `localStorage`/outbox (armazenamento via FS/app data privada).
- Abertura nativa recebe apenas `relativePath` validado.
- Sem mudança de contrato remoto nesta consolidação.

### Itens de histórico/planejamento

O diagnóstico original de anexos e avatares continha plano e decisões de implementação (incluindo partes já executadas). Para o estado atual, vale o código acima; detalhes de UX fina devem ser confirmados em validação visual quando houver mudança de interface.

---

## 4) Varredura da edição de conversa (estado atual)

### Estado atual (confirmado)

A “edição de conversa” existente ainda é **edição simples de nome** (não o editor completo de conversa):

- Lista de chats (`screens/chatsScreen.js`) despacha `editChat`.
- Overlay (`ui/overlays/chats.js`) abre formulário “Editar Conversa” com um campo nome e confirma via `actions.chats.update(chatId, name)`.
- Fluxo (`flows/appFlow.js`) modela `menuChat -> editChat -> saved/dismiss`.
- Não há tela dedicada de edição de conversa, não há rascunho de edição de conversa, e não há configurações de perfil/fundo acopladas a esse fluxo de “Editar Conversa”.

### Implicações que continuam válidas

- Renomear conversa é fluxo isolado e de baixo risco.
- Uma futura “Feature 7 — editor completo de conversa” deve reutilizar padrões existentes (FSM + overlays + actions + stores locais) sem acoplar bytes em banco/outbox/localStorage.
- Itens sensíveis para essa feature futura permanecem: colisão de chave de rascunho (evitar `draft:<chatId>`), persistência de aparência apenas local, invalidação de object URLs e limpeza de referências ao excluir anexo.

### Oportunidades de baixo risco (ainda pertinentes)

- Remover/completar `editChat` morto no overlay de chat (`ui/overlays/chat.js`) ou conectá-lo conscientemente.
- Padronizar escape de strings interpoladas em overlays (`ui/overlays/*.js`), sem mudar arquitetura.

---

## 5) Resumo executivo do estado atual

- **PDF no Android:** corrigido e validado (usuário + logcat). Causas raiz R1–R8 tratadas no código.
- **Importação de mídia Android:** instrumentação/diagnóstico presentes; incidente histórico `fs.write_not_found` não revalidado nesta consolidação.
- **Anexos/avatares/renomear/excluir/fixar anexos:** implementados no código local-first, com armazenamento privado e referências por ID.
- **Edição de conversa:** continua sendo apenas renomeação de nome; editor completo de conversa não implementado.
- **Compatibilidade:** sem mudanças de schema remoto/Supabase nesta consolidação; sem mover anexos; sem enfraquecer validação de caminho.

## 6) Fontes confrontadas

- Código citado nas seções acima (principalmente `src-tauri/dist/js/*`, `src-tauri/plugins/tauri-plugin-nomande-files/*`, `src-tauri/capabilities/default.json`, `scripts/ensure-android-file-provider.mjs`, `tests/pdf-android-native.test.mjs`).
- Evidências de build/validação física registradas anteriormente para o bug de abertura de PDF no Android.
