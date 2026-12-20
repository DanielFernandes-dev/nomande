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
- Compartilhar a conversa ou notas selecionadas como **Markdown puro** pelo chooser do sistema.
- Encaminhar notas para outras conversas como cópias independentes.
- Fixar notas por seleção e voltar a elas pela barra de fixadas, inclusive fora da janela renderizada.
- Voltar para a lista preservando busca e rolagem.
- Perfil com contagem de conversas e notas.

A escrita é **local-first**: enviar, editar e excluir gravam primeiro no `localStorage`; a UI nunca espera o Supabase, e a outbox é preenchida depois. Nota vazia ou só com espaços não é criada. Enviar uma nota atualiza `chat.updated_at` e sobe a conversa na lista; editar ou excluir uma nota **não** muda a posição da conversa. Excluir uma nota é imediato na tela e lógico na nuvem (tombstone); excluir uma conversa também enfileira os tombstones das notas, tags e fixações dela.

### Personalização e arquivos da conversa (Feature 7, em andamento)

- **Anexos locais (F7.1/F7.3):** o clipe no composer importa imagem (JPEG/PNG/WebP) ou PDF pelo seletor do sistema (SAF/Dialog no Android). O arquivo é validado por MIME/extensão/assinatura real/tamanho e copiado para armazenamento privado por conta/conversa; o original pode ser movido/apagado sem quebrar o anexo.
- **Histórico:** anexos aparecem como cartões próprios no histórico (nome/tipo/tamanho/horário), em ordem cronológica com as notas. O `content` das notas continua Markdown puro.
- **Biblioteca (F7.4, base):** o cabeçalho do chat abre “Arquivos da conversa”, com filtros Todos/Fotos/PDFs e estado vazio/carregamento.
- **Avatar por conversa (F7.5, base):** foto do aparelho ou imagem já importada na biblioteca; prévia circular, confirmação, remoção para avatar padrão; avatar exibido na lista e no cabeçalho.
- **Fundo por conversa (F7.6, base):** padrão, cor sólida ou imagem do aparelho/biblioteca; prévia, confirmação e restauração; camada de contraste para preservar leitura.
- **Limites atuais:** imagem 10 MB, PDF 20 MB, até 100 anexos por conversa e cache local 100 MB (por enquanto só local).
- **Privacidade/local-first:** bytes e manifestos de mídia ficam fora de `localStorage`, da outbox e do banco; metadados de aparência ficam em `appearance.json` local por conta/chat. Upload/sync remoto, miniaturas, abrir/compartilhar arquivo e crop/zoom ainda estão pendentes. As migrations `0003_pinned_messages.sql` e `0004_chat_media.sql` existem no repo, mas **não foram aplicadas**.

### Markdown nas notas

- Campo multilinha: **Enter/Shift+Enter** quebram linha, **Ctrl/Cmd+Enter** envia; o botão de envio continua funcionando.
- Abas **Escrever/Prévia** e toolbar básica (negrito, itálico, riscado, título, lista, citação, código e link).
- Sintaxe da v1: títulos `#`–`######`, negrito, itálico, riscado, listas, citação, código inline/bloco, links `http:`/`https:` e `---`.
- O `content` continua sendo Markdown puro; o HTML é gerado só na tela e sempre sanitizado (sem imagens, tabelas, task lists ou HTML interpretado).
- Rascunho persistido por conta e conversa em `nomande.drafts.<uid>` (Markdown puro): restaurado ao abrir e apagado ao enviar; não vai para a outbox nem para a nuvem. Editar nota também aceita Markdown multilinha.
- Links abrem fora do WebView e o app funciona offline.

### Editar e excluir

- **Desktop:** botões inline de editar/excluir aparecem no hover.
- **Celular:** toque longo de **500 ms** (tolerância de **10 px**) abre a folha de ações.
  - Conversa: editar nome ou excluir.
  - Nota: editar texto ou excluir.
- Excluir sempre pede confirmação; editar abre o modal já preenchido.
- O toque simples continua abrindo a conversa; rolagem não dispara o menu.

### Tags

- Cada conversa possui suas próprias tags nos dados, no backup e na sincronização.
- Nesta versão o chat **não exibe** a linha de tags: o espaço acima do composer passou a ser a barra de notas fixadas.
- Tags continuam sendo importadas/exportadas e sincronizadas normalmente; a tag é um rótulo da conversa e as notas não são associadas a tags.
- Uma futura entrada de UI para tags (por exemplo, no menu da conversa) fica fora desta versão.

### Compartilhar e encaminhar

- O header do chat tem dois botões: **Compartilhar notas** e **Fixar notas**.
- Compartilhar abre uma folha com **Compartilhar a conversa** e **Selecionar notas**.
- Na seleção, tocar nas bolhas alterna a escolha; **Todas** seleciona o histórico inteiro; **Voltar** (Android/header) e **Escape** cancelam sem sair do chat. O composer e a barra de fixadas somem enquanto a barra de seleção está ativa.
- O compartilhamento externo envia **Markdown puro** (`ACTION_SEND` + `text/plain` + `EXTRA_TEXT` + `createChooser`) por um plugin nativo Android. No navegador, cai para `navigator.share`; se não houver, mostra um toast. O HTML renderizado nunca é enviado.
- Encaminhar cria cópias independentes nas conversas escolhidas: ids novos, `is_own: true` e `created_at/updated_at` do momento. A origem não muda; a gravação local acontece antes da outbox. Funciona offline.
- A folha de destinos tem busca por nome, seleção múltipla e confirmação com a quantidade (“1 nota para 1 conversa”).

### Notas fixadas

