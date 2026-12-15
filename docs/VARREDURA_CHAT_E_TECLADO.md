# Varredura — cabeçalho do chat e teclado virtual

**Data:** 2026-12-12
**HEAD analisado:** `928316d`
**Alvo:** app mobile (WebView Android). Desktop/teclado físico está fora do escopo atual.
**Natureza:** varredura somente de leitura; nenhum código de produção foi alterado.

Este documento mapeia os **dois botões do canto superior direito da tela de chat** (`#chat-edit-btn` e
`#chat-summary-btn`) e todo o ciclo de **foco/teclado virtual** ao entrar, escrever, enviar, abrir
overlays e sair do chat. O objetivo é servir de base para a próxima feature, sem redescobrir contratos
e armadilhas.

> **Atualização (2026-12-12):** as decisões de produto e técnica para a próxima feature estão
> consolidadas na **seção 12**. O restante do documento continua descrevendo o **estado atual** do
> código em `928316d`; onde houver conflito, prevalece a seção 12 para o comportamento futuro.
>
> **Atualização (2026-12-14):** a varredura de código da Feature 6 (fixar notas por seleção e barra de
> notas fixadas) está na **seção 13.5**, sobre o HEAD `b8da9af`. É leitura somente; nenhum código de
> produção foi alterado.

---

## 1. Resumo executivo

- O canto superior direito do chat tem **dois botões**: **Editar chat** e **Resumo**.
- **Editar chat está inerte**: existe no HTML, tem `aria-label`, mas **não tem listener, transição de
  fluxo nem efeito**. No celular, os botões de editar da lista e das notas ficam escondidos por
  `@media (hover: none) and (pointer: coarse)`, então esse ícone é a única ação visível de edição
  dentro do chat — e ela não faz nada.
- **Resumo funciona**, mas é um resumo **local e efêmero**: conta notas e mostra os primeiros 200
  caracteres em um toast de 2,5 s. Não é IA, não abre tela, não persiste e pode estourar
  horizontalmente com títulos/notas longas.
- **O teclado abre automaticamente ao entrar no chat** porque `chatScreen.onEnter` chama
  `composer.focus()` quando não é reentrada. Em uma conversa longa, a rolagem para o fim é calculada
  **antes** de o teclado reduzir o viewport; o resultado reproduzido foi ficar **400 px acima do
  fim**, escondendo as notas mais recentes atrás do composer/teclado.
- **O foco é volátil**: tocar em Enviar ou nos botões do cabeçalho move o foco para o botão (no
  Chromium, inclusive em emulação de toque); fechar um overlay por `dismiss` não reexecuta o
  `onEnter` do chat; sair do chat deixa `document.activeElement` no `body`. Ou seja, quem controla o
  teclado hoje é o comportamento padrão do navegador, não um contrato do app.
- **Não há tratamento explícito de IME**: o manifesto não define `windowSoftInputMode`, o
  `MainActivity` usa `enableEdgeToEdge()`, o viewport não tem `interactive-widget` e o código não usa
  `visualViewport` nem insets de teclado. O app depende do comportamento padrão do WebView/Android.
- A validação física registrada (Galaxy A05) confirma que o composer e um textarea de 2 linhas ficam
  visíveis acima do teclado. Ela **não** cobre o pino de rolagem em conversas longas, o foco após
  enviar, os botões do cabeçalho com teclado aberto nem outros aparelhos/teclados.
- **Decisões do plano (seção 12):** o lápis vira **compartilhar/encaminhar**; a prancheta vira
  **notas fixadas**; o teclado **não abre sozinho** ao entrar no chat; o resumo local vira ação
  secundária (“Resumo rápido”). Fixações passam a ser uma tabela própria (`pinned_messages`), sem
  tocar no `updated_at` da nota.

---

## 2. Como a varredura foi feita

- Leitura estática de HTML, CSS, JS, fluxo, testes e configuração Android.
- Probes descartáveis com o harness dos testes (`tests/helpers/harness.mjs`), Chromium headless,
  viewport `420×820` (retrato do harness), alternando para `420×420` para simular a redução causada
  pelo teclado.
- Medições de `document.activeElement`, `scrollTop`/`scrollHeight`/`clientHeight`, posição do footer,
  altura do textarea e largura do toast.
- **Limite importante:** reduzir o viewport no Chromium simula o efeito de layout do teclado, mas não
  reproduz o IME real, a animação do teclado, o teclado flutuante nem fabricantes diferentes. Os
  achados marcados como “device” ainda precisam de confirmação no aparelho.

---

## 3. Cabeçalho do chat — estrutura e comportamento

### 3.1 Onde fica

A tela de chat não usa o `#app-header`; ela é uma camada fixa própria:

- `src-tauri/dist/index.html:67` — `#chat-detail` (`position: fixed; inset: 0; z-index: 50`).
- `src-tauri/dist/index.html:68` — `<header class="chat-detail-header">`.
- `src-tauri/dist/css/screens.css:99` — `#chat-detail`.
- `src-tauri/dist/css/screens.css:108` — `.chat-detail-header` (56 px + `safe-area-inset-top`).
- `src-tauri/dist/css/screens.css:120` — título com `flex: 1` e ellipsis.
- `src-tauri/dist/css/screens.css:129` — estilo comum dos botões do cabeçalho.

Ordem visual em LTR: **Voltar** (esquerda) → **título** (flexível) → **Editar** → **Resumo**
(direita). O título empurra os dois últimos para o canto superior direito.

### 3.2 Os dois botões

| | Editar | Resumo |
|---|---|---|
| ID | `#chat-edit-btn` | `#chat-summary-btn` |
| HTML | `index.html:75` | `index.html:81` |
| Ícone | lápis, 18×18 | prancheta, 20×20 |
| Rótulos | `aria-label="Editar chat"`, `title="Editar chat"` | `aria-label="Resumo"`, `title="Gerar resumo"` |
| Listener | **nenhum** | `chatScreen.js:77` → `generateSummary` |
| Efeito | nenhum | toast local de contagem/prévia |
| Entrada no fluxo | nenhuma (`chat.on` não tem `editChat`) | metadado `actions.summary: "toast"` em `appFlow.js:42`, mas **não consumido** pelo navegador |
| Cobertura | `tests/ui-flows.test.mjs:212` apenas confirma que o chat continua visível | `tests/ui-flows.test.mjs:207` valida o texto do toast |

Tamanho de alvo: com `padding: 8px`, o botão de editar fica em torno de **34×34 px** e o de resumo
em **36×36 px** (o de voltar, 40×40). Abaixo dos 44–48 dp recomendados para toque.

### 3.3 Fluxo declarativo

```js
// src-tauri/dist/js/flows/appFlow.js:33
chat: {
  type: "screen",
  chrome: { hidden: true },
  on: {
    back: "chats",
    openNoteMenu: "menuNote",
    editNote: "editNote",
    deleteNote: "confirmNote",
  },
  actions: { summary: "toast", tags: "dialog" },
},
```

- `chat.actions` é **metadado não usado** por `navigate.js`/`chrome.js`; hoje é uma segunda fonte de
  verdade que pode divergir do código real.
- O overlay `editChat` existe, mas tem `parent: "chats"` e `on.saved: "chats"`
  (`appFlow.js:66`). Ou seja, ele foi desenhado para a lista, não para dentro do chat.
- Para editar a conversa de dentro do chat sem cair na lista, será preciso um overlay próprio (por
  exemplo `editChatFromChat` com `parent: "chat"` e `on: { saved: "chat", dismiss: "chat" }`) ou
  repensar o fluxo. Arestas são estáticas; não dá para “voltar para a origem” sem um nó novo.

### 3.4 Cobertura existente

- `tests/ui-flows.test.mjs:201` — resumo mostra o toast, `#chat-share-btn` não existe e clicar em
  `#chat-edit-btn` **não muda de tela**.
- `tests/ui-flows.test.mjs:237` — navegação por teclado nas abas do editor e foco preso na folha de
  ações.
- `tests/ui-flows.test.mjs:347` — rotação para paisagem mantém chat, input e envio.
- `tests/ui-flows.test.mjs:361` — Voltar fecha modal, preserva rascunho e reabre o chat em viewport
  reduzido (simulando teclado).

---

## 4. Botão Editar — o que existe hoje

