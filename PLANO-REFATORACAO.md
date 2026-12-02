# Plano de Refatoração — Nômade

**Data:** 2026-12-01
**Revisão:** 4 (adendo de arquitetura incorporado)
**Status:** ✅ implementado, testado em headless e validado no Galaxy A05 via ADB
**Escopo:** frontend em `src-tauri/dist/`
**Relação com o TODO:** este documento detalha a **Feature 3**; o `TODO.md` mantém o resumo e o checklist, que será sincronizado após a aprovação.

> **Revisão 2:** corrigiu erros encontrados ao auditar a proposta contra o código (seção 18).
> **Revisão 3:** corrigiu erros que sobraram na revisão 2, apontados por nova auditoria (seção 19).
> **Revisão 4:** incorpora o adendo de arquitetura (seção 20): transições validadas, parâmetros explícitos, `chrome`, `storage`, segurança e testes de contrato.
> **Nota:** o `TODO.md` mantém o resumo da Feature 3; onde houver divergência, **este documento prevalece**. A sincronização do TODO fica para depois da aprovação.

---

## 1. Problema atual

O app funciona, mas o frontend cresceu em um único arquivo:

| Métrica | Hoje |
| --- | --- |
| `js/app.js` | 802 linhas |
| `css/style.css` | 906 linhas |
| Variáveis globais | 4 (`currentView`, `currentChatId`, `searchQuery`, `modalCallback`) |
| Navegação | espalhada em `showView`, `showChatDetail`, `showChatList` |
| Dados + DOM + navegação | misturados no mesmo arquivo |
| Testes automatizados | nenhum |

Consequências:

- Não dá para ver o fluxo do usuário sem ler o arquivo inteiro.
- Qualquer mudança em uma tela mexe em estado global compartilhado.
- O cabeçalho (menu, voltar, busca, FAB) é controlado por `if` dentro de `showView`.
- A Feature 2 (login + sincronização) vai adicionar telas e estados a esse mesmo arquivo.

### 1.1 Inventário de comportamento atual (base da paridade)

Levantado diretamente do código; a refatoração **não deve mudar** nada disso sem decisão explícita.

| Ação | Comportamento real hoje | Observação |
| --- | --- | --- |
| Criar conversa | Abre a conversa nova | **Não** volta para a lista |
| Editar conversa | Toque longo na lista → modal preenchido | Botão “Editar chat” do cabeçalho está inerte |
| Excluir conversa | Confirmação com o nome → remove | Também apaga mensagens e tags do chat |
| Editar/excluir nota | Toque longo na bolha | Confirmação antes de excluir |
| Buscar | Filtra a lista de conversas | O campo fica no cabeçalho, que **o chat cobre**; só funciona na lista |
| Resumo | Mostra um **toast** com prévia | Não abre tela nem overlay |
| Compartilhar nota | Botão existe no cabeçalho, **sem handler** | Inerte hoje |
| Editar chat (cabeçalho) | Botão existe, **sem handler** | Inerte hoje |
| Menu lateral | Só abre a partir da **lista** | O cabeçalho do chat é coberto (`#chat-detail` é `fixed`, `z-index: 50`) |
| Busca ao voltar | Texto permanece no campo, mas a lista volta **sem filtro** | `showView("chats")` chama `loadChats()` sem a query |
| Criar tag | `prompt()` nativo; no Android vira diálogo do sistema | wry implementa `onJsPrompt` |
| Excluir tag | Remove na hora, **sem confirmação** | `deleteTag` usa `currentChatId` |
| Exportar dados | Gera blob e dispara download | **No Android não salva arquivo** (wry não tem `DownloadListener`) |
| Importar dados | Seletor de arquivo → restaura → volta para a lista | wry implementa `onShowFileChooser` |
| Voltar do Android | **Fecha o app** | Sem uso de History API hoje |

---

## 2. Objetivo

Reorganizar o frontend para que a navegação fique **explícita como um fluxograma**:

- Cada tela (e cada overlay) é um **nó**.
- Cada ação do usuário é uma **seta** com origem, destino e condição.
- O desenho do fluxo vive em **um único arquivo de dados**.
- Cada tela vira um **módulo isolado**, com ciclo de vida `onEnter`/`onExit`.
- Cada tela recebe **parâmetros explícitos** na transição, sem `currentChatId` global.
- O **cabeçalho** é declarado por tela (`chrome`).
- O navegador **valida** a transição contra o mapa antes de executar.
- Sem framework, sem bundler e **sem dependência de runtime**.
- Ferramentas de teste (Playwright) podem entrar como `devDependency`, fora do app.

---

## 3. Padrões avaliados

