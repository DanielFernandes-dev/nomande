# TODO — Nômade

## Como vamos trabalhar

Cada feature segue o mesmo ciclo, nesta ordem:

1. **Planejar** — a feature é descrita aqui no TODO.md e aprovada antes de mexer no código.
2. **Implementar** — apenas a feature aprovada, seguindo o estilo atual do projeto.
3. **Publicar no aparelho** — build Android + instalação via ADB, com o app aberto para teste.
4. **Validar** — você testa no celular e aponta correções; eu corrijo e reinstalo.
5. **Concluir** — só então a feature é marcada como concluída aqui.

Regras:

- Não adiantar features seguintes sem o aval da anterior.
- Sem `git commit` até você pedir.
- Toda alteração fica restrita ao frontend (`src-tauri/dist/`), que é onde está a UI hoje.

## Ambiente de teste

- **Aparelho:** Samsung Galaxy A05 (`SM-A055M`), Android 15, `arm64-v8a`
- **ADB:** conectado via mDNS (`adb-R9XX100ACCJ-Ylz803`)
- **App:** `com.nomande.app`

### Fluxo de build/instalação (referência)

```bash
npm install                                                      # 1ª vez (node_modules ausente)
npm run tauri android init                                       # 1ª vez (gera src-tauri/gen/android)
npm run tauri android build --debug --target aarch64             # gera o APK debug
adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/debug/app-universal-debug.apk
adb shell monkey -p com.nomande.app -c android.intent.category.LAUNCHER 1
```

> Observação: existe uma pasta `android/` na raiz que parece ser um wrapper antigo, fora do fluxo oficial do Tauri (o Tauri gera `src-tauri/gen/android`). Não vou apagá-la nem alterá-la sem sua confirmação; o build usará o caminho oficial. Se o `init` reclamar de ícones, gero o conjunto de mipmaps a partir de `src-tauri/icons/icon.png`.

---

## Feature 1 — Toque longo em conversas e mensagens: Editar e Excluir

**Status:** ✅ concluída — instalada e validada no Galaxy A05
**Prioridade:** 1

### Objetivo

Usar **toque longo (segurar o dedo)** como atalho para **Editar** e **Excluir**, nos dois lugares onde essas ações já existem hoje:

1. **Lista de conversas** (tela inicial, o que você chama de grupo/chat) → editar ou excluir a conversa.
2. **Dentro da conversa** (as bolhas de nota/mensagem) → editar ou excluir a mensagem.

A lógica existente será reutilizada (`updateChat`, `deleteChat`, `editMessage`, `deleteMessage` e o modal de edição); o que muda é o gesto e a apresentação das opções.

### Comportamento proposto

- **Gatilho:** pressão contínua de **500 ms** sobre o item (conversa ou mensagem).
- **Cancelamento:** se o dedo mover mais de ~10 px (rolagem) ou soltar antes do tempo, nada acontece.
- **Feedback visual:** o item pressionado fica levemente destacado enquanto o dedo está sobre ele.
- **Menu:** folha de ações na parte inferior (padrão mobile), com opções conforme o contexto:
  - Conversa: `Editar conversa`, `Excluir conversa`, `Cancelar`.
  - Mensagem: `Editar nota`, `Excluir nota`, `Cancelar`.
- **Editar:** abre o modal existente **já preenchido** com o nome atual da conversa ou o texto atual da nota.
- **Excluir:** abre uma confirmação no mesmo padrão visual ("Excluir esta conversa/nota?" com `Excluir` e `Cancelar`) antes de remover.
- **Sem conflito com toque simples:** no item da lista, o toque normal continua abrindo a conversa; após um toque longo, o clique disparado ao soltar o dedo é ignorado.
- **Desktop:** os botões inline atuais continuam aparecendo no hover; em telas touch eles ficam escondidos e o toque longo assume.
- **Sem menu nativo/seleção:** bloquear seleção de texto e o menu de contexto durante o toque longo.

> Fora do escopo agora: vibração/haptic (exigiria permissão extra no Android) e novas ações além de Editar/Excluir.

### Arquivos que serão alterados

