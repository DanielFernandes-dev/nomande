# Arquitetura — Nômade

**Última atualização:** 2026-12-04
**Escopo:** frontend (`src-tauri/dist/`) e integração Tauri/Supabase
**Fonte oficial do fluxo:** `src-tauri/dist/js/flows/appFlow.js`

Este documento é derivado do `appFlow.js`. Se houver divergência, o código do fluxo prevalece.

---

## 1. Visão geral

O frontend usa **módulos de tela + mapa de navegação declarativo** (FSM enxuta, sem engine genérica):

- Cada tela é um nó `screen`.
- Cada menu, modal e confirmação é um nó `overlay`.
- Cada ação do usuário é uma aresta `on.evento → destino`.
- O navegador só executa transições declaradas no nó atual.
- Nenhuma tela conhece outra tela por nome: ela dispara eventos.
- O fluxo não tem lógica; é só dados.

Sem framework, sem bundler e sem dependência de runtime.

---

## 2. Estrutura

```text
src-tauri/dist/
├── index.html                 # markup + CSS + <script type="module">
├── css/
│   ├── base.css               # variáveis, reset, layout, cabeçalho
│   ├── components.css         # FAB, sidebar, tags, modal, sheet, toast
│   └── screens.css            # lista, conversa, perfil, login e migração
└── js/
    ├── main.js                # composição, bootstrap, sessão e ciclo do sync
    ├── config.js              # URL e anon key pública do Supabase
    ├── core/
    │   ├── dom.js             # $, $$, uid, escapeHtml, formatTime
    │   ├── storage.js         # cache por usuário, migração, outbox e cursores
    │   ├── secureStore.js     # sessão protegida + fallback fora do Tauri
    │   ├── auth.js            # Supabase Auth, PKCE, deep link e sessão
    │   ├── sync.js            # outbox versionada, push condicional, pull e conflitos
    │   ├── navigate.js        # navegador, overlays e History API
    │   └── toast.js
    ├── flows/
    │   └── appFlow.js         # O FLUXOGRAMA
    ├── screens/
    │   ├── authScreen.js      # login Google e estados
    │   ├── migrationScreen.js # decisão dos dados pré-contas
    │   ├── chatsScreen.js
    │   ├── chatScreen.js      # composição da conversa
    │   ├── chat/              # composer, lista de notas e tags
    │   ├── profileScreen.js   # composição da conta
    │   └── profile/           # status/sync, estatísticas, backup e ações
    ├── ui/
    │   ├── chrome.js          # menu, voltar, busca e FAB por tela
    │   ├── modal.js
    │   ├── markdownEditor.js  # abas, toolbar e prévia do editor
    │   ├── actionSheet.js
    │   ├── longPress.js
    │   ├── sidebar.js
    │   ├── overlayController.js # modal/folha de ações genéricos
    │   ├── overlays/          # fluxos de sidebar, conversas e notas
    │   └── overlays.js        # agrega os fluxos de overlay
    ├── vendor/
    │   └── supabase.js        # supabase-js vendorizado (v2.120.0)
    └── actions/
        ├── chats.js
        ├── messages.js
        ├── tags.js
        └── backup.js
```

O backend é definido por [`supabase/migrations/0001_accounts_and_sync.sql`](supabase/migrations/0001_accounts_and_sync.sql) e, para revisão/conflitos, por [`supabase/migrations/0002_sync_revision.sql`](supabase/migrations/0002_sync_revision.sql) (aplicar somente após backup e revisão).

---

## 3. Fluxograma