| Padrão | Serve para | Por que (não) escolher |
| --- | --- | --- |
| MVC / MVP | separar dados, visão e controle | não expressa a navegação; ela continuaria espalhada |
| Web Components | reaproveitar UI | resolve componentes, não o fluxo entre telas |
| Redux / fluxo unidirecional | estado global previsível | robusto, mas pesado: store, actions, reducers, imutabilidade |
| Router por URL (SPA) | telas endereçáveis | o app não precisa de URL e as transições continuam implícitas |
| FSM completa (engine) | máquinas de estado genéricas | guardas, ações de transição e histórico genérico são cerimônia demais para 3 telas |
| **Telas + mapa de navegação declarativo** | **tornar o fluxo explícito** | **recomendado**: é um fluxograma em dados, com pouquíssimo código |

### Decisão

**Módulos de tela + mapa de navegação declarativo (FSM enxuta, sem engine genérica).**

- `flows/appFlow.js` descreve o grafo (só dados) e é a **fonte oficial** das transições.
- `core/navigate.js` executa a navegação: tela atual, parâmetros, histórico, pilha de overlays, History API e validação do evento.
- As telas navegam por `nav.dispatch(evento, params)`; o navegador aceita apenas o que está declarado no nó atual.
- Sem guardas de negócio, middleware ou engine genérica. Se a Feature 2 precisar de condições, elas entram depois — não antes.

### Alternativas descartadas

| Alternativa | Motivo do descarte |
| --- | --- |
| Redux | complexidade desproporcional ao tamanho do app |
| Engine FSM pronta | nova dependência e cerimônia sem retorno |
| TypeScript + bundler | adiciona etapa de build onde hoje não existe |
| Abstração genérica de componentes | não há reuso suficiente para pagar o custo |

---

## 4. Fluxograma alvo

O fluxo inclui **telas, overlays e efeitos**. Ele reflete o comportamento **real** do app (seção 1.1), inclusive as peculiaridades.

Linhas **tracejadas** indicam ação sem troca de tela: atalhos de hover que pulam o menu ou efeitos que só mostram toast/diálogo.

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

  chats -- "menu" --> sidebar
  sidebar -- "perfil" --> profile
  sidebar -- "fechar" --> chats
  profile -- "voltar" --> chats
  profile -- "importar com sucesso" --> chats

  chats -- "tocar conversa" --> chat
  chats -- "botão +" --> newChat
  newChat -- "criar" --> chat
  newChat -- "cancelar" --> chats
  chats -- "toque longo" --> menuChat
  chats -. "editar inline (hover)" .-> editChat
  chats -. "excluir inline (hover)" .-> confirmChat
  menuChat -- "editar" --> editChat
  menuChat -- "excluir" --> confirmChat
  menuChat -- "fechar" --> chats
  editChat -- "salvar" --> chats
  confirmChat -- "confirmar" --> chats
  confirmChat -- "cancelar" --> chats

  chat -- "voltar" --> chats
  chat -- "toque longo" --> menuNote
  chat -. "editar inline (hover)" .-> editNote
  chat -. "excluir inline (hover)" .-> confirmNote
  menuNote -- "editar" --> editNote
  menuNote -- "excluir" --> confirmNote
  menuNote -- "fechar" --> chat
  editNote -- "salvar" --> chat
  confirmNote -- "confirmar" --> chat
  confirmNote -- "cancelar" --> chat

  chat -. "resumo" .-> summary
  chat -. "compartilhar" .-> share
  chat -. "tags" .-> tags
  profile -. "exportar/importar" .-> backup