### 4.1 Comportamento

- É um `<button>` normal, sem `type="button"`, dentro do header.
- Não há `addEventListener` para `#chat-edit-btn` em `src-tauri/dist/js` (só existe o listener dos
  `.chat-edit-btn` da lista, em `chatsScreen.js:74`).
- Não há transição `editChat` saindo do nó `chat`.
- O teste atual só garante que clicar nele **não quebra** a tela; ele não valida nenhuma ação.

### 4.2 Por que isso importa no celular

Em `src-tauri/dist/css/screens.css:340`:

```css
@media (hover: none) and (pointer: coarse) {
  .chat-actions,
  .message-actions {
    display: none;
  }
}
```

No toque, os botões inline de editar/excluir da lista e das notas somem; a edição passa a depender de
toque longo. O ícone de editar do **header do chat** não é `.chat-actions`, então continua visível.
Resultado: no celular, o usuário vê um lápis no topo do chat, toca e nada acontece. A edição real da
conversa só existe:

- no botão `.chat-edit-btn` da lista (escondido no toque);
- no toque longo da conversa → “Editar conversa” (`ui/overlays/chats.js:21`);
- fora do chat, portanto.

### 4.3 Caminhos para a feature

1. **Ligar o lápis a um overlay de renomear dentro do chat.** Criar um nó de overlay com pai `chat`
   e arestas `saved/dismiss → chat`; reutilizar `overlays.form` + `actions.chats.update`. Ao salvar,
   a reentrada no chat atualiza `#chat-detail-title` e preserva rascunho/rolagem (ver 6.5).
2. **Transformar o lápis em menu de contexto** (renomear/excluir/tags) com uma folha de ações. Nesse
   caso, o pai do overlay precisa ser `chat`; a folha de ações existente já tem foco preso e Escape.
3. **Remover o botão** enquanto a ação não existir. Hoje ele é um affordance falso e um problema de
   acessibilidade (`aria-label` promete algo que não acontece).

---

## 5. Botão Resumo — o que existe hoje

### 5.1 Implementação

`src-tauri/dist/js/screens/chatScreen.js:50`:

```js
function generateSummary() {
  if (!chatId) return;
  showToast("Gerando resumo...");

  const chat = storage.getChats().find(item => item.id === chatId);
  const list = storage.getMessages(chatId);
  const name = chat ? chat.name : "Conversa";

  let summary;
  if (list.length === 0) {
    summary = `Nenhuma nota no chat "${name}" ainda.`;
  } else {
    const preview = list.map(message => message.content).join(" ");
    summary = `O chat "${name}" tem ${list.length} ${list.length === 1 ? "nota" : "notas"}. Prévia: ${preview.length > 200 ? `${preview.slice(0, 200)}...` : preview}`;
  }

  showToast(summary);
}
```

Características:

- **Local, síncrono e offline**: lê o storage; não chama Supabase nem modelo.
- **Todas as notas**: usa `storage.getMessages(chatId)` sem paginação (a tela renderiza 50 por vez,
  mas o resumo lê o array inteiro).
- **Markdown cru**: junta `content` com espaço; `#`, `**`, links etc. aparecem literalmente. Quebras
  de linha viram espaço.
- **Toast efêmero**: `showToast` troca o texto e esconde em 2,5 s (`core/toast.js`); o primeiro toast
  “Gerando resumo...” é imediatamente substituído pelo resultado no mesmo tick.
- **Sem estado de carregamento, erro, cancelamento ou histórico.**
- **Seguro contra HTML**: o toast usa `textContent`, então Markdown/HTML não é interpretado.
- **Sem IA**: o rótulo “Resumo”/“Gerar resumo” pode sugerir outra coisa; a feature precisa decidir se
  mantém o resumo local, evolui para um resumo assistido ou remove o botão.

### 5.2 Problema visual do toast

`src-tauri/dist/css/components.css:500` usa:

```css
.toast {
  position: fixed;
  bottom: calc(80px + env(safe-area-inset-bottom, 0px));
  white-space: nowrap;
  max-width: 90%;
  /* sem overflow/text-overflow */
}
```

Medição com título longo + 240 caracteres de nota: `clientWidth` 376 px, **`scrollWidth` 2105 px**,
`overflow: visible`. O texto ultrapassa a caixa e é cortado pela borda da tela (o `body` tem
`overflow: hidden`), sem ellipsis. Para a feature: usar `white-space: normal`,
`overflow-wrap: anywhere`, `max-height` e/ou uma tela/folha de resumo em vez de toast.

### 5.3 Interação com o teclado

- Clicar/tocar no botão move o foco para ele no Chromium (mouse e emulação de toque). Isso
  normalmente fecha o teclado e deixa o toast visível.
- Se no aparelho o botão não roubar o foco, o teclado pode continuar aberto. O toast é `fixed` em
  `bottom: 80px`; com o teclado aberto ele pode ficar atrás do IME (ver 6.7).
- O botão não faz `blur()`, `preventDefault()` nem usa `focus({ preventScroll: true })`.

---

## 6. Teclado virtual — ciclo completo

### 6.1 Quem pede o teclado

| Momento | Código | Foco? |
|---|---|---|
| Entrar no chat pela lista | `chatScreen.js:80` → `composer.focus()` em `chatScreen.js:104` | **sim**, abre o teclado |
| Reentrar por `saved` de overlay | `chatScreen.js:88` (`reenter: true`) | **não** |
| Fechar overlay por `dismiss` | `navigate.js:195` + `navigate.js:238` | **não reexecuta o `onEnter`** |
| Voltar do Android/histórico | `WryActivity.kt` → `webView.goBack()` → `popstate` | sai do chat, foco vai para `body` |
| Toque longo em bolha | `longPress.js` + `actionSheet.js:65` | `previousFocus` costuma ser `body` |
| Abrir “Nova Conversa”/“Editar conversa” | `modal.js:111` (`input.focus()`) | **sim** |
| Editar nota | mesmo modal, `multiline: true` | **sim** |
| Ação da toolbar / `editor.focus()` | `markdownEditor.js:45,167` | **sim**, devolve ao textarea |
| Enviar com Ctrl/Cmd+Enter | `composer.js:73` | **mantém** o textarea |
| Enviar pelo botão | `composer.js:80` | **move** para `#send-btn` no Chromium |

### 6.2 Entrada no chat

`chatScreen.onEnter` (`src-tauri/dist/js/screens/chatScreen.js:80`) faz, nesta ordem:

1. valida o chat;
2. esconde a lista;
3. mostra `#chat-detail`;
4. renderiza mensagens e tags;
5. restaura o rascunho;
6. se **não** é reentrada: rola para o fim e chama `composer.focus()`.

Consequências:

- O teclado abre **assim que o chat aparece**, cobrindo parte da tela antes de o usuário pedir.
- O foco é imediato; o rascunho restaurado fica com o cursor no **fim** do texto (medido
  `selectionStart === selectionEnd === value.length`).
- Em conversa vazia, o teclado abre sobre o estado vazio (“Nenhuma nota ainda”).
- Em reentrada (`reenter: true`), o foco **não** é pedido; o teclado fica como estava.
- Fechar um overlay com `dismiss` não reexecuta o `onEnter`; portanto, o teclado **não** reabre
  sozinho nesse caminho.
- Salvar uma nota editada usa `saved`, que reentra no chat (`reenter: true`): o `onExit` salva
  rascunho/rolagem e o `onEnter` recompõe a tela **sem** focar. Isso preserva o estado, mas causa
  um “fecha/abre” interno e perde o foco.

### 6.3 Rolagem: o bug mais concreto

O código rola para o fim **antes** de o teclado reduzir o viewport:

```js
// chatScreen.js:103
messages.setScrollTop(messagesContainer.scrollHeight);
composer.focus();
```

`messagesView.js:105` faz `container.scrollTop = container.scrollHeight`. Quando o teclado abre e o
`clientHeight` de `#chat-messages` diminui, o `scrollTop` antigo deixa de ser o máximo. Não há
listener de `resize`/`visualViewport` para recomputar o pino.

Medição com 25 notas, viewport `420×820`:

| Estado | `clientHeight` | `scrollHeight` | `scrollTop` | Distância do fim |
|---|---:|---:|---:|---:|
| Chat recém-aberto | 593 | 1964 | 1371 | **0** |
| Após simular teclado (`420×420`) | 193 | 1964 | 1371 | **400** |
| Depois de enviar uma nota | 193 | 2041 | 1848 | **0** |

No estado com teclado, o footer começa em `y=286` e a última bolha termina em `y=633`: as notas mais
recentes ficam **abaixo do composer/teclado**, e a tela mostra mensagens antigas. Enviar uma nota
corrige porque `onSent` chama `renderMessages({ scrollToBottom: true })` (`chatScreen.js:42`).

Isso é reproduzível de forma determinística em Chromium; no aparelho depende de o WebView realmente
reduzir o layout viewport (a validação do Galaxy A05 sugere que sim, pois o composer ficou acima do
teclado, mas o teste não media o pino).

### 6.4 Envio

- **Ctrl/Cmd+Enter**: `keydown` no textarea, `sendMessage()` e o foco **permanece** no textarea.
- **Botão Enviar**: no Chromium (mouse e `tap`), `document.activeElement` vira `#send-btn`. O
  `sendMessage` não devolve o foco. Em Android WebView o foco por toque pode variar; se confirmar o
  comportamento do Chromium, **o teclado fecha a cada envio** e o usuário precisa tocar no campo de
  novo.
- `#send-btn:disabled` existe no CSS (`screens.css:274`), mas o botão **nunca é desabilitado**. Enviar
  vazio é um no-op silencioso (`trim` + `return false`).
- Enter puro quebra linha por design; não há envio por Enter simples.

### 6.5 Overlays e foco

- **Folha de ações** (`ui/actionSheet.js`):
  - guarda `previousFocus = document.activeElement` ao abrir (`:65`);
  - foca o primeiro botão (`:80`);
  - ao fechar, tenta devolver o foco (`:22`);
  - no toque longo de uma bolha, o `pointerdown` na bolha (não focável) já tira o foco do textarea
    antes de `open()`; na prática `previousFocus` é `body`, e a devolução não reabre o teclado. No
    Chromium, o `activeElement` na abertura da folha foi `body` mesmo com o textarea focado antes do
    gesto.
  - a folha é `align-items: flex-end` (`components.css:406`) e não considera inset de teclado: se o
    teclado continuar aberto, a folha pode ficar atrás dele.
- **Modal** (`ui/modal.js`): foca o input (`:111`), prende Tab e fecha com Escape, mas **não restaura
  o foco** ao fechar. Depois de editar uma nota e fechar, o `activeElement` fica em `body`.
- **Dismiss de overlay**: `navigate.js:195` marca `reenter: false` para `dismiss`, e
  `navigate.js:238` retorna sem chamar `enterScreen` quando o alvo já é a tela atual. Por isso o
  composer não é refocado e o teclado não reabre.
- **Salvar overlay** (`saved`): `reenter: true` → `chatScreen.onExit` + `onEnter`; atualiza o chat,
  restaura rascunho e rolagem, mas não foca.

### 6.6 Voltar e saída

- Botão **Voltar** do header: listener em `chatScreen.js:76` → `nav.dispatch("back")` → histórico.
- Botão físico do Android: `WryActivity.kt` intercepta e chama `webView.goBack()` quando há histórico.
- Nos dois caminhos, `chatScreen.onExit` salva rascunho, salva a janela de paginação e a rolagem,
  esconde `#chat-detail` e volta para a lista.
- Medido: depois de sair, `document.activeElement` é `body`; não é necessário `blur()` explícito para
  o teclado fechar no Chromium, mas o app não garante isso.
- O README registra a validação física de que o Voltar fecha primeiro teclado/modal/prévia/overlay;
  isso depende do sistema consumir o primeiro Back com o IME aberto.

### 6.7 Altura do composer e safe area

- `#chat-detail` é `fixed; inset: 0`; a lista de mensagens é `flex: 1`; o footer é `flex-shrink: 0`.
- `.chat-input-footer` usa `padding-bottom: calc(12px + env(safe-area-inset-bottom))`
  (`screens.css:229`).
- `textarea` tem `min-height: 44px`, `max-height: 32vh` (`screens.css:247`).
- `composer.autoResize()` (`composer.js:16`) usa `window.innerHeight * 0.32` e só roda em `input` ou
  ao restaurar rascunho. Ao abrir o teclado, a altura inline fica “velha”, mas o `max-height: 32vh`
  do CSS limita o tamanho computado. Medição com rascunho de 14 linhas:
  - `820 px` de viewport → inline `262px`, computado `262px`;
  - `420 px` de viewport (teclado) → inline ainda `262px`, computado **`134px`**, com `overflow-y:
    auto`; o conteúdo rola dentro do textarea e não é cortado.
- O toast fica em `bottom: 80px + safe-area` (`components.css:500`), também sem inset de teclado.

### 6.8 Host Android e viewport

- `AndroidManifest.xml:13` declara a activity com `configChanges` incluindo
  `keyboard|keyboardHidden|screenSize`, então o teclado **não recria** a activity.
- **Não há `android:windowSoftInputMode`** no manifesto. O app depende do default do sistema/WebView.
- `MainActivity.kt:8` chama `enableEdgeToEdge()`: o app desenha atrás das barras de sistema.
- `index.html:5` tem `viewport-fit=cover`, mas **não** tem `interactive-widget`. Sem esse atributo, o
  default do Chrome/WebView tende a `resizes-visual` (o layout viewport não muda; o visual viewport
  muda), o que pode deixar elementos `fixed` atrás do teclado. O comportamento efetivo no WebView
  desta build precisa ser confirmado no aparelho.
- Não há uso de `window.visualViewport`, `env(keyboard-inset-*)` nem `navigator.virtualKeyboard`.
- O layout usa `height: 100%` em `html/body` (`base.css:39`) e `#app` (`base.css:58`), não `dvh`.

### 6.9 O que já foi validado x o que falta

Já registrado em `TODO.md`/`README.md`:

- Galaxy A05, teclado virtual aberto (`mInputShown=true`): composer e textarea de 2 linhas visíveis
  acima do teclado; rolagem vertical funcionou; bloco de código rolou dentro do `pre`.
- Voltar fecha teclado/modal/prévia/overlay antes de trocar de tela.
- Rotação e rascunho em prévia cobertos por teste headless.
- Link externo, XSS e Markdown validados no WebView real.

Ainda **não** validado no aparelho:

- Conversa longa + teclado automático: as últimas notas continuam visíveis?
- Teclado permanece aberto depois de tocar em Enviar?
- Teclado/perda de foco ao tocar em Editar/Resumo com o teclado aberto.
- Toast do resumo acima do teclado em aparelhos/teclados diferentes.
- Folha de ações e modal com o teclado aberto.
- Teclado flutuante, Gboard/Samsung Keyboard, fonte grande e tela pequena.

---

## 7. Achados e riscos