| Arquivo | Mudança |
| --- | --- |
| `src-tauri/dist/index.html` | Markup da folha de ações e do backdrop. |
| `src-tauri/dist/css/style.css` | Estilos da folha/estado de pressão, esconder ações inline em touch (`@media (hover: none)`) e evitar seleção de texto. |
| `src-tauri/dist/js/app.js` | Helper de toque longo (pointer/touch events) aplicado às conversas e às mensagens, abertura do menu, confirmação de exclusão, preenchimento do modal e reutilização das funções existentes. |

### Critérios de aceite

- [x] Segurar uma **conversa** por ~0,5 s abre o menu com **Editar conversa** e **Excluir conversa**.
- [x] Segurar uma **mensagem** por ~0,5 s abre o menu com **Editar nota** e **Excluir nota**.
- [x] Editar abre o modal preenchido e salva a alteração (conversa e nota).
- [x] Excluir pede confirmação e, confirmado, remove o item e atualiza a tela.
- [x] Toque simples continua abrindo a conversa; rolagem **não** abre o menu.
- [x] Soltar/mover o dedo antes do tempo cancela a ação.
- [x] No desktop, os botões inline continuam funcionando no hover.
- [x] Layout não quebra em tela pequena e o menu respeita a área segura inferior.
- [x] App instalado e aberto no Galaxy A05 via ADB para validação.

### Checklist de execução

- [x] Confirmar escopo: conversas **e** mensagens.
- [x] Confirmar exclusão com confirmação.
- [x] Implementar markup + estilos + lógica de toque longo.
- [x] Testar localmente no desktop (hover/click) sem regressão.
- [x] Build debug + APK gerado.
- [x] Desinstalar a build antiga (assinatura incompatível).
- [x] Instalar o APK novo no aparelho.
- [x] Abrir o app no aparelho.
- [x] Validar no aparelho: toque longo em conversa e em nota, edição preenchida, exclusão com confirmação e remoção efetiva.
- [x] Conversa de teste removida; app entregue limpo para recriar os dados.
- [x] Marcar como concluída.

### Ajuste pós-validação

- O botão **Cancelar** foi removido do menu de Editar/Excluir; ele permanece apenas na confirmação de exclusão. Para fechar o menu sem escolher, toque fora da folha (área escurecida).
- Build refeita e reinstalada via ADB preservando os dados existentes.

### Migração dos dados (manual, definida por você)

- A extração automática foi **cancelada** e todos os arquivos temporários gerados foram **apagados**.
- A build antiga foi **desinstalada** após você concluir os prints, e a versão nova (Feature 1) foi instalada.
- O app novo está **aberto e vazio** no aparelho, pronto para você recriar as conversas e notas manualmente.
- Ao terminar de recriar, avise para seguirmos (revisão da Feature 2 / demais ajustes).

---

## Feature 2 — Contas com login Google + sincronização das conversas

**Status:** 📋 planejamento concluído, aguardando aprovação (não iniciado)
**Prioridade:** 2 (depois de concluir a migração da Feature 1)
**Dependências:** projeto no Google Cloud + backend escolhido + keystore de release fixa

### Objetivo

Permitir que o usuário entre com a **conta Google** e tenha as conversas, notas e tags salvas na conta, de forma que:

- reinstalar o app ou trocar de celular não perca nada;
- o mesmo conteúdo apareça em mais de um aparelho;
- as atualizações via ADB possam ser feitas sem medo de apagar os dados.

O app continua funcionando **offline**; a conta é usada para sincronizar.

### Decisões já definidas

- **Login:** exclusivamente **Google** (OAuth 2.0 / OpenID Connect), sem senha própria.
- **Modo:** offline-first — `localStorage` continua sendo o cache local e a fonte imediata da UI.
- **Login fora do WebView:** a tela do Google abre no **navegador do sistema** (Custom Tab). Google bloqueia login em WebView embutido.
- **Retorno ao app:** deep link `com.nomande.app://auth-callback`.

### Backend recomendado: Supabase

| Critério | Supabase (recomendado) | Firebase |
| --- | --- | --- |
| Login Google | Sim, nativo no Auth | Sim, nativo no Auth |
| Banco | Postgres + SQL/RLS | Firestore (NoSQL) |
| Offline | Cache local + sync próprio | Persistência offline pronta |
| Esforço | Menor para o modelo atual (relacional) | Maior para migrar o modelo |
| Custo inicial | Gratuito | Gratuito |

> Se você preferir Firebase, o plano muda apenas na camada de backend; o fluxo de login Google e a UX continuam os mesmos.