```

### 4.1 Semântica dos overlays

Sem isso, o grafo é ambíguo (por exemplo: “salvar” volta para o menu ou para a lista?).

- Overlays abrem **sobre** a tela atual e vivem em uma **pilha** (profundidade máxima 1 hoje).
- Quatro operações: `openOverlay` empilha, `replaceOverlay` troca o topo, `closeOverlay` fecha só o topo e `back()` fecha o topo ou, sem overlay, volta à tela anterior.
- `menuChat → editChat` e `menuChat → confirmChat` usam `replaceOverlay`: o menu sai, o editor/confirmação entra.
- `dismiss`/`cancelar` fecha; `salvar`/`confirmar` fecha e navega para o destino declarado, que re-renderiza no `onEnter`.
- Overlay **não é tela**: não entra no histórico de telas. Para o botão voltar, cada overlay empilha um estado próprio na History API, consumido por `back()`.
- A pilha respeita a hierarquia: um modal só fecha quando está no topo.
- O `sidebar` **só abre a partir da lista** hoje, então seu pai é `chats`.
- Parâmetros explícitos: `nav.dispatch("openChat", { chatId })`, `nav.openOverlay("editNote", { chatId, messageId })`.

### 4.2 Ações sem troca de tela

Não são transições, mas entram no `appFlow` como `actions` do nó — assim o mapa não deixa nenhuma ação relevante de fora.

| Ação | Nó | Efeito |
| --- | --- | --- |
| Buscar conversas | lista | estado local da tela |
| Resumo | chat | toast |
| Compartilhar | chat | inerte hoje (botão sem handler) |
| Criar/remover tag | chat | diálogo nativo / atualização inline |
| Exportar/importar | perfil | download / seletor de arquivo |

Atalhos de hover (editar/excluir inline) **são** navegação: aparecem no grafo como arestas tracejadas.

---

## 5. Estrutura do repositório

### Antes

```
nomande/
├── TODO.md
├── package.json
├── src-tauri/
│   ├── dist/
│   │   ├── index.html
│   │   ├── css/
│   │   │   └── style.css          (906 linhas)
│   │   └── js/
│   │       └── app.js             (802 linhas)
│   ├── src/                       (Rust — intacto)
│   ├── gen/android/               (intacto)
│   ├── Cargo.toml                 (intacto)
│   └── tauri.conf.json            (intacto)
└── ...
```

### Depois

```
nomande/
├── PLANO-REFATORACAO.md           ← este documento
├── ARCHITECTURE.md                ← fluxograma + regras do padrão
├── TODO.md
├── package.json
├── src-tauri/
│   ├── dist/
│   │   ├── index.html             ← mesmo markup + 1 <script type="module">
│   │   ├── css/
│   │   │   ├── base.css           ← variáveis, reset, layout
│   │   │   ├── components.css     ← modal, sheet, toast, botões, tags
│   │   │   └── screens.css        ← lista, conversa, perfil
│   │   └── js/
│   │       ├── main.js            ← ponto de entrada / composição
│   │       ├── core/
│   │       │   ├── dom.js         ← $, $$, escape/segurança, formatTime, uid
│   │       │   ├── storage.js     ← localStorage (mesmas chaves)
│   │       │   ├── navigate.js    ← tela, parâmetros, histórico, overlays, dispatch validado
│   │       │   └── toast.js
│   │       ├── flows/
│   │       │   └── appFlow.js     ← O FLUXOGRAMA (fonte oficial, só dados)
│   │       ├── screens/
│   │       │   ├── chatsScreen.js
│   │       │   ├── chatScreen.js
│   │       │   └── profileScreen.js
│   │       ├── ui/
│   │       │   ├── chrome.js
│   │       │   ├── modal.js
│   │       │   ├── actionSheet.js
│   │       │   └── longPress.js
│   │       └── actions/
│   │           ├── chats.js
│   │           ├── messages.js
│   │           ├── tags.js
│   │           └── backup.js      ← exportar/importar
│   ├── src/                       (intacto)
│   ├── gen/android/               (intacto)
│   ├── Cargo.toml                 (intacto)
│   └── tauri.conf.json            (intacto)
└── ...
```

---

## 6. Mapa: de onde vem cada coisa

| Hoje (`app.js` / `style.css`) | Depois |
| --- | --- |
| `$`, `$$`, `uid`, `escapeHtml`, `formatTime` | `core/dom.js` |
| `Store` | `core/storage.js` |
| `showView`, `showChatDetail`, `showChatList`, `currentView`, `currentChatId` | `core/navigate.js` + `flows/appFlow.js` |
| Cabeçalho (menu, voltar, busca, FAB) | `chrome` no `appFlow.js` + `ui/chrome.js` |
| Estado temporário (busca, rolagem) | módulo da tela |
| `showToast` | `core/toast.js` |
| `loadChats` (render) | `screens/chatsScreen.js` |
| `openChat` (navegação) | `screens/chatsScreen.js` |
| `createChat`, `updateChat`, `deleteChat` | `actions/chats.js` |
| `loadMessages` (render) | `screens/chatScreen.js` |
| `sendMessage`, `editMessage`, `deleteMessage` | `actions/messages.js` |
| `loadTags` (render) | `screens/chatScreen.js` |
| `createTag`, `deleteTag` | `screens/chatScreen.js` (prompt) + `actions/tags.js` |
| `generateSummary` (toast) | `screens/chatScreen.js` |
| `loadProfile` (render + contagens) | `screens/profileScreen.js` |
| Exportar/importar | `screens/profileScreen.js` + `actions/backup.js` |
| `attachLongPress` | `ui/longPress.js` |
| `openActionSheet`, `confirmAction` | `ui/actionSheet.js` |
| `openModal`, `editChatPrompt`, `deleteChatPrompt`, etc. | `ui/modal.js` + chamadas de tela para `actions/` |
| Listeners globais do `DOMContentLoaded` | `main.js` |
| `searchQuery` | estado local de `chatsScreen.js` |
| `modalCallback` | estado local de `ui/modal.js` |
| `style.css` | `base.css` + `components.css` + `screens.css` |

> O `ui/` **não conhece** `actions/`: ele recebe callbacks prontos das telas.

---

## 7. Contratos do fluxo

### `flows/appFlow.js` — só dados

```js
// O fluxograma do app. Nenhuma lógica aqui.
export const appFlow = {
  initial: "chats",
  nodes: {
    chats: {
      type: "screen",
      chrome: { menu: true, back: false, search: true, fab: true },
      on: {
        openChat: "chat",
        openMenu: "sidebar",
        newChat: "newChat",
        openChatMenu: "menuChat",
        editChat: "editChat",       // atalho de hover
        deleteChat: "confirmChat",  // atalho de hover
      },
      actions: { search: "local" },
    },
    chat: {
      type: "screen",
      chrome: { hidden: true }, // painel fixo tem cabeçalho próprio
      on: {
        back: "chats",
        openNoteMenu: "menuNote",
        editNote: "editNote",       // atalho de hover
        deleteNote: "confirmNote",  // atalho de hover
      },
      actions: { summary: "toast", share: "inert", tags: "dialog" },
    },
    profile: {
      type: "screen",
      chrome: { menu: false, back: true, search: false, fab: false },
      on: { back: "chats", imported: "chats" },
      actions: { backup: "file" },
    },

    // Overlays
    sidebar: {
      type: "overlay",
      parent: "chats", // o cabeçalho do chat cobre o botão de menu
      on: { openProfile: "profile", dismiss: "chats" },
    },
    newChat: {
      type: "overlay",
      parent: "chats",
      on: { created: "chat", dismiss: "chats" }, // criar abre a conversa
    },
    menuChat: {
      type: "overlay",
      parent: "chats",
      on: { editChat: "editChat", deleteChat: "confirmChat", dismiss: "chats" },
    },
    editChat: {
      type: "overlay",
      parent: "chats",
      on: { saved: "chats", dismiss: "chats" },
    },
    confirmChat: {
      type: "overlay",
      parent: "chats",
      on: { confirmed: "chats", dismiss: "chats" },
    },
    menuNote: {
      type: "overlay",
      parent: "chat",
      on: { editNote: "editNote", deleteNote: "confirmNote", dismiss: "chat" },
    },
    editNote: {
      type: "overlay",
      parent: "chat",
      on: { saved: "chat", dismiss: "chat" },
    },
    confirmNote: {
      type: "overlay",
      parent: "chat",
      on: { confirmed: "chat", dismiss: "chat" },
    },
  },
};
```

> `newChat.created` recebe o `chatId` recém-criado como parâmetro da transição.
> `sidebar` tem `parent: "chats"` porque hoje só é alcançável pela lista.
> `chrome` descreve o cabeçalho principal; `hidden: true` cobre o chat, que usa o painel fixo.
> `actions` não são transições: documentam efeitos da tela (toast, diálogo, arquivo) e não passam pelo `dispatch`.

### `core/navigate.js` — executor mínimo

Responsabilidades (~150 linhas):

- Guardar a tela atual, seus parâmetros e o histórico de telas.
- Manter a **pilha de overlays**: `openOverlay`, `replaceOverlay`, `closeOverlay` e `back()`.
- Validar transições: `dispatch(evento, params)` procura o evento no nó atual e rejeita o que não existe.
- Disparar `onExit`/`onEnter` das telas e overlays com os parâmetros da transição.
- Sincronizar com o **History API** (`pushState`/`replaceState` + `popstate`) para o botão voltar do Android.
- Informar o nó atual (e seu `chrome`) ao módulo que monta o cabeçalho.

### Contrato de tela

```js
export function chatsScreen({ storage, actions, ui, nav }) {
  return {
    onEnter(params) {
      /* renderiza a lista com os parâmetros recebidos */
      nav.dispatch("openChat", { chatId }); // navega por evento, não por destino livre
    },
    onExit() {
      /* limpa listeners; busca e rolagem ficam na tela, não no navegador */
    },
  };
}
```

### Contrato de overlay

```js
export function actionSheetOverlay({ ui, nav }) {
  return {
    onEnter({ title, options }) { /* renderiza a folha */ },
    onExit() { /* limpa o conteúdo */ },
  };
}
```

### Contrato de `ui/chrome.js`

```js
export function applyChrome(chrome) {
  // liga/desliga menu, voltar, busca e FAB conforme a tela atual
}
```

---

## 8. Regras de dependência

```
screens/  →  actions/  →  core/storage.js
screens/  →  core/storage.js      (somente leitura)
screens/  →  core/dom.js, core/navigate.js (via contexto), ui/
ui/       →  core/dom.js
actions/  →  core/storage.js, core/toast.js
core/     →  nada de screens, actions ou ui
main.js   →  tudo (composição + chrome)
```

Regras objetivas:

- **Telas leem** do `storage`; **escrevem somente via `actions/`**.
- **Telas navegam** só por `dispatch` declarado; `nav.go` é operação interna.
- **`ui/` não importa `actions/`** — recebe callbacks.
- **`core/` não conhece regra de negócio.**
- **`flows/` não importa nada** — é só dados e é a fonte oficial.
- `main.js` é o único que monta as dependências e aplica o `chrome`.

### 8.1 Regras de renderização

- `textContent` é o padrão para conteúdo do usuário.
- `innerHTML` só com HTML próprio; dado externo sempre escapado.
- Importação e `localStorage` são validados antes de renderizar.
- Testes cobrem `<script>`, atributos e caracteres especiais.

---

## 9. Tamanho estimado

| Área | Linhas (aprox.) |
| --- | --- |
| `core/dom.js` | 35 |
| `core/storage.js` | 100 |
| `core/navigate.js` | 150 |
| `core/toast.js` | 10 |
| `ui/chrome.js` | 20 |
| `flows/appFlow.js` | 65 |
| `screens/chatsScreen.js` | 180 |
| `screens/chatScreen.js` | 250 |
| `screens/profileScreen.js` | 120 |
| `ui/modal.js` | 70 |
| `ui/actionSheet.js` | 85 |
| `ui/longPress.js` | 65 |
| `actions/chats.js` | 60 |
| `actions/messages.js` | 50 |
| `actions/tags.js` | 40 |
| `actions/backup.js` | 40 |
| `main.js` | 40 |
| **Total** | **~1.380** |

Contra 802 linhas hoje. O total sobe por `import`/`export`, validação e fiação; o ganho é **localização e previsibilidade**. Nenhum arquivo de lógica passa de ~250 linhas — e os números são **referência, não meta** (item 9 do adendo). Separar por responsabilidade, não por linhas; módulos que só repassam chamadas não entram.

---

## 10. Etapas de execução

Cada etapa termina com build e teste de paridade antes da seguinte.

1. **Core** — extrair `core/dom.js` (com regras de escape), `core/storage.js` e `core/toast.js` sem mudar comportamento.
2. **UI** — extrair `ui/modal.js`, `ui/actionSheet.js`, `ui/longPress.js` e `ui/chrome.js`; incluir foco preso e `aria-live`.
3. **Fluxo completo** — criar `core/navigate.js` (dispatch validado, pilha com 4 operações, History API, chrome) e `flows/appFlow.js`; substituir `showView`/`showChatDetail`/`showChatList`.
4. **Tela de lista** — extrair `chatsScreen.js` (busca, FAB, menu lateral, toque longo).
5. **Telas de conversa e perfil** — extrair `chatScreen.js` e `profileScreen.js`.
6. **Ações** — mover escrita para `actions/` (chats, messages, tags, backup com validação de importação).
7. **CSS** — dividir `style.css` em `base`, `components`, `screens`.
8. **Limpeza** — remover `app.js` monolítico; `index.html` passa a carregar `js/main.js`.
9. **Testes** — paridade + contratos + segurança; build/instalação no Galaxy A05.
10. **Documentação** — `ARCHITECTURE.md` com o fluxograma derivado do `appFlow.js` e as regras.

---

## 11. Plano de testes

Roteiro de paridade (headless, contra o `dist/` servido localmente), refletindo o comportamento real da seção 1.1:

1. Abrir o app → lista de conversas.
2. Criar conversa → **abre a conversa nova**; voltar → aparece na lista.
3. Tocar na conversa → abre o detalhe; voltar → retorna à lista.
4. Enviar nota → aparece no chat.
5. Toque longo na conversa → menu com Editar/Excluir (sem Cancelar).
6. Editar conversa → modal preenchido → salvar → nome atualizado.
7. Excluir conversa → confirmação nomeando a conversa → cancelar mantém; confirmar remove.
8. Toque longo na nota → menu com Editar/Excluir.
9. Editar nota → modal preenchido → salvar → texto atualizado.
10. Excluir nota → confirmação com Cancelar → confirmar remove.
11. Busca filtra a lista.
12. Menu lateral abre **a partir da lista**; fecha; Perfil abre e volta.
13. Perfil mostra contagens corretas.
14. Criar tag pelo diálogo nativo; excluir tag sem confirmação.
15. Resumo mostra toast (não abre tela).
16. No desktop, botões inline de editar/excluir (hover) continuam funcionando.
17. Voltar do Android fecha overlay antes de trocar de tela (se a melhoria for aprovada).
18. Exportar (headless) gera o JSON; importar restaura. **No aparelho, o export hoje não salva arquivo** — testar apenas que não quebra.

### 11.1 Testes de contrato (adendo)

- **Navegação:** transição não declarada é rejeitada; parâmetros chegam ao destino; voltar fecha overlay antes de trocar de tela.
- **Overlays:** menu substituído pelo editor; confirmação cancelada; exclusão confirmada; nenhum overlay órfão.
- **Persistência:** dados antigos abrem; CRUD; exportar/importar; chaves e formato compatíveis.
- **Segurança:** `<script>` e HTML em notas/importação aparecem como texto.
- **Compatibilidade:** navegador, WebView do Tauri e Android (incluindo voltar).

Playwright entra como `devDependency`, fora do app.

No aparelho, repetir os cenários 2–10, 12–15 e 17.

---

## 12. Critérios de aceite

- [ ] Navegação declarada apenas em `flows/appFlow.js`.
- [ ] Nenhuma tela chama `showView`/`showChatDetail` diretamente.
- [ ] Overlays fazem parte do fluxo (abrir, fechar, cancelar, voltar).
- [ ] Comportamento real preservado, incluindo:
  - [ ] criar conversa abre a conversa nova;
  - [ ] resumo continua sendo toast;
  - [ ] tags usam o diálogo nativo e excluem sem confirmação;
  - [ ] botões “Editar chat” e “Compartilhar” do cabeçalho continuam inertes;
  - [ ] exportar no Android continua sem salvar arquivo (limitação conhecida).
- [ ] Toque longo em conversa/nota e editar/excluir (com confirmação) continuam iguais.
- [ ] Chaves e formato do `localStorage` permanecem compatíveis.
- [ ] Cada tela em seu módulo, sem variáveis globais soltas.
- [ ] Nenhum arquivo de lógica passa de ~250 linhas (referência, não meta).
- [ ] Sem erros no console; build Android instala e abre no Galaxy A05.
- [ ] `ARCHITECTURE.md` com o fluxograma (Mermaid) e as regras de dependência.
- [ ] Roteiro de paridade executado e registrado.
- [ ] **(Opcional)** voltar do Android navega pelo fluxo em vez de fechar o app.

### 12.1 Critérios acrescentados pelo adendo

Itens equivalentes foram agrupados para evitar repetição.

- [ ] Pilha de overlays com `open`, `replace`, `close` e `back`; voltar respeita pilha e histórico.
- [ ] Parâmetros explícitos entre telas; nenhuma global para tela/conversa atual.
- [ ] Cabeçalho configurado por `chrome` conforme a tela ativa.
- [ ] Transições validadas pelo `appFlow.js`; não declaradas são rejeitadas.
- [ ] `appFlow.js` é a fonte oficial; todos os nós relevantes estão representados.
- [ ] Persistência separada do estado temporário.
- [ ] Renderização de conteúdo do usuário segue as regras de segurança.
- [ ] Testes cobrem contratos, não só a UI.
- [ ] Compatibilidade de dados comprovada.
- [ ] Cenários principais validados no Tauri e no Android.

---

## 13. Riscos e cuidados

| Risco | Mitigação |
| --- | --- |
| **ES modules no build de desktop Linux** | Android usa `http://tauri.localhost` e tende a funcionar; no Linux o protocolo é `tauri://localhost` e pode bloquear módulos. Validar na etapa 3; fallback: scripts clássicos em ordem com namespace, mantendo a mesma estrutura de pastas |
| **Voltar do Android** | wry usa o histórico do WebView (`handleBackNavigation = true`). Sem `pushState`, o botão fecha o app. Implementar History API no `navigate.js`; isso é **melhoria de comportamento**, não paridade |
| **`localStorage`** | Não renomear chaves nem o formato `nomande.data` |
| **Transição rejeitada** | Validar no boot que todo destino de `on` existe; erro legível em dev; cobrir no teste de contrato |
| **Renomear `store` → `storage`** | Só o nome muda; chaves e formato intactos; grep + teste com dados antigos |
| **`chrome` divergente** | Configuração única no `appFlow`; teste de matriz por tela |
| **Injeção de HTML** | `textContent` por padrão; escapar o que for interpolado; testar notas e importação |
| **Fragmentação** | Separar por responsabilidade, não por linhas; fundir módulos que só repassam |
| **Exportar no Android** | wry não tem `DownloadListener`; o download não gera arquivo. Não prometer backup nesta feature |
| **`prompt()` de tags** | Funciona no Android via diálogo nativo do wry; trocar por modal in-app seria mudança de UI, fora do escopo |
| **Ordem do CSS** | Carregar `base` → `components` → `screens`; regras de tela podem depender das de componente |
| **Fronteiras furadas** | Regras da seção 8 documentadas e revisadas |
| **Overlay fora do fluxo** | Pilha de overlays já na etapa 3 |
| **Escopo crescendo** | Refatoração sem novas features; correções entram separadas |
| **Regressão silenciosa** | Roteiro da seção 11 a cada etapa + teste no aparelho |