| ID | Gravidade | Achado | Evidência | Direção sugerida |
|---|---|---|---|---|
| **K1** | Alta | Teclado abre automaticamente ao entrar no chat e a rolagem para o fim é calculada antes do resize; notas recentes somem | 400 px de distância do fim após simular teclado (`6.3`) | Repinar após `focus`/resize (`visualViewport` ou `requestAnimationFrame`) ou não focar automaticamente |
| **K2** | Alta | Botão Editar do header é inerte, mas visível e anunciado como “Editar chat”; no toque é a única ação de edição visível dentro do chat | `index.html:75`; nenhum listener; `screens.css:340` esconde `.chat-actions` | **Decidido (§12):** substituir por `#chat-share-btn` (compartilhar/encaminhar). Editar conversa continua no toque longo da lista. |
| **K3** | Média/Alta (device) | Tocar em Enviar move o foco para o botão; o composer não é refocado, então o teclado pode fechar a cada envio | `composer.js:80`; `activeElement=send-btn` no Chromium | **Decidido (§12):** refocar o textarea após enviar **somente se ele estava focado** antes do toque; ver flag no `pointerdown`. |
| **K4** | Média | Resumo usa toast `nowrap`; texto longo estoura a caixa e é cortado pela tela | `scrollWidth 2105` vs `clientWidth 376` (`5.2`) | **Decidido (§12):** o resumo deixa de ser botão principal e vira “Resumo rápido” secundário; se continuar em toast, corrigir `white-space`/`overflow-wrap`. |
| **K5** | Média (device) | Toast/folha de ações sem inset de teclado; se o IME continuar aberto, ficam atrás dele | `components.css:406` e `:500`; sem `visualViewport`/inset | **Decidido (§12):** fechar o teclado (`blur`) antes de seleção, folhas e menus; manter inset como defesa. |
| **K6** | Média | Fechar overlay por `dismiss` não refoca o composer; fechar modal de edição deixa foco em `body` | `navigate.js:195`, `:238`; probe de foco | **Decidido (§12):** contrato explícito por tipo: seleção/folha fecha o teclado; modal de escrita foca o campo; retorno ao composer é manual. |
| **K7** | Média | Toque longo em bolha tira o foco do textarea antes da folha abrir; `previousFocus` vira `body` e a restauração é inócua | `actionSheet.js:65`; probe com textarea focado | **Decidido (§12):** não prometer restauração nesse caminho; fechar o teclado explicitamente antes da folha. |
| **K8** | Baixa/Média | Alvos de toque do header abaixo de 44–48 dp | `screens.css:129` + ícones 18/20 px | **Decidido (§12):** alvos ≥ 44×44 dp nos novos botões e na barra de seleção. |
| **K9** | Baixa | `chat.actions` no fluxo não é consumido; `summary` é hardcoded na tela | `appFlow.js:42`, `navigate.js` | **Decidido (§12):** remover/atualizar o metadado para refletir share/pin, sem duplicar fonte de verdade. |
| **K10** | Baixa | Botão Enviar nunca é desabilitado; `#send-btn:disabled` é CSS morto | `screens.css:274`, `composer.js:53` | Fora do escopo desta feature; manter como está ou remover o CSS morto. |
| **K11** | Baixa | `reenter` em `saved` chama `onExit`/`onEnter` inteiros, escondendo e reexibindo o chat | `navigate.js:240`; `chatScreen.js:88` | Se a feature precisar de continuidade visual, atualizar só o título em vez de reentrar. |
| **K12** | Média | “Ir para nota” fixada exige carregar páginas antigas (a tela renderiza 50) e pode perder a janela/rolagem | `messagesView.js:58–104` (`windowSize`, `visible`) | `goToMessage` deve aumentar `windowSize` até incluir o alvo, centralizar e destacar sem repinar o fim. |

---

## 8. Recomendações para a feature

### 8.1 Contrato do teclado — decidido

O contrato aprovado é **“teclado só quando o usuário pedir”** (ver §12):

1. **Entrar no chat não abre o teclado.** O usuário lê primeiro; o foco só vai ao composer no toque
   explícito no campo (ou na toolbar de formatação).
2. **Depois de enviar, o teclado permanece se já estava aberto.** Refocar o textarea com
   `focus({ preventScroll: true })` somente quando o campo estava focado antes do toque em Enviar.
3. **Fechar overlay não devolve o foco automaticamente.** Seleção, folha de compartilhar, folha de
   fixadas e menu de nota fecham o teclado explicitamente; o usuário reabre quando quiser. O modal de
   edição de nota é a exceção: foca o campo porque a intenção é escrever.
4. **Tocar em Compartilhar/Fixadas fecha o teclado** antes de abrir a seleção/folha.

Implementação mínima:

- remover `composer.focus()` do primeiro `onEnter` (ou condicionar a um parâmetro que ninguém usa);
- manter o pino do fim na primeira entrada, agora sem resize de teclado;
- repinar a rolagem em `focus` + `visualViewport.resize` **apenas** se o usuário estava no fim;
- garantir que o footer continue acima do IME em todos os aparelhos.

### 8.2 Correções de teclado/rolagem

- Adicionar um listener de `window.visualViewport.resize` (ou `resize`) que, quando o chat estiver
  aberto e a rolagem estiver no fim antes do resize, repina para o fim.
- Alternativa/complemento: usar `requestAnimationFrame` ou um pequeno timeout após `focus()` para
  rolar de novo, já com o viewport reduzido.
- Evitar `scrollTop = scrollHeight` cego quando o usuário está lendo o meio da conversa; preservar a
  posição relativa se ele não estava no fim.
- Considerar `viewport-fit=cover` + `interactive-widget=resizes-content` (validar no WebView alvo) ou
  tratar os insets via `visualViewport`.
- Se o teclado for mantido aberto ao enviar, refocar o textarea com `focus({ preventScroll: true })`
  depois de limpar o valor e ajustar a altura.
- Antes de abrir folha de ações/modal em contexto de chat, decidir explicitamente se o teclado fecha
  (`textarea.blur()`) ou se o overlay sobe acima dele (inset de teclado).

### 8.3 Contrato do cabeçalho — decidido

- **Nenhum botão visível pode ser inerte.** Os dois botões atuais ganham função real (§12).
- `#chat-edit-btn` (lápis) é substituído por **`#chat-share-btn`**: abre a seleção de notas e as ações
  de compartilhar/encaminhar. Editar conversa continua no toque longo da lista.
- `#chat-summary-btn` (prancheta) é substituído por **`#chat-pinned-btn`**: abre a folha de notas
  fixadas. O resumo local vira **“Resumo rápido”** em menu secundário.
- Manter `aria-label` e `title` coerentes com a ação real; adicionar `type="button"`.
- Aumentar a área de toque para pelo menos 44×44 dp.
- Remover/atualizar o metadado `chat.actions` (`summary`/`tags`) para não manter uma segunda fonte de
  verdade que o navegador não consome.
- Se o resumo voltar a ser ação principal no futuro, o rótulo deve deixar claro o que acontece e o
  fluxo precisa prever carregamento, erro, offline, cancelamento e custo/privacidade.

### 8.4 Resumo: decisões de produto — decidido

- O botão principal de resumo **sai do header**; o resumo local vira **“Resumo rápido”** em menu
  secundário (folha de fixadas ou menu do chat), mantendo contagem + prévia offline.
- O resumo continua **local** (sem IA). Se um dia virar assistido, precisa de serviço, consentimento,
  tratamento de conteúdo sensível, estados de progresso/erro, limite de tamanho e política de
  retenção; não usar o mesmo botão sem mudar o rótulo/UX.
- Em qualquer caso: não bloquear o composer nem abrir o teclado durante o resumo; garantir que o
  resultado seja legível e não seja cortado.

### 8.5 Testes a acrescentar

Headless (rápidos, determinísticos):

- entrar em chat com 2+ telas de notas, reduzir o viewport e afirmar que a última nota continua
  visível (ou que a rolagem foi repinada);
- afirmar que entrar no chat **não** deixa `document.activeElement === #message-input`;
- enviar pelo botão com o textarea focado e afirmar que o foco **permanece** no textarea; enviar sem
  foco e afirmar que o teclado **não** é aberto; Ctrl/Cmd+Enter mantém `message-input`;
- abrir/fechar folha de ações e modal e afirmar o foco final e o teclado fechado;
- clicar em Compartilhar e afirmar a abertura da seleção; Voltar cancela a seleção sem sair do chat;
- encaminhar 2 notas para 1 conversa e afirmar cópias com ids novos, `is_own: true` e origem intacta;
- compartilhar e afirmar que o texto recebido é Markdown puro (sem tags HTML renderizadas);
- fixar/desafixar, recarregar a página e afirmar persistência; excluir a nota e afirmar cascata;
- “Ir para nota” fora das 50 renderizadas: afirmar que a página foi carregada e o alvo destacado;
- resumo com título/nota longos: afirmar que o texto quebra dentro da caixa (sem `scrollWidth`
  maior que `clientWidth`);
- teclado aberto + clique em Compartilhar/Fixadas: afirmar que o teclado foi fechado e a folha não
  fica atrás do IME (quando houver simulação).

Aparelho (manual):

- conversa longa, entrar, conferir a última nota com o teclado fechado e depois com o teclado aberto;
- enviar pelo botão e ver se o teclado permanece;
- Compartilhar/Fixadas com teclado aberto;
- chooser do Android recebendo texto Markdown (Gmail, WhatsApp, notas);
- fixar, sair do chat, voltar pela folha de fixadas e conferir o destaque;
- Gboard e Samsung Keyboard; fonte grande; tela pequena; teclado flutuante;
- rotação com teclado aberto;
- Voltar com teclado, modal, prévia, seleção e folha de ações.