```mermaid
flowchart TD
  boot([abrir app]) --> session{tem sessão?}
  session -- não --> auth[Login Google]
  session -- sim --> pending{tem dados pré-contas?}
  auth -- autenticado --> pending
  pending -- sim --> migration[Escolher dados]
  pending -- não --> chats
  migration --> chats

  subgraph telas [Telas]
    auth
    migration
    chats[Lista de conversas]
    chat[Conversa / notas]
    profile[Perfil e conta]
  end

  subgraph overlays [Overlays]
    sidebar[Menu lateral]
    newChat[Nova conversa]
    menuChat[Menu da conversa]
    editChat[Editar conversa]
    confirmChat[Confirmar exclusão da conversa]
    menuNote[Menu da nota]
    editNote[Editar nota]
    confirmNote[Confirmar exclusão da nota]
  end

  subgraph efeitos [Sem troca de tela]
    summary[Resumo → toast]
    tags[Tags → diálogo nativo]
    backup[Exportar/importar]
    sync[Sincronização automática/manual]
  end

  chats -- menu --> sidebar
  sidebar -- perfil --> profile
  sidebar -- fechar --> chats
  profile -- voltar --> chats
  profile -- importar com sucesso --> chats
  profile -- sair --> auth

  chats -- tocar conversa --> chat
  chats -- botão + --> newChat
  newChat -- criar --> chat
  newChat -- cancelar --> chats
  chats -- toque longo --> menuChat
  chats -. editar inline (hover) .-> editChat
  chats -. excluir inline (hover) .-> confirmChat
  menuChat -- editar --> editChat
  menuChat -- excluir --> confirmChat
  menuChat -- fechar --> chats
  editChat -- salvar --> chats
  confirmChat -- confirmar --> chats
  confirmChat -- cancelar --> chats

  chat -- voltar --> chats
  chat -- toque longo --> menuNote
  chat -. editar inline (hover) .-> editNote
  chat -. excluir inline (hover) .-> confirmNote
  menuNote -- editar --> editNote
  menuNote -- excluir --> confirmNote
  menuNote -- fechar --> chat
  editNote -- salvar --> chat
  confirmNote -- confirmar --> chat
  confirmNote -- cancelar --> chat

  chat -. resumo .-> summary
  chat -. tags .-> tags
  profile -. exportar/importar .-> backup
  chats -. escrita/login/online .-> sync
  profile -. sincronizar agora .-> sync
```

---

## 4. Navegação

### 4.1 Tela

Ao entrar em uma tela, o navegador:

1. executa `onExit` da tela anterior;
2. atualiza o cabeçalho com o `chrome` do nó;
3. executa `onEnter(params)` da tela de destino.

As telas recebem **parâmetros explícitos**:

```js
nav.dispatch("openChat", { chatId });
```

Não existe `currentChatId` global. O estado temporário (busca, rolagem, composer) pertence à tela.

### 4.2 Overlays

Overlays abrem sobre a tela atual e não entram no histórico de telas.

Operações do navegador:

- `openOverlay` — empilha o overlay.
- `replaceOverlay` — troca o topo pelo próximo overlay.
- `closeOverlay` — fecha o topo.
- `back()` — usa a History API e respeita a pilha.

Nos fluxos atuais a profundidade máxima é 1:

- `menuChat → editChat/confirmChat` usa substituição.
- `menuNote → editNote/confirmNote` usa substituição.
- `dismiss` fecha sem trocar de tela.
- `saved`/`confirmed` fecham e re-renderizam a tela de origem.

### 4.3 Validação

`dispatch(evento, params)` procura o evento no nó atual:

- se não existir, lança erro legível;
- se o destino não existir, a inicialização falha;
- overlays sem `parent` válido também falham na inicialização.

`dispatch(evento, params, { resetHistory: true })` é usado em fronteiras de sessão (login, logout e conclusão da migração). Ele limpa a pilha de telas e recria o estado do histórico, impedindo que o botão voltar reabra uma tela da sessão anterior.

Assim, o `appFlow.js` é a fonte oficial: não há navegação lateral escondida.

---

## 5. History API e voltar do Android

Cada tela e cada overlay empilham um estado próprio:

```js
{ __nomande: true, epoch, kind: "screen" | "overlay", node, params }
```

O `epoch` identifica a sessão de navegação. Login, logout e resets incrementam o valor; se o Android voltar para uma entrada antiga, o navegador mantém a tela atual e reescreve o estado, em vez de reabrir uma tela protegida com dados de outra conta.

O botão voltar do Android dispara `popstate` no WebView. O navegador então:

1. fecha o overlay, se houver;
2. volta para a tela anterior, se existir;
3. na tela inicial, deixa o sistema fechar o app.

Isso substitui o comportamento antigo em que o botão voltar fechava o app imediatamente.

---

## 6. Regras de dependência

```text
screens/  →  actions/  →  core/storage.js
screens/  →  core/storage.js          (somente leitura)
screens/  →  core/dom.js, core/navigate.js (via contexto), ui/
ui/       →  core/dom.js
actions/  →  core/storage.js, core/toast.js
core/     →  nada de screens, actions ou ui
flows/    →  nada (só dados)
main.js   →  tudo (composição, auth, sync e sessão)
```

Regras:

- Telas leem do `storage`; escrevem somente via `actions/`.
- Actions atualizam `updated_at` e chamam `changes.record(...)`; `main.js` injeta a outbox nesse callback.
- Telas navegam apenas por eventos declarados.
- `ui/` não importa `actions/`; recebe callbacks.
- `core/auth.js` e `core/sync.js` não importam telas nem actions; conversam com o Supabase, o `storage` e o `secureStore`.
- `flows/appFlow.js` não importa nada.
- `main.js` é o único que monta as dependências, restaura a sessão, cria o motor de sync e aplica o `chrome`.

---

## 7. Renderização e segurança

- Conteúdo do usuário é inserido com `escapeHtml` ou `textContent`.
- `innerHTML` é usado apenas com markup próprio.
- A importação valida a forma dos dados antes de substituir o armazenamento; ids que colidem com outras contas locais são remapeados antes da gravação.
- Dados inválidos no `localStorage` caem no estado padrão, sem quebrar a UI.
- Falhas de gravação mostram toast e restauram o estado confirmado em disco; ações locais não enfileiram sync quando a escrita falha.
- Testes cobrem `<script>`, atributos HTML, aspas e caracteres especiais.
- O SQL do Supabase habilita RLS em todas as tabelas e valida a FK composta de mensagens/tags com a conversa do mesmo usuário.
- A CSP restringe `connect-src` ao app e ao domínio do Supabase; o cliente usa apenas a anon key.

---

## 8. Persistência

- Cache por conta: `nomande.data.<uid>`.
- Outbox versionada por conta: `nomande.outbox.<uid>` (`version: 2`, uma operação por registro).
- Revisões do servidor por conta: `nomande.revisions.<uid>` (fora de `nomande.data`).
- Log de conflitos por conta: `nomande.conflicts.<uid>` (contagem no Perfil).
- Cursores por tabela: `nomande.lastSync.<uid>`.
- Rascunhos por conta: `nomande.drafts.<uid>` (Markdown puro, fora de `nomande.data`).
- Flag de reconciliação pós-importação: `nomande.importPending.<uid>`.
- Decisão de migração por conta: `nomande.migration.<uid>`.
- Formato: `{ chats: [], messages: {}, tags: {} }`, com `created_at`/`updated_at` por registro.
- A chave `nomande.data` (sem sufixo) representa os dados anteriores às contas e serve apenas como fonte de migração; depois da decisão ela é removida.
- Migração preservada para:
  - `nomande.chats`
  - `nomande.messages.<chatId>`
  - `nomande.tags.<chatId>`
- Após migrar, as chaves antigas são removidas.
- Excluir uma conversa também limpa suas mensagens e tags.
- No logout, `clearNamespace(uid)` remove dados, outbox, revisões, conflitos, cursores, rascunhos e flag de importação **daquela conta**. Antes, se houver pendências ou conflitos e o usuário escolher guardar, `saveRecovery(uid)` copia dados, outbox, revisões, conflitos e a flag de importação para uma área isolada; outras contas não são tocadas.

O formato continua compatível com as versões anteriores e com backups exportados.

---

## 9. Contas e autenticação

- `config.js` expõe `supabaseUrl` e `supabaseAnonKey`. Enquanto estiver vazio, `auth.isConfigured` é `false` e a tela de login mostra o aviso de configuração.
- `core/auth.js` cria o cliente Supabase com `flowType: "pkce"`, `detectSessionInUrl: false` e um storage adapter apontando para `core/secureStore.js`.
- `secureStore.js` usa `plugin:keyring-store|*` dentro do Tauri. Fora do Tauri (testes/desenvolvimento), usa `localStorage`; se o keyring falhar no app, a sessão fica apenas em memória.
- `signIn()` chama `signInWithOAuth({ provider: "google", skipBrowserRedirect: true })` e abre a URL no navegador do sistema via `plugin:opener|open_url`.
- `handleUrl()` valida scheme `com.nomande.app:`, host `auth` e path `/callback`, ignora callback repetido e troca o code por sessão com `exchangeCodeForSession`.
- `restore()` usa a sessão protegida; se expirou, tenta `getSession()` e depois `refreshSession()` com prazo de 3 s. Offline (`navigator.onLine` falso) ou com o prazo esgotado, usa o retrato local imediatamente para não bloquear a primeira tela. Sessão revogada limpa apenas a sessão, não o cache de dados.
- `main.js` só monta `auth` ou `migration` quando não há sessão/migração pendente; sem sessão, as telas de dados não são abertas.
- Logout para o sync, chama `auth.signOut()`, remove o namespace da conta e volta para `auth` com reset de histórico. Se houver pendências ou conflitos, `saveRecovery(uid)` preserva dados, outbox, revisões e conflitos antes da limpeza; “descartar” remove essa recuperação e o cache da conta ativa. Outras contas e a flag de migração permanecem.

