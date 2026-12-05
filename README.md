# Nômade

*Um aplicativo de gerenciamento de conhecimento baseado em conversas, inspirado na simplicidade do WhatsApp e na organização dos chats de IA.*

## Sobre

O Nômade nasceu para resolver um problema simples:

> Guardar conhecimento em um único grupo do WhatsApp acaba tornando as informações difíceis de encontrar.

A proposta é manter a experiência de escrever mensagens em um chat, mas com ferramentas de organização que transformam cada conversa em um espaço dedicado para um único assunto. Cada conversa tem histórico, tags e resumo próprios.

> **Visão do produto:** a ideia original inclui um Chat Geral que cria e organiza os demais chats. No estado atual do app, as conversas são criadas manualmente pelo botão **+**; o Chat Geral automático ainda não foi implementado.

## Funcionalidades atuais

### Conversas e notas

- Lista de conversas com busca por nome.
- Criar conversa pelo botão **+**; ao criar, o app abre a conversa nova.
- Abrir uma conversa e registrar notas em ordem cronológica.
- Voltar para a lista preservando busca e rolagem.
- Perfil com contagem de conversas e notas.

### Editar e excluir

- **Desktop:** botões inline de editar/excluir aparecem no hover.
- **Celular:** toque longo de **500 ms** (tolerância de **10 px**) abre a folha de ações.
  - Conversa: editar nome ou excluir.
  - Nota: editar texto ou excluir.
- Excluir sempre pede confirmação; editar abre o modal já preenchido.
- O toque simples continua abrindo a conversa; rolagem não dispara o menu.

### Tags

- Cada conversa possui suas próprias tags.
- Tags são criadas pelo chip **+** ao lado das existentes, usando o `prompt()` nativo do navegador.
- Excluir uma tag remove sem confirmação.
- A tag é um rótulo da conversa; as notas não são associadas a tags nesta versão.

### Resumo

- O botão de resumo gera uma prévia do conteúdo da conversa e mostra em um **toast**, sem abrir outra tela.

### Conta e sincronização

- **Conta obrigatória:** não existe modo visitante. Sem sessão, o app abre na tela de login.
- Login com **Google** pelo navegador do sistema, com **PKCE** e retorno pelo deep link `com.nomande.app://auth/callback`.
- Sessão guardada em armazenamento protegido (Android Keystore, Keychain, Credential Manager ou Secret Service) via `tauri-plugin-keyring-store`.
- Dados isolados por conta no cache local; o app continua funcionando **offline** depois do primeiro login.
- Sincronização automática com o Supabase por uma fila local (`outbox`) e mesclagem **last-write-wins** por registro.
- Exclusões usam tombstones (`deleted_at` no servidor e operação `delete` na outbox) para não reaparecerem em outro aparelho.
- Status de sincronização e último sync aparecem no Perfil, com o botão **Sincronizar agora**.
- No primeiro login, dados anteriores às contas podem ser enviados, mesclados ou descartados **somente com confirmação explícita**.
- **Sair** apaga o cache local daquela conta e volta para a tela de login. Se houver alterações pendentes, o app tenta sincronizar antes e avisa.

### Perfil e dados

- Mostra avatar, nome e e-mail da conta Google, além do status de sincronização.
- Exportar os dados em JSON.
- Importar um JSON validado; dados inválidos não substituem os atuais.
- No Android, a exportação mostra “Dados exportados”, mas **não salva arquivo** (limitação do WebView/wry). O comportamento é preservado de propósito.

### Navegação

- O botão voltar do Android fecha primeiro o overlay aberto e depois volta à tela anterior.
- Na tela inicial, o voltar deixa o sistema fechar o app.

## Tecnologias

