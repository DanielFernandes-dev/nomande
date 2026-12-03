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

### Perfil e dados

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
| **Persistência** | `localStorage` (100% offline) |
| **Testes** | `node:test` + `playwright-core` (Chrome do sistema) |
| **Android** | Build oficial em `src-tauri/gen/android` |

Sem framework, sem bundler e sem dependências de runtime no frontend.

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
│   └── screens.css            # lista, conversa e perfil
└── js/
    ├── main.js                # composição das dependências
    ├── core/
    │   ├── dom.js             # $, $$, uid, escapeHtml, formatTime
    │   ├── storage.js         # localStorage e migração
    │   ├── navigate.js        # navegador, overlays e History API
    │   └── toast.js
    ├── flows/
    │   └── appFlow.js         # o fluxograma (só dados)
    ├── screens/
    │   ├── chatsScreen.js
    │   ├── chatScreen.js
    │   └── profileScreen.js
    ├── ui/
    │   ├── chrome.js          # menu, voltar, busca e FAB por tela
    │   ├── modal.js
    │   ├── actionSheet.js
    │   ├── longPress.js
    │   ├── sidebar.js
    │   └── overlays.js        # comportamento dos nós overlay
    └── actions/
        ├── chats.js
        ├── messages.js
        ├── tags.js
        └── backup.js
```

### Fluxograma

```mermaid
flowchart TD
  boot([abrir app]) --> chats

  subgraph telas [Telas]
    chats[Lista de conversas]
    chat[Conversa / notas]
    profile[Perfil e dados]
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
  end

  chats -- menu --> sidebar
  sidebar -- perfil --> profile
  sidebar -- fechar --> chats
  profile -- voltar --> chats
  profile -- importar com sucesso --> chats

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
{ __nomande: true, kind: "screen" | "overlay", node, params }
```

O botão voltar do Android dispara `popstate` no WebView. O navegador então:

1. fecha o overlay, se houver;
2. volta para a tela anterior, se existir;
3. na tela inicial, deixa o sistema fechar o app.

Isso substitui o comportamento antigo em que o botão voltar fechava o app imediatamente.

### Regras de dependência

```text
screens/  →  actions/  →  core/storage.js
screens/  →  core/storage.js          (somente leitura)
screens/  →  core/dom.js, core/navigate.js (via contexto), ui/
ui/       →  core/dom.js
actions/  →  core/storage.js, core/toast.js
core/     →  nada de screens, actions ou ui
flows/    →  nada (só dados)
main.js   →  tudo (composição)
```

- Telas leem do `storage`; escrevem somente via `actions/`.
- Telas navegam apenas por eventos declarados em `appFlow.js`.
- `ui/` não importa `actions/`; recebe callbacks.
- `core/` não conhece regra de negócio.
- `flows/appFlow.js` não importa nada.
- `main.js` é o único que monta as dependências e aplica o `chrome`.

### Renderização e segurança

- Conteúdo do usuário é inserido com `escapeHtml` ou `textContent`.
- `innerHTML` é usado apenas com markup próprio.
- A importação valida a forma dos dados antes de substituir o armazenamento.
- Dados inválidos no `localStorage` caem no estado padrão, sem quebrar a UI.
- Testes cobrem `<script>`, atributos HTML, aspas e caracteres especiais.

### Persistência e compatibilidade

- Chave oficial: **`nomande.data`**
- Formato: `{ chats: [], messages: {}, tags: {} }`
- Migração preservada para as chaves antigas:
  - `nomande.chats`
  - `nomande.messages.<chatId>`
  - `nomande.tags.<chatId>`
- Após migrar, as chaves antigas são removidas.
- Excluir uma conversa também limpa suas mensagens e tags.

**Não renomeie nem remova essas chaves.** O formato é compatível com versões anteriores e com backups já exportados. Dados inválidos no `localStorage` caem no estado padrão sem quebrar a UI.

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

A suíte e o comando estão em [Testes](#testes). Ela serve `src-tauri/dist/` localmente e cobre paridade dos fluxos, migração e formato de `nomande.data`, overlays e History API, segurança de conteúdo, exportação/importação e validação de transições/parâmetros.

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

### Desktop

```bash
npm run tauri -- dev
```

### Testes

```bash
npm test
```

A suíte serve `src-tauri/dist/` localmente e cobre paridade dos fluxos, migração/formato dos dados, overlays e History API, XSS, importação/exportação e contratos do navegador. Estado atual: **19/19 testes passando**.

### Build Android

```bash
npm run tauri -- android build --debug --target aarch64
```

APK gerado em:

```text
src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
```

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
- ✅ **Feature 3 — Refatoração em telas + fluxo declarativo**, com 19 testes headless e validação no aparelho.
- 📋 **Feature 2 — Login Google + sincronização** (planejada, aguardando aprovação). A proposta é offline-first: `localStorage` continua como cache local e o backend recomendado é Supabase, com login Google fora do WebView e retorno por deep link.
- ⏳ Próximas features aguardando definição.

## Visão

O Nômade não pretende competir com aplicativos de mensagens.

Seu objetivo é **transformar conversas em conhecimento organizado**. Cada conversa é um ambiente independente, onde ideias podem ser registradas, categorizadas, resumidas e consultadas de forma simples, permitindo que anos de informações permaneçam acessíveis sem perder o contexto.