---

## 14. Autoavaliação do desenho

Média **simples** dos critérios (não ponderada):

| Critério | Nota | Comentário |
| --- | --- | --- |
| Adequação ao tamanho do app | 9,0 | Sem framework para 3 telas |
| Fidelidade ao "fluxograma" | 9,0 | Mapa oficial, com telas, overlays e efeitos |
| Separação de responsabilidades | 8,5 | `storage` e `chrome` explícitos; fronteiras dependem de disciplina |
| Testabilidade | 8,5 | Paridade + contratos + segurança |
| Simplicidade (pouca cerimônia) | 7,5 | Dispatch, pilha e chrome adicionam mecanismos |
| Preparo para a Feature 2 | 8,0 | Login/sync cabem; assíncrono ainda em aberto |
| Robustez (a11y, erros, back) | 8,0 | Escape, voltar e rejeição de transição |
| **Média simples** | **~8,4** | O adendo troca um pouco de simplicidade por previsibilidade |

### O que impediria um 9+

- Renderização com reconciliação real (sem `innerHTML` manual) — hoje não se paga.
- Tipagem do modelo de dados (JSDoc ou TS) — avaliar quando a Feature 2 chegar.
- Tratamento de falha de quota do `localStorage` e migrações versionadas.

### O que **não** vale a pena agora