---

## 9. Invariantes sugeridos

1. Entrar no chat **não pode esconder a nota mais recente** atrás do teclado.
2. **Entrar no chat não abre o teclado**; ele só aparece no toque explícito no composer.
3. Nenhum botão visível no header pode ser inerte.
4. Fechar um overlay deve ter um efeito definido e testado sobre o foco/teclado.
5. O composer deve continuar visível e operável com o teclado aberto, em retrato e paisagem.
6. O envio não pode depender de um gesto que feche o teclado sem intenção.
7. Resumo/toast não podem cortar conteúdo nem ficar atrás do IME.
8. O botão de resumo não pode prometer IA se a implementação é local.
9. Nenhuma ação de teclado pode alterar o Markdown persistido (o `content` continua cru).
10. Compartilhar envia **Markdown puro**, nunca o HTML renderizado.
11. Fixar/desafixar não altera `updated_at`, `content` nem a LWW da nota; a fixação é uma entidade
    separada.
12. “Ir para nota” deve encontrar a nota mesmo fora da janela de paginação e não pode perder a
    posição do usuário.
13. Excluir nota/chat remove as fixações correspondentes, local e remotamente.
14. Migrations e sync não podem perder intenções pendentes; o formato `nomande.data` v1 continua
    abrindo dados antigos.

---

## 10. Referências de código

| Arquivo | Linhas | O que mostra |
|---|---|---|
| `src-tauri/dist/index.html` | 67–115 | header do chat, botões e composer |
| `src-tauri/dist/index.html` | 5 | viewport sem `interactive-widget` |
| `src-tauri/dist/css/screens.css` | 99–140 | camada fixa, header, título e botões |
| `src-tauri/dist/css/screens.css` | 229–274 | footer, textarea, send |
| `src-tauri/dist/css/screens.css` | 340–345 | esconde ações inline no toque |
| `src-tauri/dist/css/components.css` | 406–428 | folha de ações no rodapé |
| `src-tauri/dist/css/components.css` | 500–516 | toast |
| `src-tauri/dist/js/screens/chatScreen.js` | 50–77 | resumo e listeners |
| `src-tauri/dist/js/screens/chatScreen.js` | 80–115 | entrada/saída, foco e rolagem |
| `src-tauri/dist/js/screens/chat/composer.js` | 16–88 | autoResize, envio, atalho e foco |
| `src-tauri/dist/js/screens/chat/messagesView.js` | 58–130 | render, pino e paginação |
| `src-tauri/dist/js/ui/actionSheet.js` | 10–95 | foco inicial, Escape e restauração |
| `src-tauri/dist/js/ui/modal.js` | 92–123 | foco do modal e fechamento |
| `src-tauri/dist/js/ui/markdownEditor.js` | 43–48, 162–176 | devolução de foco/seleção |
| `src-tauri/dist/js/core/navigate.js` | 76–96, 186–206, 233–246 | entrada/reentrada e dismiss de overlay |
| `src-tauri/dist/js/flows/appFlow.js` | 33–43, 56–75 | nó do chat e overlays |
| `src-tauri/dist/js/ui/longPress.js` | 1–70 | gesto de toque longo |
| `src-tauri/gen/android/app/src/main/AndroidManifest.xml` | 13–15 | activity sem `windowSoftInputMode` |
| `src-tauri/gen/android/app/src/main/java/com/nomande/app/MainActivity.kt` | 7–9 | `enableEdgeToEdge()` |
| `tests/ui-flows.test.mjs` | 201–215 | cobertura atual de resumo/editar |
| `tests/ui-flows.test.mjs` | 237–265 | navegação por teclado |
| `tests/ui-flows.test.mjs` | 347–380 | rotação, Voltar e rascunho |

---

## 11. Observações finais

- A varredura não alterou nenhum arquivo de produção; este documento é o único artefato.
- O comportamento do teclado no Chromium headless foi usado como **sinal**, não como prova de
  aparelho. Os itens marcados “device” precisam de validação física antes de a feature ser fechada.
- A decisão de produto foi tomada: **o teclado não abre sozinho** ao entrar no chat (§12).
  Tecnicamente, o ponto crítico continua sendo **não perder o pino da última nota** quando o viewport
  mudar.

---

## 12. Decisões do plano — Feature 5 (2026-12-12)

Esta seção consolida as decisões aprovadas para a feature. O código da Feature 5 já foi implementado
em `43fb9bf` + árvore de trabalho, com testes headless cobrindo teclado, seleção/share/forward, fixações,
paginação/`goToMessage`, importação e ordem/cascata de sync. Continuam pendentes a validação física
(seção 12.8), a aplicação da migration `0003` (com backup/revisão/autorização) e o commit/push
(somente com autorização explícita). O restante do documento descreve o estado anterior em `928316d`.

### 12.1 Cabeçalho: os dois botões mudam de função

| Antes | Depois |
| --- | --- |
| `#chat-edit-btn` (lápis) — inerte | **`#chat-share-btn`** — compartilhar/encaminhar notas |
| `#chat-summary-btn` (prancheta) — resumo em toast | **`#chat-pinned-btn`** — notas fixadas |
| Editar conversa só no toque longo da lista | **continua** só no toque longo da lista |
| Resumo como botão principal | **“Resumo rápido”** em menu secundário (folha de fixadas/menu do chat) |

- Os ids antigos deixam de existir; testes e referências precisam ser atualizados.
- Rótulos/ícones: `Compartilhar notas` (ícone de compartilhar) e `Notas fixadas` (ícone de fixar).
- `type="button"`, `aria-label`/`title` coerentes e alvo de toque ≥ 44×44 dp.
- O metadado `chat.actions` (`summary: "toast"`, `tags: "dialog"`) deve ser removido ou atualizado para
  não continuar como segunda fonte de verdade que o navegador não consome.

### 12.2 Fluxo de navegação

Novos nós/arestas em `src-tauri/dist/js/flows/appFlow.js`:

```js
chat: {
  on: {
    back: "chats",
    openNoteMenu: "menuNote",
    editNote: "editNote",
    deleteNote: "confirmNote",
    openShare: "shareSheet",
    openPinned: "pinnedNotes",
  },
},
shareSheet:   { type: "overlay", parent: "chat", on: { selectNotes: "selectNotes", dismiss: "chat" } },
selectNotes:  { type: "overlay", parent: "chat", on: { forward: "forwardNotes", dismiss: "chat" } },
forwardNotes: { type: "overlay", parent: "chat", on: { confirmed: "chat", dismiss: "selectNotes" } },
pinnedNotes:  { type: "overlay", parent: "chat", on: { goToMessage: "chat", dismiss: "chat" } },
```

- `selectNotes` é um overlay **sem DOM próprio**: liga/desliga o modo de seleção na tela de chat via
  `screens.chat.setSelectionMode`. Isso faz o Voltar do Android cancelar a seleção sem sair do chat.
- `createOverlays` passa a receber `screens` para o overlay de seleção falar com a tela.
- `shareSheet`: “Compartilhar a conversa”, “Selecionar notas”, “Cancelar”.
- `forwardNotes`: lista de conversas com busca, seleção de um ou mais destinos e confirmação.
- `pinnedNotes`: fixadas com “Ir para nota” (`goToMessage`) e “Desafixar” (atualiza a folha sem fechar).
- `menuNote` ganha “Fixar nota”/“Desafixar nota” sem nó novo (chama a action e fecha).
- `goToMessage` volta para `chat` com `{ chatId, messageId }`; a tela carrega as páginas necessárias.

### 12.3 Compartilhar e encaminhar

**Compartilhar**

- O botão de compartilhar abre a seleção; também há “Compartilhar a conversa” (todas as notas).
- O texto é **Markdown puro**: `content` das notas selecionadas em ordem de `created_at`, separadas
  por uma linha em branco. Nunca o HTML renderizado.
- Android: `Intent.ACTION_SEND` com `type="text/plain"` e `EXTRA_TEXT`, embrulhado em
  `Intent.createChooser`. Exige plugin local (Rust + Kotlin), registrado em `lib.rs` e na capability.