### Fluxo de login (passo a passo)

1. Usuário toca em **“Entrar com Google”**.
2. O app gera o `code_verifier` (PKCE) e chama `supabase.auth.signInWithOAuth({ provider: "google" })`.
3. O app abre a URL no **navegador do sistema** (`tauri-plugin-opener`).
4. Google → consentimento → callback do Supabase → redireciona para `com.nomande.app://auth-callback?code=...`.
5. O Android devolve para o app via **deep link** (`tauri-plugin-deep-link`).
6. O app troca o `code` por sessão (`exchangeCodeForSession`) e inicia a sincronização.
7. A sessão fica salva; ao reabrir o app, o usuário continua logado.

Detalhes importantes:

- Tratar **app aberto** (`onOpenUrl`) e **app fechado/cold start** (`getCurrent`).
- Ignorar callback duplicado e mostrar estado de “conectando…”.
- Se o usuário cancelar no navegador, voltar sem erro agressivo.

### Configuração única no Google Cloud

1. Criar um projeto no Google Cloud Console.
2. Configurar a **OAuth consent screen** (External), com nome “Nômade”, e-mail de suporte e escopos `openid`, `email`, `profile`.
3. Criar um **OAuth Client ID** do tipo **Web application**.
4. Autorizar o redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
5. Copiar **Client ID** e **Client Secret** para o Supabase: Auth → Providers → Google → Enable.
6. No Supabase: Auth → URL Configuration → adicionar `com.nomande.app://auth-callback` à lista de redirects.
7. (Opcional, só se no futuro usarmos login nativo) criar OAuth Client Android com o package `com.nomande.app` e o SHA-1 da keystore de release.

### Mudanças no app

| Área | Mudança |
| --- | --- |
| `src-tauri/Cargo.toml` | Adicionar `tauri-plugin-deep-link` e `tauri-plugin-opener`. |
| `src-tauri/tauri.conf.json` | Configurar deep link (`com.nomande.app`), plugins e CSP (`connect-src` para o Supabase). |
| `src-tauri/gen/android/.../AndroidManifest.xml` | Intent filter do scheme (gerado pelo plugin; validar no build). |
| `src-tauri/dist/js/vendor/supabase.js` | SDK do Supabase vendorizado (funciona offline e evita CDN). |
| `src-tauri/dist/js/auth.js` (novo) | Sessão, login/logout, usuário atual, tratamento do deep link. |
| `src-tauri/dist/js/sync.js` (novo) | Fila de alterações (outbox), push/pull, merge e status. |
| `src-tauri/dist/js/app.js` | Integrar login no Perfil, status de sync e gatilhos de sincronização. |
| `src-tauri/dist/index.html` / `style.css` | Botão “Entrar com Google”, avatar/nome/e-mail, status e tela de escolha de mesclagem. |

### Modelo de dados (Supabase)

```sql
profiles (id uuid pk references auth.users, name text, email text, avatar_url text, created_at, updated_at)

chats (
  id text pk, user_id uuid not null, name text not null,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz
)

messages (
  id text pk, chat_id text not null, user_id uuid not null,
  content text not null, is_own boolean default true,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz
)

tags (
  id text pk, chat_id text not null, user_id uuid not null, name text not null,
  created_at timestamptz, updated_at timestamptz, deleted_at timestamptz
)
```

- IDs continuam no formato atual (`uid()`), evitando remapeamento.
- Índices em `user_id`, `chat_id` e `updated_at`.
- **Row Level Security** em todas as tabelas: `user_id = auth.uid()` para `select`, `insert`, `update` e `delete`.
- `deleted_at` funciona como “tombstone” para a exclusão não “voltar” na sincronização.

### Sincronização offline-first

- Chaves locais novas: `nomande.outbox` (fila) e `nomande.lastSync`.
- Toda alteração grava primeiro no `localStorage` e enfileira uma operação (`upsert` ou `delete`).
- Quando houver internet + usuário logado:
  1. envia a fila (outbox) para o Supabase;
  2. baixa registros com `updated_at > lastSync`;
  3. aplica o merge por `id`, vencendo o `updated_at` mais recente.
- Gatilhos: ao abrir o app, ao voltar a ficar online, após o login, após cada alteração e periodicamente.
- Conflito entre dois aparelhos: **last-write-wins por registro**, com aviso no console.
- Status visível: `Sincronizado`, `Offline`, `Enviando…`, `Erro ao sincronizar`.