- Redux, bundler, framework de UI.
- Testes unitários por arquivo de UI.
- Abstração genérica de componentes sem reuso real.

---

## 15. Decisões pendentes

- [ ] Aprovar o padrão (telas + mapa declarativo).
- [ ] Incluir os **overlays no fluxo** desde o início? (recomendado: sim)
- [ ] Incluir o roteiro **Playwright** como parte da feature? (recomendado: sim)
- [ ] Dividir o CSS em 3 arquivos ou manter um só? (recomendado: dividir)
- [ ] Fazer a refatoração **antes** da Feature 2? (recomendado: sim)
- [ ] Implementar **voltar do Android** nesta feature? (é mudança de comportamento; recomendado: sim)
- [ ] Manter o `prompt()` nativo das tags ou trocar por modal in-app? (paridade = manter)
- [ ] Corrigir o **exportar no Android**? (recomendado: feature separada)
- [ ] Ao voltar para a lista, limpar a busca (paridade visual) ou manter o filtro (mudança de comportamento)? (recomendado: limpar)
- [ ] Renomear `store.js` para `storage.js`? (recomendado: sim, chaves intactas)
- [ ] Adotar `dispatch` validado e rejeitar transições não declaradas? (recomendado: sim)
- [ ] Declarar `chrome` por tela no `appFlow`? (recomendado: sim)
- [ ] Declarar resumo/compartilhar/tags/backup como `actions` do nó? (recomendado: sim)
- [ ] Adotar `textContent` como padrão e validar a importação? (recomendado: sim)