- O botão **Fixar notas** no header abre a **seleção de notas** (título “Fixar notas”), no mesmo padrão do compartilhar: marque uma ou várias e toque em **Fixar N nota(s)**.
- Notas já fixadas aparecem com o selo **Fixada** e não podem ser selecionadas de novo; **Todas** marca apenas as que ainda não estão fixadas. Fixar em lote grava uma única vez e só então enfileira a outbox.
- A linha acima do composer é a **barra de notas fixadas**: mostra o contador (“N fixadas”) e chips com uma prévia em texto puro. Tocar em um chip leva à nota e a destaca; tocar no contador abre a folha completa.
- O toque longo de uma nota continua oferecendo **Fixar nota**/**Desafixar nota**, e a folha mantém **Ir para nota**, **Desafixar** e **Resumo rápido**.
- O menu **Compartilhar notas** também tem **Gerenciar fixadas**: a folha abre mesmo sem fixações, com estado vazio e ação para iniciar a seleção.
- A fixação guarda apenas a referência `message_id` numa entidade separada (`pinned_messages`), sem copiar texto nem HTML. Fixar/desafixar não altera a nota, o `updated_at` dela, a ordem da conversa nem o `content`.
- Editar a nota atualiza a prévia na barra e na folha; excluir a nota remove a fixação; excluir a conversa remove todas as fixações dela. Fixações órfãs não aparecem na barra, mas continuam na folha como **Desafixar nota indisponível · data/id**, com remoção individual ou em lote.
- **Ir para nota** fecha a folha, carrega as páginas necessárias (mesmo fora das 50 renderizadas), centraliza a nota e a destaca por ~1,5 s. Nota inexistente mostra aviso e permite desafixar.
- Mutações sobre fixações usam a lista crua: desafixar uma nota com duas linhas (ids diferentes) gera tombstone para as duas, evitando reaparição após o pull.
- A chave `pinned_messages` é opcional no formato v1: dados e backups antigos continuam abrindo. Exportação/importação preserva as fixações, remapeia ids e descarta órfãs.

### Teclado, foco e rolagem (mobile)

- Entrar no chat **não abre o teclado**; ele só aparece no toque explícito no composer.
- Enviar pelo botão mantém o teclado **se ele já estava aberto**; se o campo nunca foi focado, o envio não abre o teclado.
- Seleção, folhas de compartilhar/fixadas e menus fecham o teclado antes de aparecer; o modal de edição continua focando o campo.
- Se o usuário estava no fim da conversa, a rolagem é repinada quando o viewport encolhe (teclado) ou gira; se estava lendo o meio, a posição é preservada.
- O cabeçalho e os botões do chat acompanham `visualViewport.offsetTop/height`: com o teclado aberto, **Compartilhar** e **Fixar** continuam alcançáveis sem fechar o teclado primeiro.

### Resumo rápido

- O antigo resumo virou **Resumo rápido** na folha de notas fixadas: gera uma prévia local do conteúdo e abre uma **folha compacta** com o nome da conversa, a quantidade de notas e a prévia, sem abrir outra tela e sem IA. Nenhum HTML renderizado é enviado.

### Conta e sincronização

- **Conta obrigatória:** não existe modo visitante. Sem sessão, o app abre na tela de login.
- Login com **Google** pelo navegador do sistema, com **PKCE** e retorno pelo deep link `com.nomande.app://auth/callback`.
- Sessão guardada em armazenamento protegido (Android Keystore, Keychain, Credential Manager ou Secret Service) via `tauri-plugin-keyring-store`.
- Dados isolados por conta no cache local; o app continua funcionando **offline** depois do primeiro login.
- Sincronização automática com o Supabase por uma fila local versionada (`outbox`), revisão monotônica do servidor e merge **last-write-wins** por registro.
- Exclusões usam tombstones (`deleted_at` no servidor e operação `delete` na outbox) para não reaparecerem em outro aparelho.
- Conflitos de revisão preservam a versão local, registram a versão remota em um log por conta e aparecem no Perfil; não há tela de resolução nesta fase.
- Status de sincronização e último sync aparecem no Perfil, com o botão **Sincronizar agora**.
- No primeiro login, dados anteriores às contas podem ser enviados, mesclados ou descartados **somente com confirmação explícita**.
- **Sair** apaga o cache local daquela conta e volta para a tela de login. Se houver alterações pendentes, o app tenta sincronizar antes e avisa.

### Perfil e dados

- Mostra avatar, nome e e-mail da conta Google, além do status de sincronização.
- Exportar os dados em JSON.
- Importar um JSON validado; dados inválidos não substituem os atuais.
- No Android, a exportação mostra “Dados exportados”, mas **não salva arquivo** (limitação do WebView/wry). O comportamento é preservado de propósito.
- O backup atual cobre os dados do chat (`nomande.data*`); os arquivos binários e a aparência local da Feature 7 ainda não entram no ZIP/manifesto de backup (pendente em F7.10).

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
| **Mídia local (F7)** | arquivos privados no app + manifestos JSON por conta/conversa (bytes fora do `localStorage`) |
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
    │   ├── openExternal.js    # abre links fora do WebView
    │   ├── markdown/
    │   │   ├── markdownConfig.js    # opções, allowlist e protocolos
    │   │   ├── markdownParser.js    # marked; HTML bruto literal
    │   │   ├── markdownSanitizer.js # DOMPurify com allowlist
    │   │   └── markdownRenderer.js  # Markdown → HTML seguro
    │   ├── sync.js            # outbox versionada, push condicional, pull e conflitos
    │   ├── navigate.js        # navegador, overlays e History API
    │   └── toast.js
    ├── flows/
    │   └── appFlow.js         # o fluxograma (só dados)
    ├── screens/
    │   ├── authScreen.js      # login Google
    │   ├── migrationScreen.js # escolha dos dados pré-contas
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
    │   ├── supabase.js        # supabase-js vendorizado (v2.120.0)
    │   ├── marked.esm.js      # marked 18.4.1 (MIT)
    │   └── purify.esm.js      # DOMPurify 3.5.1 (MPL-2.0 OR Apache-2.0)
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
    shareSheet[Compartilhar / selecionar]
    selectNotes[Modo de seleção]
    forwardNotes[Escolher destinos]
    pinNotes[Fixar notas]
    pinnedNotes[Notas fixadas]
    attachMenu[Anexar imagem/PDF]
    attachmentLibrary[Biblioteca da conversa]
    chatProfile[Foto da conversa]
    chatBackground[Fundo da conversa]
  end

  chats -- menu --> sidebar
  sidebar -- perfil --> profile
  profile -- voltar --> chats
  profile -- sair --> auth

  chats -- tocar conversa --> chat
  chats -- botão + --> newChat
  newChat -- criar --> chat

  chat -- voltar --> chats
  chat -- anexar --> attachMenu
  chat -- arquivos --> attachmentLibrary
  chat -- foto da conversa --> chatProfile
  chat -- fundo da conversa --> chatBackground
  chat -- compartilhar/fixar --> shareSheet
  chat -- notas fixadas --> pinnedNotes

  attachMenu -- importar --> chat
  chatProfile -- salvar/fechar --> chat
  chatBackground -- salvar/fechar --> chat
``````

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

O fluxo é **local-first com conta obrigatória** — não existe modo visitante. O bootstrap restaura a sessão protegida antes de escolher a tela inicial; sem sessão, somente a tela `auth` é montada e as telas de dados não são acessíveis.

**Sessão**

- O cliente Supabase usa PKCE, `persistSession`, `autoRefreshToken`, `detectSessionInUrl: false` e `storageKey: "nomande.auth"` gravado no armazenamento seguro.
- O app mantém também um retrato normalizado em `nomande.session`. `restore()` prefere a sessão do SDK e usa o retrato como reserva; se nenhum existir, abre o login.
- `expires_at` ausente ou a ≤ 30 s de expirar conta como expirada. A renovação tenta o SDK e depois `refreshSession` com prazo de 3 s. Offline, o app usa o retrato local imediatamente (não bloqueia a primeira tela). Revogação (`invalid refresh token`, `refresh_token_not_found`, `invalid_grant`) limpa a sessão e volta ao login; falha de rede mantém a sessão local para uso offline.
- Revogação **não** apaga o cache de dados nem a outbox: os dados e as operações continuam no namespace da conta até um logout explícito ou limpeza do app. Se o refresh falhar por rede, a sessão local é mantida para uso offline.
- O callback precisa acontecer no mesmo app e no mesmo armazenamento que iniciou o login. Outro navegador/aparelho, dados limpos ou troca de assinatura quebram o PKCE (`pkce_code_verifier_not_found`). Callbacks duplicados são ignorados; um `code` já usado não é reprocessado.

**Logout**

1. Para o sync (timers/listeners, invalida a geração e descarta resultados de requisições em voo).
2. Se há pendências **ou conflitos não resolvidos** e o usuário não escolheu descartar, grava `nomande.recovery.<uid>` com dados, outbox, revisões e conflitos.
3. Encerra a sessão no Supabase (global; se falhar, `scope: "local"`).
4. Remove `nomande.session` do armazenamento seguro.
5. Só então apaga `nomande.data.<uid>`, `nomande.outbox.<uid>`, `nomande.lastSync.<uid>`, `nomande.revisions.<uid>` e `nomande.conflicts.<uid>`. Se a preservação falhar, o namespace **não** é apagado.
6. Volta ao login. No próximo login da **mesma conta**, a recuperação é devolvida ao namespace ativo e removida só depois de gravada no destino.

O logout **não** remove a flag `nomande.migration.<uid>`, os caches de outras contas, os dados na nuvem nem a recuperação (até ser restaurada/descartada). A folha de ações oferece “Sair e guardar alterações” ou “Sair e descartar alterações” quando há pendências ou conflitos; um conflito sozinho também entra nessa decisão.

**Migração pré-conta**

A tela aparece somente se há sessão, a flag `nomande.migration.<uid>` ainda não é `done` e `nomande.data` (pré-conta) tem conteúdo. As escolhas e efeitos:

| Escolha | Dados locais | Cursor | Outbox | Resultado |
|---|---|---|---|---|
| **Enviar este aparelho** | Copia `nomande.data` para o namespace. | Mantém o existente. | Mantém e adiciona tudo com `enqueueAll`. | Push do local; pull a partir do cursor (1970 se não houver). |
| **Mesclar** | Copia `nomande.data` para o namespace. | **Zera** os cursores. | Adiciona tudo com `enqueueAll`. | Push do local; pull desde 1970; merge LWW. |
| **Usar somente a nuvem** | Substitui o namespace por dados vazios. | **Zera** os cursores. | Zera a outbox. | Nada é enviado; pull desde 1970. |

Em todas: o destino é gravado, relido e conferido antes de a decisão valer; em falha, a tela mostra o erro, `nomande.data` permanece e a flag **não** é gravada. Só depois do sucesso a flag vira `done` e `nomande.data` é removido. “Mesclar” não é merge de campo: é adotar o local, empurrar tudo e trazer tudo, resolvendo por registro com LWW.

**Sincronização**

- Três tabelas (`chats`, `messages`, `tags`), com `updated_at` do servidor como referência, `revision` monotônica e `deleted_at` como tombstone.
- Escrita é local-first: a UI lê/escreve no `localStorage`; a nuvem é assíncrona. A outbox compacta no máximo uma operação por `(tabela, id)`, identificada por `opId`.
- Ciclo: push antes de pull; merge **last-write-wins** por `updated_at` do servidor; empate mantém o local; exclusão é soft delete.
- Dispara no login, na abertura, a cada 30 s em foreground, ao voltar a conexão, após escritas (debounce de 1,2 s) e pelo botão **Sincronizar agora**.
- Falhas usam backoff exponencial (2 s, 4 s, 8 s… até 60 s). `stop()` invalida a geração, aborta a requisição em voo via `AbortController` e preserva a outbox.
- O pull usa cursor composto `(updated_at, id)` por tabela, páginas de 1000 linhas (até 50 páginas por tabela/ciclo) e 10 s de sobreposição. Ao atingir o teto com a última página cheia, agenda outro ciclo.
- O merge do pull é aplicado sobre o estado relido imediatamente antes da gravação; edições locais feitas durante o ciclo não são descartadas.
- Registros com operação pendente na outbox **ou com conflito não resolvido** não são sobrescritos pelo pull, mesmo que o relógio local esteja atrasado.
- Cursores só avançam depois de a gravação local dar certo. Se falhar, a próxima tentativa refaz a mesma janela.

**Outbox e push**

- Formato: `{ "version": 2, "operations": { "<opId>": { "id", "table", "recordId", "type", "payload", "baseRevision", "at" } } }`.
- `type` é `create`, `update`, `delete` ou `restore`; `upsert` é aceito apenas como compatibilidade para operações gravadas antes da R1 (sem `baseRevision`).
- `payload` é o retrato do registro no momento da intenção (Markdown cru); em `delete`, guarda o último estado conhecido para o log de conflito.
- `baseRevision` é a revisão em que a edição se baseou. Uma nova intenção compacta a anterior e recebe um `opId` novo, então uma confirmação antiga não apaga a edição mais recente.
- A outbox v1 (`{ tabela: { id: { op, at } } }`) é migrada na leitura para operações com `type: "upsert"` e `baseRevision: null`; nenhuma intenção é descartada.
- Push condicional: `update`/`delete` usam `where id = ? and revision = baseRevision`; `create` trata `23505` como conflito. O caminho `upsert` continua existindo só para operações sem revisão conhecida.
- `user_id` vem do uid ativo, nunca do registro local. A ordem `chats` → `messages` → `tags` garante a FK; notas/tags cujo pai não existe localmente são ignoradas.
- Depois de uma confirmação, a revisão do servidor é gravada em `nomande.revisions.<uid>` e a operação é removida pelo `opId`. Em conflito, a operação conflitante sai da outbox e o retrato remoto vai para `nomande.conflicts.<uid>`; a versão local continua ativa e o pull ignora esse registro até uma resolução explícita.
- Resposta do push: `{ status: "applied", row }` ou `{ status: "conflict", row, reason }`, com `reason` em `revision`, `exists`, `deleted` ou `missing`. O log de conflitos guarda `{ version: 1, items: [{ id, table, recordId, reason, local, remote, baseRevision, at }] }`.
- Resolver um conflito exige uma operação explícita (`update` com `baseRevision` igual à revisão remota, ou `restore`) e reler a linha, porque o cursor pode já ter passado por ela; o log não é apagado automaticamente.
- Merge: tombstone de conversa remove também notas/tags locais; LWW é por registro inteiro; listas são ordenadas por `created_at`.

**Constantes**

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

**Status**: `local` (sem adaptador remoto), `idle`, `syncing`, `offline`, `error`. `lastSync` é o maior cursor entre as tabelas — o **watermark do servidor**, não o horário da tentativa; um pull sem linhas novas não muda o valor. `pending` é a quantidade de operações na outbox; `conflicts` é a quantidade de itens no log de conflitos da conta.

### Segurança e privacidade

- O SQL do Supabase habilita RLS em `profiles`, `chats`, `messages` e `tags`; cada linha só é visível/alterável pelo próprio `auth.uid()`.
- Mensagens e tags têm FK composta para a conversa do mesmo usuário, evitando escrita cruzada entre contas.
- O app usa somente a **anon key**; a `service_role` nunca vai para o cliente.
- A CSP limita `connect-src` ao próprio app e ao domínio do Supabase.
- Conteúdo do usuário continua escapado na renderização; o login não altera essa regra.
- O `config.js` não contém segredos: URL e anon key são públicas, e a proteção real é o RLS.

### Modelo remoto (Supabase)

Migration: [`supabase/migrations/0001_accounts_and_sync.sql`](supabase/migrations/0001_accounts_and_sync.sql) e, para revisão/conflitos, [`supabase/migrations/0002_sync_revision.sql`](supabase/migrations/0002_sync_revision.sql). A `0002` só deve ser aplicada após backup e revisão.

- Tabelas: `profiles` (populada pelo trigger a partir de `auth.users`), `chats`, `messages` e `tags`.
- `chats`/`messages`/`tags` têm `id text` PK gerado no cliente, `user_id uuid` FK para `auth.users`, `created_at`, `updated_at`, `deleted_at` (tombstone) e `revision bigint`.
- `messages`/`tags` têm FK composta `(chat_id, user_id)` para `chats(id, user_id)` com `on delete cascade`.
- `bump_revision()` (`BEFORE INSERT OR UPDATE`) define `revision` (`1` no insert, `old.revision + 1` no update) e `updated_at = now()` nas três tabelas sincronizadas; `touch_updated_at()` continua em `profiles`. O cliente nunca escolhe `revision`.
- `handle_new_user()` (`AFTER INSERT OR UPDATE` em `auth.users`, `security definer`) cria/atualiza `profiles` com nome, e-mail e avatar.
- RLS habilitado em todas; as policies exigem `user_id = auth.uid()` e, nos filhos, que a conversa pertença ao mesmo usuário. `authenticated` recebe grants; `anon` não tem acesso às tabelas.

Invariantes: `updated_at` e `revision` são do servidor (o cliente não força uma versão mais nova); `user_id` deve ser o `auth.uid()`; a conversa precisa existir antes dos filhos; exclusão é lógica; `id` é PK global por tabela; o pull é filtrado pelo RLS, não por um `user_id` explícito. O SQL Editor do Supabase ignora RLS — use-o para inspecionar dados, não para provar isolamento.

**Rollout e recuperação da `0002`:** faça backup do banco e revise a migration; aplique em desenvolvimento e valide com dois clientes; aplique em produção **antes** de publicar uma build que envie `baseRevision`; clientes antigos continuam via `upsert` (sem detecção de conflito) até atualizar. Para reverter: remover os triggers/função novos, recriar `touch_updated_at` e só então remover as colunas `revision` — guarde backup, porque a remoção perde a base de conflito.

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

- O conteúdo das notas é Markdown cru no armazenamento e no Supabase; o HTML só é gerado na tela.
- O pipeline é `marked` → `DOMPurify` com allowlist restrita, exposto por `core/markdown/markdownRenderer.js`.
- HTML bruto do usuário vira texto literal; imagens ficam desabilitadas; links só aceitam `http:`/`https:` e abrem fora do WebView.
- `innerHTML` só recebe a saída sanitizada do renderer (nunca `message.content`).
- A importação valida a forma dos dados antes de substituir o armazenamento.
- Dados inválidos no `localStorage` caem no estado padrão, sem quebrar a UI.
- Testes cobrem `<script>`, atributos HTML, `javascript:`/`data:`, HTML bruto, imagens e o pipeline completo.

### Persistência e compatibilidade

**Chaves**

| Chave | Conteúdo | Limpeza |
|---|---|---|
| `nomande.data` | Dados pré-conta (antes da primeira migração). | Removida após a migração explícita. |
| `nomande.data.<uid>` | Cache da conta. | Logout / limpeza do app. |
| `nomande.outbox.<uid>` | Operações pendentes da conta. | Logout / limpeza do app. |
| `nomande.lastSync.<uid>` | Cursores de pull por tabela. | Logout / reset de cursor. |
| `nomande.revisions.<uid>` | Revisão de servidor conhecida por registro (`chats/messages/tags`), usada como `baseRevision` no próximo push. Não entra em backup nem em `nomande.data`. | Logout / limpeza do app (ou preservada na recovery). |
| `nomande.drafts.<uid>` | Rascunhos do compositor por conversa (Markdown puro). | Logout da conta ou envio/limpeza explícita. |
| `nomande.importPending.<uid>` | Marca que uma importação autoritativa ainda precisa reconciliar exclusões remotas. | Limpa após reconciliação/push bem-sucedido. |
| `nomande.recovery.<uid>` | Cópia de dados, outbox, revisões, conflitos e flag de importação preservada no logout com pendências. | Restauração na mesma conta ou descarte explícito. |
| `nomande.migration.<uid>` | Texto `done`; decisão de migração já tomada. | **Não** é removida no logout. |
| `nomande.session` | Retrato normalizado da sessão (armazenamento seguro). | Logout / sessão revogada. |
| `nomande.auth` | Sessão interna do SDK Supabase (armazenamento seguro). | Logout / SDK. |
| `nomande.chats`, `nomande.messages.<chatId>`, `nomande.tags.<chatId>` | Chaves legadas. | Convertidas para `nomande.data` e removidas. |

`<uid>` é o `auth.users.id` (UUID) do Supabase.

**Formato** de `nomande.data.<uid>`: `{ "version": 1, "chats": [...], "messages": { <chatId>: [...] }, "tags": { <chatId>: [...] } }`, com `created_at`/`updated_at` em cada registro.

- `version` ausente equivale ao formato antigo (v0); a versão atual é **1**; versões futuras são recusadas para não sobrescrever dados desconhecidos. Ao gravar, o campo é reescrito com a versão atual.
- Antes de concluir uma gravação, o adaptador relê a chave e confere o conteúdo; se divergir, restaura o valor anterior.
- IDs são gerados no cliente (`Date.now().toString(36) + Math.random().toString(36).slice(2)`), não são UUIDs. No servidor, `id` é `text` e chave primária global da tabela.
- A migração legada (`migrateLegacyKeys`) e a migração pré-conta só removem a origem depois de gravar, reler e conferir o destino; em falha, mantêm a origem e tentam de novo.
- Excluir uma conversa também limpa suas mensagens e tags (localmente e via tombstones).

**Não renomeie nem remova as chaves antigas sem manter a migração.** O formato continua compatível com backups já exportados; dados inválidos no `localStorage` caem no estado padrão sem quebrar a UI.

### Modelo da nota e invariantes

Uma nota (“message” no código) tem `id` gerado no cliente (`text` PK global), `content` em **Markdown puro**, `is_own`, `created_at` (ordem e hora exibida) e `updated_at` (versão usada no LWW). `messages` é um objeto `chatId → array`, e toda nota pertence a uma conversa.

- **Enviar:** faz `trim`, ignora vazio/só espaços, grava localmente, atualiza `chat.updated_at` (a conversa sobe na lista) e enfileira `messages` + `chats` na outbox. O campo só é limpo depois que a gravação local confirma.
- **Editar:** atualiza `content` e `updated_at`; não altera `created_at` nem `chat.updated_at`.
- **Excluir:** registra a intenção na outbox **antes** de remover a nota (para guardar o último estado no payload) e some da tela na hora. Na nuvem a exclusão é lógica (tombstone); a chave do chat pode permanecer com array vazio.
- **Cascata:** excluir a conversa enfileira `delete` de notas e tags e limpa as listas locais; no pull, o tombstone da conversa remove os filhos.
- **Ordem:** notas são ordenadas por `created_at`; conversas, por `updated_at` decrescente. Enviar sobe a conversa; editar/excluir nota não.
- **Paginação:** o chat carrega **50 notas por página** e busca as antigas sob demanda, preservando a rolagem ao voltar.
- **Falha de gravação:** o storage relê e compara o valor gravado; se divergir, restaura o anterior e retorna falha. O app mostra toast e mantém o estado anterior (coberto por regressão).

### Limitações conhecidas (contas e sync)

- A sincronização entre dois aparelhos físicos ainda não foi validada; o backend foi validado com dois usuários temporários, CRUD autenticado e RLS.
- O APK release assinado foi gerado e instalado por cima da debug com `adb install -r` no Galaxy A05, preservando dados e sessão; login, sync, offline, cold start, rotação e Voltar foram validados. Faltam exportar/importar e o logout real no aparelho.
- A migration `0002_sync_revision.sql` foi aplicada e verificada no projeto de produção (`revision` default 1, triggers e índices). A validação local com dois clientes de teste continua pendente porque o Docker/stack Supabase não está disponível neste ambiente.
- LWW é por registro inteiro, sem merge por campo nem tela de resolução de conflito. Empate de `updated_at` mantém o local.
- Conflitos de revisão preservam a versão local, registram a remota em `nomande.conflicts.<uid>` e só aparecem como contagem no Perfil; a resolução exige uma edição explícita posterior. Enquanto houver conflito, o pull ignora aquele registro para não sobrescrever o estado local.
- Contrato de sync (aplicado pela migration `0002`): `revision bigint` monotônica por registro, `updated_at`/`revision` definidos pelo servidor (`bump_revision`), push condicional com `baseRevision` (`create`/`update`/`delete`/`restore`; `upsert` só para operações legadas sem base). Ordem segura de rollout: backup → aplicar `0002` → publicar build com `baseRevision`; clientes antigos seguem com `upsert` sem detecção de conflito até atualizar.
- Tombstones não são revividos automaticamente pelo upsert e não têm retenção/limpeza.
- `id` é PK global por tabela. A importação remapeia ids que já existem em outras contas locais; se um id importado já existir no servidor em outra conta, o push trata como conflito explícito.
- Importação é autoritativa para a conta ativa: após importar, o sync tenta marcar no servidor como excluídas as linhas remotas que não existem no backup. Se essa reconciliação não puder completar, o app não avança o estado como concluído.
- Não há Realtime: o ciclo é polling de 30 s + eventos de foco/rede + debounce, e não roda com o app fechado/segundo plano.
- O retry de sync é exponencial, mas sem jitter e sem indicador de progresso além do status.
- Se o relógio local estiver errado, a ordenação local pode ficar estranha até a resposta do servidor; a regra de desempate é manter o local.
- Criptografia em repouso não foi implementada (decisão R3). O acesso depende do sandbox do SO; a sessão fica no keyring nativo (ou memória no desktop quando o keyring falha). Para implementar: chave por conta no keyring, rotação/recuperação, migração do formato e impacto no backup/exportação.

### Limitações de escrita e Markdown

- **Markdown da v1:** sem imagens, tabelas, task lists, highlight, índice, preview de links ou split view. HTML bruto é sempre texto literal.
- **Sem atalhos de formatação:** a toolbar cobre negrito, itálico, riscado, título, lista, citação, código e link; `Ctrl+B`/`Ctrl+I` não existem.
- **Tema único:** somente o tema escuro atual, sem alternância claro/escuro nem `prefers-color-scheme`.
- **Notas antigas:** quem já usava `#`, `*`, `-` etc. como texto passa a vê-los formatados; o backup preserva o Markdown original.
- **Rascunhos** ficam por conta/conversa no `localStorage` e não são sincronizados nem enviados à nuvem.
- **Sem anexos, menções, reações ou edição colaborativa.** Uma nota não tem limite de tamanho no cliente; o limite prático é o `localStorage` e o campo `text` do Postgres.

### Diagnóstico e operação

**Triagem:** o erro é no login, na migração, no Perfil ou no sync? Qual o status (`local`/`offline`/`error`/`idle`)? `pending` muda ao **Sincronizar agora**? Ocorre em um ou todos os aparelhos? É rede/DNS, autenticação, RLS/FK ou configuração? Houve reinstalação ou limpeza de dados?

| Sintoma | Causa provável | Correção |
|---|---|---|
| “Contas ainda não configuradas” | `config.js` vazio ou SDK não carregado. | Preencher URL/anon key e conferir `window.supabase.createClient` e o CSP. |
| Volta ao login após fechar o app | Keyring em memória ou sessão não persistida. | Conferir plugin/permissões do keyring; entrar de novo. |
| `pkce_code_verifier_not_found` | Callback em outro storage/contexto ou dados limpos. | Iniciar novo login no mesmo app/aparelho. |
| “Somente neste aparelho” | Sem adaptador remoto (`auth.client` nulo). | Configurar Supabase, entrar de novo e reabrir. |
| “Erro ao sincronizar” | 401/403, RLS, FK, schema ausente ou 5xx. | Ver `status.error` e logs do Supabase; o retry é automático. |
| Notas/tags não sobem | Conversa pai ausente; upsert órfão é ignorado. | Sincronizar a conversa primeiro. |
| Exclusão reaparece | Um upsert antigo reviveu o registro. | Atualizar o app; não reenviar `deleted_at: null`. |
| “Último sync” antigo | Watermark do servidor; pull sem linhas novas. | Esperado. |

**Logs no Android:**

```bash
adb devices
adb logcat -c
adb logcat | grep -iE "nomande|tauri|keyring|supabase|chromium|error"
```

**DevTools (build debug):** abra `chrome://inspect` e inspecione `Object.keys(localStorage).filter(k => k.startsWith("nomande."))`, `nomande.data.<uid>`, `nomande.outbox.<uid>` e `nomande.lastSync.<uid>`. Em Tauri a sessão fica no keyring e **não** aparece no `localStorage` comum.

**Reset:** o logout remove sessão e cache da conta atual; `adb shell pm clear com.nomande.app` remove tudo do aparelho (sessão, todos os caches, outbox, cursores e flags de migração), sem afetar a nuvem.

**SQL útil:** snapshot por usuário (ativos, tombstones e `max(updated_at)`), busca de órfãos por `left join`, `pg_policies`/`relrowsecurity` e grants de `anon`/`authenticated`. Lembre-se de que o SQL Editor ignora RLS.

**ADB:** a porta muda quando o Wi-Fi é reciclado; peça a porta atual antes de build/instalação. O caminho oficial do Android é `src-tauri/gen/android`.

### Comportamentos preservados

- Criar conversa abre a conversa nova.
- Resumo mostra toast, não abre tela.
- “Editar chat” do cabeçalho continua inerte; o antigo botão de compartilhar foi removido.
- Tags usam `prompt()` nativo e excluem sem confirmação.
- Exportar no Android continua sem salvar arquivo (limitação do wry).
- Toque longo usa 500 ms e tolerância de 10 px.
- No desktop, os botões inline de editar/excluir continuam no hover.
- Busca e rolagem são preservadas ao voltar para a lista.
- A folha de ações fecha no `pointerdown` do backdrop (e não no `click`), para o clique sintético do fim do toque longo não fechá-la sozinha no celular.
- O realce azul padrão do toque no Android foi removido (`-webkit-tap-highlight-color: transparent`); o feedback de toque longo usa borda cinza.

### Testes e validação

A suíte e o comando estão em [Testes](#testes). Ela serve `src-tauri/dist/` localmente e cobre paridade dos fluxos, migração e formato de `nomande.data`, overlays e History API, gate de autenticação, namespace por conta, callback/deep link, outbox, merge LWW, tombstones, logout, segurança de conteúdo, exportação/importação e validação de transições/parâmetros.

### Roteiro de validação manual

Complementa o `npm test`; cobre o que só aparece no WebView real, no teclado virtual e nos gestos do aparelho.

**Preparação**

- Confirmar a porta ADB atual (`adb devices`); ela muda quando o Wi-Fi é reciclado.
- Rodar `npm test` e `npm run check:imports` antes do build.
- Confirmar que a migration `0002_sync_revision.sql` foi aplicada **antes** de instalar uma build que envie `baseRevision`.
- Buildar a variante correta (`--debug` ou release) e instalar com `adb install -r`; release sobre debug pode exigir desinstalar (apaga cache/sessão locais).
- Abrir o app e conferir console/logcat.

**Android — fluxos principais**

- Login Google real, callback e restauração da sessão após fechar/reabrir.
- Criar conversa, abrir, enviar nota e voltar para a lista.
- Editar e excluir nota pelo toque longo físico; cancelar e confirmar.
- Criar, aplicar e remover tag; busca filtra e sobrevive ao retorno do chat.
- Perfil com as contagens corretas.
- Markdown: escrever, alternar Escrever/Prévia, usar a toolbar e enviar.
- Enter/Shift+Enter quebram linha; Ctrl/Cmd+Enter envia; o botão de envio funciona.
- Edição de nota aceita múltiplas linhas e preserva o Markdown original.
- Com o teclado virtual aberto, composer e textarea continuam visíveis.
- Bloco de código e URL longa rolam no próprio elemento, sem overflow horizontal.
- Link `http:`/`https:` abre no navegador do sistema sem navegar o WebView.
- HTML bruto/XSS aparece como texto e não executa.
- Nota criada/editada/excluída offline entra na fila e sincroniza ao voltar a rede.
- Persistência após reload e após `am force-stop` + relançamento.
- Backup: exportar, importar e conferir que o Markdown cru foi preservado.
- Logout: “Sair e guardar” e “Sair e descartar” com pendências na outbox.
- Login em outra conta não mostra dados da conta anterior.

**Sincronização entre dois aparelhos**

- Editar uma nota no aparelho A e confirmar que o B recebe a versão nova no próximo ciclo.
- Excluir uma conversa no A, deixar o B offline, editar a mesma conversa no B e religar: o tombstone do A não pode ser ressuscitado.
- Editar a mesma nota nos dois aparelhos: o conflito aparece como contagem no Perfil, a versão local permanece e a remota fica em `nomande.conflicts.<uid>`.
- Após um conflito, o pull não sobrescreve o registro local.
- Sair com outbox pendente, entrar de novo na mesma conta e confirmar que as operações continuam e sincronizam.
- Confirmar que uma build antiga (sem `baseRevision`) continua sincronizando após a migration.

**Sessão e logout**

- Sair com pendências e escolher **guardar**: reentrar na mesma conta e confirmar dados, outbox e conflitos.
- Sair com pendências e escolher **descartar**: a recuperação daquela conta some e outra conta guardada continua intacta.
- Provocar conflito, sair guardando e reentrar: o conflito continua no log e o pull não sobrescreve a versão local.
- Deixar a rede cair durante a renovação de sessão expirada: a outbox permanece e o app continua utilizável offline.
- Revogar a sessão no Supabase: o app volta ao login sem apagar `nomande.data.<uid>`/`nomande.outbox.<uid>`.

**Navegação e layout**

- Botão Voltar fecha teclado, modal/prévia, overlay e só depois troca de tela.
- Rotação/landscape mantém composer, mensagens e overlays utilizáveis.
- Rolagem da lista e do chat preserva a posição ao voltar.
- Tema escuro mantém contraste de texto, links, código e placeholders.

**Desktop (quando o alvo for reativado)**

- Login, callback e restauração da sessão (keyring ou fallback documentado).
- Navegação por telas, overlays e History API.
- Criar/editar/excluir conversa e nota; Markdown e prévia.
- Sync, logout e limpeza do cache da conta.
- Janela redimensionada (900×620, 1024×700, 1440×900) sem overflow horizontal.

**Registro:** anotar data, aparelho/navegador, build, porta ADB e resultados no `TODO.md`; registrar falhas com passos de reprodução, console/logcat e se houve perda de dados.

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
npm run check:imports
npm run measure:chat
```

A suíte serve `src-tauri/dist/` localmente e é dividida por domínio em `tests/ui-flows`, `markdown`, `data`, `auth`, `sync` e `storage`, com o harness em `tests/helpers/harness.mjs`. Cobre paridade dos fluxos, migração/formato dos dados, overlays e History API, gate de login, namespace por conta, callback/deep link, Markdown/XSS, editor multilinha, paginação de notas, rascunhos por conta, falha de gravação com toast, importação remapeada/reconciliada, outbox v1→v2, confirmação por operação, conflito de revisão, pull protegido, abort/retry, merge LWW, tombstones, logout (guardar/descartar com pendências e conflitos), corridas de troca de conta, navegação por teclado nas abas/folha de ações, rotação para paisagem, Voltar com modal/prévia, exportação/importação Markdown+XSS, cold start offline com sessão expirada/refresh pendurado e fixação por seleção/barra de fixadas. Estado atual: **100/100 testes passando**. O `check:imports` valida as regras de dependência entre `core`, `actions`, `ui`, `screens` e `flows` antes do build. O `measure:chat` mede a renderização de 200 notas no Chromium headless (linha de base: ~716 ms).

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
- Atualizar/adicionar testes em `tests/<domínio>.test.mjs` (e utilitários em `tests/helpers/`) quando o comportamento mudar.
- Não fazer `git commit` nem `git push` sem pedido explícito.

### Adicionando uma tela ou overlay

1. Crie o módulo em `screens/` (tela) ou `ui/overlays/` e registre-o em `ui/overlays.js` (overlay).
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
- ✅ **Feature 2 — Conta obrigatória, Google OAuth, Supabase e sincronização** — implementada e coberta por testes headless. Backend Supabase/Google validado (OAuth PKCE, perfil, CRUD, RLS). No Galaxy A05 foram validados login Google real, offline, restauração por keyring após reinício, sincronização da conta, exportação/importação e logout (diálogo/cancelamento). A instalação do APK assinado de release foi concluída na R6; ainda faltam a sincronização entre dois aparelhos e o logout real com pendências na outbox no aparelho.
- ✅ **Feature 4 — Markdown nas notas** — marked/DOMPurify vendorizados, prévia, toolbar, edição multilinha e sanitização por allowlist; validada no Galaxy A05 (incluindo teclado virtual, link externo, offline e reinício) e no desktop.
- ✅ **R6 — Release assinado e validação real no Galaxy A05** — migration `0002` aplicada, APK release instalado por cima do debug (dados preservados), login/sync/offline/cold start/rotação/Voltar validados e correção do restore offline. Desktop **fora do escopo por decisão**: por ora o app é somente para celular; exportar/importar e logout no aparelho ficam como pendências.
- ✅ **Features 5 e 6 + estabilização local** — compartilhar/encaminhar em Markdown, fixar notas com barra/folha, correções de duplicatas/tombstones, acesso a fixações órfãs, atualização por sync remoto na tela aberta, resumo rápido em folha e ajuste de viewport com teclado. Migration `0003` segue pendente; faltam validações físicas no Galaxy A05 e sync entre dois aparelhos.
- 🚧 **Feature 7 — Personalização e arquivos das conversas** — base local implementada: importação/cópia privada de imagem/PDF (F7.1), cartões de anexo no histórico (F7.3), biblioteca por conversa (F7.4) e avatar/fundo por conversa com prévia/confirmação (F7.5/F7.6). Pendente: crop/zoom, abrir/compartilhar arquivo, backup/sync remoto de mídia, validação física Android e migrations `0003`/`0004` (**não aplicadas**; exigem revisão/backup/autorização).
- ✅ **103 testes headless passando** (`npm test`) + `check:imports` sem violações.

## Visão

O Nômade não pretende competir com aplicativos de mensagens.

Seu objetivo é **transformar conversas em conhecimento organizado**. Cada conversa é um ambiente independente, onde ideias podem ser registradas, categorizadas, resumidas e consultadas de forma simples, permitindo que anos de informações permaneçam acessíveis sem perder o contexto.