### Migração e primeiro login

- Os dados atuais serão **recriados manualmente** por você na versão nova (a extração automática foi cancelada e apagada).
- Depois disso, no primeiro login, o app envia os dados locais para a conta (com opção de “Enviar este aparelho”).
- Em um aparelho novo, baixar os dados da conta.
- Se existirem dados locais **e** remotos diferentes, mostrar escolha: **Usar nuvem**, **Enviar aparelho** ou **Mesclar**.
- Sair da conta **não apaga** os dados locais; oferecer a opção de limpar separadamente.

### Segurança, privacidade e assinatura

- A `anon key` do Supabase é pública por design; a proteção real é o **RLS**. Testar com duas contas.
- As notas passam a ficar na nuvem: incluir aviso de privacidade e consentimento no primeiro login.
- Sessão/token no `localStorage` do WebView; logout limpa a sessão.
- **Keystore de release fixa:** a build antiga usou uma chave perdida e por isso não pôde ser atualizada. Criar uma keystore de release, guardar backup e usá-la em todas as builds futuras.
- Se um dia usarmos login nativo Google, o SHA-1 dessa keystore precisa ser cadastrado no Google Cloud.

### Critérios de aceite

- [ ] “Entrar com Google” abre o navegador do sistema e retorna ao app.
- [ ] Após o login, o Perfil mostra nome, e-mail e avatar da conta Google.
- [ ] Sessão permanece após fechar e reabrir o app.
- [ ] Criar/editar/excluir conversa, nota e tag é refletido no Supabase.
- [ ] Reinstalar o app (ou usar outro aparelho) + login restaura todas as conversas/notas/tags.
- [ ] Alterações feitas offline entram na fila e sincronizam ao voltar a internet.
- [ ] Sair da conta não apaga os dados locais.
- [ ] Duas contas diferentes não enxergam os dados uma da outra (RLS).
- [ ] As 10 conversas/85 notas migradas aparecem após o primeiro login.

### Checklist de execução

- [ ] Aprovar este plano (backend Supabase e fluxo Google).
- [ ] Criar projeto no Supabase e guardar URL + anon key.
- [ ] Configurar Google Cloud (consent screen + OAuth Web Client).
- [ ] Configurar redirects no Supabase.
- [ ] Adicionar plugins Tauri (deep link + opener) e configurar CSP/deep link.
- [ ] Implementar tela/fluxo de login Google.
- [ ] Implementar modelo, RLS e tela de perfil.
- [ ] Implementar outbox/sync/merge offline-first.
- [ ] Migrar os dados locais e testar primeiro login.
- [ ] Testar reinstalação e segundo aparelho.
- [ ] Build + instalar via ADB e validar com você.

### Riscos e cuidados

- **WebView bloqueado pelo Google** → usar sempre navegador do sistema.
- **Deep link no cold start** → testar app fechado, aberto e em segundo plano.
- **Relógio dos aparelhos** → usar `updated_at` do servidor como referência quando possível.
- **Supabase gratuito** pode pausar projeto por inatividade; avaliar plano pago se virar uso real.
- **Perda de keystore** já aconteceu uma vez; sem backup, futuras atualizações quebram de novo.
- **Dados na nuvem** exigem consentimento e política de privacidade.

### Ordem sugerida

1. Concluir a migração dos dados atuais e validar a Feature 1 no aparelho.
2. Corrigir o **Exportar/Importar** no Android (hoje o export não gera arquivo) como backup manual.
3. Criar a **keystore de release fixa**.
4. Implementar a Feature 2 (contas Google + sincronização).

---

## Feature 3 — Refatoração em fluxo de navegação (telas + mapa declarativo)

**Status:** 📋 planejamento concluído, aguardando sua aprovação (não iniciado)
**Prioridade:** 3 (recomendo fazer antes da Feature 2, pois facilita a implementação dela)
**Dependências:** nenhuma

### Objetivo

Reorganizar o frontend (`src-tauri/dist/`) para que a navegação do usuário fique **explícita como um fluxograma**: cada tela é um nó, e cada ação (abrir conversa, voltar, perfil, nova conversa, toque longo...) é uma seta com origem, destino e condição.