---

## 16. O que **não** muda

- `index.html`: mesmo markup de telas, modais e sheet; mudam apenas os links de CSS e o `<script type="module">`.
- Chaves e formato do `localStorage`.
- Comportamento, visual e gestos (toque longo, 500 ms, cancelamento por movimento).
- Peculiaridades listadas na seção 1.1 (inclusive botões inertes e resumo em toast).
- `src-tauri/src/` (Rust), `Cargo.toml`, `tauri.conf.json`, `gen/android/`.
- Nenhuma dependência de runtime nova; Playwright fica só em desenvolvimento.
- Nenhum commit ou push até comando explícito.

---

## 17. Checklist

- [ ] Ler e aprovar este plano.
- [ ] Confirmar as decisões pendentes da seção 15 (inclui o adendo).
- [ ] Executar etapas 1–2 (core + UI).
- [ ] Executar etapa 3 (dispatch + overlays + chrome + History API).
- [ ] Executar etapas 4–6 (telas + ações).
- [ ] Executar etapas 7–8 (CSS + limpeza).
- [ ] Executar paridade + testes de contrato e segurança (headless + aparelho).
- [ ] Escrever `ARCHITECTURE.md` com o Mermaid derivado do `appFlow.js`.
- [ ] Aguardar comando para commit/push.