- Fallback de navegador/teste: `navigator.share`; se não existir, toast claro (sem falhar em
  silêncio).
- Conversas muito grandes: limitar/avisar antes de montar um texto gigante.

**Encaminhar**

- `actions.messages.forward(sourceChatId, messageIds, targetChatIds)`.
- Cópia **não destrutiva**: novos ids, `is_own: true`, `created_at/updated_at` agora; a origem não
  muda (conteúdo, `updated_at` e fixações intactos).
- Persiste localmente **antes** de enfileirar a outbox; se a gravação falhar, não enfileira.
- Atualiza `updated_at` dos chats de destino; enfileira `messages` e `chats`.
- Encaminhar para várias conversas gera uma cópia independente por destino (sem id compartilhado).
- Funciona offline; se a origem/destino não existir, aborta sem escrita parcial.

### 12.4 Notas fixadas

**Modelo local (`nomande.data` v1, sem bump de versão)**

```js
pinned_messages: {
  [chatId]: [{ id: "pin-<messageId>", message_id, created_at, updated_at }]
}
```

- Chave opcional; ausente = `{}`. Compatível com dados/backups antigos.
- A fixação **referencia** a nota; não copia texto nem HTML.
- `id` determinístico `pin-<messageId>` converge entre aparelhos. Se já houver revisão remota para
  esse id (tombstone de desafixação), o re-pin usa um `uid()` novo.
- A UI deduplica por `message_id` como defesa.
- Excluir nota/chat remove as fixações e enfileira `pinned_messages/delete`.
- Editar a nota reflete na prévia (a fixação não guarda cópia).

**Modelo remoto — `0003_pinned_messages.sql`**

- Tabela `pinned_messages(id, user_id, chat_id, message_id, created_at, updated_at, deleted_at,
  revision)`.
- FK composta `(chat_id, user_id) → chats(id, user_id)` com `on delete cascade`; sem FK para
  `messages` nesta rodada (validar dono na RLS e limpar órfãos localmente).
- Trigger `bump_revision` da `0002`; índices `(user_id, updated_at, id)` e `(chat_id)`.
- RLS espelhando `tags`, exigindo que `message_id` pertença ao usuário.
- Grants para `authenticated`, `revoke all` de `anon`.
- Script de reversão + backup/revisão antes de aplicar; **não aplicar em produção sem autorização**.

**Sincronização**

- `pinned_messages` entra em `SYNC_TABLES` e `TABLES`; revisões, conflitos e cursores acompanham.
- Upserts: `chats → messages → tags → pinned_messages`. Deletes: `pinned_messages → tags → messages
  → chats`.
- `mergeChats` apaga `pinned_messages[chatId]` no tombstone do chat.
- `pushService` precisa de `indexLocal`, `remoteRow` (`message_id`) e ordem; `pullService` precisa
  inicializar `revisions.pinned_messages`; `mergeResolver` precisa da forma limpa e ordenação.
- `prepareImportedData` remapeia id, atualiza `message_id` remapeado e descarta órfãos.
- Cursor novo começa no epoch; dados antigos não precisam de migração.

**Navegação e paginação**

- A tela renderiza as últimas 50 notas. “Ir para nota” precisa carregar páginas até o alvo:
  `goToMessage(messageId)` calcula o índice, aumenta `windowSize` o suficiente, renderiza e
  centraliza a bolha com destaque temporário (~1,5 s).
- Não repinar o fim depois do resize nesse caminho; preservar a posição escolhida pelo usuário.
- Nota inexistente (corrida de sync): toast “Nota não encontrada” e opção de desafixar; nunca quebrar
  a tela.
- A janela de paginação continua por chat (`windows`) e é salva no `onExit`.

### 12.5 Teclado, foco e rolagem — contrato

| Momento | Comportamento decidido |
| --- | --- |
| Entrar no chat | **Não** focar o composer; teclado fechado; rolar para o fim uma vez. |
| Reentrar por overlay (`saved`/`dismiss`) | Não refocar; restaurar rolagem (ou ir para a nota fixada, se houver `messageId`). |
| Tocar no composer/toolbar | Abrir o teclado normalmente. |
| Enviar pelo botão | Refocar o textarea **somente se ele estava focado** antes do toque; `focus({ preventScroll: true })`. |
| Enviar por Ctrl/Cmd+Enter | Manter o foco no textarea. |
| Tocar em Compartilhar/Fixadas | Fechar o teclado (`blur`) antes de abrir seleção/folha. |
| Abrir menu de nota/toque longo | Fechar o teclado antes; não prometer restauração de foco nesse caminho. |
| Abrir modal de edição de nota | Focar o campo (intenção de escrever). |
| Teclado abre/fecha | Repinar o fim **apenas** se o usuário estava no fim antes do resize. |
| Rotação/resize | Recalcular `autoResize`; não perder a posição se o usuário estava lendo o meio. |
| Voltar/sair | `onExit` salva rascunho, janela e rolagem; foco vai para `body` sem `blur` explícito (aceitável). |

Ajustes de plataforma:

- `AndroidManifest.xml`: `android:windowSoftInputMode="adjustResize"`.
- `index.html`: avaliar `interactive-widget=resizes-content` com `viewport-fit=cover`; validar no
  WebView real para não duplicar resize.
- `visualViewport.resize`/`window.resize` como mecanismo principal de repin; `rAF` após `focus`.
- Remover listeners no `onExit`.

### 12.6 Impacto nos achados desta varredura

- **K1** (teclado automático + perda do pino): resolvido pelo contrato 12.5.
- **K2** (lápis inerte): resolvido pela substituição por compartilhar.
- **K3** (foco no Enviar): resolvido pelo refoco condicional.
- **K4** (toast estourando): resumo vira ação secundária; se mantiver toast, corrigir CSS.
- **K5/K7** (teclado atrás de folha/toque longo): fechar o teclado antes de overlays.
- **K6** (foco após `dismiss`): contrato explícito em 12.5; sem restauração automática.
- **K8** (alvos pequenos): alvos ≥ 44×44 dp nos novos botões/barra.
- **K9** (`chat.actions` morto): remover/atualizar o metadado.
- **K10** (`send:disabled` morto): fora do escopo; manter ou remover o CSS.
- **K11** (`reenter` esconde/reexibe): aceitável; se a seleção sofrer, atualizar só o necessário.
- **K12** (paginação para ir à nota): tratado por `goToMessage` + `windowSize` em 12.4.

### 12.7 Ordem e portões

1. F5.1 teclado (independente) → suíte verde.
2. F5.2 header/fluxo → F5.3 seleção/share → F5.4 forward.
3. F5.5 fixações local/UI → F5.6 sync/migration/backup.
4. F5.7 testes/documentação → validação no aparelho.
5. Pedir a **porta ADB atual** antes de build/instalação; nenhum commit/push sem autorização.

### 12.8 Pendências de validação física

- Teclado fechado ao entrar e repin do fim ao abrir o teclado em conversa longa.
- Teclado permanece após envio pelo botão (Gboard e Samsung Keyboard).
- Voltar cancela a seleção e não sai do chat.
- Chooser do Android recebe Markdown puro.
- Fixar, sair, voltar pela folha e conferir o destaque da nota carregada.
- Cascata de exclusão de nota/chat e sync entre dois aparelhos.
- Rotação, fonte grande, tela pequena e teclado flutuante.

## 13. Decisões do plano — Feature 6 (2026-12-13)

Esta seção registra apenas o que muda em relação à Feature 5. O modelo de fixações, a migration
`0003`, o sync, o backup e o contrato de teclado continuam iguais.

### 13.1 Entrada de fixar por seleção

- `#chat-pinned-btn` deixa de abrir a folha diretamente e passa a disparar `openPinNotes`, um overlay
  **sem DOM próprio** (parent `chat`) que chama `screens.chat.setSelectionMode(true, "pin")`.
- A seleção é a mesma do compartilhar, agora parametrizada por modo (`"share"` x `"pin"`). No modo
  fixar: título **“Fixar notas”**, botão **Fixar N nota(s)** e **Todas**; compartilhar/encaminhar
  ficam ocultos.
- Notas já fixadas aparecem com selo **Fixada** e checkbox desabilitado (`aria-disabled="true"`);
  não entram na contagem, não são alternáveis e **Todas** as ignora.