| Camada | Tecnologia |
| --- | --- |
| **App (Mobile/Desktop)** | Tauri 2 |
| **Frontend** | HTML, CSS e JavaScript em módulos ES |
| **Autenticação** | Google OAuth via Supabase Auth (PKCE) |
| **Backend** | Supabase (Postgres + RLS) |
| **Persistência local** | `localStorage` por conta, com outbox e cursores de sync |
| **Sessão** | `tauri-plugin-keyring-store` (armazenamento protegido do sistema) |
| **Testes** | `node:test` + `playwright-core` (Chrome do sistema) |
| **Android** | Build oficial em `src-tauri/gen/android` |

Sem framework, sem bundler e sem dependências de runtime no frontend. O SDK do Supabase é vendorizado em `src-tauri/dist/js/vendor/supabase.js` (versão fixa, sem CDN).

## Arquitetura

O frontend usa **módulos de tela + mapa de navegação declarativo** (FSM enxuta, sem engine genérica):

- Cada tela é um nó `screen`.
- Cada menu, modal e confirmação é um nó `overlay`.
- Cada ação do usuário é uma aresta `on.evento → destino`.
- O navegador só executa transições declaradas no nó atual.
- Telas não conhecem outras telas por nome: elas disparam eventos.
- O fluxo não tem lógica; é só dados.

Sem framework, sem bundler e sem dependência de runtime. O documento original continua em [`ARCHITECTURE.md`](ARCHITECTURE.md), e a **fonte oficial do fluxo** é [`src-tauri/dist/js/flows/appFlow.js`](src-tauri/dist/js/flows/appFlow.js).

### Estrutura

```text
src-tauri/dist/
├── index.html                 # markup + CSS + <script type="module">
├── css/
│   ├── base.css               # variáveis, reset, layout, cabeçalho
│   ├── components.css         # FAB, sidebar, tags, modal, sheet, toast
│   └── screens.css            # lista, conversa, perfil, login e migração
└── js/
    ├── main.js                # composição das dependências e bootstrap
    ├── config.js              # URL/anon key pública do Supabase
    ├── core/
    │   ├── dom.js             # $, $$, uid, escapeHtml, formatTime
    │   ├── storage.js         # cache por usuário, migração, outbox e cursores
    │   ├── secureStore.js     # sessão no keyring (localStorage fora do Tauri)
    │   ├── auth.js            # Supabase Auth, PKCE, deep link e sessão
    │   ├── sync.js            # outbox, push/pull, merge LWW e tombstones
    │   ├── navigate.js        # navegador, overlays e History API
    │   └── toast.js
    ├── flows/
    │   └── appFlow.js         # o fluxograma (só dados)
    ├── screens/
    │   ├── authScreen.js      # login Google
    │   ├── migrationScreen.js # escolha dos dados pré-contas
    │   ├── chatsScreen.js
    │   ├── chatScreen.js
    │   └── profileScreen.js   # conta, sync, backup e logout
    ├── ui/
    │   ├── chrome.js          # menu, voltar, busca e FAB por tela
    │   ├── modal.js
    │   ├── actionSheet.js
    │   ├── longPress.js
    │   ├── sidebar.js
    │   └── overlays.js        # comportamento dos nós overlay
    ├── vendor/
    │   └── supabase.js        # supabase-js vendorizado (v2.120.0)
    └── actions/
        ├── chats.js
        ├── messages.js
        ├── tags.js
        └── backup.js
```

O SQL de contas, tabelas e políticas RLS fica em [`supabase/migrations/0001_accounts_and_sync.sql`](supabase/migrations/0001_accounts_and_sync.sql).

### Fluxograma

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
    share[Compartilhar → inerte]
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
  chat -. compartilhar .-> share
  chat -. tags .-> tags
  profile -. exportar/importar .-> backup
  chats -. escrita/login/online .-> sync
  profile -. sincronizar agora .-> sync