---

## 18. Auditoria da revisão 1

Erros encontrados no documento original e corrigidos:

| # | Onde | Erro | Correção |
| --- | --- | --- | --- |
| 1 | Fluxograma | “Nova conversa → criar → lista” | Na verdade abre a conversa nova |
| 2 | Fluxograma | “Resumo” como tela/overlay | É apenas um toast |
| 3 | Fluxograma | “Compartilhar nota” como fluxo | Botão existe, mas **não tem handler** (inerte) |
| 4 | Fluxograma e `appFlow` | Perfil acessado direto da lista | O caminho passa pelo menu lateral, aberto a partir da lista |
| 5 | Fluxograma | Tags fora do desenho | Documentadas como ação sem navegação |
| 6 | `appFlow` | `chats.openProfile` contradizia o diagrama | Trocado por `openMenu` e nó `sidebar` |
| 7 | Overlays | Semântica indefinida (empilha ou substitui?) | Seção 4.1 define substituição e retorno |
| 8 | Regras de dependência | Telas não podiam ler a store, mas precisam | Permitido `screens → storage` somente leitura |
| 9 | Seção 2 | “Sem dependência nova” vs Playwright | Separado: runtime vs `devDependency` |
| 10 | Etapas vs riscos | Overlays “desde a etapa 3” vs etapa 6 | Unificado na etapa 3 |
| 11 | Voltar do Android | Tratado como paridade, sem mecanismo | Documentado que wry usa histórico do WebView; requer History API e é melhoria |
| 12 | Testes | “Criar conversa → aparece na lista” | Corrigido para “abre a conversa” |
| 13 | Exportar/importar | Teste no aparelho como se funcionasse | Export não salva arquivo no Android; teste ajustado |
| 14 | Estimativas | `navigate.js` subestimado | Revisado na seção 9 |
| 15 | Mapa de migração | `loadMessages`/`loadTags` como ações e `openChat` como ação | Reclassificados como renderização/navegação |
| 16 | Autoavaliação | Robustez 7,0 sem etapa de a11y | Etapa 2 inclui foco e `aria-live`; critério opcional para o back |
| 17 | Estrutura | Exportar/importar sem casa | Novo `actions/backup.js` |
| 18 | Riscos | ES modules apontado para o alvo errado | Android usa `http://tauri.localhost`; risco maior é o desktop Linux |
| 19 | Estado atual | Botões inertes não documentados | Inventário da seção 1.1 |
| 20 | Autoavaliação | “Média ponderada” sem pesos | Corrigido para média simples |