Hoje a navegação está espalhada em funções imperativas (`showView`, `showChatDetail`, `showChatList`) dentro de um único `app.js` de ~800 linhas, onde renderização, dados e navegação se misturam.

### Padrões avaliados

| Padrão | Serve para | Por que (não) escolher |
| --- | --- | --- |
| MVC / MVP | separar dados, visão e controle | não expressa a navegação; ela continuaria espalhada |
| Componentes (Web Components) | reaproveitar UI | resolve componentes, não o fluxo entre telas |
| Redux / fluxo unidirecional | estado global previsível | robusto, mas pesado para um app local deste tamanho |
| Router por URL (SPA) | telas endereçáveis | o app não precisa de URL e as transições continuam implícitas |
| **Telas + mapa de navegação declarativo (FSM enxuta)** | **tornar o fluxo explícito** | **recomendado**: é literalmente um fluxograma, sem dependências e com pouquíssimo código; prepara deep links/contas |

**Padrão recomendado: módulos de tela + mapa de navegação declarativo (FSM enxuta, sem engine genérica).** A navegação passa a ser um grafo declarativo em um único arquivo (`js/flows/appFlow.js`), e cada tela vira um módulo com `onEnter`/`onExit`. Um navegador de ~40 linhas (`core/navigate.js`) só guarda a tela atual, os parâmetros e o histórico. Sem guardas, sem ações de transição, sem biblioteca.

> **Por que não uma engine FSM completa:** com 3 telas, guardas e histórico genérico seriam cerimônia sem retorno. O valor está em **enxergar o fluxo em um lugar só**, e isso o mapa entrega com muito menos código. Se a Feature 2 crescer (login, mesclagem, sincronização), aí sim avaliamos adicionar guardas pontuais — não antes.

### Fluxograma alvo

```mermaid
flowchart TD
  boot([abrir app]) --> chats[Lista de conversas]
  chats -- tocar conversa --> chat[Conversa / notas]
  chats -- botão + --> novaModal[Nova conversa]
  novaModal -- criar --> chats
  chats -- toque longo --> sheetChat[Menu da conversa]
  sheetChat -- editar --> editChatModal[Editar conversa]
  sheetChat -- excluir --> confirmChat[Confirmar exclusão]
  editChatModal -- salvar --> chats
  confirmChat -- excluir --> chats
  chats -- menu lateral --> sidebar[Menu]
  sidebar -- perfil --> profile[Perfil e dados]
  profile -- voltar --> chats
  chat -- voltar --> chats
  chat -- toque longo --> sheetNote[Menu da nota]
  sheetNote -- editar --> editNoteModal[Editar nota]
  sheetNote -- excluir --> confirmNote[Confirmar exclusão]
  editNoteModal -- salvar --> chat
  confirmNote -- excluir --> chat
  chat -- resumo --> resumo[Resumo]
  chat -- enviar para outro chat --> share[Compartilhar nota]
  chat -- tags --> tags[Tags]
```

### Estrutura de arquivos proposta

```
src-tauri/dist/
├── index.html                 # só markup + <script type="module" src="js/main.js">
├── css/
│   ├── base.css               # variáveis, reset e layout do app
│   ├── components.css         # modal, action sheet, toast, botões, tags
│   └── screens.css            # lista, conversa, perfil
└── js/
    ├── main.js                # bootstrap: store + fluxo + telas
    ├── core/
    │   ├── dom.js             # $, $$, escapeHtml, formatTime, uid
    │   ├── store.js           # localStorage (mesmas chaves atuais)
    │   ├── navigate.js        # navegador enxuto: tela atual, parâmetros, histórico (~40 linhas)
    │   └── toast.js
    ├── flows/
    │   └── appFlow.js         # O FLUXOGRAMA: nós e setas da navegação
    ├── screens/
    │   ├── chatsScreen.js     # lista, busca, FAB, menu lateral
    │   ├── chatScreen.js      # notas, composer, tags, resumo, compartilhar
    │   └── profileScreen.js   # estatísticas, exportar/importar
    ├── ui/
    │   ├── modal.js           # modal genérico (criar/editar/confirmar)
    │   ├── actionSheet.js     # folha de ações (toque longo)
    │   └── longPress.js       # gesto de 500 ms com cancelamento
    └── actions/
        ├── chats.js           # criar/editar/excluir conversa
        ├── messages.js        # enviar/editar/excluir nota
        └── tags.js            # criar/excluir tag
```