```

### Modelo de navegação

#### Telas

Ao entrar em uma tela, o navegador:

1. executa `onExit` da tela anterior;
2. atualiza o cabeçalho com o `chrome` do nó;
3. executa `onEnter(params)` da tela de destino.

As telas recebem **parâmetros explícitos**:

```js
nav.dispatch("openChat", { chatId });
```

Não existe `currentChatId` global. O estado temporário (busca, rolagem, composer) pertence à tela.

#### Overlays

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

#### Validação

`dispatch(evento, params)` procura o evento no nó atual:

- se não existir, lança erro legível;
- se o destino não existir, a inicialização falha;
- overlays sem `parent` válido também falham na inicialização.

Assim, o `appFlow.js` é a fonte oficial: não há navegação lateral escondida.

### History API e voltar do Android

Cada tela e cada overlay empilham um estado próprio:

```js
{ __nomande: true, epoch, kind: "screen" | "overlay", node, params }
```

O `epoch` é incrementado em login/logout e em resets de fluxo. Se o Android voltar para uma entrada antiga de outra sessão, o navegador mantém a tela atual em vez de reabrir uma tela protegida com os dados errados.

O botão voltar do Android dispara `popstate` no WebView. O navegador então:

1. fecha o overlay, se houver;
2. volta para a tela anterior, se existir;
3. na tela inicial, deixa o sistema fechar o app.

Isso substitui o comportamento antigo em que o botão voltar fechava o app imediatamente.

### Conta, sessão e sincronização

- O bootstrap restaura a sessão protegida antes de escolher a tela inicial.
- Sem sessão, somente a tela `auth` é montada; as telas de dados não são acessíveis.
- O login abre o navegador do sistema com PKCE e escuta o deep link no cold start (`get_current`) e com o app aberto (`deep-link://new-url`).
- Callbacks duplicados e URLs fora de `com.nomande.app://auth/callback` são ignorados.
- A sessão é persistida via `secureStore`; no Tauri ela usa o keyring do sistema e, fora dele (testes/desenvolvimento), cai no `localStorage`.
- Cada conta tem seu próprio namespace de cache; trocar de conta recarrega o `storage` e zera a fila em memória.
- A sincronização usa três tabelas (`chats`, `messages`, `tags`), com `updated_at` do servidor como referência e `deleted_at` como tombstone.
- A outbox compacta operações por `(tabela, id)`, tenta novamente com backoff e não é realimentada pelo merge.
- O motor sincroniza no login, na abertura, a cada 30 s em foreground, ao voltar a conexão, após escritas (com debounce) e pelo botão manual.

### Segurança e privacidade

- O SQL do Supabase habilita RLS em `profiles`, `chats`, `messages` e `tags`; cada linha só é visível/alterável pelo próprio `auth.uid()`.
- Mensagens e tags têm FK composta para a conversa do mesmo usuário, evitando escrita cruzada entre contas.
- O app usa somente a **anon key**; a `service_role` nunca vai para o cliente.
- A CSP limita `connect-src` ao próprio app e ao domínio do Supabase.
- Conteúdo do usuário continua escapado na renderização; o login não altera essa regra.
- O `config.js` não contém segredos: URL e anon key são públicas, e a proteção real é o RLS.

### Regras de dependência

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

- Telas leem do `storage`; escrevem somente via `actions/`.
- Actions gravam `updated_at` e chamam `changes.record(...)`; o `main.js` liga isso à outbox.
- Telas navegam apenas por eventos declarados em `appFlow.js`.
- `ui/` não importa `actions/`; recebe callbacks.
- `core/` não conhece regra de negócio; `auth.js` e `sync.js` só falam com Supabase e `storage`.
- `flows/appFlow.js` não importa nada.
- `main.js` é o único que monta as dependências, restaura a sessão e aplica o `chrome`.

### Renderização e segurança

- Conteúdo do usuário é inserido com `escapeHtml` ou `textContent`.
- `innerHTML` é usado apenas com markup próprio.
- A importação valida a forma dos dados antes de substituir o armazenamento.
- Dados inválidos no `localStorage` caem no estado padrão, sem quebrar a UI.
- Testes cobrem `<script>`, atributos HTML, aspas e caracteres especiais.

### Persistência e compatibilidade