- Confirmar chama `actions.pins.pinMany(chatId, ids)`: deduplica por `message_id`, ignora órfãs,
  grava o lote numa única `savePinned` e só enfileira a outbox depois do sucesso. Falha de gravação
  mantém a seleção e não cria fixação parcial.
- Cancelar por Voltar do Android, botão do header ou Escape não fixa nada e não sai do chat.

### 13.2 Barra de notas fixadas no lugar das tags

- `#chat-tags` sai do HTML e `screens/chat/tagsView.js` deixa de existir. No mesmo lugar entra
  `#chat-pinned-bar`, oculta quando não há fixações e durante `#chat-detail.is-selecting`.
- A barra tem um contador (“N fixadas”) que abre a folha `pinnedNotes` existente e chips horizontais
  com prévia em **texto puro** (Markdown cru escapado, sem HTML renderizado).
- Tocar em um chip chama `messages.goToMessage(messageId)` (expande a janela, centraliza e destaca por
  ~1,5 s). Nota ausente mostra **“Nota não encontrada”** e não altera fixações.
- Fixações órfãs não aparecem na barra, mas continuam na folha como **“Desafixar nota indisponível”**.
- A barra é atualizada ao entrar/reentrar no chat, depois de fixar/desafixar, editar ou excluir nota.
  Como `dismiss` de overlay não reentra no chat, fixar/desafixar pelo toque longo usa o evento
  `pinChanged` (reentra e redesenha a barra) e a folha de fixadas atualiza a barra no `onExit`.

### 13.3 O que **não** muda

- **Desafixar** continua no toque longo (**Desafixar nota**) e na folha de fixadas (**Desafixar**),
  com o mesmo toast e a mesma outbox `pinned_messages/delete`.
- **Ir para nota**, **Resumo rápido**, estado vazio e tratamento de órfãs da folha continuam iguais.
- Fixar/desafixar não altera `content`, `updated_at`, a ordem da conversa nem a LWW de `messages`.
- `actions/tags.js`, a chave `tags` em `nomande.data` v1, backup, importação e sync de tags continuam
  intactos — sai apenas a UI de tags do chat nesta versão.
- Nenhuma migration nova; `0003_pinned_messages.sql` segue pendente de revisão/backup/autorização.

### 13.4 Validação física da F6 (Galaxy A05, 2026-12-14)

APK release assinado instalado por cima do anterior com `adb install -r`; conversas e notas foram
preservadas. Validado no aparelho:

- Seleção pelo botão do topo com título **“Fixar notas”**, contagem/plural e **Fixar** desabilitado
  sem seleção.
- Fixação de uma nota e de lotes (2 e 3) com a barra aparecendo já com as prévias corretas.
- Selo **Fixada**, checkbox desabilitado e **Todas** selecionando só as notas ainda não fixadas.
- Barra: contador abrindo a folha, chips em rolagem horizontal, salto com destaque (confirmado por
  diferença de pixels só na nota alvo), **Ir para nota** e **Resumo rápido**.
- Edição e exclusão de nota atualizando a prévia/remoção do chip e o contador.
- Desafixar pela folha (**Desafixar · …**) e pelo toque longo (**Desafixar nota**); ao esvaziar, a
  barra some. Cancelar a seleção por **Voltar** não fixa nada e não sai do chat.
- Fonte do sistema em 1,3×: barra e chips continuam acima do composer, sem sobreposição, e os
  controles da seleção permanecem visíveis.
- Sem erros de console no `logcat` durante os fluxos.

Observação de teclado (comportamento herdado da F5): com o teclado aberto, o viewport visual é
deslocado e o header sai da área visível; o botão de fixar volta a ser alcançável depois de fechar o
teclado (um toque no header apenas fecha o teclado). Entrar na seleção sempre termina com o teclado
fechado, e cancelar/confirmar não o reabre sozinho.

Pendências fora da F6: aplicar a migration `0003` na nuvem (revisão/backup/autorização) e o
commit/push (autorização explícita).

### 13.5 Varredura de código da F6 (2026-12-14)

**Escopo e método.** Leitura estática dos arquivos da fixação (`actions/pins.js`,
`screens/chat/pinnedBar.js`, `screens/chatScreen.js`, `screens/chat/messagesView.js`,
`ui/overlays/pins.js`, `ui/overlays/notes.js`, `flows/appFlow.js`), do armazenamento/sync
(`core/storage/*`, `core/sync*`, `mergeResolver`, `pushService`, `pullService`, `importIds`) e dos
testes. HEAD `b8da9af`; suíte registrada em 88/88 e `check:imports` limpo. O relatório descreve
**apenas o que está implementado no código atual**; a coluna de encaminhamento registra observações
que **não** foram implementadas. Nenhum arquivo de produção foi alterado nesta varredura.

#### 13.5.1 Comportamento confirmado na leitura

- **Modelo e escrita.** A fixação guarda apenas a referência (`message_id`), nunca `content`/HTML
  (`actions/pins.js:4-5`). `pin`/`pinMany` validam a nota, deduplicam por `message_id`, usam
  `pin-<messageId>` como id canônico e só enfileiram a outbox depois de `savePinned` confirmar
  (`actions/pins.js:44-99`). `nextId` evita ressuscitar tombstone quando já há revisão remota
  (`actions/pins.js:34-42`).
- **Invariantes da F5 preservados.** Fixar/desafixar não toca `content`, `updated_at` da nota nem
  `updated_at` do chat (`actions/pins.js:53-62`); a nota continua sendo renderizada a partir do
  Markdown cru. Excluir nota/chat remove **todas** as fixações da referência e enfileira os deletes
  (`actions/messages.js:61-94`, `actions/chats.js:39-62`).
- **Seleção para fixar.** Modo parametrizado (`share`/`pin`), título **“Fixar notas”**, botão
  **Fixar N nota(s)**, compartilhar/encaminhar ocultos, notas já fixadas com selo **Fixada**,
  `aria-disabled="true"` e bloqueio de alternância; **Todas** ignora as já fixadas
  (`screens/chatScreen.js:79-120`, `screens/chat/messagesView.js:123-144,207-215,260-268`).
  Confirmar limpa a seleção, atualiza a barra e fecha a seleção; falha mantém a seleção
  (`chatScreen.js:198-218`). Cancelar por Voltar/Escape não fixa nada (`chatScreen.js:122-131,255-261`;
  `ui/overlays/pins.js:27-36`).
- **Barra.** Ignora órfãs, oculta-se sem itens e durante `is-selecting`; contador abre a folha;
  chips usam prévia em texto escapado e chamam `goToMessage`, que expande a janela e destaca
  (`screens/chat/pinnedBar.js:40-88`, `messagesView.js:278-287`, `css/screens.css:571-580`,
  `css/components.css:110-166`).
- **Folha.** Mantém **Ir para nota**, **Desafixar**, **Resumo rápido** e o caso órfão; o `onExit`
  atualiza a barra porque `dismiss` não reentra no chat (`ui/overlays/pins.js:38-120`). Fixar/desafixar
  pelo toque longo reentra via `pinChanged` (`ui/overlays/notes.js:20-27`, `flows/appFlow.js:78-87`).
- **Sync/importação.** `pinned_messages` acompanha revisões, conflitos, cursores e ordem de push
  (`chats → messages → tags → pinned_messages`; deletes na ordem inversa)
  (`core/sync/pushService.js:113-129`). O tombstone do chat limpa as fixações
  (`core/sync/mergeResolver.js:16-42`). A importação remapeia `message_id` e descarta órfãs
  (`core/storage/importIds.js:111-135`); `enqueueAll` inclui fixações (`core/sync.js:424-436`).
- **Cobertura existente.** Fixação unitária/lote, falha de gravação, barra, chip/destaque, folha,
  edição/exclusão, cancelamento, duplicidade e `goToMessage` fora da janela estão cobertos
  (`tests/ui-flows.test.mjs:272-470`, `tests/storage.test.mjs:124-250`, `tests/data.test.mjs:429-480`,
  `tests/sync.test.mjs:1460-1511`).

#### 13.5.2 Achados