### Como o fluxo fica declarado (exemplo)

```js
// Dados puros: nenhuma lógica aqui, só o desenho do fluxo.
export const appFlow = {
  initial: "chats",
  states: {
    chats:   { on: { openChat: "chat", openProfile: "profile" } },
    chat:    { on: { back: "chats", openProfile: "profile" } },
    profile: { on: { back: "chats" } },
  },
};
```

- `navigate.js` guarda a tela atual, os parâmetros e o histórico (para o botão voltar), e dispara `onExit`/`onEnter` de cada tela.
- Telas recebem `{ store, actions, ui, go }`; não acessam `localStorage` diretamente.
- O cabeçalho (menu, voltar, busca) passa a ser controlado por tela, não por `if` dentro de `showView`.
- O arquivo do fluxo é a fonte da verdade: para saber "onde o usuário pode ir daqui", basta olhar um lugar.

### Etapas de execução (sem quebrar o app)

1. Extrair `core/dom.js`, `core/store.js` e `core/toast.js` — cópia fiel, sem mudança de comportamento.
2. Extrair `ui/modal.js`, `ui/actionSheet.js` e `ui/longPress.js`.
3. Criar `core/navigate.js` e `flows/appFlow.js`, trocando `showView`/`showChatDetail`/`showChatList` pelo navegador.
4. Extrair as telas uma a uma (`chats` → `chat` → `profile`), movendo handlers e renderização.
5. Mover as operações de dados para `actions/`.
6. Separar o CSS em `base`, `components` e `screens`.
7. Remover o `app.js` monolítico e carregar `js/main.js` como módulo.
8. Testar paridade e instalar no aparelho.

### Critérios de aceite

- [ ] Navegação declarada apenas em `flows/appFlow.js`; nenhuma tela chama `showView` diretamente.
- [ ] Abrir conversa, voltar, perfil, nova conversa, busca, resumo, compartilhar e tags funcionam como antes.
- [ ] Toque longo em conversa/nota e editar/excluir (com confirmação) continuam iguais.
- [ ] Exportar/importar e as chaves do `localStorage` permanecem compatíveis (nenhum dado perdido).
- [ ] Cada tela em seu módulo, sem variáveis globais soltas.
- [ ] Sem erros no console; build Android instala e abre no Galaxy A05.
- [ ] `ARCHITECTURE.md` com o fluxograma (Mermaid) e a explicação do padrão.

### Riscos e cuidados

- **ES modules no WebView/Tauri:** validar cedo no Android. Se o protocolo de assets não aceitar `type="module"`, manter scripts clássicos com namespaces (IIFE) — a estrutura de arquivos continua igual.
- **Regressão silenciosa:** o app não tem testes automatizados; repetir o roteiro de teste headless e no aparelho a cada etapa.
- **`localStorage`:** não renomear chaves nem o formato `nomande.data`.
- **Escopo:** refatoração sem novas features; correções de comportamento entram separadas.

### Checklist de execução

- [ ] Aprovar este plano (telas + mapa declarativo, sem engine).
- [ ] Etapas 1–2: extrair core e UI.
- [ ] Etapa 3: motor de fluxo + appFlow.
- [ ] Etapas 4–5: extrair telas e ações.
- [ ] Etapa 6: separar CSS.
- [ ] Etapa 7: remover `app.js` monolítico.
- [ ] Testes de paridade (headless) e build/instalação no aparelho.
- [ ] Escrever `ARCHITECTURE.md` com o fluxograma.
- [ ] Sem commit/push até seu comando.

---

## Pendências imediatas

1. **Você:** aprovar a Feature 3 (refatoração em fluxo) para eu começar.
2. **Você:** recriar as 10 conversas e 85 notas manualmente na versão nova, usando os prints.
3. **Você:** revisar/aprovar a Feature 2 (contas Google + sincronização) antes de eu executar.
4. **Eu:** após a aprovação da Feature 3, executar a refatoração e validar no aparelho.
5. **Eu:** após a aprovação da Feature 2, criar a keystore de release fixa e implementar contas + sincronização.

---

## Próximas features

_Aguardando você enviar a próxima. Cada uma será adicionada aqui com o mesmo nível de detalhe antes da execução._