- Cache de cada conta: **`nomande.data.<uid>`**.
- Fila de sincronização: **`nomande.outbox.<uid>`**.
- Cursores de sync por tabela: **`nomande.lastSync.<uid>`**.
- Decisão de migração: **`nomande.migration.<uid>`**.
- Formato do cache: `{ chats: [], messages: {}, tags: {} }`, agora com `created_at`/`updated_at` em cada registro.
- A chave antiga **`nomande.data`** (sem conta) é usada apenas como fonte de migração e removida depois da decisão explícita do usuário.
- Migração preservada para as chaves antigas:
  - `nomande.chats`
  - `nomande.messages.<chatId>`
  - `nomande.tags.<chatId>`
- Após migrar, as chaves antigas são removidas.
- Excluir uma conversa também limpa suas mensagens e tags.
- No logout, `nomande.data.<uid>`, `nomande.outbox.<uid>` e `nomande.lastSync.<uid>` são apagados.

**Não renomeie nem remova as chaves antigas sem manter a migração.** O formato continua compatível com backups já exportados; dados inválidos no `localStorage` caem no estado padrão sem quebrar a UI.

### Comportamentos preservados

- Criar conversa abre a conversa nova.
- Resumo mostra toast, não abre tela.
- Compartilhar nota e “Editar chat” do cabeçalho continuam inertes.
- Tags usam `prompt()` nativo e excluem sem confirmação.
- Exportar no Android continua sem salvar arquivo (limitação do wry).
- Toque longo usa 500 ms e tolerância de 10 px.
- No desktop, os botões inline de editar/excluir continuam no hover.
- Busca e rolagem são preservadas ao voltar para a lista.
- A folha de ações fecha no `pointerdown` do backdrop (e não no `click`), para o clique sintético do fim do toque longo não fechá-la sozinha no celular.
- O realce azul padrão do toque no Android foi removido (`-webkit-tap-highlight-color: transparent`); o feedback de toque longo usa borda cinza.

### Testes e validação