---

## 10. Sincronização

- `core/sync.js` recebe um `remote` (`createSupabaseRemote`) e o `storage` com namespace ativo.
- Escritas das actions chamam `changes.record(tabela, op, id, at)`, que captura o payload local, compacta uma operação por `(tabela, id)` com `opId` novo, guarda `baseRevision` e agenda um flush com debounce.
- Importação autoritativa: `handleImport()` enfileira o estado importado, marca `nomande.importPending.<uid>` e, antes do push, lê o servidor para enfileirar exclusões das linhas que só existem lá.
- `flush()`:
  1. envia as operações na ordem `chats` → `messages` → `tags` (exclusões de filhos antes da conversa);
  2. usa `update`/`delete` condicional (`where id = ? and revision = baseRevision`) e `insert` para `create`;
  3. trata zero linhas/`23505` como conflito explícito, sem apagar a versão local;
  4. baixa cada tabela com `updated_at > cursor`, ordenado e paginado;
  5. faz merge por `id`, vencendo o `updated_at` mais recente — exceto registros com operação pendente ou conflito não resolvido;
  6. remove do cache o que veio com `deleted_at` (sem derrubar conversa com filho pendente);
  7. remove da outbox cada operação confirmada pelo `opId` e avança a base de edições mais novas.
- Cada tabela tem seu próprio cursor (`nomande.lastSync.<uid>`, em JSON) com uma pequena sobreposição de 10 s para não perder escritas na borda.
- O pull grava as revisões recebidas em `nomande.revisions.<uid>`; conflitos vão para `nomande.conflicts.<uid>`.
- O merge usa `storage.replaceAll()` e não chama `changes.record`, então não realimenta a outbox.
- Gatilhos: login/start, evento `online`, `visibilitychange`, intervalo de 30 s em foreground, debounce após escrita e botão **Sincronizar agora**.
- Falhas usam retry exponencial até 60 s e expõem `idle`, `syncing`, `offline`, `error` e `local` para o Perfil. `stop()` aborta a requisição em voo sem descartar a outbox.
- Antes do logout, o app tenta esvaziar a outbox; se sobrarem alterações ou conflitos não resolvidos, avisa e pede confirmação para guardar ou descartar. `stop()` invalida a geração, então uma confirmação de push em voo não grava dados, revisões nem remove operações no namespace novo.

---

## 11. Comportamentos preservados

- Criar conversa abre a conversa nova.
- Resumo mostra toast, não abre tela.
- “Editar chat” do cabeçalho continua inerte; o antigo botão de compartilhar foi removido.
- Tags usam `prompt()` nativo e excluem sem confirmação.
- Exportar no Android continua sem salvar arquivo (limitação do wry).
- Toque longo usa 500 ms e tolerância de 10 px.
- No desktop, os botões inline de editar/excluir continuam no hover.
- Busca e rolagem são preservadas ao voltar para a lista.
- A folha de ações fecha no `pointerdown` do backdrop (e não no `click`), para o clique sintético do fim do toque longo não fechá-la sozinha no celular.

---

## 12. Testes

```bash
npm test
```

A suíte usa `playwright-core` com o Chrome do sistema, apenas como `devDependency`. Ela serve `src-tauri/dist/` localmente e cobre:

- paridade dos fluxos principais;
- migração e formato de `nomande.data`;
- overlays, confirmações e History API;
- gate obrigatório de autenticação;
- namespace por usuário e logout com limpeza de cache;
- validação de callback/deep link;
- outbox v1→v2, confirmação por `opId`, conflito de revisão, retry/abort e tombstones;
- segurança de conteúdo do usuário;
- exportação/importação;
- validação de transições e parâmetros.

Estado atual: **75/75 testes passando**. A validação com Supabase real, Google OAuth e dois aparelhos depende das credenciais e do Galaxy A05.

---

## 13. Build Android

O caminho oficial é `src-tauri/gen/android` (o diretório `android/` da raiz é um wrapper antigo e não é usado).

```bash
npm run tauri -- android build --debug --target aarch64
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb shell monkey -p com.nomande.app -c android.intent.category.LAUNCHER 1
```

O plugin `deep-link` reescreve o `AndroidManifest.xml` no build para adicionar o intent-filter de `com.nomande.app://auth/callback`. Validar o manifesto gerado e o callback real no aparelho continua pendente.