| ID | Gravidade | Achado (estado atual) | Evidência | Encaminhamento (não implementado) |
|---|---|---|---|---|
| **F6-1** | Média | A folha `pinnedNotes` só é alcançável pelo contador da barra, que fica oculta quando não há fixação visível. Com zero fixações, o estado vazio e o **Resumo rápido** ficam inacessíveis; com apenas órfãs, não há como desafixá-las. | `pinnedBar.js:43-53` filtra órfãs e chama `clear()`; único `openPinned` em `chatScreen.js:57-61`; o botão do header agora abre a seleção (`chatScreen.js:267-272`; `appFlow.js:42-43`). | Criar uma segunda entrada para a folha (toque longo no botão de fixar, item no menu do chat/share, ou contador visível quando existir qualquer fixação, inclusive órfã). Testar zero fixações e somente órfãs. |
| **F6-2** | Média | O **Resumo rápido** continua em toast com `white-space: nowrap`, então título longo + prévia de 200 caracteres ainda estoura a largura da tela (K4 não corrigido). | `ui/overlays/pins.js:9-22`; `css/components.css:518-533` (`nowrap`, `max-width: 90%`, sem `overflow-wrap`). | Quebrar linha/limitar altura no toast ou mostrar o resumo em folha/tela; teste com título e nota longos. |
| **F6-3** | Média (sync) | A deduplicação por `message_id` existe só na leitura (`list`), mas as mutações gravam a lista já deduplicada. Se houver duas linhas para a mesma nota (ids diferentes, cenário que o próprio comentário prevê), `unpin` remove/tombstone apenas a primeira, descarta a segunda da gravação **sem tombstone** e pode deixar a outra na outbox/remota. Depois do pull, a nota pode reaparecer fixada. | `actions/pins.js:14-24` (dedupe), `:60-61` e `:94` (gravam `list`), `:104-109` (unpin sobre `list`), `:114-131`; `importIds.js:62-73` só recusa id de fixação repetido, não `message_id` repetido. Em contraste, excluir nota usa a lista crua e remove todas (`actions/messages.js:70-91`). | Mutar sobre a lista crua de `storage.getPinned` e tombstonar **todos** os ids da nota; ou reconciliar duplicatas com deletes ao fixar/pull. Adicionar teste com dois ids para a mesma nota e desafixar. |
| **F6-4** | Baixa | Se `actions.pins.toggle` falhar (gravação), o overlay ainda dispara `pinChanged` e reentra no chat; o rótulo do menu pode ficar defasado e o usuário só percebe pelo toast de erro. | `ui/overlays/notes.js:23-27` ignora o retorno; `actions/pins.js:142-152` devolve `null` na falha. | Só navegar quando o toggle retornar booleano; na falha, manter o menu/toast. |
| **F6-5** | Baixa | O evento `refresh` recria a folha inteira (`replaceOverlay`), fecha e reabre a action sheet. O foco volta ao primeiro botão e a rolagem reinicia; com muitas fixações, desafixar uma joga o usuário para o topo. | `ui/overlays/pins.js:79-89,114-119`; `appFlow.js:121-125`; `core/navigate.js:106-124`; `ui/actionSheet.js:79-80`. | Atualizar o conteúdo da folha aberta preservando rolagem/foco, ou restaurar ambos após o refresh. |
| **F6-6** | Baixa | Várias fixações órfãs geram botões idênticos **“Desafixar nota indisponível”**, sem data/prévia para distinguir. O contador da barra conta só fixações visíveis, enquanto o título da folha usa `pins.length` (inclui órfãs), então os números podem divergir. | `ui/overlays/pins.js:51-68,109`; `pinnedBar.js:45-55`. | Incluir identificador/data no rótulo ou agrupar órfãs; alinhar contagem/título. |
| **F6-7** | Baixa | Código morto/duplicado: `removeByMessage`/`removeByChat` não são chamados; `chatScreen.quickSummary` é uma cópia não usada do resumo da folha; `messagesView.selectionCount` não é usado. | `actions/pins.js:114-141`; `chatScreen.js:133-150,367` versus `ui/overlays/pins.js:9-22`; `messagesView.js:274-276`. | Remover ou reutilizar, para não manter duas implementações que podem divergir. |

Comportamentos herdados, não introduzidos pela F6 e mantidos como estão: o pull não redesenha um
chat/barra já aberto, então fixações vindas de outro aparelho aparecem ao reentrar
(`main.js:85-90`; `chatScreen.js:317,358-360`); a barra é re-renderizada por inteiro a cada
atualização, então a rolagem horizontal volta ao início (`pinnedBar.js:57-88`); e um lote fixado no
mesmo instante compartilha `created_at`, mantendo a ordem de seleção no desempate
(`actions/pins.js:79-90`). O selo **Fixada** e o cadeado existem apenas no modo de fixar
(`messagesView.js:123-144`); fora dele a fixação é representada pela barra/chips, conforme 13.1/13.2.

#### 13.5.3 Lacunas de teste (não implementadas)

Os cenários abaixo não são cobertos pela suíte atual e não foram adicionados nesta varredura:

- Zero fixações: acesso à folha/“Resumo rápido”.
- Somente fixações órfãs: desafixar pela UI.
- Duas fixações com ids diferentes para a mesma nota: desafixar as duas e não ressuscitar após o pull.
- `toggle` com falha de gravação: não reentrar no chat como se tivesse sucesso.
- Resumo rápido com título/nota longos: texto contido na caixa (`scrollWidth <= clientWidth`).

#### 13.5.4 Conclusão

Os caminhos felizes da F6 estão consistentes com as decisões de 13.1–13.4 e com os invariantes da
seção 9. Não foi encontrado bloqueador para o uso local das fixações. O código foi mantido exatamente
como está implementado em `b8da9af`: nenhuma correção, teste ou refatoração foi aplicada e nada foi
commitado. Fica registrado que **F6-3** é o único achado capaz de divergir estado entre aparelhos e,
por isso, o mais relevante antes de habilitar a nuvem (migration `0003`); **F6-1** e **F6-2** seguem
como decisões de produto/UX pendentes.

#### 13.5.5 Encaminhamento implementado (frentes P0–P6 e P8)

Registro histórico mantido acima; o estado atual após a frente de estabilização é:

- **F6-3/F6-4:** `actions/pins.js` separou a lista bruta da lista deduplicada. `pin`, `pinMany` e
  `unpin` gravam sobre a lista crua; `unpin` gera tombstone para **todos** os ids da mesma nota.
  `toggle` distingue sucesso (`true`/`false`), falha (`null`) e sem alteração (`undefined`), e
  `ui/overlays/notes.js` só dispara `pinChanged` para booleanos, reabrindo o menu na falha.
- **F6-1/F6-6:** `shareSheet` passou a ter **Gerenciar fixadas**, que abre `pinnedNotes` mesmo sem
  fixações. A folha mostra estado vazio com ação de seleção, orfãs identificadas por data/id, remoção
  individual e remoção em lote com confirmação; contagem alinhada à barra (visíveis).
- **F6-5:** a action sheet guarda `viewKey`, `scrollTop`, rótulo do foco e índice antes do refresh e
  os restaura quando a folha é recriada. O CSS limita a altura e ativa rolagem interna.
- **F6-2:** resumo rápido passou a folha compacta; o toast também recebeu quebra de linha,
  `overflow-wrap: anywhere`, altura máxima e rolagem como defesa adicional.
- **Herdados:** `createSync` aceita `onApplied`, que é chamado após o merge persistido sem criar
  outbox; `main.js` redesenha o chat (`refreshFromSync`), a barra preserva `scrollLeft` e a ordenação
  de fixações usa `created_at`, ordem local da operação, `message_id` e `id` como desempate.
- **F6-7:** `removeByMessage`, `removeByChat`, `chatScreen.quickSummary`, `messagesView.selectionCount`
  e metadados de fluxo não consumidos foram removidos.
- **Teclado:** `core/viewportManager.js` expõe `offsetTop/left`, `height` e `width` do
  `visualViewport` como variáveis CSS; `#chat-detail` e o composer consomem essas medidas.
- **Validação:** `npm test` **100/100**, `check:imports` 74 arquivos/0 violações, `git diff --check`
  limpo. A migration `0003` **não foi aplicada**; P7, a sincronização entre dois aparelhos e a
  validação física no Galaxy A05 seguem pendentes. Nenhum commit ou push foi feito nesta frente.