A suíte e o comando estão em [Testes](#testes). Ela serve `src-tauri/dist/` localmente e cobre paridade dos fluxos, migração e formato de `nomande.data`, overlays e History API, gate de autenticação, namespace por conta, callback/deep link, outbox, merge LWW, tombstones, logout, segurança de conteúdo, exportação/importação e validação de transições/parâmetros.

### Build e validação no aparelho

O comando, o caminho do APK e a instalação via ADB estão em [Build Android](#build-android) e [Instalar e abrir no aparelho](#instalar-e-abrir-no-aparelho). O caminho oficial é `src-tauri/gen/android` (o diretório `android/` da raiz é um wrapper antigo e não é usado).

## Como rodar

### Requisitos

- Node.js 20+
- Rust e as dependências do Tauri
- Android SDK/NDK e Rust `aarch64-linux-android` para build Android
- Chrome/Chromium instalado (os testes usam o navegador do sistema via `playwright-core`)

### Instalar

```bash
npm install
```

### Configurar Supabase e Google

1. Crie um projeto no Supabase e guarde **Project URL** e **anon key**.
2. Rode o SQL de [`supabase/migrations/0001_accounts_and_sync.sql`](supabase/migrations/0001_accounts_and_sync.sql) no SQL Editor (ou `supabase db push`).
3. No Google Cloud, crie um OAuth Client ID do tipo **Web application** e autorize `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Em Supabase → Auth → Providers → Google, informe Client ID/Secret.
5. Em Supabase → Auth → URL Configuration, adicione `com.nomande.app://auth/callback`.
6. Copie `src-tauri/dist/js/config.example.js` para `src-tauri/dist/js/config.js` e preencha `supabaseUrl` e `supabaseAnonKey`. O `config.js` fica fora do git; nunca use `service_role` no app.

Enquanto a configuração estiver vazia, o app mostra a tela de login com aviso e não entra em modo visitante. Os testes headless injetam uma sessão falsa e continuam no `localStorage`.

### Desktop

```bash
npm run tauri -- dev
```

### Testes

```bash
npm test
```

A suíte serve `src-tauri/dist/` localmente e cobre paridade dos fluxos, migração/formato dos dados, overlays e History API, gate de login, namespace por conta, callback/deep link, outbox, merge LWW, tombstones e logout. Estado atual: **24/24 testes passando**.

### Build Android

```bash
npm run tauri -- android build --debug --target aarch64
```

APK gerado em:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

### Build Android de release

```bash
npm run tauri -- android build --apk --target aarch64
```

APK assinado em:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk
```

A assinatura lê `src-tauri/gen/android/keystore.properties` (ignorado pelo git). Nesta máquina ele aponta para `~/.config/nomande/keystore.properties`, e a keystore fica em `~/.config/nomande/nomande-release.jks`, com backup em `~/.config/nomande/nomande-release-backup.jks`. **Nunca** commite a keystore nem o arquivo de propriedades; guarde uma cópia do backup fora do computador.

### Instalar e abrir no aparelho

```bash
adb connect <ip-do-aparelho>:<porta>
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb shell monkey -p com.nomande.app -c android.intent.category.LAUNCHER 1
```

> O caminho oficial do Android é `src-tauri/gen/android`. A pasta `android/` na raiz é um wrapper antigo e não é usada pelo build.

## Como contribuir

O [`TODO.md`](TODO.md) é o painel oficial de planejamento e progresso. O ciclo de trabalho é:

1. **Planejar** — descrever a feature no `TODO.md` e obter aprovação.
2. **Implementar** — apenas a feature aprovada, seguindo o estilo atual.
3. **Publicar no aparelho** — build Android + instalação via ADB.
4. **Validar** — testar no Galaxy A05 e corrigir o que for apontado.
5. **Concluir** — marcar a feature como concluída no `TODO.md`.

Regras do projeto:

- Não adiantar features seguintes sem aval da anterior.
- Restringir mudanças de UI ao frontend em `src-tauri/dist/`.
- Não adicionar dependências de runtime; `playwright-core` é apenas `devDependency`.
- Preservar os comportamentos listados em **Funcionalidades atuais** e as chaves de dados.
- Escapar conteúdo do usuário (`escapeHtml`/`textContent`) e validar importações.
- Atualizar/adicionar testes em `tests/parity.test.mjs` quando o comportamento mudar.
- Não fazer `git commit` nem `git push` sem pedido explícito.

### Adicionando uma tela ou overlay

1. Crie o módulo em `screens/` (tela) ou `ui/` + `overlays.js` (overlay).
2. Registre o módulo em `js/main.js`.
3. Declare o nó e as arestas em `js/flows/appFlow.js`.
4. Navegue com `nav.dispatch("evento", { params })`; nunca chame outra tela diretamente.
5. Defina o `chrome` da tela (menu, voltar, busca, FAB).
6. Se houver estado temporário (busca, rolagem, composer), mantenha-o na tela e restaure em `onEnter`/`onExit`.
7. Adicione um teste de paridade para o novo caminho.

## Status e roadmap

Detalhes completos, critérios de aceite e checklists ficam no [`TODO.md`](TODO.md).

- ✅ **Feature 1 — Toque longo para editar/excluir** conversas e notas, com validação no Galaxy A05.
- ✅ **Feature 3 — Refatoração em telas + fluxo declarativo**, com testes headless e validação no aparelho.
- 🔄 **Feature 2 — Conta obrigatória, Google OAuth, Supabase e sincronização** — implementada e coberta por **24 testes headless**; backend Supabase/Google validado (OAuth PKCE, perfil, CRUD e RLS). Falta instalar no Galaxy A05 e validar login real, offline, sync entre aparelhos, logout e reinstalação.
- ⏳ Próximas features aguardando definição.

## Visão

O Nômade não pretende competir com aplicativos de mensagens.

Seu objetivo é **transformar conversas em conhecimento organizado**. Cada conversa é um ambiente independente, onde ideias podem ser registradas, categorizadas, resumidas e consultadas de forma simples, permitindo que anos de informações permaneçam acessíveis sem perder o contexto.
