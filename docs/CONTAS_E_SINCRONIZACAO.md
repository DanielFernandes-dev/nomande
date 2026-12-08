# Contas e sincronização — guia técnico

> Documento de referência do sistema de contas, sessão, migração e sincronização do Nômade.
> Serve para diagnosticar e corrigir problemas sem precisar redescobrir o desenho do código.
>
> **Versão de referência:** commit `308cd58` (`feat: add mandatory Google accounts and Supabase sync`).
> **Idioma do produto:** pt-BR. **Plataformas:** Android (principal), desktop (Tauri).
> **Estado:** login obrigatório com Google, sem modo visitante; sincronização push/pull com outbox,
> merge last-write-wins (LWW) e tombstones.

## Índice

1. [Visão geral](#1-visão-geral)
2. [Mapa de arquivos](#2-mapa-de-arquivos)
3. [Configuração](#3-configuração)
4. [Autenticação e sessão](#4-autenticação-e-sessão)
5. [Dados locais](#5-dados-locais)
6. [Migração dos dados pré-conta](#6-migração-dos-dados-pré-conta)
7. [Sincronização](#7-sincronização)
8. [Modelo remoto (Supabase)](#8-modelo-remoto-supabase)
9. [Telas e estados visíveis](#9-telas-e-estados-visíveis)
10. [Segurança e privacidade](#10-segurança-e-privacidade)
11. [Limitações e decisões conhecidas](#11-limitações-e-decisões-conhecidas)
12. [Diagnóstico: catálogo de erros](#12-diagnóstico-catálogo-de-erros)
13. [Runbook de operação e debug](#13-runbook-de-operação-e-debug)
14. [Testes e validação](#14-testes-e-validação)
15. [Checklist rápido](#15-checklist-rápido)
16. [Glossário](#16-glossário)

---

## 1. Visão geral

O Nômade não tem mais modo local/visitante. O fluxo é:

```text
app abre
  ├─ restaura sessão segura (nomande.session)
  │    ├─ sessão válida
  │    │    ├─ dados pré-conta neste aparelho? → tela de migração
  │    │    └─ não → lista de conversas + sincronização
  │    └─ sem sessão / sessão revogada
  │         └─ tela de login (Google)
  └─ deep link de callback do OAuth
```

Características principais:

- Login OAuth com Google via Supabase Auth, fluxo **PKCE**.
- Sessão persistida em armazenamento seguro (keyring do sistema; fora do Tauri, `localStorage`).
- Cada conta tem um namespace próprio de cache local.
- Dados são salvos primeiro no aparelho; a nuvem é sincronizada em segundo plano.
- A sincronização é **push antes de pull**, com outbox compactada por registro.
- Merge por registro usando o `updated_at` **do servidor**; exclusões são soft delete (`deleted_at`).
- Sem sessão, nenhuma tela de dados é montada: o gate é feito no bootstrap.
- O app continua funcional offline depois do primeiro login; a primeira autenticação exige rede.

O que este sistema **não** faz:

- Não tem sincronização em tempo real (não usa Realtime/WebSocket). Usa polling e eventos.
- Não tem resolução de conflito por campo nem tela de conflitos.
- Não apaga fisicamente linhas do servidor ao excluir no app; grava tombstones.
- Não sincroniza com o app fechado. O ciclo só roda com o processo vivo.
- Não tem modo visitante, conta local ou uso sem login.

---

## 2. Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src-tauri/dist/js/config.js` | Configuração viva do Supabase. **Ignorado pelo git.** |
| `src-tauri/dist/js/config.example.js` | Template versionado da configuração. |
| `src-tauri/dist/js/core/auth.js` | Fachada do Auth: sessão, PKCE, refresh, login/logout. |
| `src-tauri/dist/js/core/auth/authClient.js` | Configuração e criação do cliente Supabase Auth. |
| `src-tauri/dist/js/core/auth/sessionManager.js` | Normalização, expiração e revogação da sessão. |
| `src-tauri/dist/js/core/auth/deepLinkHandler.js` | Parsing do callback, URLs iniciais e escuta de deep links. |
| `src-tauri/dist/js/core/secureStore.js` | Armazenamento de segredos: keyring, memória ou `localStorage` (fora do Tauri). |
| `src-tauri/dist/js/core/storage.js` | Persistência local, namespace por usuário, outbox, cursores, migração legada, import/export. |
| `src-tauri/dist/js/core/storage/model.js` | Validação, normalização, merge e cursores — sem `localStorage`. |
| `src-tauri/dist/js/core/storage/serializer.js` | Conversão entre objetos validados e o texto gravado. |
| `src-tauri/dist/js/core/sync.js` | Orquestração do motor de sincronização, retry e status. |
| `src-tauri/dist/js/core/sync/remoteAdapter.js` | Adaptador Supabase (`push`, `tombstone`, `pull`). |
| `src-tauri/dist/js/core/sync/cursor.js` | Cursor composto, sobreposição e quoting do PostgREST. |
| `src-tauri/dist/js/core/sync/mergeResolver.js` | Conciliação LWW e tombstones no pull. |
| `src-tauri/dist/js/core/sync/pushService.js` | Envio da outbox e mapeamento de linhas. |
| `src-tauri/dist/js/core/sync/pullService.js` | Pull paginado, merge sobre o estado atual e avanço de cursores. |
| `src-tauri/dist/js/core/sync/retryManager.js` | Backoff exponencial das tentativas. |
| `src-tauri/dist/js/main.js` | Composição do app, bootstrap, gate de sessão, ciclo de sync, migração e logout. |
| `src-tauri/dist/js/screens/authScreen.js` | Tela de login e mensagens de erro/configuração. |
| `src-tauri/dist/js/screens/migrationScreen.js` | Escolha entre dados do aparelho e dados da nuvem. |
| `src-tauri/dist/js/screens/profileScreen.js` | Perfil, status de sync, exportar/importar, sair. |
| `src-tauri/dist/js/actions/chats.js` | Criar/editar/excluir conversas e registrar mudanças na outbox. |
| `src-tauri/dist/js/actions/messages.js` | Enviar/editar/excluir notas. |
| `src-tauri/dist/js/actions/tags.js` | Criar/excluir tags. |
| `src-tauri/dist/js/actions/backup.js` | Exportação/importação de JSON. |
| `src-tauri/dist/js/flows/appFlow.js` | Máquina de estados das telas/overlays. |
| `src-tauri/dist/js/core/navigate.js` | Executor do fluxo, History API e botão voltar. |
| `src-tauri/src/lib.rs` | Registro dos plugins Tauri (`opener`, `deep-link`, `keyring-store`, single-instance). |
| `src-tauri/tauri.conf.json` | Identificador, CSP, deep link, minSdk Android. |
| `src-tauri/capabilities/default.json` | Permissões dos plugins. |
| `supabase/migrations/0001_accounts_and_sync.sql` | Schema, triggers, FKs, RLS e grants. |
| `supabase/config.toml` | Configuração local do Supabase CLI, incluindo Google via variáveis de ambiente. |
| `tests/parity.test.mjs` | Testes de paridade, gate, namespace, callback, outbox, merge, tombstones e logout. |

### 2.1 Contratos internos principais

**`createAuth({ config, store })`**

Retorna, entre outros:

| Membro | Uso |
|---|---|
| `isConfigured` | Indica se `supabaseUrl` e `supabaseAnonKey` estão preenchidos. |
| `client` | Cliente Supabase criado (ou `null`). Usado para criar o adaptador remoto. |
| `restore()` | Lê a sessão persistida e tenta validar/renovar. |
| `signIn()` | Gera a URL PKCE e abre o navegador do sistema. |
| `handleUrl(url)` | Valida o callback, troca o `code` por sessão e persiste. |
| `signOut()` | Encerra a sessão local e no Supabase. |
| `getStartUrls()` | URLs de deep link recebidas no cold start. |
| `watchDeepLinks(cb)` | Escuta `deep-link://new-url` com o app aberto. |
| `getUser()` | Usuário normalizado da sessão atual. |

**`createSync({ remote, storage, getUserId, intervalMs, onStatus })`**

Retorna: `record`, `flush`, `pullNow`, `enqueueAll`, `resetCursor`, `start`, `stop`, `schedule`, `getStatus`, `subscribe`.

**`createSupabaseRemote(client)`**

Contrato usado pelo motor:

```js
{
  push(table, rows),       // upsert em lote
  tombstone(table, ids),   // update deleted_at/updated_at
  pull(table, cursor)      // select * where updated_at > cursor
}
```

**`createStorage()`**

Métodos relevantes: `setNamespace`, `getNamespace`, `getAll`, `replaceAll`, `getChats`,
`saveChats`, `getMessages`, `saveMessages`, `getTags`, `saveTags`, `getOutbox`, `saveOutbox`,
`getSyncCursors`, `saveSyncCursor`, `getLastSync`, `clearLastSync`, `export`, `import`, além dos
métodos de migração (`hasPreAccountData`, `adoptPreAccountData`, `discardPreAccountData`,
`markMigrationDone`, `isMigrationDone`).

---

## 3. Configuração

### 3.1 `config.js`

O arquivo `src-tauri/dist/js/config.js` é ignorado pelo git. O template é
`src-tauri/dist/js/config.example.js`:

```js
export const config = {
  supabaseUrl: "",
  supabaseAnonKey: "",
  redirectTo: "com.nomande.app://auth/callback",
  syncIntervalMs: 30000,
};
```

Regras:

- `supabaseUrl` e `supabaseAnonKey` vêm de **Supabase → Project Settings → API**.
- A `anon key` é pública por design; a proteção é o RLS. **Nunca** use `service_role` no app.
- `redirectTo` precisa bater exatamente com a URL permitida no Supabase e com o deep link do app.
- `syncIntervalMs` é o intervalo do polling em foreground; o padrão é 30 s.
- Enquanto os campos estiverem vazios, a tela de login mostra aviso e o botão fica desabilitado.
- `config.js` nunca deve ser commitado. O `.gitignore` já cobre esse caminho.

### 3.2 Supabase

Ambiente de desenvolvimento usado como referência:

| Item | Valor |
|---|---|
| Projeto | `nomande` |
| Ref | `rojxectqnlivitxbcazm` |
| Região | `sa-east-1` |
| URL | `https://rojxectqnlivitxbcazm.supabase.co` |
| Callback OAuth no Supabase | `https://rojxectqnlivitxbcazm.supabase.co/auth/v1/callback` |
| Callback do app | `com.nomande.app://auth/callback` |

> O ref e a URL são públicos. A `anon key` fica somente no `config.js` e não deve ser copiada
> para este documento, para issues ou para o histórico do git.

Passos de instalação:

1. Rodar `supabase/migrations/0001_accounts_and_sync.sql` no SQL Editor do projeto, ou
   `supabase db push` com o projeto linkado.
2. Em **Auth → Providers → Google**, habilitar o provider e informar Client ID/Secret.
3. Em **Auth → URL Configuration** do projeto hospedado: ajuste `site_url` conforme o ambiente e
   inclua `com.nomande.app://auth/callback` em `additional_redirect_urls`. No `config.toml` local,
   `site_url` é `http://localhost:1420` e o callback do app já aparece em
   `additional_redirect_urls`.
4. Confirmar que a URL de callback do Google Cloud é
   `https://<project-ref>.supabase.co/auth/v1/callback`.

O `supabase/config.toml` usa variáveis de ambiente para o provider Google:

```toml
[auth.external.google]
enabled = true
client_id = "env(GOOGLE_CLIENT_ID)"
secret = "env(GOOGLE_CLIENT_SECRET)"
```

Para o projeto hospedado, o Client ID/Secret são configurados no dashboard. Para o CLI local,
exporte `GOOGLE_CLIENT_ID` e `GOOGLE_CLIENT_SECRET` no ambiente. **Nunca** grave o secret no
`config.toml`, no repositório ou no app.

### 3.3 Google Cloud

- Projeto GCP de referência: `Nomande` (`nomande-516712`).
- OAuth Client ID do tipo **Web application**.
- Nome do client usado: `Nômade Supabase`.
- Redirect autorizado: `https://<project-ref>.supabase.co/auth/v1/callback`.
- O app **não** usa Client ID/Secret do Google diretamente; quem conversa com o Google é o
  Supabase Auth.
- Se o OAuth consent screen estiver em modo de teste, apenas usuários de teste conseguem entrar.

### 3.4 Tauri, deep link e CSP

`src-tauri/src/lib.rs` registra:

- `tauri_plugin_opener` — abre o navegador do sistema.
- `tauri_plugin_deep_link` — recebe o callback.
- `tauri_plugin_keyring_store` — sessão no keyring.
- `tauri_plugin_single_instance` — apenas desktop, com feature `deep-link`.

`src-tauri/capabilities/default.json` libera:

```json
["core:default", "deep-link:default", "opener:default", "keyring-store:default"]
```

`src-tauri/tauri.conf.json`:

- `identifier`: `com.nomande.app`.
- `withGlobalTauri: true` — necessário para o código acessar `window.__TAURI__`.
- Android `minSdkVersion`: 26.
- Deep link mobile:
  - `scheme`: `com.nomande.app`
  - `host`: `auth`
  - `pathPrefix`: `/callback`
- Deep link desktop: scheme `com.nomande.app`.
- CSP:
  - `connect-src` inclui `https://*.supabase.co` e `wss://*.supabase.co`.
  - `img-src` inclui `https:` para avatares do Google.
  - `script-src 'self'`, sem scripts inline.

Se o projeto Supabase mudar para um domínio próprio ou para um Supabase local
(`http://127.0.0.1:54321`), o CSP precisa ser atualizado; caso contrário o WebView bloqueia as
requisições.

### 3.5 Arquivos que nunca devem ser versionados

| Caminho | Motivo |
|---|---|
| `src-tauri/dist/js/config.js` | Configuração viva do projeto. |
| `.env`, `*.env.local` | Variáveis e segredos. |
| `supabase/.temp/` | Estado local do CLI. |
| `src-tauri/gen/` | Build gerado, incluindo o projeto Android. |
| `*.jks`, `*.keystore` | Keystore de assinatura. |
| `src-tauri/gen/android/keystore.properties` | Caminho/senhas da assinatura. |
| `android/local.properties` | Caminho local do SDK. |

Na máquina de desenvolvimento, `~/.config/nomande/` pode conter keystore, `keystore.properties` e
`google-oauth.json`. Esses arquivos ficam fora do repositório e **nunca** devem ser impressos,
copiados para issues ou commitados.

---

## 4. Autenticação e sessão

### 4.1 Cliente Supabase

O cliente só é criado se `supabaseUrl` e `supabaseAnonKey` estiverem preenchidos e se o SDK
`js/vendor/supabase.js` tiver carregado (`window.supabase.createClient`).

Configuração do cliente:

```js
{
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    flowType: "pkce",
    storageKey: "nomande.auth",
    storage: secureStoreAdapter
  }
}
```

Consequências:

- `detectSessionInUrl: false`: o app faz a troca manual do `code` no deep link; não depende de
  detecção automática de URL.
- `storageKey: "nomande.auth"`: o SDK guarda a sessão bruta nessa chave, através do `secureStore`.
- O app também mantém um retrato normalizado em `nomande.session`. O gate de inicialização usa o
  resultado de `restore()`, que prefere a sessão do SDK e usa o retrato como reserva.

### 4.2 Bootstrap e gate

`main.js` executa, nesta ordem:

1. `migrateLegacyKeys()` — converte chaves antigas para `nomande.data` (detalhes na seção 5.4).
2. Cria `storage`, `secureStore` e `auth`.
3. Cria navegador, telas, overlays e ações.
4. `bootstrap()`:
   - `auth.restore()`.
   - Se houver sessão: `activateSession(session)`.
     - `currentUid = session.user.id`.
     - `storage.setNamespace(currentUid)`.
     - cria um novo motor de sync (parando o anterior).
     - se `needsMigration()`: `nav.start({ initial: "migration" })`.
     - senão: `nav.start({ initial: "chats" })` e `sync.start()`.
   - Se não houver sessão: `storage.setNamespace(null)` e `nav.start({ initial: "auth" })`.
5. `auth.watchDeepLinks(handleDeepLink)`.
6. `auth.getStartUrls()` e trata cada URL (cold start).

O gate é estrutural: sem sessão, as telas `chats`, `chat`, `profile` e `migration` não são
montadas. Não existe caminho de UI para acessar dados sem login.

### 4.3 Login com Google (PKCE)

1. Na tela `auth`, o botão **Entrar com Google** chama `auth.signIn()`.
2. Antes, a tela verifica `navigator.onLine === false` e mostra
   “Sem internet. Conecte-se para entrar pela primeira vez.”
3. `signInWithOAuth({ provider: "google", redirectTo, skipBrowserRedirect: true })` gera a URL.
4. O app abre a URL no navegador do sistema via `plugin:opener|open_url` (ou `window.open` fora
   do Tauri).
5. O usuário conclui o consentimento no Google.
6. O Google redireciona para o Supabase; o Supabase redireciona para
   `com.nomande.app://auth/callback?code=...`.
7. O Android entrega o deep link ao app.
8. `auth.handleUrl(url)` valida scheme/host/path, extrai o `code` e chama
   `exchangeCodeForSession(code)`.
9. A sessão retornada é normalizada e gravada em `nomande.session` (via `secureStore`).
10. `completeLogin(session)` ativa o namespace, decide entre migração e lista, e inicia o sync.

Detalhes importantes:

- O verificador PKCE é guardado pelo SDK em `nomande.auth`, no `secureStore`, no momento em que a
  URL é gerada. O callback precisa acontecer no **mesmo app e no mesmo armazenamento**.
- Abrir o link em outro navegador/aparelho, limpar os dados do app ou trocar a assinatura entre a
  geração e o callback faz a troca falhar com `pkce_code_verifier_not_found`.
- `lastHandledCode` evita processar o mesmo `code` duas vezes. Ele fica em memória; reiniciar o
  app zera essa proteção, mas o `code` do Supabase é de uso único.
- Um callback duplicado é ignorado silenciosamente.
- Se a troca de um `code` falhar, o código é marcado como tratado antes da troca; tocar no mesmo
  link novamente não repete a tentativa. O usuário deve iniciar um novo login.
- URLs com `error` ou `error_description` lançam erro e a tela de login mostra a mensagem.

### 4.4 Callback aceito

O parser é rígido:

- Protocolo: `com.nomande.app:`
- Host: `auth`
- Caminho: `/callback`
- Código: parâmetro `code`
- Erro: `error_description` ou `error`

Exemplos:

| URL | Resultado |
|---|---|
| `com.nomande.app://auth/callback?code=abc` | `"abc"` |
| `com.nomande.app://auth/other?code=abc` | `null` |
| `com.nomande.app://evil/callback?code=abc` | `null` |
| `https://auth/callback?code=abc` | `null` |
| `com.nomande.app://auth/callback?error=access_denied` | lança `access_denied` |

### 4.5 Restauração, expiração e refresh

`auth.restore()` lê `nomande.session` do armazenamento seguro e normaliza. Campos usados:

```js
{
  user: { id, email, name, avatar_url },
  access_token,
  refresh_token,
  expires_at // segundos desde a época
}
```

Regras:

- Com cliente Supabase, `restore()` pergunta primeiro ao SDK (`client.auth.getSession()`). Se o
  SDK tiver sessão, ela é a fonte de verdade e o retrato `nomande.session` é regravado.
- Se o SDK não tiver sessão (ou estiver indisponível), usa o retrato `nomande.session` como
  reserva. Se nenhum dos dois existir → `null` → tela de login.
- `expires_at` ausente ou dentro de 30 s de expirar → considera expirada.
- Sessão não expirada → usa e regrava o retrato normalizado.
- Sessão expirada, com cliente Supabase:
  1. tenta `client.auth.getSession()`;
  2. se não resolver, tenta `refreshSession({ refresh_token })`;
  3. se o refresh falhar por revogação (`invalid refresh token`,
     `refresh_token_not_found`, `invalid_grant`), limpa a sessão persistida e volta ao login;
  4. se falhar por rede, mantém a sessão local para uso offline.
- Sem cliente Supabase (config ausente/testes), usa a sessão local mesmo expirada.

Ponto de diagnóstico importante: o gate usa o resultado de `restore()`, que prefere a sessão do SDK
em `nomande.auth` e reconstrói `nomande.session` quando necessário. Se o SDK não tiver sessão e o
retrato também não existir, o app abre no login. Um novo login sobrescreve as duas representações.

Revogação de sessão **não apaga o cache de dados**. O usuário precisa entrar de novo, mas os
dados locais continuam no namespace até um logout explícito ou limpeza dos dados do app.

### 4.6 Logout

`logout()` em `main.js`:

1. Lê a contagem de operações pendentes e chama `sync.stop()` — para timers e listeners e invalida
   qualquer flush em voo.
2. Se há pendências e o usuário não escolheu descartar, grava uma cópia de recuperação em
   `nomande.recovery.<uid>` com os dados e a outbox da conta.
3. `auth.signOut()` — tenta `client.auth.signOut()` global; se falhar, tenta `scope: "local"`.
4. Remove `nomande.session` do armazenamento seguro.
5. `storage.clearNamespace(uid)` — remove `nomande.data.<uid>`, `nomande.outbox.<uid>` e
   `nomande.lastSync.<uid>`. Se a preservação das pendências falhar, o namespace **não** é apagado
   para não perder dados.
6. `currentUid = null`, namespace nulo, motor de sync descartado.
7. Navega para `auth` (`loggedOut`).

No próximo login da **mesma conta**, `restoreRecovery()` devolve a cópia para o namespace ativo
antes de iniciar o sync. A cópia é removida só depois de gravada no destino. Ela é isolada por uid:
outra conta não a lê nem a restaura. Ao sair com pendências, a folha de ações oferece “Sair e guardar
alterações” ou “Sair e descartar alterações”; sem a folha, o `confirm` só oferece guardar.

O que **não** é removido no logout:

- A flag `nomande.migration.<uid>`.
- Caches de outras contas que já entraram neste aparelho.
- Dados na nuvem.
- A cópia de recuperação da conta (até ser restaurada ou descartada explicitamente).
- `nomande.data` pré-conta (em geral já foi descartado na migração).

Para apagar **tudo** do aparelho, incluindo todas as contas e flags, é preciso limpar os dados do
app (`adb shell pm clear com.nomande.app` ou Configurações → Apps → Nômade → Armazenamento →
Limpar dados). Isso não afeta a nuvem.

### 4.7 Armazenamento seguro

`createSecureStore()` escolhe o modo na primeira operação:

| Situação | Modo | Persistência |
|---|---|---|
| `window.__TAURI__.core.invoke` existe | `keyring` | Keyring/Keystore do sistema. |
| Fora do Tauri (testes/dev) | `local` | `localStorage`. |
| Keyring falha no probe ou em uma operação | `memory` | Só enquanto o processo vive. |

- O probe usa a conta `nomande.probe` em `plugin:keyring-store|get_passwords`.
- Se o keyring falhar, aparece no console:
  “Keyring indisponível; mantendo a sessão apenas em memória.”
- `isSecure()` só retorna `true` no modo `keyring`.
- No modo `memory`, fechar o app exige novo login, mas o cache de dados (que é `localStorage`
  comum) permanece.
- Uma falha parcial do keyring pode deixar uma sessão antiga gravada e a operação atual em
  memória; se o comportamento parecer inconsistente, saia e entre de novo.

O cache de dados **não** é criptografado; ele fica no `localStorage` do WebView, protegido pelo
sandbox do app. A sessão é o único segredo guardado no keyring.

### 4.8 Máquina de estados de autenticação

```text
                 login OK, sem dados pré-conta
auth ────────────────────────────────────────────► chats
  │                                                   ▲
  │ login OK, com dados pré-conta                     │ done
  └──────────────► migration ────────────────────────┘
                                                       │
profile ───────────────── loggedOut ─────────────────► auth
```

- `auth` e `migration` escondem o chrome do app.
- `profile` é uma tela; `imported` volta para `chats`; `loggedOut` vai para `auth`.
- O botão voltar do Android dentro de `profile` volta para `chats`.

---

## 5. Dados locais

### 5.1 Chaves

| Chave | Formato | Conteúdo | Limpeza |
|---|---|---|---|
| `nomande.data` | JSON | Dados pré-conta (antes da primeira migração). | Removida após a migração explícita. |
| `nomande.data.<uid>` | JSON | Cache da conta. | Logout / limpeza do app. |
| `nomande.outbox.<uid>` | JSON | Operações pendentes da conta. | Logout / limpeza do app. |
| `nomande.lastSync.<uid>` | JSON | Cursores de pull por tabela. | Logout / reset de cursor. |
| `nomande.recovery.<uid>` | JSON | Cópia de dados e outbox preservada no logout com pendências. | Restauração na mesma conta ou descarte explícito. |
| `nomande.migration.<uid>` | Texto `done` | Migração pré-conta já resolvida. | **Não** é removida no logout. |
| `nomande.session` | JSON (secure) | Retrato normalizado da sessão. | Logout / sessão revogada. |
| `nomande.auth` | JSON (secure) | Sessão interna do SDK Supabase. | Logout / SDK. |
| `nomande.chats` | JSON legado | Lista antiga de conversas. | Convertida por `migrateLegacyKeys`. |
| `nomande.messages.<chatId>` | JSON legado | Notas antigas por conversa. | Convertida por `migrateLegacyKeys`. |
| `nomande.tags.<chatId>` | JSON legado | Tags antigas por conversa. | Convertida por `migrateLegacyKeys`. |

`<uid>` é o `auth.users.id` (UUID) do Supabase.

### 5.2 Formato de `nomande.data.<uid>`

```json
{
  "version": 1,
  "chats": [
    {
      "id": "m3k9x1a2b",
      "name": "Projeto",
      "created_at": "2026-12-05T13:00:00.000Z",
      "updated_at": "2026-12-05T13:00:00.000Z"
    }
  ],
  "messages": {
    "m3k9x1a2b": [
      {
        "id": "m3k9x1a2c",
        "content": "Primeira nota",
        "is_own": true,
        "created_at": "2026-12-05T13:01:00.000Z",
        "updated_at": "2026-12-05T13:01:00.000Z"
      }
    ]
  },
  "tags": {
    "m3k9x1a2b": [
      {
        "id": "m3k9x1a2d",
        "name": "importante",
        "created_at": "2026-12-05T13:02:00.000Z",
        "updated_at": "2026-12-05T13:02:00.000Z"
      }
    ]
  }
}
```

Regras de normalização (`normalizeData`):

- `version` identifica o formato. Ausente equivale ao formato antigo (versão 0); a
  versão atual é **1**. Uma versão futura é recusada para não sobrescrever dados
  desconhecidos. Ao gravar, o campo é sempre reescrito com a versão atual.
- `chats` precisa ser array; cada item precisa de `id` e `name` strings.
- `messages` e `tags` precisam ser objetos cujos valores são arrays.
- Cada nota precisa de `id` e `content` strings.
- Cada tag precisa de `id` e `name` strings.
- `is_own` ausente vira `true`.
- `created_at`/`updated_at` ausentes ou inválidos são preenchidos com o horário atual.
- JSON inválido não é aceito por `import`; a importação retorna `false` e mantém os dados atuais.
- `replaceAll` com dados inválidos não altera o estado atual e retorna `null`. Use apenas com dados já validados.
- Antes de considerar uma gravação concluída, o adaptador relê a chave e confere o conteúdo.
  Se a conferência falhar, restaura o valor anterior.

IDs são gerados no cliente:

```js
Date.now().toString(36) + Math.random().toString(36).slice(2)
```

Não são UUIDs. No servidor, `id` é `text` e chave primária global da tabela.

### 5.3 Namespace e isolamento

- `storage.setNamespace(uid)` muda a conta ativa.
- Todas as chaves de dados/outbox/cursor passam a ter o sufixo `.uid`.
- `storage.setNamespace(null)` volta ao namespace “pré-conta”.
- O cache em memória é descartado a cada troca de namespace e recarregado do `localStorage`.
- Duas contas no mesmo aparelho não compartilham dados; cada uma tem seu conjunto de chaves.
- O logout limpa somente o namespace da conta atual. Caches de outras contas permanecem no
  aparelho, isolados por uid e inacessíveis sem login naquela conta.

### 5.4 Migração das chaves legadas

Na carga do módulo, `migrateLegacyKeys()`:

1. Se `nomande.data` já existe, não faz nada.
2. Se não existe `nomande.chats`, não faz nada.
3. Lê `nomande.chats` e, para cada conversa, lê `nomande.messages.<chatId>` e
   `nomande.tags.<chatId>`.
4. Valida o resultado e monta `nomande.data` no formato atual (com `version: 1`).
5. Relê `nomande.data` e confere o conteúdo contra o que foi montado.
6. Só depois da conferência remove as chaves antigas (`nomande.chats`, `nomande.messages.*`,
   `nomande.tags.*`).
7. Se o JSON antigo estiver corrompido, se a gravação falhar ou se a conferência divergir,
   registra `Migration failed:` no console, remove o destino parcial e **não remove** as chaves
   antigas. A próxima carga tenta de novo.

Essa migração é **local e silenciosa**; não tem relação com a tela de migração pré-conta, que
acontece depois do primeiro login.

### 5.5 Exportação e importação

- Exportar: serializa o namespace atual em JSON indentado e baixa `nomande-backup.json`.
- Importar:
  1. lê o arquivo como texto;
  2. valida com `normalizeData` (versões futuras são recusadas);
  3. se inválido, mostra “Erro ao importar dados” e não troca nada;
  4. se válido, grava, relê e confere antes de **substituir** os dados do namespace;
  5. chama `sync.enqueueAll()` para enfileirar tudo como upsert;
  6. volta para a lista de conversas.

O backup exportado inclui `version`. Backups antigos, sem o campo, continuam aceitos e são
regravados na versão atual.

A importação **não é um espelho da nuvem**:

- Ela não apaga no servidor linhas que não estão no JSON.
- Ela não remove tombstones remotos.
- Depois do próximo pull, linhas que existem apenas na nuvem podem reaparecer.
- Para uma restauração limpa, o caminho mais previsível é importar em uma conta vazia. Em
  desenvolvimento, também é possível limpar o namespace e resetar o cursor antes de importar.

### 5.6 Criptografia em repouso (avaliação)

Decisão atual: **não** criptografar `nomande.data*` / `nomande.outbox*` nesta fase.

- **Custo:** exigiria derivar ou guardar uma chave por conta, migrar caches existentes, lidar com
  perda de chave (dados irrecuperáveis) e manter o formato legível para exportação/importação.
- **Benefício:** protegeria o cache local em aparelho comprometido. O ganho é parcial porque o app
  precisa decifrar para exibir e sincronizar; a sessão já fica no armazenamento seguro.
- **Impacto no keyring:** a chave teria de viver no mesmo `secureStore` (keyring no Android,
  memória/`localStorage` fora do Tauri). Sem keyring disponível, a criptografia seria apenas
  ofuscação e criaria uma falsa sensação de segurança.
- **Pré-requisito para implementar:** definir rotação/recuperação de chave, comportamento em
  logout/troca de conta e migração versionada dos dados já gravados.

---

## 6. Migração dos dados pré-conta

### 6.1 Quando a tela aparece

`needsMigration()` retorna `true` somente se **todas** forem verdadeiras:

- há sessão (`currentUid`);
- `nomande.migration.<uid>` ainda não é `done`;
- `nomande.data` (pré-conta) tem conteúdo: pelo menos 1 conversa, nota ou tag.

Se o usuário nunca teve dados antes da conta, a tela não aparece; ele vai direto para a lista e o
pull popula os dados da nuvem.

### 6.2 O que a tela mostra

- Contagem dos dados pré-conta em `nomande.data`.
- Contagem do “cache local” do namespace atual em `nomande.data.<uid>`.
- A contagem da nuvem é apenas o cache local; **não** é uma consulta ao vivo ao servidor.
- Os botões **Mesclar** e **Usar somente a nuvem** ficam desabilitados se o motor de sync estiver
  no estado `local` (sem adaptador remoto). Isso normalmente indica configuração ausente.

### 6.3 Escolhas e efeito exato

| Escolha | Dados locais | Cursor | Outbox | Resultado |
|---|---|---|---|---|
| **Enviar este aparelho** (`device`) | Copia `nomande.data` para `nomande.data.<uid>`. | Mantém o cursor existente. | Mantém o que já existia e adiciona tudo com `enqueueAll`. | Push do local; pull a partir do cursor (se não houver cursor, desde 1970). |
| **Mesclar** (`merge`) | Copia `nomande.data` para o namespace. | **Zera** todos os cursores. | Adiciona tudo com `enqueueAll`. | Push do local; pull desde 1970; merge LWW. |
| **Usar somente a nuvem** (`cloud`) | Substitui o namespace por dados vazios. | **Zera** todos os cursores. | Zera a outbox. | Nada é enviado; pull desde 1970. |

Em todas as escolhas:

- O destino é gravado, relido e conferido antes de a decisão valer.
- Se a gravação ou a conferência falhar, a tela mostra o erro, `nomande.data` permanece e
  `nomande.migration.<uid>` **não** é gravado; o usuário pode tentar de novo.
- Depois do sucesso, `markMigrationDone(uid)` grava `nomande.migration.<uid> = "done"`.
- `discardPreAccountData()` remove `nomande.data` somente depois do sucesso.
- `sync.start()` é chamado ao final.

“Mesclar” **não** é um merge de campo nem um diff sofisticado. É: adotar o local, empurrar tudo e
trazer tudo da nuvem, resolvendo por registro com LWW no `updated_at`.

### 6.4 Por que a tela não reaparece

A flag `nomande.migration.<uid>` não é removida no logout. Isso é intencional: a decisão já foi
tomada e a cópia pré-conta foi descartada. Se for necessário reabrir a tela em desenvolvimento,
remova a flag manualmente e recrie `nomande.data`; isso não é um fluxo de produção.

---

## 7. Sincronização

### 7.1 Princípios

- **Local-first:** a UI sempre lê/escreve no `localStorage`; a nuvem é assíncrona.
- **Push antes de pull:** mudanças locais sobem primeiro, depois o servidor é consultado.
- **Outbox compactada:** no máximo uma entrada por `(tabela, id)`.
- **LWW por registro:** vence o maior `updated_at`; empate mantém o local.
- **Tombstones:** exclusão é `deleted_at`, não `DELETE` físico.
- **Idempotência:** upsert por `id` e update de tombstones podem ser repetidos sem duplicar.
- **Cursor por tabela:** `chats`, `messages` e `tags` têm cursores independentes.
- **Servidor manda no relógio:** o trigger sobrescreve `updated_at` com `now()` do PostgreSQL.
- **Merge sobre o estado atual:** o pull relê os dados imediatamente antes de gravar e aplica as linhas recebidas sobre essa leitura; edições locais feitas durante o ciclo não são descartadas.

### 7.2 Constantes

| Constante | Valor | Efeito |
|---|---|---|
| `TABLES` | `chats`, `messages`, `tags` | Ordem de push e pull. |
| `PAGE_SIZE` | 1000 | Linhas por página de pull. |
| `EPOCH` | `1970-01-01T00:00:00.000Z` | Cursor inicial. |
| `PULL_OVERLAP_MS` | 10 000 | Reconsulta os últimos 10 s a cada pull. |
| `DEBOUNCE_MS` | 1200 | Espera após uma escrita antes de sincronizar. |
| `MAX_RETRY_MS` | 60 000 | Teto do backoff. |
| `intervalMs` | 30 000 (config) | Polling em foreground. |
| Páginas por tabela | 50 | Limite de 50 mil linhas por tabela por ciclo. |

### 7.3 Outbox

Formato de `nomande.outbox.<uid>`:

```json
{
  "chats": {
    "m3k9x1a2b": { "op": "upsert", "at": "2026-12-05T13:00:00.000Z" }
  },
  "messages": {
    "m3k9x1a2c": { "op": "delete", "at": "2026-12-05T13:05:00.000Z" }
  },
  "tags": {}
}
```

- `op` é `upsert` ou `delete`.
- `at` é o horário local da mudança. Ele serve apenas para saber se a entrada mudou durante um
  flush; **não** é enviado ao servidor.
- `record(table, op, id, at)` só faz algo se houver adaptador remoto e namespace.
- Uma nova operação no mesmo `(tabela, id)` substitui a anterior. Exemplo: criar e excluir antes
  de sincronizar resulta só em `delete`.
- `pending` no status é a soma das entradas das três tabelas.
- Excluir uma conversa enfileira `delete` para cada nota e tag dela, além da própria conversa.
  Por isso `pending` pode ser maior que o número de itens visíveis.

### 7.4 Gatilhos do ciclo

`sync.start()`:

- registra `online` → flush;
- registra `offline` → status `offline`;
- registra `visibilitychange` → flush quando o documento fica visível;
- atualiza `pending` e `lastSync`;
- se houver remoto, cria um `setInterval(flush, intervalMs)` e faz um `flush()` imediato.

Além disso:

- `record()` agenda um flush com debounce de 1,2 s.
- Uma falha agenda retry com backoff exponencial: 2 s, 4 s, 8 s… até 60 s.
- O botão **Sincronizar agora** chama `flush()`.
- Voltar a ficar online chama `flush()`.
- Abrir o app (bootstrap) chama `sync.start()` e, portanto, flush imediato.

`sync.stop()` limpa timers e listeners, invalida a geração atual (descartando resultados de
requisições em voo) e bloqueia novos flushes até `start()`. É chamado no logout e antes de recriar
o motor.

### 7.5 Flush (push + pull)

Sequência:

```text
flush()
  ├─ se não há remoto/namespace ou o motor foi parado → retorna
  ├─ se já está flushing → marca “rodar de novo” e retorna o status atual
  ├─ se navigator.onLine === false → status offline e retorna
  ├─ limpa retry pendente
  ├─ captura geração + namespace de origem
  ├─ status = syncing
  ├─ snapshot = clone da outbox
  ├─ data = storage.getAll()
  ├─ pushOutbox(snapshot, data, userId)
  ├─ pullAll()                      // aborta sem gravar se a geração mudou
  ├─ clearSyncedEntries(snapshot)   // só remove entradas inalteradas
  ├─ retryDelay = 2000
  └─ status = idle, pending = contagem atual
```

Em erro:

- status = `error`, com a mensagem;
- `pending` é recalculado;
- agenda retry com backoff;
- `flushing` volta a `false` no `finally`.

Observações:

- Se o push der certo e o pull falhar, a outbox **não** é limpa; o retry reenvia os mesmos
  upserts/tombstones, o que é seguro.
- Se uma entrada mudar durante o flush, ela não é removida por `clearSyncedEntries` e permanece
  pendente.
- Um `flush` chamado enquanto outro está em andamento não é descartado: marca “rodar de novo” e
  dispara um novo ciclo assim que o atual termina (exceto após erro, que já agenda retry).
- `pullNow()` é um flush somente de pull, sem push e sem limpar a outbox.

### 7.6 Push

`pushOutbox` percorre as tabelas nesta ordem: `chats`, `messages`, `tags`.

Para cada tabela:

1. Separa entradas `delete` e `upsert`.
2. Para upserts, procura o registro no índice local.
3. Para `messages`/`tags`, se a conversa pai não existe no índice local, **ignora** o upsert
   (órfão de importação) para não violar a FK no servidor.
4. Converte para o formato remoto.
5. Envia todos os upserts em um único `upsert(rows, { onConflict: "id" })`.
6. Envia todos os deletes em um único `update({ deleted_at, updated_at }).in("id", ids)`.

Mapeamento local → remoto:

| Tabela | Campos enviados |
|---|---|
| `chats` | `id`, `user_id`, `name`, `created_at`, `updated_at` |
| `messages` | `id`, `user_id`, `chat_id`, `content`, `is_own`, `created_at`, `updated_at` |
| `tags` | `id`, `user_id`, `chat_id`, `name`, `created_at`, `updated_at` |

Pontos críticos:

- `user_id` vem de `getUserId()` (o uid ativo), nunca do registro local.
- O upsert **não envia** `deleted_at`. Em uma linha já existente, omitir a coluna preserva o
  tombstone remoto; em uma linha nova, a coluna assume o default `null`. Não há restauração
  automática: reativar um registro exige uma operação explícita que envie `deleted_at: null`.
- `updated_at` enviado pelo cliente é sobrescrito pelo trigger do servidor.
- `created_at` enviado pelo cliente não é protegido por trigger; em upsert ele pode sobrescrever o
  `created_at` remoto. O app sempre usa os valores do registro local.
- A ordem `chats` → `messages` → `tags` garante que a FK composta `(chat_id, user_id)` encontre a
  conversa. Se o push da conversa falhar, os filhos também falham naquele ciclo.
- Deletes de filhos não exigem que a conversa exista; um update sem linhas afetadas não gera erro.

### 7.7 Pull

`pullAll()`:

1. Clona os dados locais.
2. Lê os cursores por tabela.
3. Para cada tabela:
   - calcula o cursor de partida com **10 s de sobreposição**;
   - busca páginas de 1000 linhas em ordem crescente de `(updated_at, id)`;
   - a primeira página usa `updated_at > início`; as seguintes usam o cursor composto
     `updated_at > at OR (updated_at = at AND id > id)`;
   - para no máximo 50 páginas ou quando a página vier incompleta;
   - se o teto for atingido com a última página cheia, marca que há mais linhas e agenda
     outro ciclo;
   - faz merge das linhas em memória;
   - guarda `{ updated_at, id }` da última linha recebida como próximo cursor, sem persistir
     ainda.
4. `storage.replaceAll(data)` grava o resultado consolidado.
5. Só depois de a gravação local dar certo, os cursores pendentes são salvos.

O `id` no cursor evita perder linhas que compartilham o mesmo `updated_at` na borda de uma
página. Cursores antigos, salvos apenas como data, continuam aceitos: entram como
`{ updated_at, id: null }` e usam a consulta simples com sobreposição.

Se a gravação local falhar, os cursores não avançam e o próximo pull refaz a mesma janela.

A sobreposição de 10 s protege contra:

- empates de timestamp na borda da página;
- pequenas diferenças de relógio;
- linhas que chegam com `updated_at` igual ao cursor.

O pull traz tombstones (`deleted_at` não nulo), pois a consulta não filtra por isso.

O cursor salvo é o par `(updated_at, id)` da última linha retornada, não o horário da tentativa. Se
um pull não retorna linhas, o cursor daquela tabela não avança.

### 7.8 Merge LWW e tombstones

`isNewer(candidate, current)`:

- sem registro atual → o candidato vence;
- datas inválidas no candidato → não vence;
- data atual inválida → candidato vence;
- caso contrário, vence somente se `candidate > current` (empate mantém o local).

**Conversas (`mergeChats`)**

- `deleted_at` preenchido → remove a conversa e também `messages[chatId]` e `tags[chatId]` locais.
- Caso contrário, monta um registro limpo (`id`, `name`, `created_at`, `updated_at`).
- Se não existe ou o remoto é mais novo, substitui.

**Notas e tags (`mergeList`)**

- Ignora linhas cuja `chat_id` não existe no conjunto de conversas locais (incluindo conversas
  removidas por tombstone).
- `deleted_at` preenchido → remove a linha local, se existir.
- Se não existe, adiciona.
- Se existe e o remoto é mais novo, substitui.
- Ao final, ordena cada lista por `created_at` crescente.

Consequências:

- Excluir uma conversa no servidor esconde também notas/tags no cliente, mesmo que as linhas
  filhas não tenham tombstone.
- O upsert não revive mais um registro com tombstone: uma conversa só volta se houver uma
  restauração explícita. Quando isso acontecer, as notas/tags que ainda existem no servidor
  podem reaparecer.
- LWW é por registro inteiro: uma edição local e uma edição remota concorrentes não se combinam;
  uma sobrescreve a outra.
- Empate de timestamp mantém o valor local; o pull não força o valor remoto.

### 7.9 `enqueueAll`

Usado depois da migração (`device`/`merge`) e da importação:

- enfileira todas as conversas como `upsert`;
- enfileira todas as notas e tags cujo `chatId` existe em `chats`;
- ignora notas/tags órfãs;
- preserva `at` como o `updated_at` do registro;
- agenda um flush.

### 7.10 Status e diagnóstico

`getStatus()` retorna:

```js
{
  state: "local" | "idle" | "syncing" | "offline" | "error",
  lastSync: "ISO ou null",
  pending: 0,
  error: "mensagem ou null"
}
```

| Estado | Significado |
|---|---|
| `local` | Não há adaptador remoto (sem config/cliente). Também é o estado inicial da tela antes de existir sync. |
| `idle` | Último ciclo terminou bem (ou ainda não rodou). |
| `syncing` | Push/pull em andamento. |
| `offline` | `navigator.onLine === false` no momento do flush. |
| `error` | O último ciclo falhou; pode haver retry agendado. |

`lastSync` é o **maior cursor** entre as tabelas, ou seja, o watermark do servidor. Ele não é o
horário da última tentativa. Um pull bem-sucedido sem linhas novas não muda o valor. A tela pode
mostrar “Sincronizado” e um “Último sync” antigo; isso é esperado.

`pending` é a quantidade de entradas na outbox, não a quantidade de conversas/notas. Uma conversa
excluída com 10 notas pode gerar 12 entradas (10 notas + tags + conversa), por exemplo.

---

## 8. Modelo remoto (Supabase)

### 8.1 Tabelas

**`public.profiles`**

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | `uuid` PK | Referencia `auth.users(id)` com `on delete cascade`. |
| `name` | `text` | Preenchido pelo trigger com `full_name`/`name`. |
| `email` | `text` | Preenchido pelo trigger. |
| `avatar_url` | `text` | Preenchido com `avatar_url`/`picture`. |
| `created_at` | `timestamptz` | Default `now()`. |
| `updated_at` | `timestamptz` | Default `now()`; trigger sobrescreve. |

**`public.chats`**

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | `text` PK | ID gerado no cliente. |
| `user_id` | `uuid` | FK para `auth.users`, `on delete cascade`. |
| `name` | `text` not null | Nome da conversa. |
| `created_at` | `timestamptz` | Default `now()`. |
| `updated_at` | `timestamptz` | Trigger sobrescreve. |
| `deleted_at` | `timestamptz` | Tombstone. |
| — | `unique (id, user_id)` | Necessário para a FK composta dos filhos. |

**`public.messages`**

| Coluna | Tipo | Observação |
|---|---|---|
| `id` | `text` PK | ID gerado no cliente. |
| `user_id` | `uuid` | FK para `auth.users`, cascade. |
| `chat_id` | `text` not null | Conversa pai. |
| `content` | `text` not null | Texto da nota. |
| `is_own` | `boolean` not null default true | Indicador de autoria. |
| `created_at` | `timestamptz` | Default `now()`. |
| `updated_at` | `timestamptz` | Trigger sobrescreve. |
| `deleted_at` | `timestamptz` | Tombstone. |
| — | FK `(chat_id, user_id)` → `chats(id, user_id)` | `on delete cascade`. |

**`public.tags`**

Mesma estrutura de `messages`, mas com `name text not null` em vez de conteúdo/`is_own`.

### 8.2 Índices

- `chats (user_id, updated_at)`
- `messages (user_id, updated_at)`
- `messages (chat_id)`
- `tags (user_id, updated_at)`
- `tags (chat_id)`
- `profiles (updated_at)`

### 8.3 Triggers

**`touch_updated_at()`**

- `BEFORE INSERT OR UPDATE` em `profiles`, `chats`, `messages` e `tags`.
- Define `new.updated_at = now()`.
- É a fonte de verdade da versão para o LWW.

**`handle_new_user()`**

- `AFTER INSERT OR UPDATE` em `auth.users`.
- `security definer`, `search_path = public`.
- Cria/atualiza `public.profiles` com nome, e-mail e avatar dos metadados.
- Em conflito, atualiza nome/e-mail/avatar e `updated_at`.

O cliente **não** lê nem escreve `profiles` hoje; a tabela existe para o trigger e para uso futuro.
Os dados exibidos no Perfil vêm da sessão normalizada (`auth.getUser()`), não de uma consulta a
`profiles`.

### 8.4 RLS

RLS habilitado em `profiles`, `chats`, `messages` e `tags`.

| Tabela | SELECT | INSERT | UPDATE | DELETE |
|---|---|---|---|---|
| `profiles` | `id = auth.uid()` | `id = auth.uid()` | `id = auth.uid()` (using + check) | Sem policy/grant. |
| `chats` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` | `user_id = auth.uid()` |
| `messages` | `user_id = auth.uid()` e a conversa pertence ao usuário | idem no `with check` | `using` por `user_id`; `with check` inclui a conversa | `user_id = auth.uid()` |
| `tags` | idem `messages` | idem | idem | idem |

As policies de filhos usam `exists` em `chats` com `c.id = child.chat_id and c.user_id = auth.uid()`.
Isso impede anexar nota/tag a uma conversa de outra conta.

### 8.5 Grants

- `grant usage on schema public to authenticated`.
- `profiles`: `select, insert, update`.
- `chats`, `messages`, `tags`: `select, insert, update, delete`.
- `revoke all` de `anon` nas quatro tabelas.

Consequência: com a `anon key` sem login, o PostgREST não deve permitir acesso direto às tabelas.
Com um JWT de usuário, o RLS limita as linhas ao próprio `auth.uid()`.

### 8.6 Invariantes que explicam muitos erros

1. **`updated_at` é do servidor.** O cliente não consegue “forçar” uma versão mais nova com o
   timestamp local.
2. **`user_id` precisa ser o `auth.uid()`.** O adaptador envia o uid ativo; não confie em
   `user_id` vindo de JSON importado.
3. **A conversa precisa existir antes dos filhos.** A FK composta é validada no insert/update.
4. **Exclusão é lógica.** `deleted_at` não remove a linha; tombstones continuam ocupando espaço e
   só podem ser reativados por uma operação explícita de restauração que envie `deleted_at: null`.
   O sync normal não envia essa coluna.
5. **`id` é PK global da tabela, não por usuário.** Um id colidido entre contas não pode coexistir;
   um upsert com o mesmo id de outra conta tende a falhar no RLS/constraint. Os ids gerados são
   suficientemente aleatórios para tornar isso improvável em uso normal, mas importações manuais
   podem criar colisões.
6. **O pull é filtrado pelo RLS, não por um `user_id` explícito.** Se o JWT estiver errado, a
   consulta volta vazia ou com erro, não com dados de outra conta.

---

## 9. Telas e estados visíveis

### 9.1 Tela de login (`authScreen`)

- Botão **Entrar com Google**.
- Desabilitado se `config` estiver incompleto ou se `window.supabase.createClient` não existir.
- Aviso “Contas ainda não configuradas” quando falta configuração/SDK.
- Verifica `navigator.onLine === false` antes de abrir o navegador.
- Após abrir o navegador: “Aguardando a confirmação do Google…”.
- Ao receber o deep link: “Conectando à sua conta…”.
- Em erro: “Não foi possível entrar: …”.
- O texto de privacidade informa que os dados são sincronizados e que o uso offline continua
  disponível depois do primeiro login.

### 9.2 Tela de migração (`migrationScreen`)

- Mostra contagem de conversas/notas/tags do aparelho e do cache local da conta.
- A “nuvem” não é consultada ao vivo.
- **Enviar este aparelho**, **Mesclar** e **Usar somente a nuvem**.
- Mesclar/nuvem ficam desabilitados quando não há adaptador remoto.
- Em erro, reabilita os botões e mostra “Não foi possível concluir: …”.
- A decisão é explícita; nada é apagado sem confirmação.

### 9.3 Perfil (`profileScreen`)

- Avatar (URL escapada) ou inicial do nome.
- Nome e e-mail da sessão.
- Estado do sync:
  - “Somente neste aparelho” (`local`)
  - “Sincronizado” (`idle`)
  - “Enviando…” (`syncing`)
  - “Offline” (`offline`)
  - “Erro ao sincronizar” (`error`)
- Sufixo “· N pendente(s)” quando a outbox não está vazia.
- “Último sync: …”, formatado em pt-BR; é o watermark do servidor, não a hora da tentativa.
- Contagens: número de conversas e total de notas (tags não aparecem).
- **Sincronizar agora**: chama `flush()` e mostra toast conforme o resultado.
- **Exportar dados**: baixa JSON.
- **Importar dados**: valida, substitui o namespace, enfileira tudo e volta para a lista.
- **Sair**:
  - tenta sincronizar pendências antes;
  - se ainda houver pendências, pede confirmação para “Sair e descartar alterações”;
  - caso contrário, confirma “Sair da conta? O cache local deste aparelho será apagado.”;
  - o logout limpa o cache da conta atual.

O Perfil é acessado pelo menu lateral, que só existe na lista de conversas (`chats`).

---

## 10. Segurança e privacidade

### 10.1 Modelo de confiança

- O app usa a **anon key** pública. A autorização real é o JWT do usuário + RLS no Postgres.
- `service_role` nunca é usada no cliente. Se aparecer no app, é um incidente.
- O OAuth Client Secret do Google fica no Supabase (dashboard ou env do CLI), nunca no app.
- A sessão (access/refresh token) fica no keyring quando disponível; fora do Tauri, em
  `localStorage` apenas para desenvolvimento/testes.
- Os dados em cache ficam em `localStorage` comum do WebView; não são criptografados pelo app.
  A proteção é o sandbox do sistema e o gate de login.
- O logout remove o cache da conta atual. Para remover todos os caches e a sessão de uma vez,
  limpe os dados do app.
- O app não tem modo visitante; não há tela de dados sem sessão.

### 10.2 RLS e isolamento

- Cada linha de `chats`, `messages` e `tags` tem `user_id`.
- O RLS exige `user_id = auth.uid()`.
- Filhos exigem que a conversa exista e pertença ao mesmo usuário.
- A `anon key` não tem grants nas tabelas.
- O SQL Editor do Supabase roda com um papel privilegiado e **ignora RLS**. Não use o SQL Editor
  para concluir que “o RLS está funcionando”; teste com o app ou com um JWT de usuário.

### 10.3 Superfície de XSS

- Conteúdo do usuário é renderizado com `escapeHtml`/`textContent`.
- Nome de conversa, conteúdo de nota e nome de tag passam por escaping.
- Avatar usa `escapeHtml` na URL.
- A importação valida o formato antes de substituir os dados.
- O CSP restringe scripts a `'self'`, sem `unsafe-inline` para scripts; estilos permitem
  `'unsafe-inline'`.

### 10.4 Arquivos e credenciais

- `config.js` ignorado.
- `config.example.js` versionado.
- `supabase/.temp/` ignorado.
- `src-tauri/gen/` ignorado.
- Keystore e `keystore.properties` fora do repositório e ignorados.
- `google-oauth.json` em `~/.config/nomande/` é local e sensível.
- Não cole tokens, refresh tokens, secrets ou a keystore em issues/logs. A anon key é pública, mas
  também não precisa ser divulgada.

---

## 11. Limitações e decisões conhecidas

Estas limitações são intencionais ou aceitas no estado atual; não confunda com bug sem antes
verificar o desenho.

1. **Sync entre dois aparelhos físicos ainda não foi testado fisicamente.** O backend foi validado
   com dois usuários temporários, CRUD autenticado, RLS e bloqueio de anon; a sincronização
   multi-dispositivo foi exercitada em testes e em cenários lógicos.
2. **APK release assinado foi gerado, mas não instalado.** O aparelho de validação usa a build
   debug. Instalar a release exigiria desinstalar a debug por causa da assinatura diferente, o que
   apagaria os dados locais (a nuvem permanece).
3. **“Último sync” é watermark do servidor.** Não é o horário da última tentativa; um pull sem
   linhas novas não atualiza o valor.
4. **LWW por registro inteiro.** Não há merge por campo, nem tela de conflito.
5. **Empate de timestamp mantém o local.** O critério é `>` estrito.
6. **Tombstones sobrevivem ao upsert, sem restauração automática.** O payload não envia mais
   `deleted_at`, então uma cópia antiga não desfaz a exclusão feita em outro aparelho. Ainda não há
   fluxo explícito de restauração na interface.
7. **`id` é PK global por tabela.** Colisões entre contas são improváveis com os ids gerados, mas
   importações manuais podem provocá-las.
8. **Tombstones não são purgados automaticamente.** Não há job de retenção/limpeza.
9. **Não há Realtime.** O ciclo é polling de 30 s + eventos de foco/rede + debounce.
10. **Não há sync em background com o app fechado.** Timers só existem com o processo vivo.
11. **Importação não é espelho.** Linhas que só existem na nuvem podem reaparecer após o pull.
12. **Caches de outras contas permanecem no aparelho após o logout.** Apenas o namespace atual é
    limpo.
13. **A flag de migração persiste após o logout.** Reentrar na mesma conta não reoferece a decisão.
14. **O cliente não consome `profiles`.** A tabela é populada pelo trigger; os dados de perfil
    exibidos vêm da sessão.
15. **Keyring pode cair para memória.** Nesse caso, a sessão não sobrevive a fechar o app.
16. **Primeiro login exige rede.** Não há fila de autenticação offline.
17. **Sem modo visitante.** Decisão de produto.
18. **O pull tem limite de 50 páginas de 1000 por tabela por ciclo.** Volumes maiores que 50 mil
    linhas por tabela em um único intervalo precisam de mais ciclos; ao atingir o teto com a
    última página cheia, o motor agenda o próximo ciclo automaticamente em vez de marcar a tabela
    como concluída.
19. **Flush em voo é invalidado no logout, mas a requisição HTTP não é abortada.** `sync.stop()`
    incrementa uma geração; ao voltar, o flush antigo compara geração e namespace antes de
    qualquer gravação e descarta o resultado. A requisição continua ocupando rede até terminar.
    Coberto por teste de troca de namespace durante o pull.
20. **Relógio do aparelho influencia o LWW local.** O `updated_at` local é gerado pelo cliente, e
    o push não devolve o timestamp do servidor para atualizar o cache. Um relógio adiantado pode
    fazer uma cópia local parecer mais nova e ignorar uma edição remota legítima no próximo merge.
    Mantenha data/hora automáticas; se houver suspeita, compare `now()` do servidor com o relógio
    do aparelho.

---

## 12. Diagnóstico: catálogo de erros

### 12.1 Triagem rápida

Antes de investigar a fundo, responda:

1. O erro acontece no **login**, na **migração**, no **Perfil** ou na **sincronização**?
2. A tela mostra “Sem internet”, `offline`, `error`, `local` ou nenhum status?
3. `pending` é maior que zero? Ele muda após **Sincronizar agora**?
4. O erro aparece em **um aparelho** ou em todos? Já funcionou antes?
5. É um erro de **rede/DNS**, **autenticação**, **RLS/FK** ou **configuração**?
6. O app foi reinstalado, trocado de debug para release ou teve os dados limpos?

### 12.2 Login e sessão

| Sintoma | Causa provável | Como confirmar | Correção |
|---|---|---|---|
| “Contas ainda não configuradas” na tela de login | `config.js` ausente/vazio ou SDK não carregado. | Verifique se `config.js` existe e se `window.supabase?.createClient` existe no console/DevTools. | Copie `config.example.js` para `config.js` e preencha URL/anon key; confirme o `<script>` do SDK e o CSP. |
| Botão **Entrar com Google** desabilitado | `isConfigured` falso ou SDK ausente. | DevTools: `window.supabase`, campos do config. | Corrija a configuração/SDK; rebuild se o arquivo não estiver no bundle. |
| Navegador abre, mas nada acontece ao voltar | Deep link não configurado/registrado ou redirect fora da allowlist. | Confira `tauri.conf.json`, `additional_redirect_urls` e o intent filter; teste com `adb shell am start -W -a android.intent.action.VIEW -d "com.nomande.app://auth/callback?code=teste"`. | Corrija a URL no Supabase e o deep link; reinstale o APK; limpe o app se o link abrir no navegador. |
| “Não foi possível entrar: access_denied” | O usuário cancelou o consentimento ou o app OAuth está bloqueado. | Logs do Google/Supabase Auth. | Repetir o login; se o app estiver em teste, adicionar o usuário como testador. |
| “redirect_uri_mismatch” / “invalid_client” | Client ID/Secret ou callback do Google errado. | Google Cloud Console × Supabase Provider × callback exibido no erro. | Corrigir o callback `https://<ref>.supabase.co/auth/v1/callback` e as credenciais no Supabase. |
| “pkce_code_verifier_not_found” / “flow_state_not_found” | O callback chegou em outro contexto, o storage foi limpo ou o link foi aberto fora do app. | Verifique se o login foi iniciado no mesmo app/aparelho e se os dados não foram limpos no meio. | Iniciar um novo login do zero no mesmo app; não reutilizar o link. |
| “invalid_grant” / “code already used” | Código expirado, reutilizado ou trocado duas vezes. | Logs do Supabase Auth. | Iniciar um novo login; não tocar duas vezes no mesmo callback. |
| Login funciona, mas após fechar o app volta ao login | Keyring indisponível (modo memória) ou sessão não persistida. | Console: “Keyring indisponível…”; em modo memória a sessão só existe enquanto o app está vivo. | Verificar plugin/permissões do keyring e rebuild; se necessário, entrar novamente. |
| Sessão some sozinha / “invalid refresh token” | Sessão revogada, refresh token expirado ou relógio do aparelho errado. | Logs de Auth; comparar hora do aparelho com a do servidor. | Ajustar data/hora; entrar de novo. O cache de dados é preservado. |
| Deep link chega, mas o app já está aberto e não reage | Listener `deep-link://new-url` não registrado ou app em segundo plano. | Logs do Tauri/Android; testar cold start e foreground. | Confirmar `watchDeepLinks`; reabrir o app; reinstalar se o plugin não estiver ativo. |
| Erro de CSP com `supabase.co` | Domínio fora de `connect-src` (ex.: Supabase local ou domínio próprio). | Console do WebView mostra bloqueio de CSP. | Adicionar a origem exata em `connect-src` e rebuild. |

### 12.3 Dados e migração

| Sintoma | Causa provável | Como confirmar | Correção |
|---|---|---|---|
| Dados antigos não aparecem | Chaves legadas não migradas ou `nomande.data` corrompido. | Inspecionar `nomande.chats`, `nomande.messages.*`, `nomande.data` no DevTools. | Corrigir/restaurar o JSON; a migração roda na próxima abertura se `nomande.data` não existir. |
| Tela de migração não aparece mesmo com dados antigos | Flag `nomande.migration.<uid>` já é `done`, ou `nomande.data` está vazio/ausente. | Verificar as duas chaves. | Em produção, isso é esperado após a decisão. Em dev, remover a flag e recriar os dados. |
| Botões **Mesclar**/**Usar somente a nuvem** desabilitados | Sync no estado `local` (sem adaptador remoto). | Perfil mostra “Somente neste aparelho”; `auth.client` nulo. | Corrigir `config.js`/SDK e entrar de novo. |
| “Usar somente a nuvem” parece ter apagado tudo | O namespace foi esvaziado e o cursor zerado; o pull ainda não rodou ou falhou. | Ver `pending`, estado do sync e logs de erro. | Aguardar/conectar; usar **Sincronizar agora**; verificar RLS/rede. |
| Dados de outra conta aparecem | Namespace não trocado, sessão antiga ou RLS quebrado. | Perfil mostra o e-mail esperado? `nomande.data.<uid>` confere? | Sair e entrar de novo; validar políticas RLS; nunca usar `service_role` no app. |
| Após logout, tela de migração reaparece ou dados antigos surgem | Um pull em voo terminou depois da troca de namespace e gravou em `nomande.data` (pré-conta). | Ver se existe `nomande.data` sem sufixo; saber se o logout ocorreu durante “Enviando…”. | Limpar os dados do app; evitar sair durante o sync; ver limitação 19. |
| Importação “com sucesso”, mas dados antigos voltam | Importação é replace local + enqueue; o pull traz linhas que só existem na nuvem. | Comparar JSON importado com o servidor. | Esperado. Importar em conta vazia ou limpar o servidor antes; não trate import como espelho. |
| Exportação vazia | Namespace sem dados ou `nomande.data.<uid>` corrompido. | Ver a chave no DevTools. | Restaurar backup/JSON; verificar se a conta correta está ativa. |

### 12.4 Sincronização

| Sintoma | Causa provável | Como confirmar | Correção |
|---|---|---|---|
| Status “Somente neste aparelho” | Sem adaptador remoto (`auth.client` nulo) ou sem namespace. | Config/SDK; `auth.client`; sessão ativa. | Configurar Supabase, entrar de novo e reabrir o app. |
| Status “Offline” mesmo com internet | `navigator.onLine === false` (interface de rede desligada ou modo avião). | Console: `navigator.onLine`. | Religar a rede; o evento `online` dispara o flush. |
| Erro de rede/DNS, mas status não é “Offline” | `navigator.onLine` é `true`, porém a resolução/conexão falha. | Mensagem do erro; `adb logcat`; teste de DNS. | Corrigir rede/VPN/DNS; o retry com backoff continua. |
| “Erro ao sincronizar” genérico | 401/403, RLS, FK, schema ausente, 5xx ou timeout. | Ver `status.error` no console/DevTools e logs do Supabase. | Tratar conforme as linhas abaixo; o retry é automático. |
| Pendências não zeram | Flush em andamento, offline, erro persistente ou entrada alterada durante o flush. | `pending`, estado, logs; tentar **Sincronizar agora**. | Corrigir a causa; aguardar o intervalo/retry; reabrir o app. |
| “Sincronizado”, mas o outro aparelho não recebe | O outro aparelho não sincronizou, está com cursor adiantado ou o registro não foi enviado. | Ver `updated_at` no servidor e o cursor local do outro aparelho. | Abrir/sincronizar o outro aparelho; se necessário, resetar o cursor (dev). |
| Exclusão reaparece | Um upsert antigo reviveu o registro (versões anteriores enviavam `deleted_at: null`). | Conferir `deleted_at` no servidor e a versão do app no aparelho antigo. | Atualizar o app, apagar de novo e deixar o tombstone propagar; não reativar sem operação explícita. |
| Notas/tags não sobem | Conversa pai ausente no servidor; upsert órfão é ignorado. | `pending`, logs de FK, conferir se a conversa existe no servidor. | Sincronizar a conversa primeiro; corrigir o JSON importado; recriar o vínculo. |
| Erro de FK `messages_chat_owner_fk`/`tags_chat_owner_fk` | `chat_id` não existe ou pertence a outro usuário. | Consultar a conversa no servidor; ver se o id do filho está órfão. | Corrigir/remover o órfão; garantir push da conversa antes; validar importação. |
| “new row violates row-level security policy” | `user_id` diferente de `auth.uid()`, sessão errada, projeto errado ou filho sem conversa. | Logs do PostgREST; conferir `auth.uid()` com o JWT real. | Usar o uid da sessão; entrar na conta correta; validar RLS; não usar anon. |
| “permission denied for table” | Grants não aplicados ou acesso com `anon`. | `information_schema.role_table_grants`; logs. | Rodar a migration; usar JWT autenticado; não conceder a `anon`. |
| “relation does not exist” / “column does not exist” | Migration não aplicada ou schema divergente. | `\d public.chats`/SQL Editor. | Rodar `0001_accounts_and_sync.sql`; se a tabela já existia com outro schema, criar migration corretiva. |
| “duplicate key value violates unique constraint” | ID colidiu com uma linha de outra conta ou importação. | Consultar o id nas três tabelas. | Gerar novo id/limpar o dado importado; não reutilizar ids entre contas. |
| “JWT expired” / 401 | Token expirado, relógio errado ou refresh revogado. | Logs de Auth; hora do aparelho. | Ajustar relógio; reabrir o app; se revogado, entrar de novo. |
| 429 / 5xx | Rate limit ou instabilidade do Supabase. | Logs/API. | Aguardar o backoff; reduzir frequência; tentar de novo. |
| “Último sync” nunca ou muito antigo | Nenhum cursor foi gravado (pull sem linhas) ou o watermark é antigo. | `nomande.lastSync.<uid>`. | Esperado em alguns casos; verificar se há linhas novas no servidor. |
| Sincronização fica parada por até 30 s | Um flush concorrente retornou cedo e não reagendou. | Sequência de logs/status. | Aguardar o intervalo, mudar de tela (visibility) ou tocar em **Sincronizar agora**. |

### 12.5 Servidor, RLS e schema

| Sintoma | Causa provável | Como confirmar | Correção |
|---|---|---|---|
| Usuário A vê dados de B | RLS desabilitado, policy ausente ou app usando `service_role`. | `pg_policies`, `relrowsecurity`, grants; inspecionar a chave usada. | Reaplicar migration; habilitar RLS; usar somente anon key no app. |
| Anon consegue ler/escrever | `revoke`/grants não aplicados. | Teste REST com a anon key; grants. | Reaplicar o bloco de grants/revokes; nunca expor service_role. |
| `profiles` vazio | Trigger `on_auth_user_created` não criado ou usuário anterior ao trigger. | `select * from public.profiles`; `information_schema.triggers`. | Recriar trigger; fazer upsert do perfil para usuários existentes. |
| `updated_at` não muda | Trigger não existe ou foi removido. | `information_schema.triggers`; atualizar uma linha e comparar. | Recriar `touch_updated_at` nas quatro tabelas. |
| Pull não traz linhas novas | `updated_at` não avança, cursor errado ou RLS filtrando. | `max(updated_at)`; cursor local; JWT. | Corrigir trigger/cursor; validar RLS; resetar cursor em dev. |
| Linhas órfãs no servidor | Importação/uso antigo criou filhos sem conversa; FK pode ter sido adicionada depois. | Consulta de órfãos por `left join`. | Limpar órfãos manualmente com cuidado; corrigir a importação. |
| Tombstones acumulando | Exclusão lógica por design. | Contagem `deleted_at is not null`. | Sem ação urgente; planejar retenção/limpeza se necessário. |

### 12.6 Rede, aparelho e build

| Sintoma | Causa provável | Como confirmar | Correção |
|---|---|---|---|
| `ERR_NAME_NOT_RESOLVED` para Supabase/Google | DNS, Doze, VPN ou bloqueador (ex.: AdGuard). | `adb logcat`; testar resolução em outro app/navegador. | Reciclar Wi-Fi/rede, desativar VPN/Private DNS temporariamente, reabrir o app. Não é bug do app. |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Assinatura diferente (debug × release) ou versão. | `adb install` mostra a assinatura. | Instalar a build com a mesma assinatura ou desinstalar (apaga dados locais; nuvem permanece). |
| `adb: device offline` / `unauthorized` | Depuração USB/rede não autorizada. | `adb devices`. | Autorizar no aparelho; reconectar; pedir a porta ADB atual ao usuário (ela muda). |
| APK não instala / versão antiga | `versionCode`/assinatura. | `adb install -r` e logs. | Ajustar versão ou desinstalar; nunca commitar keystore. |
| Release sem dados após instalar sobre debug | Assinatura diferente exigiu desinstalação; keyring/localStorage foram apagados. | Confirmar que houve uninstall. | Entrar de novo; os dados vêm da nuvem. |
| App abre no login após atualização | Sessão no keyring não sobreviveu ou o keyring falhou. | Console/logcat; tentar login. | Entrar de novo; investigar keyring se recorrente. |
| WebView sem DevTools | Build release/debug sem depuração remota habilitada. | `chrome://inspect` não lista o app. | Usar build debug; habilitar depuração do WebView; caso contrário, usar logcat. |

---

## 13. Runbook de operação e debug

### 13.1 Coleta de evidências (sem segredos)

Registre:

- versão/commit e tipo de build (debug/release);
- modelo e versão do Android;
- conta (e-mail ou uid; **não** tokens);
- passos exatos e horário;
- estado do sync (`state`, `pending`, `lastSync`, `error`);
- mensagem de erro completa;
- se o problema ocorre em outro aparelho/conta;
- se houve reinstalação, troca de assinatura ou limpeza de dados;
- captura de tela e trecho de log.

Não registre:

- access token, refresh token, `nomande.auth`, `nomande.session`;
- Client Secret do Google;
- keystore, `keystore.properties`, `google-oauth.json`;
- conteúdo pessoal das notas, a menos que seja indispensável e autorizado.

### 13.2 Logs no Android

```bash
adb devices
adb logcat -c
adb logcat | grep -iE "nomande|tauri|keyring|supabase|chromium|console|error"
```

Observações:

- As tags variam por build/plugin; se o filtro não pegar nada, rode `adb logcat` sem filtro por
  alguns segundos.
- Erros de rede/DNS aparecem no log do WebView/Chromium.
- “Keyring indisponível” e “Migration failed” são mensagens do próprio app.
- Em build debug, tente `chrome://inspect` para abrir o DevTools do WebView. Em release, a
  depuração pode estar desabilitada.

### 13.3 DevTools / console

Com o DevTools aberto, verifique:

```js
// config e SDK
window.supabase?.createClient

// Fora do Tauri (testes/dev): sessão normalizada.
// Em Tauri, nomande.session fica no keyring e NÃO aparece no localStorage.
JSON.parse(localStorage.getItem("nomande.session") || "null")

// chaves de dados (valem também no Tauri)
Object.keys(localStorage).filter(k => k.startsWith("nomande."))

// dados e outbox do usuário ativo
JSON.parse(localStorage.getItem("nomande.data.<uid>") || "null")
JSON.parse(localStorage.getItem("nomande.outbox.<uid>") || "null")
JSON.parse(localStorage.getItem("nomande.lastSync.<uid>") || "null")
```

Não copie tokens para issues. Em Tauri, a sessão não está no `localStorage`; use o Perfil e os logs
para confirmar o estado.

Não há um objeto global oficial do sync exposto para debug. Use a tela de Perfil ou adicione logs
temporários em desenvolvimento.

### 13.4 Consultas SQL úteis

> O SQL Editor do Supabase roda com papel privilegiado e **não** aplica RLS. Use as consultas para
> inspecionar dados, não para provar isolamento. Substitua `<uid>` pelo UUID real.

Snapshot por usuário:

```sql
select 'chats' as tabela,
       count(*) filter (where deleted_at is null) as ativos,
       count(*) filter (where deleted_at is not null) as tombstones,
       max(updated_at) as ultimo_updated_at
from public.chats
where user_id = '<uid>'
union all
select 'messages',
       count(*) filter (where deleted_at is null),
       count(*) filter (where deleted_at is not null),
       max(updated_at)
from public.messages
where user_id = '<uid>'
union all
select 'tags',
       count(*) filter (where deleted_at is null),
       count(*) filter (where deleted_at is not null),
       max(updated_at)
from public.tags
where user_id = '<uid>';
```

Últimas conversas:

```sql
select id, name, created_at, updated_at, deleted_at
from public.chats
where user_id = '<uid>'
order by updated_at desc
limit 20;
```

Órfãos:

```sql
select m.id, m.chat_id, m.user_id
from public.messages m
left join public.chats c
  on c.id = m.chat_id and c.user_id = m.user_id
where c.id is null
limit 50;

select t.id, t.chat_id, t.user_id
from public.tags t
left join public.chats c
  on c.id = t.chat_id and c.user_id = t.user_id
where c.id is null
limit 50;
```

Políticas e RLS:

```sql
select tablename, policyname, cmd, qual, with_check
from pg_policies
where schemaname = 'public'
  and tablename in ('profiles', 'chats', 'messages', 'tags')
order by tablename, policyname;

select relname, relrowsecurity
from pg_class
where relnamespace = 'public'::regnamespace
  and relname in ('profiles', 'chats', 'messages', 'tags');
```

Grants:

```sql
select table_name, grantee,
       string_agg(privilege_type, ', ' order by privilege_type) as privilegios
from information_schema.role_table_grants
where table_schema = 'public'
  and table_name in ('profiles', 'chats', 'messages', 'tags')
  and grantee in ('anon', 'authenticated')
group by table_name, grantee
order by table_name, grantee;
```

Usuários e último login (contém PII; use com cuidado):

```sql
select id, email, created_at, last_sign_in_at
from auth.users
order by last_sign_in_at desc nulls last
limit 20;
```

Comparação de relógio:

```sql
select now() as agora_do_servidor;
```

### 13.5 Teste de isolamento com dois usuários

Procedimento manual:

1. Criar dois usuários de teste (Google ou e-mail, se habilitado).
2. Entrar com A, criar uma conversa e uma nota.
3. Sair e entrar com B; confirmar que B não vê nada de A.
4. Criar dados em B; voltar para A; confirmar que A não vê B.
5. Opcional: com um JWT de A, tentar ler uma linha de B via REST; deve falhar ou voltar vazio.
6. Opcional: com a anon key, tentar acessar as tabelas; deve ser negado.
7. Remover os usuários de teste depois.

O RLS não deve ser validado apenas no SQL Editor, que ignora as policies.

### 13.6 Reset local

- **Logout:** remove sessão e cache da conta atual; preserva outras contas e a nuvem.
- **Limpar dados do app:**
  ```bash
  adb shell pm clear com.nomande.app
  ```
  Remove sessão, todos os caches, outbox, cursores e flags de migração. A nuvem não é afetada.
- **DevTools:** remover chaves `nomande.*` manualmente; cuidado: a sessão no keyring pode
  continuar, e o app pode restaurar a conta. Prefira o logout.
- **Servidor:** não apague linhas manualmente sem necessidade. Exclusões normais devem ser feitas
  pelo app (tombstones). Se precisar limpar dados de teste, use um usuário de teste e confirme o
  `user_id`.

### 13.7 Build e instalação

```bash
npm install
npm test
npm run tauri -- dev
```

Android debug:

```bash
npm run tauri -- android build --debug --target aarch64
```

APK:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

Android release assinado:

```bash
npm run tauri -- android build --apk --target aarch64
```

APK:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

Instalação:

```bash
adb connect <ip-do-aparelho>:<porta>
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb shell monkey -p com.nomande.app -c android.intent.category.LAUNCHER 1
```

Regras operacionais:

- O caminho oficial do Android é `src-tauri/gen/android`. A pasta `android/` na raiz é um wrapper
  antigo e não é usada pelo build.
- **Pergunte a porta ADB atual antes de conectar/instalar**; ela muda quando o Wi-Fi é reciclado.
- A assinatura release lê `src-tauri/gen/android/keystore.properties`, que aponta para
  `~/.config/nomande/keystore.properties` e para a keystore em `~/.config/nomande/`.
- Nunca commite keystore ou propriedades.
- Instalar release sobre debug normalmente exige desinstalar; a nuvem preserva os dados, mas o
  cache local e a sessão são apagados.

---

## 14. Testes e validação

### 14.1 Suíte

```bash
npm test
```

A suíte usa `playwright-core` com o Chrome/Chromium do sistema, serve `src-tauri/dist/` e injeta
uma sessão falsa no `localStorage` (fora do Tauri, o `secureStore` usa `localStorage`). Ela não
chama o Supabase real; o teste de sync usa um adaptador remoto mockado.

A suíte lê `src-tauri/dist/js/config.js` e o serve com as credenciais zeradas. Por isso o arquivo
precisa existir mesmo em uma instalação limpa: copie `config.example.js` para `config.js` (pode
deixar os campos vazios para rodar os testes). Sem `config.js`, o servidor de teste falha ao ler o
arquivo.

Estado de referência: **24/24 testes passando**.

Cobertura por área:

| Área | Exemplos |
|---|---|
| Base e navegação | abre na lista sem erros; fluxo e parâmetros; voltar do Android; overlays. |
| Dados legados | migra `nomande.chats`/`messages`/`tags` para `nomande.data`. |
| CRUD e UI | cria conversa, abre chat, envia nota, edita/exclui, busca, tags, resumo. |
| Segurança de conteúdo | conteúdo do usuário é renderizado como texto (XSS). |
| Backup | exporta/importa dados validados; importação inválida não troca. |
| Gate de conta | sem sessão mostra login e esconde dados; logout apaga cache e volta ao login. |
| Namespace | isola dados de contas diferentes. |
| Callback | valida scheme, host, path, código e erro. |
| Sync | outbox compacta, merge LWW vence, tombstones removem, cursores. |

### 14.2 O que a suíte **não** cobre

- OAuth real com Google (browser, consentimento, redirect).
- Chamadas reais ao Supabase (PostgREST/Auth/RLS).
- Keyring real do Android/desktop.
- Deep link real no Android.
- Sincronização entre dois aparelhos físicos.
- Build/instalação no aparelho.
- Migração de dados em produção.

Esses pontos exigem validação manual/backend. O backend já foi validado com OAuth/PKCE real,
sessão Google, CRUD autenticado, RLS com dois usuários temporários e bloqueio de anon.

### 14.3 Validação mínima antes de publicar

1. `npm test` passa.
2. `git diff --check` limpo.
3. Nenhum segredo no diff (`config.js`, keystore, tokens, env).
4. Login real no aparelho.
5. Perfil mostra a conta correta e o status.
6. Criar/editar/excluir conversa, nota e tag; `pending` volta a zero.
7. Verificar as linhas no Supabase para o uid correto.
8. Logout → cache some; login de novo → dados voltam da nuvem.
9. Modo offline → editar → voltar online → sincronizar.
10. Force-stop → reabrir → sessão restaurada (se keyring ok).
11. Migração pré-conta em um aparelho com dados antigos (quando aplicável).
12. Deep link de cold start e com o app aberto.

---

## 15. Checklist rápido

### “O login não funciona”

- [ ] `config.js` existe e tem URL/anon key.
- [ ] `window.supabase.createClient` existe.
- [ ] Google provider habilitado no Supabase.
- [ ] Callback do Google = `https://<ref>.supabase.co/auth/v1/callback`.
- [ ] `com.nomande.app://auth/callback` está em `additional_redirect_urls`.
- [ ] Deep link no `tauri.conf.json` e intent filter do Android.
- [ ] Teste o link com `adb shell am start -W -a android.intent.action.VIEW -d "com.nomande.app://auth/callback?code=teste"`.
- [ ] Sem VPN/DNS bloqueando; `adb logcat` aberto.

### “O sync não funciona”

- [ ] Perfil não está em “Somente neste aparelho”.
- [ ] `navigator.onLine` é `true`.
- [ ] `pending` e `error` no Perfil.
- [ ] Supabase Auth/API/Postgres logs.
- [ ] Migration SQL aplicada (tabelas, triggers, RLS, grants).
- [ ] Usuário autenticado correto (`auth.uid()`).
- [ ] Conversa existe no servidor antes das notas/tags.
- [ ] Sem violação de RLS/FK.
- [ ] Cursor em `nomande.lastSync.<uid>`.

### “Os dados sumiram”

- [ ] A conta exibida no Perfil é a esperada.
- [ ] Existe `nomande.data.<uid>`?
- [ ] O JSON está válido?
- [ ] Houve logout/limpeza de dados/reinstalação?
- [ ] As linhas existem no Supabase para o uid?
- [ ] O pull está avançando (`updated_at` no servidor × cursor local)?
- [ ] A importação substituiu o namespace?
- [ ] O aparelho estava offline e a outbox foi descartada no logout?

### “Vou publicar uma correção”

- [ ] Alterei o comportamento? Atualizei/adicionei teste.
- [ ] Preservei as chaves e o formato de `nomande.data`.
- [ ] Preservei escaping/XSS.
- [ ] Não commitei `config.js`, keystore, tokens ou `supabase/.temp`.
- [ ] `npm test` passou.
- [ ] Build debug/release conforme o caso.
- [ ] Pedi a porta ADB atual antes de instalar.
- [ ] Validei no aparelho e registrei o resultado.

---

## 16. Glossário

| Termo | Significado |
|---|---|
| **Namespace** | Sufixo `.uid` nas chaves locais que isola o cache de cada conta. |
| **Outbox** | Fila local compactada de operações pendentes (`upsert`/`delete`) por tabela e id. |
| **Push** | Envio de upserts/tombstones da outbox para o Supabase. |
| **Pull** | Busca incremental de linhas com `updated_at > cursor`. |
| **Cursor** | Marca d'água por tabela, gravada em `nomande.lastSync.<uid>`. |
| **Watermark** | Maior cursor entre as tabelas; exibido como “Último sync”. |
| **LWW** | Last-write-wins: vence o maior `updated_at`; empate mantém o local. |
| **Tombstone** | Linha com `deleted_at` preenchido, usada para propagar exclusão. |
| **Soft delete** | Exclusão lógica; a linha permanece no banco. |
| **Pré-conta** | Dados em `nomande.data` antes do primeiro login; passam pela tela de migração. |
| **PKCE** | Refere-se a Proof Key for Code Exchange; o Supabase guarda o verificador e exige o mesmo storage no callback. |
| **RLS** | Row Level Security do Postgres; cada usuário só acessa as próprias linhas. |
| **Anon key** | Chave pública do Supabase usada no app; não é segredo, mas depende do RLS. |
| **Service role** | Chave administrativa que ignora RLS; **nunca** usar no app. |
| **Keyring** | Armazenamento seguro do sistema (Android Keystore, Keychain etc.) via plugin Tauri. |
| **Deep link** | URL `com.nomande.app://auth/callback` que devolve o controle ao app após o OAuth. |
| **Cold start** | App iniciado do zero; o deep link é obtido por `get_current`. |
| **Foreground** | App visível; o polling de 30 s e o evento de visibilidade atuam. |

---

### Nota final

Este documento descreve o comportamento observado no commit `308cd58`. Se o código de contas/sync
mudar, atualize as seções afetadas — especialmente constantes, chaves de storage, formato da
outbox, policies/RLS e o catálogo de erros.
