# Arquitetura — Nômade

**Última atualização:** 2026-12-03
**Escopo:** frontend (`src-tauri/dist/`)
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
│   └── screens.css            # lista, conversa e perfil
└── js/
    ├── main.js                # composição das dependências
    ├── core/
    │   ├── dom.js             # $, $$, uid, escapeHtml, formatTime
    │   ├── storage.js         # localStorage e migração
    │   ├── navigate.js        # navegador, overlays e History API
    │   └── toast.js
    ├── flows/
    │   └── appFlow.js         # O FLUXOGRAMA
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

---

## 3. Fluxograma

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

Assim, o `appFlow.js` é a fonte oficial: não há navegação lateral escondida.

---

## 5. History API e voltar do Android

Cada tela e cada overlay empilham um estado próprio:

```js
{ __nomande: true, kind: "screen" | "overlay", node, params }
```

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
main.js   →  tudo (composição)
```

Regras:

- Telas leem do `storage`; escrevem somente via `actions/`.
- Telas navegam apenas por eventos declarados.
- `ui/` não importa `actions/`; recebe callbacks.
- `core/` não conhece regra de negócio.
- `flows/appFlow.js` não importa nada.
- `main.js` é o único que monta as dependências e aplica o `chrome`.

---

## 7. Renderização e segurança

- Conteúdo do usuário é inserido com `escapeHtml` ou `textContent`.
- `innerHTML` é usado apenas com markup próprio.
- A importação valida a forma dos dados antes de substituir o armazenamento.
- Dados inválidos no `localStorage` caem no estado padrão, sem quebrar a UI.
- Testes cobrem `<script>`, atributos HTML, aspas e caracteres especiais.

---

## 8. Persistência

- Chave oficial: `nomande.data`.
- Formato: `{ chats: [], messages: {}, tags: {} }`.
- Migração preservada para:
  - `nomande.chats`
  - `nomande.messages.<chatId>`
  - `nomande.tags.<chatId>`
- Após migrar, as chaves antigas são removidas.
- Excluir uma conversa também limpa suas mensagens e tags.

O formato e as chaves continuam compatíveis com as versões anteriores.

---

## 9. Comportamentos preservados

- Criar conversa abre a conversa nova.
- Resumo mostra toast, não abre tela.
- Compartilhar nota e “Editar chat” do cabeçalho continuam inertes.
- Tags usam `prompt()` nativo e excluem sem confirmação.
- Exportar no Android continua sem salvar arquivo (limitação do wry).
- Toque longo usa 500 ms e tolerância de 10 px.
- No desktop, os botões inline de editar/excluir continuam no hover.
- Busca e rolagem são preservadas ao voltar para a lista.
- A folha de ações fecha no `pointerdown` do backdrop (e não no `click`), para o clique sintético do fim do toque longo não fechá-la sozinha no celular.

---

## 10. Testes

```bash
npm test
```

A suíte usa `playwright-core` com o Chrome do sistema, apenas como `devDependency`. Ela serve `src-tauri/dist/` localmente e cobre:

- paridade dos fluxos principais;
- migração e formato de `nomande.data`;
- overlays, confirmações e History API;
- segurança de conteúdo do usuário;
- exportação/importação;
- validação de transições e parâmetros.

---

## 11. Build Android

O caminho oficial é `src-tauri/gen/android` (o diretório `android/` da raiz é um wrapper antigo e não é usado).

```bash
npm run tauri -- android build --debug --target aarch64
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb shell monkey -p com.nomande.app -c android.intent.category.LAUNCHER 1
```