Nenhuma alteração de código foi feita nesta revisão; apenas o relatório foi corrigido.

---

## 19. Auditoria da revisão 2 (erros remanescentes)

Ao revisar a revisão 2 contra o código, apareceram erros que ela mesma introduziu ou não cobriu:

| # | Onde | Erro | Correção |
| --- | --- | --- | --- |
| 1 | Fluxograma e `appFlow` | `chat -- "menu" --> sidebar` | **Impossível hoje**: `#chat-detail` é `fixed; inset: 0; z-index: 50` e cobre o cabeçalho; o menu só abre pela lista |
| 2 | Inventário | “Busca digitada no chat atualiza a lista escondida” | O campo de busca fica no cabeçalho coberto; busca só existe na lista |
| 3 | Testes | “Menu lateral abre na lista **e no chat**” | Corrigido para somente na lista |
| 4 | `sidebar` | `dismiss: "back"` e comentário “pai variável” | Fixado `parent: "chats"` e `dismiss: "chats"` |
| 5 | Fluxograma | Atalhos inline de hover (lista e notas) fora do grafo | Adicionadas arestas tracejadas direto para `editChat`/`confirmChat`/`editNote`/`confirmNote` |
| 6 | Inventário | Quirk não documentado: a busca mantém o texto mas perde o filtro ao voltar | Registrado na seção 1.1 e nas decisões pendentes |

Naquela revisão, ficou pendente apenas a decisão sobre limpar a busca ao voltar; as demais estão na seção 15.

---

## 20. Adendo — Ajustes de arquitetura

> Versão condensada do adendo. Cada item já está aplicado no corpo do plano; esta seção registra a decisão e aponta onde o detalhe vive.

### 20.1 Pilha de overlays

Quatro operações: `openOverlay`, `replaceOverlay`, `closeOverlay` e `back()`. O menu é **substituído** pelo editor/confirmação, não empilhado. Overlay não é tela: não entra no histórico de telas, mas empilha um estado próprio na History API para o botão voltar. Um modal só fecha quando está no topo. *(Detalhe: 4.1 e 7.)*

### 20.2 Parâmetros explícitos

A tela recebe `onEnter(params)`; nada de `currentChatId` global. A transição é um evento: `nav.dispatch("openChat", { chatId })`. Só os parâmetros necessários, validados. Busca e rolagem ficam na tela e são preservadas no retorno. *(Detalhe: 2, 4.1 e 7.)*

### 20.3 Cabeçalho no fluxo

Cada tela declara `chrome: { menu, back, search, fab }` e `ui/chrome.js` aplica. O chat usa `hidden: true` por causa do painel fixo. Não é um sistema de componentes: é configuração explícita. *(Detalhe: 5–7.)*

### 20.4 Persistência ≠ estado

O antigo `core/store.js` passa a ser `core/storage.js` (conversas, notas, tags, configurações). Tela, histórico e overlays ficam em `navigate.js`; estados temporários ficam na tela. Telas não escrevem no `localStorage`, e chaves/formato não mudam. Sem gerenciador de estado global. *(Detalhe: 5, 6 e 8.)*

### 20.5 O mapa é obrigatório

`dispatch` valida o evento no nó atual e rejeita o que não está declarado, com erro legível em desenvolvimento. Telas não usam `nav.go` livremente. *(Detalhe: 3 e 7.)*

### 20.6 Uma fonte de verdade

`appFlow.js` é oficial; `ARCHITECTURE.md` e o Mermaid são derivados. Nós obrigatórios: telas, menu lateral, criação, menus contextuais, edição e confirmação. Resumo, compartilhar, tags e backup entram como `actions` do nó. *(Detalhe: 3–7.)*

### 20.7 Segurança

`textContent` por padrão; `innerHTML` só com HTML próprio e dados escapados; importação e `localStorage` validados; testes com `<script>` e caracteres especiais. *(Detalhe: 8.1.)*

### 20.8 Testes

Contratos de navegação, overlays, persistência, segurança e compatibilidade estão na seção 11.1. Playwright permanece `devDependency`.

### 20.9 Sem fragmentação

Separar por responsabilidade, não por linhas; priorizar clareza do fluxo e dependências explícitas; sem módulo que só repassa chamadas; sem abstração sem reuso concreto. *(Detalhe: 9.)*

### 20.10 Critérios de aceite

Incorporados à seção 12.1.

### 20.11 Diretriz final

Manter telas + mapa declarativo, FSM enxuta e sem engine. Sem frameworks, bundlers, Redux ou dependência de runtime. Refatoração incremental, com paridade validada a cada etapa. Nenhuma mudança indireta em comportamento, dados ou Rust. Nenhum commit ou push sem autorização.

**Resultado esperado:** entender o fluxo pelo mapa, localizar responsabilidades sem ler o monólito e evoluir sem dependências cruzadas entre telas.

