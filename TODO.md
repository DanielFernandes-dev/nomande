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
- **ADB:** porta confirmada na última validação `192.168.0.6:38471` (via Wi-Fi; mDNS `adb-R9XX100ACCJ-Ylz803._adb-tls-connect._tcp`)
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

### Ajuste — remover a faixa azul do toque (touch)

**Status:** 🔧 instalado no aparelho — aguardando sua conferência
**Objetivo:** remover o realce azul que o WebView do Android pinta ao tocar/segurar botões e itens (FAB “Nova conversa”, Perfil na sidebar, conversa e nota), mantendo um feedback neutro do app. O campo de busca já não apresenta o problema e serve de referência.

- [x] Adicionar `-webkit-tap-highlight-color: transparent` global em `base.css`.
- [x] Trocar a borda azul (`--primary`) do estado `.pressing` por uma cor neutra em `components.css`.
- [x] Rodar `npm test`.
- [x] Rebuildar o APK debug (`npm run tauri -- android build --debug --target aarch64`).
- [x] Instalar via ADB e abrir o app no Galaxy A05.
- [x] Verificar no aparelho via CDP: tap-highlight transparente no FAB, menu, Perfil e conversa; borda de `.pressing` cinza.
- [x] Registrar o resultado.
- [ ] Confirmar no aparelho (você) que a faixa azul sumiu.

**Resultado:** `-webkit-tap-highlight-color` = `rgba(0, 0, 0, 0)` no FAB, menu e Perfil; borda de `.pressing` = `rgb(143, 144, 151)` (cinza); captura durante a pressão sem faixa azul. APK reinstalado e app aberto no Galaxy A05.

---

## Feature 2 — Sistema de contas, autenticação e sincronização

**Status:** ✅ backend e app validados no Galaxy A05 (Supabase + Google OAuth + PKCE + RLS, login, offline, logout/login e restauração) — pendentes apenas sincronização entre dois aparelhos e instalação do APK assinado de release (exige desinstalar e apaga os dados locais)
**Prioridade:** 2
**Dependências:** nenhuma para fechar o código; decisão sua sobre desinstalar para instalar o APK de release assinado

### Objetivo

Implementar um sistema de contas que identifique os usuários do Nômade, isole os dados de cada um e sincronize conversas, notas e tags entre dispositivos, preservando o uso offline depois do primeiro login.

O sistema deve permitir:

- criar a conta automaticamente no primeiro login Google;
- entrar, sair e recuperar a sessão;
- manter os dados de cada usuário isolados;
- sincronizar conversas, notas e tags entre aparelhos;
- continuar funcionando sem internet com o cache da conta;
- migrar os dados locais existentes somente com autorização;
- impedir perda silenciosa de informações;
- remover o cache local da conta no logout.

### Decisões aprovadas

| Decisão | Definição |
| --- | --- |
| Obrigatoriedade de conta | Obrigatória |
| Provedor de autenticação | Google (OAuth 2.0 / OpenID Connect) |
| Backend | Supabase |
| Migração dos dados existentes | Solicitar autorização explícita |
| Cache durante logout | Excluir do dispositivo |
| Sincronização | Automática, com opção manual |
| Funcionamento offline | Permitido após a autenticação inicial |
| Outros provedores de autenticação | Fora do escopo inicial |

> Esta decisão de logout **substitui** o plano anterior, que mantinha os dados locais. Agora o logout apaga o cache da conta no aparelho.

### Modelo de funcionamento

O Nômade será **local-first com conta obrigatória**:

- o `localStorage` continua sendo o cache local e a fonte imediata da UI;
- a conta identifica o espaço de dados e permite sincronizar;
- sem internet, o app usa o cache da conta autenticada;
- instalação nova sem sessão e sem cache exige internet para o primeiro acesso;
- não existe modo visitante.

#### Primeiro acesso

1. O app verifica se existe sessão autenticada.
2. Sem sessão, apresenta a tela de autenticação.
3. O usuário faz login com Google.
4. O Supabase valida a identidade e o app cria/recupera o perfil.
5. O app verifica se existem dados locais anteriores às contas.
6. Se existirem, apresenta a opção de migração.
7. Só depois carrega o espaço de dados da conta.

#### Inicializações seguintes

- Sessão válida → abre o espaço da conta.
- Sessão expirada → tenta renovar.
- Sem internet, com autenticação anterior e cache → permite uso offline.
- Sem sessão e sem cache → tela de autenticação.
- Sessão revogada detectada online → pede novo login e preserva os dados locais até a resolução.

### Autenticação — Google OAuth + Supabase

Fluxo:

```text
Nômade → tela de login → Supabase Auth → navegador do sistema → Google OAuth
      → validação no Supabase → deep link do Nômade → troca do código PKCE por sessão
      → identificação do usuário → carregamento dos dados
```

Regras:

- login sempre no **navegador do sistema** (Google bloqueia WebView embutida);
- Authorization Code com **PKCE**;
- deep link oficial: **`com.nomande.app://auth/callback`**;
- tratar callback com app aberto (cold start, segundo plano e já em execução);
- no desktop Linux/Windows, tratar segunda instância via `single-instance`;
- ignorar callback duplicado e mostrar estado “conectando…”;
- cancelamento no navegador volta ao app sem erro agressivo;
- tokens e `code_verifier` em armazenamento protegido, nunca como dado comum;
- access token apenas em memória; refresh token persistido de forma protegida.

### Backend Supabase

Schema previsto:

```sql
profiles (
  id uuid primary key references auth.users,
  name text,
  email text,
  avatar_url text,
  created_at timestamptz,
  updated_at timestamptz
)

chats (
  id text primary key,
  user_id uuid not null,
  name text not null,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz
)

messages (
  id text primary key,
  chat_id text not null,
  user_id uuid not null,
  content text not null,
  is_own boolean default true,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz
)

tags (
  id text primary key,
  chat_id text not null,
  user_id uuid not null,
  name text not null,
  created_at timestamptz,
  updated_at timestamptz,
  deleted_at timestamptz
)
```

- IDs continuam no formato atual (`uid()`), sem remapeamento.
- Índices em `user_id`, `chat_id` e `updated_at`.
- **RLS em todas as tabelas**: `user_id = auth.uid()` para `select`, `insert`, `update` e `delete`.
- `deleted_at` é o tombstone da exclusão.
- `updated_at` do servidor é a referência de versão; trigger atualiza no write.
- `profiles` é somente leitura/atualização do próprio usuário.

### Sincronização offline-first

- Chaves locais novas: `nomande.outbox.<uid>` e `nomande.lastSync.<uid>`.
- Toda escrita grava primeiro no `localStorage` e enfileira uma operação (`upsert` ou `delete`).
- Com internet e sessão válida:
  1. envia a fila (outbox);
  2. baixa registros com `updated_at > lastSync`;
  3. faz merge por `id`, vencendo o `updated_at` mais recente;
  4. aplica tombstones (remove local o que veio com `deleted_at`).
- Gatilhos: login, abertura do app, evento `online`, após cada alteração (com debounce), intervalo em foreground e botão manual.
- Conflito entre aparelhos: **last-write-wins por registro**, com log no console.
- Status visível: `Sincronizado`, `Offline`, `Enviando…`, `Erro ao sincronizar`, com último sync.
- O merge não pode gerar novas escritas na outbox (evitar loop).

### Migração e primeiro login

- Detectar dados anteriores (chave legada `nomande.data`).
- Conta vazia + dados locais → oferecer **“Enviar este aparelho”**.
- Dados locais **e** remotos diferentes → escolha explícita:
  - **Usar nuvem**;
  - **Enviar aparelho**;
  - **Mesclar**.
- Mostrar contagens antes de confirmar; nunca apagar sem autorização.
- Registrar que a migração daquela conta já foi decidida.
- Em aparelho novo, baixar os dados da conta.

### Configuração única

Google Cloud:

1. Criar projeto e configurar OAuth consent screen (External), nome “Nômade”, escopos `openid`, `email`, `profile`.
2. Criar OAuth Client ID do tipo **Web application**.
3. Autorizar `https://<project-ref>.supabase.co/auth/v1/callback`.
4. Copiar Client ID/Secret para Supabase → Auth → Providers → Google.
5. Supabase → Auth → URL Configuration → adicionar `com.nomande.app://auth/callback`.

Supabase:

- criar o projeto e guardar **URL** e **anon key**;
- nunca colocar `service_role` no app;
- rodar o SQL do schema e das políticas RLS;
- testar isolamento com duas contas.

### Mudanças no app

| Área | Mudança |
| --- | --- |
| `src-tauri/Cargo.toml` / `lib.rs` | `tauri-plugin-deep-link`, `tauri-plugin-opener`, `tauri-plugin-single-instance` (desktop) e armazenamento protegido de sessão. |
| `src-tauri/tauri.conf.json` | Deep link `com.nomande.app`, `plugins.deep-link`, `plugins.opener` e CSP `connect-src` para o Supabase. |
| `src-tauri/capabilities/` | Criar capabilities com permissões de deep link, opener e storage protegido. |
| `src-tauri/gen/android/.../AndroidManifest.xml` | Validar o intent-filter do scheme gerado pelo plugin. |
| `src-tauri/dist/js/vendor/supabase.js` | SDK do Supabase vendorizado (versão fixa, sem CDN). |
| `src-tauri/dist/js/core/auth.js` (novo) | Cliente, sessão, login/logout, usuário atual, deep link e renovação. |
| `src-tauri/dist/js/core/secureStore.js` (novo) | Sessão no keyring do sistema, com fallback fora do Tauri. |
| `src-tauri/dist/js/core/sync.js` (novo) | Outbox, push/pull, merge, tombstones e status. |
| `src-tauri/dist/js/core/storage.js` | Namespace por usuário, `updated_at` e helpers de outbox/cursores/migração. |
| `src-tauri/dist/js/flows/appFlow.js` | Novos nós `auth` e `migration` e transições de entrada/saída da conta. |
| `src-tauri/dist/js/screens/authScreen.js` (novo) | Botão Google, estados de carregando/erro/offline e aviso de privacidade. |
| `src-tauri/dist/js/screens/migrationScreen.js` (novo) | Escolha explícita entre enviar o aparelho, mesclar ou usar a nuvem. |
| `src-tauri/dist/js/screens/profileScreen.js` | Avatar, nome, e-mail, status/último sync, sincronizar agora e sair. |
| `src-tauri/dist/js/main.js` | Bootstrap condicional (auth ou chats) e composição das novas dependências. |
| `src-tauri/dist/index.html` / CSS | Marcação e estilos da tela de login, perfil e status de sync. |
| `tests/parity.test.mjs` | Novos testes de gate, namespace, outbox, merge, tombstones, logout e migração. |
| `README.md` / `ARCHITECTURE.md` / `TODO.md` | Documentar contas, sync, privacidade e o novo fluxo. |

### Checklist de execução

> **Legenda:** `[x]` = implementado no repositório e/ou coberto por teste headless. Itens que dependem de Supabase, Google Cloud, keystore ou aparelho continuam abertos mesmo quando o código está pronto.

#### F2.0 — Aprovação e pré-requisitos

- [x] Aprovar este plano refinado (conta obrigatória, Supabase, Google OAuth, cache por usuário, logout apaga cache).
- [x] Confirmar o deep link `com.nomande.app://auth/callback`.
- [x] Confirmar a estratégia de armazenamento protegido da sessão (`tauri-plugin-keyring-store`, com fallback fora do Tauri).
- [x] Criar o projeto no Supabase e informar URL + anon key. (`rojxectqnlivitxbcazm`, região `sa-east-1`)
- [x] Configurar o Google Cloud e informar Client ID/Secret ao Supabase. (projeto `nomande-516712`, provider Google ativo via `env(GOOGLE_CLIENT_ID)`/`env(GOOGLE_CLIENT_SECRET)`)
- [x] Criar a keystore de release fixa, com backup fora do repositório. (`~/.config/nomande/nomande-release.jks` + backup na mesma pasta; credenciais em `~/.config/nomande/keystore.properties`)
- [x] Garantir que segredos e keystore fiquem fora do git (`.env`, `.jks`, `.keystore` e `keystore.properties` ignorados).

#### F2.1 — Backend

- [x] Rodar o SQL de `profiles`, `chats`, `messages` e `tags` no projeto Supabase. (migração `0001_accounts_and_sync.sql` aplicada)
- [x] Criar índices de `user_id`, `chat_id` e `updated_at` (migração `supabase/migrations/0001_accounts_and_sync.sql`).
- [x] Criar triggers de `updated_at` no servidor (migração).
- [x] Habilitar RLS em todas as tabelas (migração).
- [x] Criar políticas de `select/insert/update/delete` por `auth.uid()` (migração).
- [x] Em `messages`/`tags`, validar que o `chat_id` pertence ao mesmo `auth.uid()` (FK composta + políticas).
- [x] Validar com duas contas que um usuário não enxerga nem altera dados de outro. (smoke test com dois usuários temporários; contas removidas ao final)
- [x] Configurar Google como provider no Supabase. (`/auth/v1/settings` → `external.google: true`)
- [x] Adicionar `com.nomande.app://auth/callback` aos redirects permitidos.

#### F2.2 — Tauri e Android

- [x] Adicionar os plugins Rust e as permissões de capabilities (`deep-link`, `opener`, `keyring-store`, `single-instance`).
- [x] Configurar `plugins.deep-link` (mobile + desktop) e `plugins.opener`.
- [x] Configurar `single-instance` no desktop com suporte a deep link.
- [x] Adicionar o domínio do Supabase ao `connect-src` da CSP.
- [ ] Validar o intent-filter gerado no `AndroidManifest.xml` depois do build (o plugin o injeta no build).
- [x] Tratar deep link no cold start (`get_current`) e com o app aberto (`deep-link://new-url`).
- [x] Ignorar callback duplicado e validar scheme/host/path antes de trocar o código.
- [ ] Testar o callback no Android via `adb shell am start -a android.intent.action.VIEW`.

#### F2.3 — Autenticação

- [x] Vendorizar o `supabase-js` com versão documentada (`src-tauri/dist/js/vendor/supabase.js`, v2.120.0).
- [x] Criar `core/auth.js` com cliente, PKCE e storage adapter protegido.
- [x] Implementar `signInWithOAuth`, `exchangeCodeForSession`, `getSession`, renovação e `signOut`.
- [x] Manter a sessão no armazenamento protegido; dentro do Tauri ela não fica no `localStorage` comum.
- [x] Tratar cancelamento, erro de rede e sessão revogada.
- [x] Permitir uso offline com sessão local válida e cache da conta.

#### F2.4 — Login e gate obrigatório

- [x] Criar a tela `auth` no `appFlow.js` (sem menu, busca ou FAB).
- [x] Implementar `authScreen.js` com botão “Entrar com Google” e estados.
- [x] Permitir que o bootstrap escolha a tela inicial (`auth`, `migration` ou `chats`).
- [x] Bloquear qualquer acesso às telas de dados sem sessão.
- [x] Mostrar aviso de privacidade e consentimento no primeiro login.
- [x] Ao autenticar, carregar o espaço de dados e entrar em `chats`.

#### F2.5 — Espaço de dados por usuário

- [x] Criar namespace por `user_id`: `nomande.data.<uid>`, `nomande.outbox.<uid>`, `nomande.lastSync.<uid>` e `nomande.migration.<uid>`.
- [x] Adaptar `createStorage` para receber o namespace sem mudar a API das telas.
- [x] Manter a chave legada `nomande.data` apenas como fonte de migração.
- [x] Detectar troca de conta e recarregar o storage correto.
- [x] No logout, apagar o cache local da conta e voltar para `auth`.
- [x] Testar duas contas no mesmo aparelho sem vazamento no storage (teste headless de namespace).

#### F2.6 — Modelo local e actions

- [x] Adicionar `updated_at` ao modelo local; `deleted_at` é usado no servidor e a exclusão local vira operação `delete` na outbox.
- [x] Atualizar `normalizeData` e a migração do formato antigo.
- [x] Atualizar as actions para gravar `updated_at` em toda escrita.
- [x] Transformar exclusão em tombstone na outbox e no servidor (o cache local remove o registro e o merge aplica tombstones remotos).
- [x] Manter export/import compatível com backups antigos.

#### F2.7 — Motor de sincronização

- [x] Implementar outbox com compactação por `(tabela, id)`.
- [x] Implementar push em lote com retry/backoff.
- [x] Implementar pull incremental por `updated_at > cursor` (cursor por tabela).
- [x] Implementar merge last-write-wins por `id`.
- [x] Aplicar tombstones remotos no cache local.
- [x] Evitar que o merge realimente a outbox.
- [x] Ligar os gatilhos automáticos (login, start, `online`, escrita com debounce, intervalo e manual).
- [x] Expor status e último sync para a UI.
- [x] Implementar “Sincronizar agora” no Perfil.

#### F2.8 — Migração dos dados

- [x] Detectar dados legados na primeira conta.
- [x] Implementar “Enviar este aparelho”, “Usar nuvem” e “Mesclar”.
- [x] Mostrar contagens e pedir confirmação antes de qualquer decisão.
- [x] Registrar a decisão de migração por conta.
- [ ] Testar conta vazia, conta com dados e aparelho novo (teste headless cobre o envio do aparelho; faltam os caminhos de nuvem/conta vazia).

#### F2.9 — Perfil e conta

- [x] Mostrar avatar, nome e e-mail da conta Google.
- [x] Mostrar status de sincronização e último sync.
- [x] Adicionar “Sincronizar agora”.
- [x] Adicionar “Sair” com confirmação, limpeza do cache e retorno ao login.
- [x] Se houver alterações pendentes na outbox, sincronizar ou avisar antes de sair.
- [x] Preservar Exportar/Importar.

#### F2.10 — Segurança e privacidade

- [x] Confirmar RLS ativo no projeto Supabase real (SQL aplicado e validado com JWT real e com anon).
- [x] Garantir que o app só usa a anon key.
- [x] Guardar a sessão/refresh token em armazenamento protegido.
- [x] Validar o formato do deep link e impedir replay do mesmo código.
- [x] Restringir a CSP ao necessário.
- [x] Incluir aviso de que as notas passam a ficar na nuvem.
- [x] Testar isolamento com duas contas reais. (dois usuários temporários no Supabase Auth; contas removidas)

#### F2.11 — Testes

- [x] Manter a suíte existente passando (24/24).
- [x] Adicionar testes do gate de autenticação.
- [x] Adicionar testes de namespace por usuário.
- [x] Adicionar testes de outbox e compactação.
- [ ] Adicionar teste específico de retry/backoff.
- [x] Adicionar testes de merge LWW e tombstones.
- [x] Adicionar testes de logout e limpeza do cache.
- [x] Adicionar teste de migração do aparelho.
- [ ] Adicionar testes de conflito local/remoto, falha de rede e sessão revogada.
- [x] Documentar os testes manuais de RLS e deep link (ver F2.12 e `README.md`).

**Resultado (2026-12-07):** `npm test` **39/39**. Novo teste “edição local durante o pull não é perdida” cobre a regressão encontrada no aparelho: o merge do pull passou a ser aplicado sobre o estado atual, relido no momento da gravação. Os testes manuais de sync, exportação, importação e conta estão registrados na F2.12.

#### F2.12 — Build e validação no aparelho

- [x] Solicitar a porta ADB antes do build. (Galaxy A05; a porta mudou para `192.168.0.6:36753` depois de reciclar o Wi-Fi)
- [x] Rodar `npm test` (24/24).
- [x] Buildar o APK release (`npm run tauri -- android build --apk --target aarch64`).
- [x] Instalar via `adb install -r` e abrir no Galaxy A05. (APK release em cópia debug-assinada sobre a instalação existente, para preservar os dados)
- [x] Validar login Google real no aparelho. (login no navegador do sistema, sessão com `provider: google`, Perfil com nome/e-mail corretos)
- [x] Validar uso offline. (conversa e nota criadas sem rede entraram na outbox e sincronizaram sozinhas ao voltar; nenhum resíduo de teste ficou no Supabase)
- [ ] Validar sincronização entre dois aparelhos. (só há um aparelho; isolamento/RLS já validado via API com dois usuários temporários)
- [x] Validar logout, reinstalação e restauração. (logout apagou o cache local e voltou ao login; novo login Google restaurou conversas/notas do Supabase. Reinstalação do APK de release assinado ainda pendente de decisão)
- [x] Validar com você e registrar o resultado.
- [x] Testar o callback com `adb shell am start -a android.intent.action.VIEW -d "com.nomande.app://auth/callback" com.nomande.app`. (cold start com código inválido não derrubou a sessão nem apagou dados)

**Resultado (2026-12-07 — sync, exportação, importação e conta):**

- ADB `192.168.0.6:40795` (`SM-A055M`, Android 15). APK debug reinstalado com `adb install -r`, mesma assinatura, sem apagar dados.
- Conta: sessão Google restaurada pelo keyring (`nomande.auth`), namespace `nomande.data.<uid>`, flag de migração e outbox presentes; Perfil exibiu nome, e-mail, 1 conversa, 3 notas e último sync.
- Sync: renomear a conversa gerou outbox, push e pull; o nome refletiu no Supabase e o “Último sync” avançou de 05/12 para 07/12. Nome original restaurado ao final.
- Exportação: `storage.export()` devolveu `version: 1` com `chats`, `messages`, `tags` (931 bytes).
- Importação: round-trip do próprio backup manteve os dados idênticos; backup sem `version` (formato antigo) foi aceito; dados inválidos e `version` futura foram recusados sem alterar o estado.
- Achado: uma edição local feita enquanto um pull estava em andamento era sobrescrita pelo snapshot antigo. Reproduzido de forma determinística atrasando só o GET do pull; corrigido na F2.15 com teste de regressão.
- Após a correção, o mesmo cenário (pull atrasado + duas edições) preservou a segunda edição no aparelho e a enviou ao Supabase; nome original restaurado, outbox vazia e nenhum crash.
- Nenhum crash no `logcat` durante os testes.

#### F2.13 — Documentação e release

- [x] Atualizar `README.md` com contas, sincronização, privacidade e configuração.
- [x] Atualizar `ARCHITECTURE.md` com os novos módulos e nós do fluxo.
- [x] Atualizar `TODO.md` ao final.
- [x] Configurar a assinatura de release com a keystore fixa. (APK release assinado e verificado com `apksigner`; keystore e senhas fora do git)
- [x] Confirmar que nenhum segredo foi commitado (config público vazio; keystore ainda não criada).
- [x] Só commitar/push com pedido explícito (nenhum commit feito nesta rodada).
- [x] Consolidar a referência técnica durável de `docs/CONTAS_E_SINCRONIZACAO.md` no `README.md` (conta/sessão, sync, modelo remoto, persistência, limitações, diagnóstico) e remover o guia.

### Estado da implementação (esta rodada)

**Implementado no repositório:**

- `core/auth.js`, `core/secureStore.js`, `core/sync.js`, `config.js` e o SDK vendorizado do Supabase.
- Telas `auth` e `migration`, Perfil com conta/status/sync/logout e styles correspondentes.
- `storage.js` com namespace por usuário, outbox, cursores por tabela e migração dos dados pré-contas.
- Actions gravando `updated_at` e enfileirando `upsert`/`delete`; exclusão em cascata de conversa na outbox.
- Bootstrap assíncrono, restauração de sessão, gate obrigatório, reset de histórico em login/logout e tratamento de deep link no cold start/app aberto.
- Plugins Tauri (`deep-link`, `opener`, `keyring-store`, `single-instance` no desktop), capabilities e CSP.
- SQL de `profiles`, `chats`, `messages`, `tags`, triggers, índices, FK composta e RLS em `supabase/migrations/0001_accounts_and_sync.sql`.
- Testes headless: **24/24** naquela rodada; **39/39** após as correções das F2.15–F2.18.

**Validado contra o backend real:**

- Projeto Supabase `rojxectqnlivitxbcazm` (`sa-east-1`) com URL e anon key configuradas no app.
- Provider Google ativo no Supabase e redirect `com.nomande.app://auth/callback` permitido.
- Fluxo real Google → Supabase → deep link retornando `?code=...` no modo PKCE.
- Troca do código PKCE por sessão validada (access/refresh token, e-mail confirmado, provider `google`).
- Perfil criado automaticamente pelo trigger no primeiro login.
- CRUD autenticado em `chats`, `messages` e `tags` validado; `updated_at` atualizado pelo servidor; cascata de exclusão funcionando.
- RLS validado: anon recebe 401, spoofing de `user_id` recebe 403 e isolamento entre duas contas temporárias passou.

**Pendente de externos/validação real:**

- Porta ADB do Galaxy A05, build/instalação, login Google real, offline, sync entre aparelhos, reinstalação e logout no aparelho.
- Validar o intent-filter gerado no `AndroidManifest.xml` após o build (o plugin o injeta automaticamente).
- Keystore de release fixa e assinatura de produção.

**Observação de segurança:** a sessão completa fica no armazenamento protegido do sistema via keyring-store; dentro do Tauri ela não é gravada no `localStorage` comum. Fora do Tauri, o fallback em `localStorage` existe apenas para desenvolvimento/testes.

### Rodada de validação — conta, exportação e importação (2026-12-07/08)

- Aparelho: Galaxy A05 (`SM-A055M`, Android 15). Portas ADB usadas: `192.168.0.6:40795` (07/12) e `192.168.0.6:35875` (08/12). APK debug reinstalado com `adb install -r`, mesma assinatura, dados preservados.
- Conta/sessão: `nomande.auth` lido de volta do keyring; `/auth/v1/user` respondeu `200` com o mesmo `id` do namespace; provedor `google`; refresh token presente. `nomande.auth`/`nomande.session` não aparecem no `localStorage` comum.
- Reinício real: `am force-stop` + reabrir restaurou a mesma sessão sem passar pelo login (`expires_at` igual), com namespace, flag de migração e outbox intactos.
- Namespace/isolamento: apenas `nomande.data.<uid>`; sem chave pré-conta `nomande.data`; namespace inexistente não expõe dados (`hasData=false`).
- Perfil: nome, e-mail, avatar, status “Sincronizado” e botão “Sair”; sem aviso de sessão não persistente.
- Logout (UI, sem efetivar): diálogo “Sair da conta? O cache local deste aparelho será apagado.” com “Sair” e “Cancelar”; cancelar manteve o Perfil, a sessão válida e a chave de dados. A saída real não foi executada para não apagar o cache.
- Exportação (UI e storage): toast “Dados exportados”; backup com `version: 1` e as três tabelas; dados locais inalterados. No Android o arquivo não é salvo (limitação documentada do WebView).
- Importação (UI e storage): round-trip manteve os dados idênticos; formato antigo sem `version` foi aceito; inválido e versão futura foram recusados com toast de erro, sem alterar o estado.
- Sync (rodada anterior, chats não retestados a pedido): renomear a conversa gerou outbox, push e pull, o nome refletiu no Supabase e o “Último sync” avançou. Achado e correção: edição local durante um pull em andamento era perdida; agora sobrevive e é enviada.
- Testes automatizados: **39/39**, incluindo a regressão “edição local durante o pull não é perdida”.

### Critérios de aceite

- [ ] “Entrar com Google” abre o navegador do sistema e retorna ao app.
- [x] O Perfil mostra nome, e-mail e avatar da conta (implementado; validar com conta Google real).
- [ ] A sessão permanece após fechar e reabrir o app.
- [ ] Criar/editar/excluir conversa, nota e tag reflete no Supabase.
- [ ] Reinstalar o app ou usar outro aparelho + login restaura tudo.
- [ ] Alterações offline entram na fila e sincronizam ao voltar a internet.
- [x] Logout apaga o cache local da conta e retorna ao login.
- [x] Duas contas não enxergam os dados uma da outra (RLS). (validado no backend com duas contas temporárias)
- [x] Os dados legados migrados aparecem após a decisão de migração.
- [x] A suíte atual continua passando e os novos testes cobrem os fluxos headless (39/39).

### Riscos e cuidados

- **WebView bloqueada pelo Google** → usar sempre o navegador do sistema.
- **Deep link no cold start** → testar app fechado, aberto e em segundo plano.
- **Sessão em armazenamento comum** → usar storage protegido; não guardar refresh token no `localStorage` puro.
- **Relógio dos aparelhos** → usar `updated_at` do servidor como referência.
- **Supabase gratuito** pode pausar por inatividade.
- **Perda de keystore** já aconteceu uma vez; sem backup, atualizações futuras quebram.
- **Dados na nuvem** exigem consentimento e aviso de privacidade.
- **Loop de sincronização** → merge não pode gerar writes na outbox.

### Ordem de execução sugerida

1. Aprovar este plano e fechar as decisões abertas.
2. Criar Supabase + Google Cloud + keystore.
3. Implementar plugins Tauri, deep link e armazenamento protegido.
4. Implementar autenticação e gate obrigatório.
5. Implementar storage por usuário e modelo com `updated_at`/`deleted_at`.
6. Implementar outbox, pull e merge.
7. Implementar migração e tela de Perfil.
8. Testes headless + validação no Galaxy A05.
9. Documentação e release.

### Refatoração planejada — F2.14 a F2.21

**Status:** 🚧 em andamento — F2.14 a F2.18 concluídas localmente (F2.18 validada no aparelho); F2.19 implementada localmente (migration e validação física pendentes)
**Prioridade:** 2.1
**Referências:** `README.md` (seções “Conta, sessão e sincronização”, “Modelo remoto (Supabase)” e “Persistência e compatibilidade”) e commit `308cd58`
**Objetivo:** melhorar organização interna, segurança e confiabilidade da sincronização sem perder dados nem alterar as funcionalidades existentes.

> **Regras desta frente:**
> - Uma fase por vez, só avançando com testes verdes e resultado registrado.
> - Refatoração estrutural e mudança de comportamento ficam em commits separados.
> - Nenhuma alteração de chave, formato local ou schema sem migração compatível.
> - Nenhum commit/push, migration em produção ou instalação no aparelho sem pedido explícito.
> - A suíte atual é o piso mínimo (24/24 no início; 39/39 após as correções); cada fase relevante adiciona regressão própria.

#### Decisões de produto preservadas

| Recurso | Decisão |
| --- | --- |
| Conta | Obrigatória |
| Provedor de autenticação | Google |
| Dados locais | Primeira camada de operação |
| Sincronização | Automática |
| Sincronização manual | Disponível como complemento |
| Migração dos dados antigos | Exige autorização do usuário |
| Logout | Limpa o cache ativo da conta |
| Alterações pendentes | Nunca descartadas silenciosamente |
| Conflitos | Preservar versões quando não for possível conciliar com segurança |

A política de logout precisa conciliar “apagar o cache ativo” com “não perder alterações ainda não sincronizadas”. A solução prevista é uma área de recuperação de pendências, isolada por usuário e protegida pelo armazenamento seguro disponível.

#### Problemas priorizados (hipóteses a confirmar na F2.14)

| Problema | Risco | Prioridade |
| --- | --- | --- |
| Requisição de sync termina depois do logout | Escrita no namespace errado | Crítica |
| Upsert pode ressuscitar registro excluído | Inconsistência entre aparelhos | Crítica |
| Relógio local influencia comparação LWW | Sobrescrita indevida de dados | Crítica |
| Logout pode limpar alterações pendentes | Perda de dados | Crítica |
| Flush concorrente pode deixar operações aguardando | Atraso na sincronização | Alta |
| Cursor depende apenas de timestamp | Risco de paginação inconsistente | Alta |
| Sessão normalizada e sessão do SDK duplicadas | Estados divergentes | Alta |
| Armazenamento local sem criptografia própria | Exposição em caso de acesso ao dispositivo | Média/Alta |
| Módulos com responsabilidades acumuladas | Dificuldade de manutenção | Média |

#### F2.14 — Fase 0: auditoria e linha de base

**Objetivo:** estabelecer uma referência confiável antes de modificar qualquer componente.

Arquivos prioritários:

```text
src-tauri/dist/js/main.js
src-tauri/dist/js/core/auth.js
src-tauri/dist/js/core/secureStore.js
src-tauri/dist/js/core/storage.js
src-tauri/dist/js/core/sync.js
src-tauri/dist/js/actions/
src-tauri/dist/js/screens/
src-tauri/dist/js/flows/
tests/parity.test.mjs
supabase/migrations/
```

- [x] Conferir estrutura de diretórios, commit atual, histórico recente e arquivos ignorados pelo Git.
- [x] Ler os módulos de autenticação, sessão, storage, sync, actions, screens, flows e `main.js`.
- [x] Conferir dependências, scripts de build/teste e migrations SQL existentes.
- [x] Confirmar URL/anon key, Google Provider, callback OAuth, redirect permitido, tabelas, triggers, índices e policies (sem imprimir segredos). (config presente; `google` habilitado no `/auth/v1/settings`; anon sem acesso às tabelas; redirect exato não exposto pela API pública)
- [x] Verificar se o schema remoto é compatível com o código atual. (`supabase migration list --linked`: local e remoto em `0001`)
- [x] Rodar `npm install`, `npm test` e `git diff --check`; registrar a linha de base. (24/24 antes das mudanças)
- [x] Registrar falhas/erros pré-existentes para não atribuí-las à refatoração. (nenhuma falha na linha de base)
- [x] Confirmar que a suíte não fala com o Supabase real (config com credenciais zeradas).
- [x] Registrar o relatório da fase com commit, data, testes e pendências. (ver “Resultado parcial” abaixo)

**Critério de conclusão:** existe um relatório reproduzível da situação atual, incluindo o que já falhava antes.

**Resultado parcial (2026-12-06):**

- Commit de partida: `fd2ce35` (branch `main`, árvore limpa).
- Linha de base: `npm install` sem mudanças; `npm test` **24/24**; `git diff --check` limpo.
- Falhas pré-existentes: nenhuma na suíte. O `ERR_NAME_NOT_RESOLVED` observado no aparelho era DNS/Doze, não regressão do app.
- Suíte hermetizada: o servidor de teste serve `config.js` com credenciais zeradas; nenhum teste fala com o Supabase real.
- Schema remoto: `supabase migration list --linked` confirma `0001` local e remoto; `auth/v1/health` responde e `google` aparece habilitado em `/auth/v1/settings`.
- Segurança do schema: `anon` recebe `401` nas tabelas (grants revogados); `authenticated` tem os grants previstos na migration.
- Após as primeiras correções da F2.15: `npm test` **31/31** (7 regressões novas).
- Pendente fora do código: confirmar o redirect OAuth exato no painel, sync real entre dois aparelhos e decisão sobre o APK release.

#### F2.15 — Fase 1: integridade dos dados e sincronização

**Objetivo:** corrigir primeiro o que pode comprometer os dados do usuário. Esta fase tem prioridade sobre a modularização.

**1.1 Concorrência entre sincronização e logout** (`core/sync.js`, `main.js`)

- [x] Introduzir um identificador de sessão/geração por ciclo de vida (login/logout) no motor de sync.
- [x] Associar cada flush/pull ao `user_id` e ao namespace de origem.
- [x] Validar uid/namespace antes de cada persistência (cache, cursor e outbox), não só no início do flush.
- [x] Descartar resultados de gerações antigas sem tocar no estado atual.
- [ ] Invalidar/abortar requisições em voo quando o transporte permitir. (hoje os resultados são descartados, mas a requisição HTTP não é abortada)
- [x] Fazer o logout aguardar ou invalidar o ciclo antes de limpar o namespace. (invalida via `stop()` + geração)
- [x] Garantir que um flush solicitado durante outro em andamento não seja perdido (fila ou flag de “rodar de novo”).
- [x] Teste de regressão: pull da conta A terminando após logout não escreve em B nem em `nomande.data`.

**Critério:** um pull iniciado na conta A nunca modifica o armazenamento da conta B ou o namespace pré-conta.

**1.2 Reestruturar a outbox** (`core/storage.js`, `core/sync.js`)

Modelo implementado (conta pelo namespace `nomande.outbox.<uid>`):

```js
{
  version: 2,
  operations: {
    "op-...": {
      id: "op-...",
      table: "chats",
      recordId: "record-id",
      type: "update",          // create | update | delete | restore | upsert (legado)
      payload: {},
      baseRevision: 3,         // null quando desconhecida
      at: "ISO-8601"
    }
  }
}
```

- [x] Definir formato versionado e migração da outbox existente. (v1 lida e convertida para v2 sem descartar operações)
- [x] Identificar cada operação individualmente e associá-la à conta correta. (`opId` + namespace)
- [x] Distinguir criação, atualização, exclusão e restauração. (`type`)
- [x] Preservar o payload necessário para recuperação. (`payload` capturado na intenção)
- [x] Remover a operação só após confirmação da aplicação remota. (ou conflito explícito)
- [x] Impedir que uma confirmação antiga substitua uma operação pendente mais recente. (`opId` novo na compactação)
- [x] Manter compactação segura, sem perder a última intenção do usuário. (`at` + `id`)
- [x] Testes de compactação, ordem, reenvio e falha parcial.

**1.3 Corrigir tombstones**

Problema atual: o upsert envia `deleted_at: null`, podendo reativar um registro excluído em outro aparelho.

- [x] Separar atualização de restauração; o upsert não deve restaurar por padrão. (payload não envia mais `deleted_at`)
- [x] Definir uma política explícita de restauração. (não há restauração automática; qualquer restauração futura precisa ser explícita)
- [x] Comparar `baseRevision` com a versão vigente no servidor. (`update`/`delete` condicional pelo adaptador)
- [x] Preservar tombstones e impedir remoção prematura. (tombstone remoto preservado; pull não derruba registro com operação pendente)
- [x] Avaliar `revision` ou função transacional no Postgres que confira a versão esperada. (`revision` + `where revision = baseRevision`; sem RPC)
- [x] Em conflito, retornar o conflito em vez de sobrescrever silenciosamente. (`{status: "conflict", row, reason}`)
- [x] Teste: exclusão feita em A não é ressuscitada por um B que estava offline. (tombstone remoto + upsert sem `deleted_at`)

**1.4 Melhorar a resolução de conflitos**

- [x] Definir o contrato de versão: `revision` monotônica, `updated_at` do servidor, `deleted_at` e `baseRevision`.
- [x] Definir a resposta de conflito com as versões envolvidas.
- [x] Preservar as duas versões quando não for possível conciliar automaticamente. (local ativo + remoto no log de conflitos)
- [ ] Fazer a resolução posterior gerar uma nova operação explícita. (documentado; tela/resolução guiada fica para outra fase)
- [x] Documentar o contrato antes de alterar tabela, migration ou motor de sync. (README, “Conta, sessão e sincronização” e “Modelo remoto”)
- [ ] Validar primeiro em ambiente de desenvolvimento. (Docker/stack local indisponível)
- [x] Não perder edições locais feitas durante o pull: o merge é aplicado sobre o estado atual, relido de forma síncrona com a gravação. (regressão coberta por teste)

**1.5 Pull, cursores e paginação**

- [x] Avaliar cursor composto por `(updated_at, id)` e ordenação estável. (implementado com compatibilidade para cursores antigos)
- [x] Não avançar o cursor antes de persistir os dados correspondentes.
- [x] Tratar ciclos que excedam o limite de páginas (não fingir que terminaram). (agenda novo ciclo automaticamente)
- [ ] Registrar métricas de linhas recebidas, processadas e ignoradas.
- [x] Garantir que tombstones também sejam processados. (comportamento existente coberto pelo teste de merge)
- [x] Testes de empate de timestamp, falha parcial e troca de sessão. (cursor composto, falha de persistência e troca de sessão cobertos)

**Critério da fase:** nenhuma linha pode desaparecer da sincronização por empate de timestamp, falha parcial ou troca de sessão; exclusões não são desfeitas por cópias antigas.

**Resultado parcial (2026-12-06):**

- Concluído: 1.1 (geração/nempace no flush), 1.3 parcial (upsert sem `deleted_at`), 1.5 (cursor composto, persistência antes do cursor, teto de páginas).
- Pendente: 1.2 (outbox versionada), 1.3/1.4 (revisão e conflito, dependem da migration da F2.19), 1.5 (métricas).
- Commits: `302b546`, `3945505`, `4be822a`, `7185e21`; `npm test` **31/31**.

**Resultado (2026-12-07):**

- Achado no aparelho: uma edição local feita enquanto o pull estava em andamento era sobrescrita pelo snapshot tirado no início do ciclo.
- Corrigido em `core/sync/pullService.js`: as linhas recebidas são acumuladas e o merge é aplicado sobre `storage.getAll()` relido imediatamente antes da gravação; o trecho é síncrono, então não há escrita local entre a leitura e o `replaceAll`.
- Regressão “edição local durante o pull não é perdida” adicionada; `npm test` **39/39**.
- Continua pendente: 1.1 (abortar HTTP em voo), 1.2 (outbox versionada), a parte transacional de 1.3/1.4 (`revision`) e 1.5 (métricas).

#### F2.16 — Fase 2: autenticação, sessão e logout

**2.1 Simplificar a gestão de sessão** (`core/auth.js`, `core/secureStore.js`, `main.js`)

Hoje existem duas representações: `nomande.auth` (SDK) e `nomande.session` (retrato normalizado usado pelo gate).

- [x] Definir claramente a fonte de verdade da sessão (ou derivar o retrato do SDK de forma consistente). (SDK primeiro; retrato como reserva)
- [x] Evitar que o gate dependa de uma cópia potencialmente desatualizada. (gate usa o resultado de `restore()`)
- [x] Centralizar normalização e validação do usuário. (`normalizeSession` para SDK e retrato)
- [x] Unificar expiração, refresh e revogação em um único fluxo. (`useStoredIfPossible`)
- [x] Garantir que o callback PKCE ocorra no mesmo armazenamento que iniciou a autenticação. (cliente criado com o mesmo `store`)

**2.2 Melhorar a recuperação de sessão**

- [x] Validar o keyring no Android. (sessão lida de volta após reinício real em 2026-12-08)
- [ ] Validar o keyring no desktop. (pendente)
- [x] Não cair silenciosamente para memória: informar na UI/log quando a sessão não for persistente. (aviso no Perfil + `isPersistent()`)
- [x] Tratar divergência entre sessão do SDK e sessão normalizada. (teste com as duas presentes)
- [x] Testar reinício, expiração e revogação. (divergência, expiração/refresh e revogação cobertos; reinício real no aparelho validado em 2026-12-08)

**2.3 Logout seguro**

Fluxo proposto:

1. Bloquear novas operações da sessão.
2. Encerrar o agendamento de sincronização.
3. Aguardar operações em andamento ou invalidar seus resultados.
4. Tentar sincronizar a outbox.
5. Se houver pendências, oferecer uma decisão explícita.
6. Se o usuário sair sem concluir, preservar dados e operações em uma área de recuperação isolada por conta.
7. Limpar o cache ativo da conta.
8. Encerrar a sessão e voltar ao login.

- [x] Implementar o fluxo acima na ordem, sem apagar o cache antes das etapas de proteção. (parcial: não tenta sincronizar a outbox antes da decisão)
- [x] Tornar a área de recuperação inacessível a outra conta e protegida pelo armazenamento seguro. (parcial: isolada por uid; ainda em `localStorage`, não no keyring)
- [x] Excluir o pacote de recuperação só após sincronização confirmada ou decisão explícita. (parcial: removido ao devolver para o namespace ativo; falta amarrar à confirmação de sync)
- [x] Teste: logout com outbox pendente não perde operações nem permite cruzar contas.

**Critério:** logout nunca provoca perda silenciosa e nunca aplica operações de uma conta em outra.

**Resultado parcial (2026-12-06):**

- Concluído: fonte de verdade no SDK, aviso de sessão não persistente, recuperação isolada por conta, escolha explícita entre guardar e descartar pendências, centralização da normalização, fluxo único de expiração/refresh/revogação e testes de regressão.
- Pendente: validação real do keyring, reinício real no aparelho, sincronização antes do logout, proteção da recuperação pelo armazenamento seguro e confirmação de sync antes de excluir o pacote.
- `npm test` **35/35**.

**Resultado (2026-12-08 — sistema de conta no aparelho):**

- Sessão Google lida do keyring; `nomande.auth`/`nomande.session` ausentes do `localStorage` comum; `/auth/v1/user` respondeu `200` com o mesmo `id` do namespace; refresh token presente.
- Reinício real (`am force-stop` + reabrir) restaurou a mesma sessão sem passar pelo login e com `expires_at` inalterado.
- Namespace `nomande.data.<uid>` único, sem chave pré-conta, migração concluída e outbox vazia; namespace inexistente não expôs dados.
- Perfil com nome, e-mail, avatar, status de sync e sem aviso de sessão não persistente. O diálogo de logout abriu com “Sair”/“Cancelar”; cancelar preservou a sessão, o cache e o Perfil.
- Sincronização da conta: “Sincronizar agora” disparou um ciclo real autenticado (`Enviando…` → `Sincronizado`, toast “Sincronizado”) sem criar/editar/excluir chats. Dados e outbox ficaram inalterados, cursores `chats`/`messages` no formato composto `{ updated_at, id }` permaneceram, não surgiram chaves de outro uid e um namespace inexistente não expôs dados. Observação: o rótulo “Último sync” só avança quando há linha remota nova, pois `lastSync` deriva do cursor do servidor, não do horário da execução.
- Exportação/importação revalidadas pela UI e pelo storage; `npm test` **39/39**.
- Pendente: executar a saída real (apaga o cache), validar o keyring no desktop e testar o caminho de logout com pendências na outbox.

#### F2.17 — Fase 3: modularização

**Objetivo:** reduzir acoplamento sem alterar o comportamento observável.

Estrutura destino (implementação gradual; não criar todos os arquivos de uma vez):

```text
src-tauri/dist/js/
├── config.js
├── core/
│   ├── auth/
│   │   ├── authClient.js
│   │   ├── sessionManager.js
│   │   └── deepLinkHandler.js
│   ├── storage/
│   │   ├── storageAdapter.js
│   │   ├── namespaceManager.js
│   │   ├── outboxRepository.js
│   │   ├── migrationManager.js
│   │   └── backupManager.js
│   ├── sync/
│   │   ├── syncEngine.js
│   │   ├── remoteAdapter.js
│   │   ├── pushService.js
│   │   ├── pullService.js
│   │   ├── mergeResolver.js
│   │   ├── conflictManager.js
│   │   └── retryManager.js
│   └── errors/
│       ├── authErrors.js
│       ├── storageErrors.js
│       └── syncErrors.js
├── actions/
├── screens/
├── flows/
├── main.js
└── vendor/
```

| Módulo | Responsabilidade |
| --- | --- |
| `authClient` | Comunicação com Supabase Auth |
| `sessionManager` | Restaurar e acompanhar sessão |
| `deepLinkHandler` | Tratar callbacks OAuth |
| `storageAdapter` | Abstrair persistência local |
| `namespaceManager` | Isolar dados por usuário |
| `outboxRepository` | Gerenciar operações pendentes |
| `migrationManager` | Migrações de dados locais |
| `syncEngine` | Coordenar sincronização |
| `pushService` | Enviar alterações |
| `pullService` | Buscar alterações |
| `mergeResolver` | Aplicar regras de conciliação |
| `conflictManager` | Preservar e resolver conflitos |
| `retryManager` | Gerenciar tentativas e backoff |

- [x] Congelar os contratos públicos `createAuth()`, `createStorage()`, `createSync()` e `createSupabaseRemote()`. (mantidos e cobertos pela suíte)
- [x] Extrair `auth/` preservando o comportamento do login, refresh e deep link. (`authClient`, `sessionManager`, `deepLinkHandler`)
- [x] Extrair `storage/` preservando chaves, formato e compatibilidade. (parcial: `model.js` puro; persistência/chaves ainda em `storage.js`)
- [x] Extrair `sync/` preservando push, pull, merge, retry e status. (`cursor`, `mergeResolver`, `remoteAdapter`, `pushService`, `pullService`, `retryManager`; orquestração/status em `sync.js`)
- [x] Criar `errors/` somente se houver erros distintos a classificar. (não aplicável por enquanto)
- [x] Mover uma responsabilidade por vez, mantendo `npm test` verde. (cada extração em commit próprio)
- [x] Não criar abstração nova sem problema identificado. (extrações motivadas pelo acoplamento atual)
- [x] Ao final, mapear código morto/exports não usados e remover apenas com cobertura e validação. (removido export interno de `isObject`; demais exports têm consumidor)
- [x] Confirmar que telas e actions continuam usando os mesmos contratos. (imports e testes de paridade verificados)

**Critério:** reorganizar arquivos, isoladamente, não altera o comportamento observável do app.

**Resultado parcial (2026-12-07):**

- Extraídos: `core/auth/{authClient,sessionManager,deepLinkHandler}.js`, `core/storage/model.js` e `core/sync/{cursor,mergeResolver,remoteAdapter,pushService,pullService,retryManager}.js`.
- `createAuth`, `createStorage`, `createSync` e `createSupabaseRemote` continuam nos mesmos caminhos públicos; telas e actions não mudaram de contrato.
- `npm test` **35/35** após cada extração.
- Pendente: concluir a extração de storage (namespace/chaves/persistência) e avaliar a separação do status do motor.

#### F2.18 — Fase 4: armazenamento local e migrações

- [x] Adotar versão explícita do formato dos dados locais. (`DATA_VERSION = 1`; ausente = formato antigo)
- [x] Validar dados antes de substituir o estado atual. (`replaceAll`/`import` não alteram o estado em caso inválido)
- [x] Separar persistência, serialização e regras de negócio. (`storage.js`, `storage/serializer.js`, `storage/model.js`)
- [x] Garantir gravações consistentes de cache, outbox e cursores. (gravação com releitura, conferência e rollback)
- [x] Avaliar criptografia em repouso, com custo/benefício e impacto no keyring definidos antes de implementar. (decisão registrada no README, seção “Limitações conhecidas (contas e sync)”; criptografia adiada)
- [x] Preservar compatibilidade com formatos antigos (`nomande.data`, `nomande.chats`, `nomande.messages.*`, `nomande.tags.*`).
- [x] Manter exportação e importação de backups. (backup com `version`; import aceita formato antigo)
- [x] Migração de dados antigos: detectar, mostrar contagens, aguardar escolha, executar, confirmar persistência e só então marcar como concluída.
- [x] Nunca apagar a origem antes de confirmar a integridade do destino. (chaves legadas e `nomande.data` pré-conta)
- [x] Prever recuperação em caso de falha durante a migração. (origem mantida, flag não gravada e erro na tela)

**Critério:** dados antigos continuam abrindo, e nenhuma migração apaga a origem antes de validar o destino.

**Resultado (2026-12-07):**

- `nomande.data*` e os backups passaram a gravar `version: 1`; versões futuras são recusadas.
- `replaceAll`/`import` validam, gravam, releem e conferem; falhas restauram o valor anterior.
- `migrateLegacyKeys` e a migração pré-conta só removem a origem depois de confirmar o destino.
- O pull grava os dados antes dos cursores; os cursores são gravados em um único passo.
- Criptografia em repouso foi avaliada e adiada com pré-requisitos documentados.
- `npm test` **38/38**, cobrindo versão futura, `replaceAll` inválido e falha de gravação nas duas migrações.
- Validado no Galaxy A05 (`SM-A055M`) via ADB `192.168.0.6:40795`: APK debug instalado com `adb install -r`, mesma assinatura da versão anterior, app abriu na lista, conversa abriu, perfil exibiu o sync e não houve crash. O `localStorage` do aparelho já contém `version: 1` em `nomande.data.<uid>`.

#### F2.19 — Fase 5: Supabase e segurança

**5.1 Banco de dados**

- [x] Preservar as tabelas `profiles`, `chats`, `messages` e `tags`.
- [x] Avaliar `revision`, mecanismos de conflito, registro de operações, índices incrementais e retenção de tombstones.
- [x] Definir o contrato de escrita/atualização antes de alterar o schema (README, “Conta, sessão e sincronização” e “Modelo remoto”).

**Achado confirmado (2026-12-07):** o LWW compara o `updated_at` do cliente com o do servidor (o trigger sobrescreve com `now()`); relógios diferentes podem fazer uma edição local recente perder para uma linha remota mais antiga. A corrida de escrita local durante o pull foi corrigida na F2.15; na R1 o contrato passou a usar `revision` monotônica do servidor, `baseRevision` no push condicional e conflito explícito.

**5.2 Migrations**

Sequência prevista (nomes ilustrativos; criar apenas o que for necessário):

```text
supabase/migrations/
├── 0001_accounts_and_sync.sql   (existente)
└── 0002_sync_revision.sql       (criada; revisão + índices de pull)
```

- [x] Cada migration deve ser incremental, revisada, sem apagar dados e testada em desenvolvimento. **Criada; validação local pendente.**
- [x] Cada migration deve ter instruções de validação e recuperação.
- [ ] Nenhuma migration roda em produção sem revisão e backup.

**5.3 Segurança**

- [ ] Manter RLS em todas as tabelas com dados de usuário.
- [ ] Garantir `user_id = auth.uid()` em select/insert/update/delete.
- [ ] Garantir que notas/tags só possam ser anexadas a conversa do mesmo usuário.
- [ ] Não usar `service_role` no cliente.
- [ ] Não versionar secrets, keystore ou `config.js`.
- [ ] Testar isolamento real com duas contas distintas.
- [ ] Revisar permissões de Storage se o app passar a guardar arquivos.

#### F2.20 — Fase 6: testes e validação

**6.1 Testes unitários**

- [x] Normalização dos dados.
- [x] Isolamento de namespaces.
- [x] Validade das operações da outbox.
- [x] Transições de estado de autenticação.
- [x] Comparação de versões.
- [x] Tratamento de tombstones.
- [x] Resolução de conflitos. (push condicional + log; sem tela de resolução)
- [x] Cursor composto.
- [x] Recuperação de falhas.

**6.2 Testes de integração**

- [x] Login real com Google e callback PKCE.
- [x] Restauração de sessão. (inclui reinício real no Galaxy A05)
- [x] CRUD autenticado.
- [x] RLS com duas contas.
- [x] Migrations SQL. (`0001_accounts_and_sync.sql`)
- [ ] Sincronização entre dispositivos. (só um aparelho físico; backend/RLS validados)
- [x] Recuperação depois de falha de rede. (edição offline entra na outbox e sincroniza ao voltar)
- [ ] Logout com operações pendentes. (teste headless cobre; falta validar o caminho real no aparelho)

**6.3 Cenários críticos**

| Cenário | Resultado esperado |
| --- | --- |
| Logout durante sincronização | Nenhuma gravação em namespace incorreto |
| Duas contas no mesmo aparelho | Dados isolados |
| Edição offline | Operação preservada até sincronizar |
| Exclusão em outro aparelho | Registro não é ressuscitado automaticamente |
| Duas edições simultâneas | Conflito identificado e preservado |
| Falha durante push | Outbox não é apagada |
| Falha durante pull | Cursor não avança indevidamente |
| Reinstalação | Dados podem ser recuperados após login |
| Sessão revogada | Volta à autenticação sem apagar dados remotos |

**6.4 Plataformas**

- [x] Android: login, deep link, keyring/keystore, offline, fechamento forçado, build debug e release. (keyring e reinício real validados; APK release assinado gerado, mas não instalado)
- [ ] Desktop: login, callback, armazenamento de sessão, navegação, sync e logout.

**Critério:** todos os cenários críticos e a suíte existente passam; falhas de plataforma são registradas com passos de reprodução.

**Resultado (2026-12-07/08):** `npm test` **39/39**. No Galaxy A05 foram validados login Google real, offline, restauração por keyring após reinício, sincronização da conta, exportação/importação e o diálogo de logout (cancelado). Pendentes: sync entre dois aparelhos, logout real com e sem pendências na outbox e keyring no desktop.

#### F2.21 — Fase 7: documentação e release

- [ ] Atualizar o `README.md` nas seções afetadas (outbox, sessão, logout, conflitos, schema, erros). O antigo guia `docs/CONTAS_E_SINCRONIZACAO.md` foi consolidado no README e removido.
- [ ] Atualizar `ARCHITECTURE.md` e `README.md` somente depois da implementação aprovada.
- [ ] Atualizar este checklist e os critérios finais.
- [ ] Rodar o checklist de publicação: `npm test`, `git diff --check`, revisão de segredos.
- [ ] Pedir a porta ADB atual antes do build/instalação.
- [ ] Buildar, instalar e validar no Galaxy A05.
- [ ] Registrar resultado e pendências.

#### Política de commits desta frente

Uma entrega por commit, sem misturar refatoração estrutural com mudança de comportamento. Exemplos:

```text
test: add sync lifecycle regression tests
fix: prevent stale sync writes after logout
fix: preserve pending operations during logout
fix: prevent stale upserts from reviving tombstones
refactor: extract sync push and pull services
refactor: centralize session management
feat: add revision-based conflict handling
test: validate multi-device synchronization
```

#### Critérios finais da refatoração

- [ ] Login obrigatório continua funcionando.
- [ ] OAuth PKCE funciona no Android e no desktop.
- [ ] Dados locais são isolados por usuário.
- [ ] Migração antiga exige autorização.
- [ ] Nenhuma operação pendente é descartada silenciosamente.
- [ ] Logout limpa o cache ativo sem perder alterações recuperáveis.
- [ ] Sincronização não escreve em namespaces incorretos.
- [ ] Exclusões são preservadas entre dispositivos.
- [ ] Conflitos são identificados e tratados.
- [ ] Cursor e paginação não perdem registros.
- [ ] RLS protege os dados.
- [ ] Os módulos possuem responsabilidades bem definidas.
- [ ] Backup e restauração continuam funcionando.
- [ ] Testes automatizados passam.
- [x] Android validado; desktop fora do escopo por decisão (app por ora somente celular).
- [ ] Documentação técnica reflete a implementação real.

#### Riscos e cuidados

- **Escopo:** não transformar a refatoração em reescrita; cada abstração precisa resolver um problema identificado.
- **Dados:** não renomear chaves nem mudar o formato de `nomande.data` sem migração compatível.
- **Concorrência:** o logout não pode competir com pull/push em andamento.
- **Tombstones:** não reintroduzir `deleted_at: null` automático no upsert.
- **Relógio:** não usar apenas o timestamp local como versão.
- **Segurança:** preservar escaping/XSS, RLS e a regra de nunca usar `service_role` no cliente.
- **Segredos:** nunca commitar `config.js`, keystore, `keystore.properties`, `google-oauth.json`, tokens ou `supabase/.temp`.
- **Validação real:** sync entre dois aparelhos e instalação do APK release continuam pendentes e não podem ser considerados concluídos só por teste headless.
- **ADB:** a porta muda quando o Wi-Fi é reciclado; pedir a porta atual antes de instalar.
- **Commit/push:** só com pedido explícito.

---

## Feature 3 — Refatoração em fluxo de navegação (telas + mapa declarativo)

**Status:** ✅ concluída — implementação, 19 testes headless e validação no Galaxy A05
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

- [x] Navegação declarada apenas em `flows/appFlow.js`; nenhuma tela chama `showView` diretamente.
- [x] Abrir conversa, voltar, perfil, nova conversa, busca, resumo, compartilhar e tags funcionam como antes.
- [x] Toque longo em conversa/nota e editar/excluir (com confirmação) continuam iguais.
- [x] Exportar/importar e as chaves do `localStorage` permanecem compatíveis (nenhum dado perdido).
- [x] Cada tela em seu módulo, sem variáveis globais soltas.
- [x] Sem erros no console; build Android instala e abre no Galaxy A05.
- [x] `ARCHITECTURE.md` com o fluxograma (Mermaid) e a explicação do padrão.

### Riscos e cuidados

- **ES modules no WebView/Tauri:** validar cedo no Android. Se o protocolo de assets não aceitar `type="module"`, manter scripts clássicos com namespaces (IIFE) — a estrutura de arquivos continua igual.
- **Regressão silenciosa:** o app não tem testes automatizados; repetir o roteiro de teste headless e no aparelho a cada etapa.
- **`localStorage`:** não renomear chaves nem o formato `nomande.data`.
- **Escopo:** refatoração sem novas features; correções de comportamento entram separadas.

### Checklist detalhado de execução

> Este é o painel oficial do andamento da Feature 3. Cada etapa só é marcada como concluída depois de implementada e verificada. O build/instalação via ADB acontece na última etapa, quando eu pedir a porta.

#### Etapa 0 — Varredura e congelamento do comportamento atual

- [x] Ler `TODO.md`, `ARCHITECTURE.md`, `DESIGN.md` e `README.md`.
- [x] Inventariar o frontend atual: `index.html` (126 linhas), `js/app.js` (802 linhas) e `css/style.css` (906 linhas).
- [x] Mapear todas as funções e variáveis globais do `app.js`.
- [x] Mapear todos os IDs, classes e seletores usados pelo JS.
- [x] Mapear chaves e formato do `localStorage` (`nomande.data` e chaves legadas).
- [x] Confirmar o caminho oficial do Android (`src-tauri/gen/android`), não o wrapper antigo `android/`.
- [x] Verificar referências ao frontend antigo em todo o repositório.
- [x] Registrar peculiaridades que não podem mudar: resumo em toast, compartilhar/editar chat inertes, tags com `prompt()`, exclusão de tag sem confirmação, export sem arquivo no Android, criar conversa abrindo o chat.
- [x] Confirmar que o build/instalação será feito por ADB e que a porta será solicitada a você na hora.

#### Etapa 1 — Core

- [x] Criar `js/core/dom.js` com `$`, `$$`, `uid`, `escapeHtml` e `formatTime`.
- [x] Criar `js/core/storage.js` mantendo a chave `nomande.data` e a migração de `nomande.chats`, `nomande.messages.*` e `nomande.tags.*`.
- [x] Adicionar validação de forma dos dados ao carregar e ao importar, sem alterar o formato salvo.
- [x] Criar `js/core/toast.js` preservando o toast de 2,5 s.
- [x] Testar migração com dados antigos e dados já no formato novo.
- [x] Testar que CRUD continua salvando em `nomande.data` com o mesmo formato.
- [x] Testar importação válida, inválida e com HTML/`<script>`.

#### Etapa 2 — UI

- [x] Criar `js/ui/modal.js` com o modal existente (criar/editar), foco inicial e fechamento por Escape.
- [x] Adicionar foco preso (`Tab`/`Shift+Tab`) ao modal.
- [x] Criar `js/ui/actionSheet.js` com folha de ações, perigo, cancelar e fechamento por backdrop com atraso de 250 ms.
- [x] Fechar o backdrop no `pointerdown` para o clique sintético do toque longo não dispensar a folha no celular (corrigido na validação do Galaxy A05).
- [x] Criar `js/ui/longPress.js` preservando 500 ms, tolerância de 10 px e supressão do clique.
- [x] Criar `js/ui/sidebar.js` para abrir/fechar o menu lateral.
- [x] Criar `js/ui/chrome.js` para aplicar menu, voltar, busca, FAB e `hidden` por tela.
- [x] Garantir `aria-live` no toast e `role="dialog"`/`aria-modal` nos overlays.
- [x] Testar teclado: Enter confirma, Escape cancela, Tab não escapa do modal.
- [x] Testar que `ui/` não importa `actions/` diretamente.

#### Etapa 3 — Fluxo declarativo, overlays e History API

- [x] Criar `js/flows/appFlow.js` como fonte oficial, só com dados.
- [x] Declarar as telas `chats`, `chat` e `profile`.
- [x] Declarar os overlays `sidebar`, `newChat`, `menuChat`, `editChat`, `confirmChat`, `menuNote`, `editNote` e `confirmNote`.
- [x] Declarar `chrome` por tela e `actions` sem troca de tela.
- [x] Criar `js/core/navigate.js` com tela atual, parâmetros explícitos e histórico de telas.
- [x] Validar todo destino de `on` na inicialização e rejeitar transição não declarada.
- [x] Implementar pilha de overlays com `openOverlay`, `replaceOverlay`, `closeOverlay` e `back()`.
- [x] Fazer `menuChat → editChat/confirmChat` e `menuNote → editNote/confirmNote` por substituição.
- [x] Sincronizar telas e overlays com `pushState`/`replaceState`/`popstate`.
- [x] Fazer o voltar fechar overlay antes de trocar de tela.
- [x] Aplicar `chrome` ao entrar em cada tela.
- [x] Corrigir/validar casos de borda do histórico (voltar, forward e retorno ao shell).
- [x] Testar transição inválida, parâmetros no destino e nenhum overlay órfão.
- [x] Validar ES modules no WebView do Android; se falhar, aplicar fallback previsto.

#### Etapa 4 — Tela de lista

- [x] Criar `js/screens/chatsScreen.js` com renderização, busca, FAB, menu lateral e toque longo.
- [x] Manter criar conversa abrindo a conversa nova.
- [x] Manter busca filtrando a lista e preservar o estado da busca/rolagem no retorno.
- [x] Manter botões inline de editar/excluir no hover do desktop.
- [x] Manter toque simples abrindo o chat e toque longo abrindo o menu.
- [x] Retirar `currentChatId` e `searchQuery` globais; estado fica na tela.

#### Etapa 5 — Telas de conversa e perfil

- [x] Criar `js/screens/chatScreen.js` com mensagens, composer, tags, resumo, voltar e toque longo.
- [x] Manter os botões “Editar chat” e “Compartilhar” inertes, como hoje.
- [x] Manter resumo em toast e tags via `prompt()` nativo, sem confirmação ao excluir tag.
- [x] Criar `js/screens/profileScreen.js` com contagens e exportar/importar.
- [x] Ao importar com sucesso, voltar para a lista via evento `imported`.
- [x] Preservar rolagem das mensagens e foco do composer.

#### Etapa 6 — Ações

- [x] Criar `js/actions/chats.js` com criar, editar e excluir conversa.
- [x] Criar `js/actions/messages.js` com enviar, editar e excluir nota.
- [x] Criar `js/actions/tags.js` com criar e excluir tag.
- [x] Criar `js/actions/backup.js` com exportar/importar.
- [x] Garantir que telas só escrevem via `actions/` e só leem via `storage`.
- [x] Garantir mensagens e tags do chat removidas junto com a conversa.

#### Etapa 7 — CSS

- [x] Criar `css/base.css` com variáveis, reset, layout, cabeçalho e estados `hidden`.
- [x] Criar `css/components.css` com modal, action sheet, toast, botões, tags, FAB e estados de toque.
- [x] Criar `css/screens.css` com lista, conversa e perfil.
- [x] Remover o bloco CSS inválido/duplicado de `.summary-card` sem alterar o visual.
- [x] Carregar na ordem `base → components → screens`.
- [x] Testar visual em tela pequena, safe areas e hover/touch.

#### Etapa 8 — Composição, HTML e limpeza

- [x] Criar `js/main.js` montando storage, actions, UI, telas, overlays, navegador e chrome.
- [x] Atualizar `index.html` para carregar os três CSS e `js/main.js` como módulo.
- [x] Manter o mesmo markup de telas, modais, sheet, toast e IDs.
- [x] Adicionar `aria-live` no toast e atributos de diálogo nos overlays.
- [x] Remover `js/app.js` monolítico e `css/style.css` antigos.
- [x] Confirmar que não restou chamada a `showView`/`showChatDetail`/`showChatList`.

#### Etapa 9 — Testes

- [x] Roteiro de paridade headless completo (cenários 1–18 do plano).
- [x] Criar conversa → abre a conversa nova; voltar → aparece na lista.
- [x] Tocar conversa → detalhe; voltar → lista.
- [x] Enviar nota; editar/excluir nota com toque longo e confirmação.
- [x] Editar/excluir conversa com toque longo e confirmação.
- [x] Busca filtra; menu lateral só abre na lista; perfil abre e volta.
- [x] Perfil mostra contagens corretas.
- [x] Criar tag pelo diálogo nativo; excluir tag sem confirmação.
- [x] Resumo mostra toast, sem abrir tela.
- [x] Botões inline de editar/excluir continuam no hover do desktop.
- [x] Voltar do Android/History API fecha overlay antes de trocar de tela.
- [x] Exportar/importar funcionando no headless; no Android, exportar não quebra.
- [x] Testes de contrato de navegação, overlays, persistência e compatibilidade.
- [x] Testes de segurança com `<script>`, atributos e caracteres especiais em notas e importação.
- [x] Sem erros no console.

#### Etapa 10 — Documentação

- [x] Criar `ARCHITECTURE.md` com o fluxograma Mermaid derivado de `appFlow.js`.
- [x] Documentar regras de dependência entre `core`, `flows`, `screens`, `ui`, `actions` e `main`.
- [x] Documentar a pilha de overlays, parâmetros explícitos, `chrome` e History API.
- [x] Sincronizar este checklist e os critérios de aceite ao final.

#### Etapa 11 — Build Android e ADB

- [x] Solicitar a porta ADB a você antes do build.
- [x] Rodar `npm run tauri -- android build --debug --target aarch64`.
- [x] Instalar o APK com `adb install -r`.
- [x] Abrir o app no Galaxy A05.
- [x] Validar no aparelho os cenários principais e o voltar do Android.
- [x] Registrar resultado e pendências de validação.

#### Critérios transversais

- [x] Nenhuma dependência nova de runtime.
- [x] Playwright, se usado nos testes, fica apenas em `devDependencies`.
- [x] Comportamento, visual e gestos preservados fora das melhorias aprovadas.
- [x] Nenhum commit ou push sem comando explícito.

---

## Feature 4 — Markdown nas notas

**Status:** ✅ concluída em 2026-12-09 — F4.0 a F4.10 implementadas, com suíte em **43/43** e validação no Galaxy A05 e no desktop. Nenhuma mudança de schema, `DATA_VERSION`, outbox, cursores, LWW ou tombstones.
**Prioridade:** 4 (pode começar depois de fechar a F2.19 ou em paralelo, desde que não toque no contrato de sync)
**Referências:** `README.md` (conta/sync/persistência, modelo da nota e limitações) e este checklist
**Objetivo:** permitir escrever, editar e visualizar Markdown dentro das notas, mantendo o `content` como texto Markdown puro, o armazenamento local-first, a outbox, o LWW/tombstones e a compatibilidade com notas e backups antigos.

> **Regras desta frente:**
> - Uma fase por vez; só avançar com a suíte verde e o resultado registrado.
> - Nenhuma alteração de schema, `DATA_VERSION`, outbox, cursores ou regras de merge por causa do Markdown.
> - HTML renderizado **nunca** vai para o `localStorage` nem para o Supabase.
> - Nenhum commit/push, migration ou instalação no aparelho sem pedido explícito.
> - Pedir a porta ADB atual antes de qualquer build/instalação.

### Diagnóstico confirmado no código

- [x] O campo atual é `input type="text"` de linha única (`#message-input`) e o Enter envia (`chatScreen.js`).
- [x] O envio passa por `actions.messages.send`, grava com `storage.saveMessages` e registra `messages/upsert` na outbox.
- [x] A conversa recebe `updated_at` só no envio de nota nova; editar/excluir nota não reordena a lista.
- [x] A renderização atual usa `escapeHtml(message.content)` dentro de `.message-text`; não há interpretação de marcação.
- [x] A edição usa o modal genérico (`#modal-input`, linha única) e `actions.messages.edit`.
- [x] O backup exporta o `content` como texto e a importação usa o mesmo normalizador.
- [x] O sync envia `content` cru ao Supabase; o pull faz LWW por `updated_at` e tombstones por `deleted_at`.
- [x] O projeto não tem bundler: são módulos ES estáticos em `src-tauri/dist/`, com dependências vendorizadas (ex.: `js/vendor/supabase.js`).
- [x] O CSP é `script-src 'self'`, sem `unsafe-eval`; qualquer biblioteca precisa ser local e não pode depender de CDN.
- [x] A suíte na linha de base era **39/39** (hoje **43/43**); o teste "conteúdo do usuário é renderizado como texto" foi o principal contrato preservado/adaptado.

### Decisões adaptadas ao sistema atual

| Tema | Instrução original | Decisão para o Nômade |
| --- | --- | --- |
| Dependências | Avaliar/instalar Marked + DOMPurify | Vendorizar builds ESM fixos em `js/vendor/` (como o Supabase), sem CDN e sem dependência nova de runtime no `package.json`. CSP continua `script-src 'self'`. |
| Versões | "versões compatíveis" | Fixar as versões auditadas em 2026-12-08: **marked 18.4.1** (MIT) e **dompurify 3.5.1** (MPL-2.0 OR Apache-2.0). Revalidar antes do vendor. |
| Modelo de dados | `content` em Markdown, sem HTML | Mantido. Nenhuma coluna nova, nenhuma migration, nenhum `DATA_VERSION` novo. |
| HTML bruto | Desabilitado | O HTML escrito pelo usuário é exibido como **texto literal** (escapado no parser), não interpretado nem removido silenciosamente. O sanitizador é a segunda barreira. |
| Imagens | Adiadas | Desabilitadas na v1, tanto `![](...)` quanto `<img>`. |
| Enter | Enter quebra linha; Shift+Enter quebra linha | Em `textarea`, Enter e Shift+Enter quebram linha (comportamento nativo). **Ctrl+Enter / Cmd+Enter envia.** O botão de envio continua. |
| Pré-visualização | Abas no Android; split no desktop | Abas **Escrever/Prévia** no celular e no desktop. Split view fica para depois. |
| Barra de ferramentas | Negrito, itálico, título, lista, citação, código, link | Incluída na v1 (com riscado), inserindo a sintaxe na seleção. Atalhos de teclado (Ctrl+B etc.) ficam para depois. |
| Rascunho | "Preservar rascunhos" | Rascunho **em memória, por conversa**, substituindo o campo único compartilhado atual. Não persiste após fechar o app e não vai para a outbox. |
| Links | Protocolos controlados; abrir fora | Somente `http:` e `https:`. Renderizar com `rel="noopener noreferrer"` e abrir pelo mecanismo externo já usado no login (`plugin:opener\|open_url`, com fallback `window.open`). |
| Testes | Parser isolado em Node | Testes no navegador (Playwright), porque o DOMPurify depende do DOM e os vendors ESM são `.js` em um pacote sem `"type": "module"`. |
| Dois aparelhos | Validar em dois dispositivos | Simulação headless nesta feature; a validação física entre dois aparelhos segue pendente na Feature 2. |
| Commits | Uma etapa por commit | Uma fase por vez, mas **commit só com pedido explícito** (regra do projeto). |

**O que fica da instrução original:** sintaxe básica, módulos separados de parser/renderer/sanitizer, Marked + DOMPurify, sanitização obrigatória, edição pelo fluxo existente, `content` como Markdown, compatibilidade com notas antigas, backup/sync sem HTML, testes de segurança e fases separadas.

**O que sai ou fica para depois:** tabelas, listas de tarefas, realce de sintaxe, índice automático, imagens, prévia de links, atalhos de teclado, visualização dividida no desktop e validação física entre dois aparelhos. Nada disso deve atrasar a v1.

### Escopo da primeira versão

| Sintaxe | Resultado |
| --- | --- |
| `# Título` … `######` | Títulos (h1–h6; o CSS hierarquiza) |
| `**texto**` | Negrito |
| `*texto*` / `_texto_` | Itálico |
| `~~texto~~` | Riscado |
| `- item` / `* item` | Lista não ordenada |
| `1. item` | Lista ordenada |
| `> texto` | Citação |
| `` `código` `` | Código em linha |
| Bloco com três crases | Bloco de código |
| `[texto](https://...)` | Link http/https |
| `---` | Separador horizontal |
| Linha em branco | Parágrafo |

**Fora da v1:** HTML interpretado, imagens, tabelas, task lists, realce de sintaxe, notas de rodapé, índice, prévia de link e split view.

### Arquitetura proposta

```text
src-tauri/dist/js/
├── core/
│   ├── markdown/
│   │   ├── markdownConfig.js      # opções, allowlist de tags/atributos, protocolos
│   │   ├── markdownParser.js      # marked + HTML bruto literal + imagens desligadas
│   │   ├── markdownSanitizer.js   # DOMPurify + hooks de link
│   │   └── markdownRenderer.js    # render(markdown) → HTML seguro
│   ├── openExternal.js            # extraído de auth.js (Tauri opener + fallback)
│   ├── storage/
│   └── sync/
├── ui/
│   ├── markdownEditor.js          # toolbar + abas + prévia (reutilizado no composer e no modal)
│   └── overlays.js
├── screens/
│   └── chatScreen.js
├── actions/
│   └── messages.js                # sem mudança de contrato
└── vendor/
    ├── marked.esm.js              # marked 18.4.1
    ├── purify.esm.js              # dompurify 3.5.1
    └── README.md                  # versão, licença, origem e checksum
```

**Fluxo de renderização:**

```text
Markdown original (content)
        ↓
markdownParser (marked; gfm + breaks; HTML bruto escapado; sem imagens)
        ↓
markdownSanitizer (DOMPurify; allowlist restrita; links http/https)
        ↓
markdownRenderer
        ↓
HTML seguro → .message-text / prévia
```

**Contrato dos módulos:**

- `markdownRenderer.render(markdown)` recebe string e devolve **somente HTML sanitizado**.
- Parser e sanitizer não acessam storage, sync, DOM da tela nem `localStorage`.
- A UI nunca insere `message.content` diretamente em `innerHTML`.
- O `escapeHtml` continua obrigatório em nomes de conversa, tags, atributos `data-*` e qualquer conteúdo fora das notas; o renderer substitui apenas o texto da nota.
- `actions.messages.send/edit` continuam recebendo/salvando **texto Markdown**, nunca HTML.

**Sanitizador (mínimo):**

- Tags permitidas: `p`, `br`, `strong`, `em`, `del`, `h1`–`h6`, `ul`, `ol`, `li`, `blockquote`, `code`, `pre`, `a`, `hr`.
- Atributos permitidos: `href` e `title`; `target`/`rel` forçados nos links.
- Sem `img`, `iframe`, `svg`, `math`, `style`, `script`, `object`, `embed`, `form`, `input`, `button`, `video`, `audio` ou `table`.
- Sem `style`, `id`, `class`, `src`, `srcset` ou atributos `on*`.
- Protocolos de link: apenas `http:` e `https:`; `javascript:`, `data:`, `vbscript:` e relativos perigosos são bloqueados.
- O sanitizador roda também no conteúdo importado de backup e no que vem do Supabase.

### Comportamento do editor

- **Composer:** `textarea` multilinha, com crescimento automático até um limite (ex.: 30–40% da altura da tela) e rolagem interna depois.
- **Teclas:** Enter/Shift+Enter quebram linha; Ctrl+Enter/Cmd+Enter envia; botão de envio sempre disponível.
- **Vazio:** texto só com espaços continua não criando nota.
- **Rascunho:** `Map<chatId, texto>` em memória; restaura ao reabrir a conversa; limpa ao enviar; não sincroniza.
- **Abas:** “Escrever” mostra o textarea; “Prévia” mostra o HTML sanitizado atualizado a cada `input`. A prévia não é editável.
- **Toolbar:** negrito, itálico, riscado, título, lista, citação, código e link; inserem a sintaxe na seleção (ou um placeholder, sem seleção) e devolvem o foco ao textarea.
- **Modal de edição:** textarea multilinha + abas/prévia + toolbar, preenchido com o Markdown original; cancelar não altera; salvar chama `actions.messages.edit` (mesmo contrato/outbox).
- **Acessibilidade:** botões com `aria-label`, abas com estado selecionado e foco visível.

### Renderização e CSS

- Trocar `escapeHtml(message.content)` por `markdownRenderer.render(message.content)` em `renderMessages()`.
- Manter `.message-bubble`, `data-msg-id`, `own/other`, hora e eventos de editar/excluir/toque longo.
- Adicionar uma classe compartilhada (ex.: `.markdown-body`) em `.message-text` e na prévia para centralizar os estilos.
- Estilos: títulos, parágrafos, listas, citação, `code`/`pre`, links, `hr`, espaçamento e hierarquia.
- Evitar transbordo horizontal: `overflow-wrap: anywhere` no corpo e `overflow-x: auto` em `pre`; testar em 420 px.
- Links: delegar o clique em `.markdown-body a[href]`, bloquear navegação interna e abrir externamente; validar no Android.
- **Desempenho:** `renderMessages()` reinterpreta todas as notas a cada envio. Medir com notas longas (ex.: 200 notas/2 KB); se necessário, memoizar por `id + updated_at` em um `Map` limitado. Não bloquear a v1 por isso.

### Compatibilidade, backup e sincronização

- Notas antigas são texto simples, que também é Markdown válido; continuam abrindo.
- Caracteres que ativam Markdown (`#`, `*`, `-`, `>`, crases, links) passam a formatar. Isso é esperado; o texto original permanece intacto no `content` e no backup.
- HTML bruto antigo (ex.: uma nota com `<b>`) aparece literalmente, não é interpretado.
- Exportação/importação continuam copiando o `content` cru; nenhum HTML é gravado.
- Um backup antigo importado é renderizado pelo mesmo pipeline sanitizado.
- O pull continua trazendo Markdown cru; a renderização acontece só na tela.
- **Não** alterar `DATA_VERSION`, chaves, outbox, cursores, LWW, tombstones, RLS, schema ou migrations.
- O Markdown funciona offline porque toda a interpretação é local.

### Segurança

- [x] Nenhum conteúdo do usuário é tratado como HTML confiável.
- [x] HTML bruto é exibido como texto (não interpretado).
- [x] O sanitizador usa allowlist, não blocklist.
- [x] `javascript:`, `data:`, `vbscript:` e URLs relativas perigosas são bloqueados.
- [x] Atributos de evento (`onerror`, `onclick`, etc.) nunca sobrevivem.
- [x] `img`, `iframe`, `script`, `style`, `svg`, `object`, `embed` e formulários são removidos.
- [x] Links externos usam `rel="noopener noreferrer"` e abrem fora do WebView.
- [x] O mesmo pipeline vale para notas antigas, importadas e vindas do Supabase.
- [x] O CSP continua sem `unsafe-eval`; nenhuma biblioteca usa CDN.

**Vetores mínimos de teste:**

```text
<script>window.__xss = 1</script>
<img src=x onerror="window.__xss = 2">
<a href="javascript:window.__xss = 3">clique</a>
[clique](javascript:window.__xss = 4)
[clique](data:text/html,<script>...</script>)
**<svg onload="window.__xss = 5">**
`<img src=x onerror="window.__xss = 6">`
```

### Fases de implementação

#### F4.0 — Auditoria e linha de base

- [x] Ler `chatScreen.js`, `actions/messages.js`, `storage.js`, `model.js`, `overlays.js`, `modal.js`, CSS do chat, `index.html`, `tauri.conf.json` e `tests/parity.test.mjs`.
- [x] Rodar `npm test` e registrar **39/39** antes de qualquer mudança.
- [x] Rodar `git status` e `git diff --check`; working tree limpo.
- [x] Confirmar que o teste de XSS atual (`.message-text` como texto) continua válido com HTML bruto literal.
- [x] Registrar versões/licenças de marked e dompurify e o tamanho dos arquivos vendorizados.
- [x] Nenhuma alteração de código nesta fase.

**Aceite:** linha de base registrada e nenhum arquivo modificado.

#### F4.1 — Vendor das bibliotecas

- [x] Copiar os builds ESM de **marked 18.4.1** e **dompurify 3.5.1** para `src-tauri/dist/js/vendor/`.
- [x] Usar extensão **`.js`** (não `.mjs`), porque o servidor de testes só mapeia `.js` para `text/javascript` e os módulos são carregados pelo navegador.
- [x] Criar `js/vendor/README.md` com versão, licença, origem, data e checksum dos dois arquivos.
- [x] Incluir os textos de licença (MIT / MPL-2.0 OR Apache-2.0).
- [x] Não adicionar dependência de runtime ao `package.json`; não usar CDN.
- [x] Smoke test: importar os dois módulos e chamar `marked.parse` + `DOMPurify.sanitize` sem erro no Chrome.
- [x] Confirmar que o CSP atual (`script-src 'self'`) é suficiente e registrar o tamanho no README do vendor.

**Aceite:** páginas carregam as duas bibliotecas localmente, sem erro de console e sem alteração de CSP.

#### F4.2 — Núcleo Markdown

- [x] Criar `core/markdown/markdownConfig.js` com opções (gfm, breaks), allowlist de tags/atributos e protocolos.
- [x] Criar `markdownParser.js` com marked; HTML bruto escapado; imagens desabilitadas; `async: false`.
- [x] Criar `markdownSanitizer.js` com DOMPurify, allowlist restrita, bloqueio de protocolos e hook de `target`/`rel`.
- [x] Criar `markdownRenderer.js` expondo `render(markdown)` → HTML seguro.
- [x] Garantir que texto vazio retorna string vazia (ou parágrafo vazio) sem erro.
- [x] Garantir que o parser não toca em storage/sync/DOM da tela.
- [x] Extrair `openExternal` de `auth.js` para `core/openExternal.js` e reutilizar no login e nos links.

**Aceite:** renderizar cada sintaxe da v1 e bloquear os vetores de segurança, sem erros no console.

#### F4.3 — Testes isolados do parser e da segurança

- [x] Adicionar testes de renderização para títulos, negrito, itálico, riscado, listas, citação, código, link, `hr` e múltiplos parágrafos.
- [x] Testar linhas simples, múltiplas linhas e texto antigo sem marcação.
- [x] Testar HTML bruto literal (`<b>`, `<script>`, `<img>` aparecem como texto).
- [x] Testar todos os vetores da seção de segurança e afirmar que `window.__xss` continua `undefined`.
- [x] Testar links `javascript:`, `data:` e `vbscript:` (não viram `href` clicável).
- [x] Testar código contendo HTML e caracteres especiais.
- [x] Atualizar/renomear o teste atual de XSS para cobrir o pipeline Markdown.
- [x] Manter o padrão Playwright; não importar os vendors ESM diretamente no Node.

**Aceite:** novos testes passam e a suíte antiga continua verde.

#### F4.4 — Editor multilinha no composer

- [x] Trocar `#message-input` de `input` para `textarea` (mesmo ID; ajustar CSS).
- [x] Enter/Shift+Enter quebram linha; Ctrl+Enter/Cmd+Enter envia; botão envia.
- [x] Manter `trim`, bloqueio de vazio, limpeza após envio, foco e rolagem.
- [x] Implementar rascunho em memória por `chatId` (salvar ao sair, restaurar ao entrar, limpar ao enviar).
- [x] Crescimento automático do textarea até um limite, com rolagem interna depois.
- [x] Ajustar `page.fill("#message-input", ...)` e os testes existentes se necessário.
- [x] Testar envio com Enter (deve criar parágrafo, não enviar) e com Ctrl/Cmd+Enter.

**Aceite:** notas multilinha são criadas e persistidas; o envio acidental por Enter deixa de existir; rascunho por chat funciona na mesma sessão.

#### F4.5 — Pré-visualização e barra de ferramentas

- [x] Adicionar abas “Escrever/Prévia” no composer, com estado acessível.
- [x] Prévia renderiza com `markdownRenderer` e atualiza a cada `input`, sem permitir edição.
- [x] Criar `ui/markdownEditor.js` reutilizável (textarea + abas + toolbar + preview).
- [x] Implementar a toolbar: negrito, itálico, riscado, título, lista, citação, código e link.
- [x] Inserir a sintaxe na seleção (ou placeholder) e devolver o foco/seleção ao textarea.
- [x] Garantir que a prévia também é sanitizada.
- [x] Testar no viewport de 420 px (sem overflow).

**Aceite:** a prévia reflete o Markdown e a toolbar insere a sintaxe correta sem quebrar a seleção.

#### F4.6 — Renderização das notas e CSS

- [x] Usar `markdownRenderer.render(message.content)` em `renderMessages()`.
- [x] Inserir o HTML sanitizado em `.message-text` (com `.markdown-body`), mantendo `data-msg-id`, `own/other`, hora e listeners.
- [x] Delegar cliques em links para `openExternal`; impedir navegação interna.
- [x] Adicionar estilos de títulos, parágrafos, listas, citação, código, links e `hr`.
- [x] Garantir `overflow-wrap` e `pre { overflow-x: auto }`; testar URLs e blocos longos em 420 px.
- [x] Manter o estado vazio “Nenhuma nota ainda” e o scroll para o fim.
- [x] Testar nota com Markdown, nota antiga, HTML bruto literal e link.

**Aceite:** notas formatadas aparecem corretamente e continuam seguras; nada transborda na tela pequena.

#### F4.7 — Edição multilinha

- [x] Estender o modal (ou criar um editor dedicado) para aceitar `textarea` multilinha.
- [x] Preencher com o Markdown original; abas de prévia e toolbar no modal.
- [x] Salvar via `actions.messages.edit` (sem segundo caminho de persistência).
- [x] Cancelar não altera a nota; editar para vazio mantém o comportamento atual (rejeita sem toast).
- [x] Preservar o fluxo de toque longo → Editar nota → Salvar.
- [x] Garantir que o conteúdo salvo é Markdown, não HTML.
- [x] Testar edição de nota multilinha, cancelamento e exclusão.

**Aceite:** editar uma nota formatada preserva a sintaxe original e atualiza `updated_at`/outbox como antes.

#### F4.8 — Compatibilidade com backup e sync

- [x] Confirmar que `content`, `DATA_VERSION`, chaves, outbox e cursores não mudaram.
- [x] Testar exportação/importação com Markdown e com backup antigo.
- [x] Testar pull/merge com `content` Markdown (sem HTML) e com nota antiga.
- [x] Confirmar que o push envia o Markdown cru e que nenhum HTML é gravado.
- [x] Simular edição offline e convergência com a nuvem.
- [x] Confirmar que a nota continua funcionando após reiniciar o app (persistência local).
- [x] Não alterar LWW, tombstones, schema ou migrations.

**Aceite:** o contrato de dados/sync permanece idêntico; apenas a apresentação mudou.

#### F4.9 — Regressão e segurança final

- [x] Rodar a suíte completa e registrar o novo total.
- [x] Revisar manualmente todos os vetores de XSS (incluindo importação e conteúdo remoto).
- [x] Confirmar ausência de erros no console e de violações de CSP.
- [x] Medir renderização de notas longas; memoizar se necessário.
- [x] Revisar acessibilidade do editor (foco, labels, abas).
- [x] Atualizar a contagem de testes no `README.md` e neste TODO.
- [x] Revisar o `README.md` (modelo da nota, renderização e limitações) para refletir o novo fluxo.

**Aceite:** suíte verde, sem regressão de segurança, performance aceitável e documentação sincronizada.


**Resultado (F4.0–F4.9):** implementado em 2026-12-08. `npm test` passou de 39 para **43/43** com os novos testes de Markdown/XSS, editor multilinha, edição multilinha e conteúdo importado/remoto. Núcleo em `core/markdown/`, editor em `ui/markdownEditor.js`, vendors fixados em `js/vendor/` (marked 18.4.1 MIT, DOMPurify 3.5.1 MPL-2.0 OR Apache-2.0). Nenhuma mudança em `DATA_VERSION`, chaves, outbox, cursores, LWW, tombstones, RLS, schema ou migrations. A validação física da F4.10 foi concluída em 2026-12-09 (resultados abaixo).

#### F4.10 — Validação Android e desktop

- [x] Pedir a porta ADB atual antes do build.
- [x] Rodar `npm run tauri -- android build --debug --target aarch64`.
- [x] Instalar com `adb install -r` e abrir no Galaxy A05.
- [x] Validar: escrever multilinha, Enter versus Ctrl+Enter, prévia, toolbar, nota formatada, edição, exclusão, link externo, offline e reinício.
- [x] Validar tema/dark, teclado virtual, rolagem, blocos de código e URLs longas.
- [x] Validar no desktop (teclado e janela redimensionada).
- [x] Registrar resultado e pendências neste checklist.
- [x] Atualizar `README.md` (funcionalidades, estrutura, testes, limitações) e `ARCHITECTURE.md` se necessário.
- [x] Não commitar/push sem pedido explícito.


**Resultado Android (2026-12-09):** build debug aarch64 concluído, APK universal instalado via `adb install -r` e aberto no Galaxy A05. Validado no WebView real via CDP: prévia (título, negrito, itálico, riscado, citação, lista, código, link e `hr`), Enter/Shift+Enter quebrando linha sem enviar, Ctrl+Enter enviando, toolbar de negrito, envio, Markdown cru no `localStorage`, bloqueio de XSS/HTML bruto, `target`/`rel` dos links, persistência após reload e após `am force-stop` + relançamento, edição multilinha com o Markdown original e exclusão com limpeza do storage. Link externo abriu o Chrome via `ACTION_VIEW` sem navegar o WebView. Nota criada, exibida e removida com a rede desligada (emulação offline do CDP). Teclado virtual aberto (`mInputShown=true`): composer e textarea de 2 linhas permaneceram visíveis acima do teclado; rolagem vertical funcionou; bloco de código rolou dentro do próprio `pre` sem overflow horizontal da página. Tema único escuro com contraste confirmado (`#101415` no fundo, `#272A2C` na bolha, `#E0E3E5` no texto). Bolhas curtas ficaram em 150×65 px (proporção 2,29:1, raio `12px 12px 4px`). Nenhum erro/CSP no logcat.

**Desktop (2026-12-09):** validado no Chromium headless em 1280×800 e redimensionado para 1024×700, 1440×900 e 900×620: Enter/Shift+Enter multilinha, Ctrl+Enter, prévia, edição multilinha pelo mesmo fluxo de toque longo, Markdown cru no storage e exclusão, sem overflow horizontal nem erros de console. `npm test` permanece **43/43**. O APK permanece instalado; todas as notas de teste foram removidas.

**Aceite:** Markdown validado no aparelho e no desktop, com resultado registrado.

### Critérios de aceite da Feature 4

- [x] Notas aceitam múltiplas linhas (Enter/Shift+Enter).
- [x] Ctrl+Enter/Cmd+Enter e o botão enviam a nota.
- [x] Markdown básico funciona: títulos, negrito, itálico, riscado, listas, citação, código, link e `hr`.
- [x] Pré-visualização funciona no composer e na edição.
- [x] A toolbar insere a sintaxe na seleção.
- [x] Edição preserva a sintaxe Markdown original.
- [x] Notas antigas continuam abrindo e podem ser editadas.
- [x] HTML bruto aparece como texto; imagens e HTML interpretado estão desabilitados.
- [x] O armazenamento continua usando `content`; nenhum HTML é salvo.
- [x] O Supabase recebe Markdown, não HTML.
- [x] Backup e importação preservam o Markdown.
- [x] A renderização é segura contra XSS (incluindo importação e nuvem).
- [x] Links só usam `http:`/`https:` e abrem fora do WebView.
- [x] O editor funciona offline.
- [x] Nenhuma mudança em `DATA_VERSION`, chaves, outbox, cursores, LWW, tombstones, RLS ou schema.
- [x] Android e desktop foram testados.
- [x] Todos os testes anteriores continuam passando.

### Riscos e cuidados

- **Código de terceiros:** vendorizar marked/dompurify exige fixar versão, licença e checksum; revisar atualizações de segurança manualmente.
- **Compatibilidade entre versões:** marked e dompurify precisam ser testados juntos (HTML bruto, links, código).
- **CSP:** confirmar que nenhuma biblioteca usa `eval`/`Function`; não relaxar o CSP.
- **`innerHTML`:** só pode receber a saída do renderer sanitizado; nunca `message.content` cru.
- **Regressão de XSS:** o teste atual de conteúdo como texto precisa continuar válido com HTML bruto literal.
- **Desempenho:** reparsear todas as notas a cada envio pode pesar; medir antes de otimizar.
- **Teclado móvel:** Enter deve quebrar linha; o envio fica no botão/Ctrl+Enter; testar no Android.
- **Links:** o opener do Tauri pode falhar; manter fallback e não navegar o WebView para fora do app.
- **Notas antigas:** caracteres Markdown passam a formatar; avisar na documentação e preservar o texto original no backup.
- **Contrato de sync:** qualquer tentação de enviar HTML ou adicionar coluna deve ser rejeitada nesta feature.
- **Testes:** usar `.js` nos vendors e manter os testes no navegador; não introduzir jsdom só para esta feature.

### Ordem recomendada (histórico — todas concluídas)

1. F4.0 — auditoria e linha de base.
2. F4.1 — vendor das bibliotecas.
3. F4.2 — núcleo (parser/sanitizer/renderer).
4. F4.3 — testes do parser e segurança.
5. F4.4 — composer multilinha.
6. F4.5 — prévia e toolbar.
7. F4.6 — renderização das notas e CSS.
8. F4.7 — edição multilinha.
9. F4.8 — compatibilidade com backup/sync.
10. F4.9 — regressão e segurança final.
11. F4.10 — Android/desktop e documentação.

> As fases foram implementadas uma por vez, com o resultado registrado e a suíte validada antes de avançar. Nenhum commit/push foi feito sem autorização explícita.

---

## Feature 5 — Compartilhar/encaminhar notas, notas fixadas e teclado (mobile)

**Status:** 🛠️ código implementado, testado em headless e commitado (`99f5187`); faltam a validação física no aparelho e a aplicação da migration `0003` (com backup/revisão/autorização)
**Prioridade:** 6 (próxima feature de produto depois de R0–R6)
**Dependências:** F4 (Markdown), R1 (sync/outbox), R3 (storage), R4 (navegação)
**Alvo:** celular (WebView Android). Desktop continua **fora do escopo**.
**Regras de ouro:** `content` continua Markdown puro; HTML renderizado nunca é persistido; nenhuma migration em produção sem revisão + backup; nenhum commit/push sem pedido explícito.

### 5.1 Objetivo

Transformar os dois botões do canto superior direito do chat em ações reais e corrigir o ciclo de teclado/foco/rolagem:

1. **Compartilhar/encaminhar**: o antigo lápis (`#chat-edit-btn`, inerte) passa a abrir a seleção de notas, com compartilhamento externo e encaminhamento para outras conversas.
2. **Notas fixadas**: a antiga prancheta (`#chat-summary-btn`, resumo efêmero) passa a abrir as notas fixadas do chat, persistidas e sincronizadas numa entidade própria.
3. **Teclado**: não abrir sozinho ao entrar no chat; abrir só no toque do composer; permanecer aberto após enviar se já estava aberto; fechar antes de seleção/folhas; repinar a rolagem quando o viewport encolher.

A edição da conversa continua no **toque longo da lista** (Feature 1); ela não volta para o header. O resumo local pode virar **“Resumo rápido”** em menu secundário, sem IA.

### 5.2 Decisões de produto

| Tema | Decisão |
| --- | --- |
| Botão esquerdo do par | Sai `#chat-edit-btn`/lápis; entra `#chat-share-btn` com ícone de compartilhar e `aria-label="Compartilhar notas"`. |
| Botão direito do par | Sai `#chat-summary-btn`/prancheta; entra `#chat-pinned-btn` com ícone de fixar e `aria-label="Notas fixadas"`. |
| Editar conversa | Continua no toque longo da lista; não é mais ação do header do chat. |
| Resumo | Deixa de ser botão principal; vira **“Resumo rápido”** em menu secundário (folha de fixadas ou menu do chat). Sem IA, sem promessa de resumo inteligente. |
| Seleção | Ao tocar em compartilhar, o chat entra em modo de seleção de notas (checkboxes, barra de ações, Voltar cancela). |
| Compartilhar | Texto **Markdown puro** via `ACTION_SEND`/`EXTRA_TEXT`/`createChooser` no Android. Nunca envia o HTML renderizado. |
| Encaminhar | Cópia não destrutiva para uma ou mais conversas; novos ids; `is_own: true`; origem intacta; grava local antes da outbox. |
| Fixar | Entidade separada `pinned_messages`; não altera `updated_at` da nota nem a LWW de `messages`. |
| Fixar/desafixar | Pelo toque longo da nota e pela folha de fixadas; a folha permite “Ir para nota” e “Desafixar”. |
| Conteúdo da nota | A fixação referencia a nota; a prévia lê o `content` atual. Editar a nota atualiza a prévia; excluir a nota/chat remove a fixação. |
| Teclado ao entrar | **Não abre**. O usuário lê primeiro; teclado só no toque explícito no composer. |
| Teclado ao enviar | Permanece aberto **se já estava aberto**; não abre se o usuário nunca focou o campo. |
| Overlays | Seleção, folha de compartilhar, folha de fixadas e menu de nota fecham o teclado antes de abrir. Modal de edição de nota foca o campo, como hoje. |
| Desktop | Fora do escopo. O plugin de share pode ser Android-only, com fallback de navegador para testes. |

### 5.3 Modelo de dados local (`nomande.data` v1)

Adicionar uma chave opcional, **sem bump de versão** (o formato continua v1; ausência = vazio):

```js
{
  version: 1,
  chats: [],
  messages: { [chatId]: [/* … */] },
  tags: { [chatId]: [/* … */] },
  pinned_messages: {
    [chatId]: [
      {
        id: "pin-<messageId>", // determinístico
        message_id: "<messageId>",
        created_at: "…",       // momento da fixação
        updated_at: "…"
      }
    ]
  }
}
```

Regras:

- `pinned_messages` não guarda cópia do texto nem HTML; só a referência `message_id`.
- Um `pinned_messages` ausente é normalizado para `{}` (compatível com dados e backups antigos).
- `id` determinístico `pin-<messageId>` converge entre aparelhos que fixam a mesma nota. Se já existir revisão remota para esse id (tombstone de uma desafixação anterior), o re-pin usa um `uid()` novo para não ressuscitar o tombstone por engano.
- A UI deduplica por `message_id` como defesa contra duplicatas criadas offline por dois aparelhos.
- Excluir nota ou conversa remove as fixações correspondentes localmente e enfileira as exclusões na outbox.
- Exportação/importação inclui `pinned_messages`; `prepareImportedData` remapeia ids, reescreve `message_id` quando a mensagem for remapeada e descarta fixações órfãs.
- Backups gerados por builds antigas não têm a chave; a importação trata como vazio. Backups novos lidos por builds antigas perdem as fixações no próximo save (limitação conhecida e aceitável, pois só há uma build em produção).

### 5.4 Modelo remoto — migration `0003_pinned_messages.sql`

Nova tabela no padrão de `messages`/`tags`:

```sql
create table if not exists public.pinned_messages (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  chat_id text not null,
  message_id text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  revision bigint not null default 1,
  constraint pinned_messages_chat_owner_fk
    foreign key (chat_id, user_id)
    references public.chats (id, user_id)
    on delete cascade
);
```

- Índices: `(user_id, updated_at, id)` para o pull e `(chat_id)` para joins/limpeza.
- Trigger `pinned_messages_bump_revision` com `public.bump_revision()` (criado na `0002`).
- RLS espelhando `tags`, com verificação adicional de que `message_id` pertence a uma mensagem do próprio usuário.
- `grant select, insert, update, delete` para `authenticated`; `revoke all` de `anon`.
- Não criar FK composta para `messages` nesta rodada (a tabela não tem `unique (id, user_id)` e a validação de dono fica na RLS + limpeza local). Documentar a decisão e a alternativa.
- Preparar o script de reversão (remover policies, trigger, índices e tabela) e o passo a passo de backup/revisão antes de aplicar.
- **Não aplicar em produção** sem backup, revisão e validação local com dois clientes (quando o stack local estiver disponível).

### 5.5 Sincronização, backup e integridade

- Adicionar `"pinned_messages"` a `SYNC_TABLES` (`core/storage/model.js`) e `TABLES` (`core/sync.js`). Isso propaga para outbox, revisões, conflitos e cursores.
- Completar os pontos que hoje têm listas explícitas:
  - `defaultData`, `versionedData`, `normalizeData`, `emptyRevisions` e `mergeData` em `model.js`;
  - `mergeChats`/`mergeList` em `sync/mergeResolver.js` (forma limpa da fixação + cascata no tombstone de chat);
  - `indexLocal`, `remoteRow` e `orderOperations` em `sync/pushService.js`;
  - objeto inicial de `revisions` e qualquer lista de tabelas em `sync/pullService.js`;
  - `findRow`/`rowPayload` em `sync.js` (o formato aninhado por `chatId` já é compatível com o laço existente).
- Ordem dos upserts: `chats → messages → tags → pinned_messages`. Ordem das exclusões: `pinned_messages → tags → messages → chats`.
- `mergeChats` deve apagar `data.pinned_messages[chatId]` quando o chat receber tombstone, além de `messages` e `tags`.
- `messages.delete` e `chats.delete` precisam varrer e remover as fixações afetadas, registrando `pinned_messages/delete` para cada uma.
- `prepareImportedData` (`core/storage/importIds.js`): coletar ids de outras contas, detectar duplicatas, remapear `id`, atualizar `message_id` quando a mensagem mudar de id e descartar pin órfão.
- `summarizeData` pode continuar contando apenas chats/notas/tags; se o perfil for mostrar fixações, adicionar contagem separada sem alterar `hasContent`.
- Cursores: uma tabela nova começa em `cursorWithOverlap(undefined)`, que já cai no epoch; não há migração de cursor.
- Outbox v2 não muda de versão; só passa a aceitar a tabela nova (a validação já usa `SYNC_TABLES`).

### 5.6 Fluxo de navegação e telas

Acrescentar ao `appFlow.js` (sem lógica no fluxo):

```js
chat: {
  // …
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

- `selectNotes` é um overlay **sem DOM próprio**: `onEnter` chama `screens.chat.setSelectionMode(true)` e `onExit` chama `setSelectionMode(false)`. Assim o Voltar do Android cancela a seleção sem sair do chat. `onExit` só esconde a UI; os ids selecionados continuam na tela até confirmar, cancelar de verdade ou reentrar em `selectNotes` (o cancelamento do `forwardNotes` volta para a seleção).
- `createOverlays` passa a receber `screens` (`main.js`) para o overlay de seleção falar com a tela de chat.
- `shareSheet`: folha com “Compartilhar a conversa”, “Selecionar notas” e “Cancelar”.
- `selectNotes`: header vira “Selecionar notas”, composer some, barra inferior com “Compartilhar” e “Encaminhar”. Compartilhar executa o share nativo e volta ao chat; Encaminhar abre `forwardNotes`.
- `forwardNotes`: lista de conversas com busca; seleção de um ou mais destinos; confirmar chama `actions.messages.forward(...)` e volta ao chat.
- `pinnedNotes`: folha com as fixadas; “Ir para nota” despacha `goToMessage` para `chat` com `{ chatId, messageId }`; “Desafixar” atualiza a folha sem fechar; estado vazio explica como fixar.
- `menuNote` ganha a ação **Fixar nota/Desafixar nota** (chama `actions.pins.toggle` e fecha). Não é preciso criar nó novo para o toggle.
- Manter `aria-label`/`title` coerentes com a ação real e `type="button"`; alvos de toque de pelo menos 44×44 dp.
- Atualizar/remover o metadado `chat.actions` (hoje `summary: "toast"` e `tags: "dialog"` não são consumidos por `navigate.js`).

### 5.7 Arquivos afetados

| Arquivo | Mudança |
| --- | --- |
| `src-tauri/dist/index.html` | Header do chat: novos botões/ícones/rótulos; barra de seleção; viewport com `interactive-widget`. |
| `src-tauri/dist/css/screens.css` | Alvos de toque, modo de seleção (composer oculto, checkboxes, barra), destaque da nota fixada. |
| `src-tauri/dist/css/components.css` | Folha de fixadas, lista de conversas para encaminhar, estados vazios. |
| `src-tauri/dist/js/flows/appFlow.js` | Nós/arestas de share, seleção, encaminhamento e fixadas. |
| `src-tauri/dist/js/screens/chatScreen.js` | Sem autofocus; `setSelectionMode`, `goToMessage`, share/forward, repin via `visualViewport`. |
| `src-tauri/dist/js/screens/chat/messagesView.js` | `goToMessage`, carregar páginas até a nota, `isNearBottom`, destaque temporário, seleção por checkbox. |
| `src-tauri/dist/js/screens/chat/composer.js` | Refoco condicional após enviar, `autoResize` no resize, helpers de foco/blur. |
| `src-tauri/dist/js/actions/messages.js` | `forward`; cascata de fixações no `delete`; nenhum HTML persistido. |
| `src-tauri/dist/js/actions/pins.js` | Novo: `pin`, `unpin`, `toggle`, `list`, `removeByMessage`, `removeByChat`. |
| `src-tauri/dist/js/ui/overlays/notes.js` | Ação Fixar/Desafixar no `menuNote`. |
| `src-tauri/dist/js/ui/overlays.js` + `overlays/share.js` + `overlays/pins.js` | Novos overlays e injeção de `screens`. |
| `src-tauri/dist/js/core/share.js` | Wrapper do share nativo com fallback de navegador. |
| `src-tauri/dist/js/core/storage/model.js` | `SYNC_TABLES`, normalização, merge, revisões e backup de `pinned_messages`. |
| `src-tauri/dist/js/core/storage/importIds.js` | Remapeamento de pin e descarte de órfãos. |
| `src-tauri/dist/js/core/storage/dataStore.js` | `getPinned`/`savePinned` (ou equivalente) na fachada. |
| `src-tauri/dist/js/core/sync.js` | Tabela/ordem, `findRow`, `rowPayload`, `enqueueAll`. |
| `src-tauri/dist/js/core/sync/{pushService,pullService,mergeResolver}.js` | Suporte à tabela e à cascata. |
| `supabase/migrations/0003_pinned_messages.sql` | Nova tabela, RLS, trigger, índices, grants e reversão. |
| `src-tauri/Cargo.toml`, `src-tauri/src/lib.rs`, `src-tauri/capabilities/default.json` | Plugin local de share e permissão. |
| `src-tauri/gen/android/.../AndroidManifest.xml` | `windowSoftInputMode="adjustResize"`. |
| `tests/*.test.mjs` | Atualizar formato v1, sync, fluxos, share/pin e teclado. |

### 5.8 Fases de implementação

1. **F5.0 — Linha de base**: rodar a suíte, registrar HEAD e confirmar que `pinned_messages` não existe em nenhum lugar; proteger o comportamento atual com testes antes de mexer.
2. **F5.1 — Teclado/foco/rolagem**: remover autofocus de entrada, repin via `visualViewport`/`resize`, refoco condicional após envio, `autoResize` no resize, `blur` antes de seleção/folhas, `windowSoftInputMode` e `interactive-widget`. É a fase de menor risco e maior ganho.
3. **F5.2 — Header e fluxo**: trocar os dois botões, ícones, rótulos, alvos de toque, nós/arestas e testes de navegação. Nenhum botão visível inerte.
4. **F5.3 — Seleção + compartilhar**: modo de seleção com Voltar cancelando, barra de ações, texto Markdown puro, plugin nativo Android, fallback de navegador e testes.
5. **F5.4 — Encaminhar**: `actions.messages.forward`, escolha de destinos, novos ids, `is_own: true`, persistência local antes da outbox, testes offline.
6. **F5.5 — Fixações local + UI**: `pinned_messages` no storage, `actions.pins`, Fixar/Desafixar no toque longo, folha de fixadas, `goToMessage` com paginação e destaque.
7. **F5.6 — Sync + migration + backup**: tabela remota `0003`, `SYNC_TABLES`, push/pull/merge, cascatas, importação/exportação e testes de dois clientes/mocks.
8. **F5.7 — Fechamento**: acessibilidade, documentação (`README`/`TODO`), suíte completa, validação física no aparelho e registro das pendências.

### 5.9 Checklist detalhado

#### (a) Compartilhar e encaminhar

- [x] Renomear/substituir o header: `#chat-share-btn` e `#chat-pinned-btn`; remover `#chat-edit-btn`/`#chat-summary-btn` e atualizar testes que os citam.
- [x] Ícones e rótulos corretos (`Compartilhar notas`, `Notas fixadas`), `type="button"`, `title` e área de toque ≥ 44×44 dp.
- [x] `chat.on.openShare`/`openPinned` e nós `shareSheet`, `selectNotes`, `forwardNotes`, `pinnedNotes` no fluxo.
- [x] `shareSheet` com “Compartilhar a conversa”, “Selecionar notas” e “Cancelar”; fechar o teclado antes de abrir.
- [x] Modo de seleção: classe no `#chat-detail`, checkboxes acessíveis (`aria-checked`), toque na bolha alterna, composer oculto, barra inferior visível, “Selecionar todas”/“Limpar” se couber no escopo.
- [x] Voltar do Android, botão do header e Escape cancelam a seleção sem sair do chat.
- [ ] Compartilhar seleção: ordenar por `created_at`, juntar `content` com `\n\n`, não renderizar HTML, limitar/avisar se a conversa for muito grande.
- [x] Compartilhar conversa inteira: mesmo formato Markdown, incluindo todas as notas (não só as 50 renderizadas).
- [x] `core/share.js` chama o plugin nativo; fallback `navigator.share` e, se ausente, toast claro (sem falhar em silêncio).
- [x] Plugin `tauri-plugin-share` (Rust + Kotlin): `Intent.ACTION_SEND`, `type="text/plain"`, `EXTRA_TEXT`, `Intent.createChooser`, `FLAG_ACTIVITY_NEW_TASK` quando necessário; registrar em `lib.rs` e na capability.
- [x] `actions.messages.forward(sourceChatId, messageIds, targetChatIds)`: valida origem/destino, cria cópias com novos ids, `is_own: true`, `created_at/updated_at` agora, preserva o Markdown cru.
- [x] Atualizar `updated_at` dos chats de destino; persistir local antes de `changes.record`; enfileirar cada mensagem e cada chat.
- [x] Encaminhar para várias conversas é uma operação única para o usuário, mas cada cópia é um registro independente (sem id compartilhado).
- [x] Origem intacta: nenhum `updated_at`, conteúdo ou fixação da origem muda.
- [x] Funciona offline; se a gravação local falhar, não enfileira e mostra erro.
- [x] Folha de destinos com busca por nome, estado vazio, “Nenhuma conversa” e confirmação com quantidade (“Encaminhar 3 notas para 2 conversas”).
- [x] Ao concluir, sair da seleção, limpar ids selecionados e mostrar toast.

#### (b) Notas fixadas

- [x] Adicionar `pinned_messages` a `defaultData`, `versionedData`, `normalizeData` (`{}` quando ausente) e `SYNC_TABLES`.
- [x] `defaultData`/`emptyData` e o cache continuam compatíveis com dados antigos; `DATA_VERSION` permanece 1.
- [x] `storage.getPinned(chatId)`/`savePinned(chatId, list)` (ou equivalente) na fachada.
- [x] `actions.pins.toggle(chatId, messageId)`: fixa se não existe, desafixa se existe; id determinístico; trata re-pin após tombstone com id novo; `created_at` da fixação; `updated_at` agora.
- [x] Não alterar `message.updated_at` ao fixar/desafixar; não reescrever `content`.
- [x] `menuNote` mostra “Fixar nota” ou “Desafixar nota” conforme o estado; fecha o menu e mostra toast.
- [ ] `#chat-pinned-btn` abre `pinnedNotes` com prévia sanitizada (reaproveitar `render()`), data e ações “Ir para nota”/“Desafixar”.
- [x] Estado vazio explica como fixar; a folha continua utilizável com teclado fechado.
- [x] “Ir para nota” fecha a folha, volta ao chat com `{ messageId }`, carrega páginas até a nota e a centraliza com destaque temporário (~1,5 s).
- [x] `messagesView.goToMessage` aumenta `windowSize` o suficiente, preserva o estado de paginação por chat e não força o fim depois do resize.
- [x] Nota inexistente (corrida de sync): mostrar “Nota não encontrada” e oferecer desafixar; nunca quebrar a tela.
- [x] Excluir nota remove as fixações dela; excluir conversa remove todas as fixações do chat; ambas enfileiram `pinned_messages/delete`.
- [x] Editar a nota reflete automaticamente na prévia (a fixação referencia a mensagem, não copia o texto).
- [x] “Resumo rápido” acessível em menu secundário (folha de fixadas ou menu do chat), usando o resumo local atual; sem IA e sem botão principal.

#### (c) Teclado, foco e rolagem

- [x] Remover `composer.focus()` do caminho de primeira entrada em `chatScreen.onEnter`; o chat abre com o teclado fechado.
- [x] Manter `messages.setScrollTop(scrollHeight)` na primeira entrada (agora sem resize de teclado).
- [x] Em reentrada normal, restaurar a rolagem; em reentrada com `messageId`, chamar `goToMessage` em vez de restaurar.
- [x] No envio pelo botão, capturar no `pointerdown` se o textarea estava focado e refocar com `focus({ preventScroll: true })` após limpar/autoResize; não abrir teclado se não estava focado.
- [x] Ctrl/Cmd+Enter continua mantendo o foco no textarea.
- [x] Adicionar `isNearBottom`/`scrollToBottom` ao `messagesView` e um handler de `visualViewport.resize`/`window.resize` que repina somente se o usuário estava no fim antes do resize.
- [x] Recalcular `autoResize` quando o viewport/teclado mudar (altura inline antiga não pode cortar o texto).
- [x] Fechar o teclado (`blur`) antes de abrir seleção, `shareSheet`, `pinnedNotes`, folha de ações e confirmações.
- [x] Modal de edição de nota continua focando o campo; ao fechar, aplicar o contrato definido (não deixar foco em `body` sem intenção).
- [x] `AndroidManifest.xml`: definir `android:windowSoftInputMode="adjustResize"`.
- [x] `index.html`: avaliar `interactive-widget=resizes-content` junto com `viewport-fit=cover`; validar no WebView real para não duplicar resize.
- [x] Remover listeners de resize no `onExit` e não repinar enquanto o usuário estiver lendo o meio da conversa.
- [ ] Toast/folhas: como o teclado fecha antes, não dependem de inset de IME; validar mesmo assim com Gboard/Samsung Keyboard.
- [x] Aumentar alvos de toque do header e da barra de seleção para ≥ 44×44 dp.

#### (d) Sync, migration e backup

- [x] Criar `supabase/migrations/0003_pinned_messages.sql` no padrão da `0001`/`0002`, com RLS, grants, trigger, índices e script de reversão.
- [x] `pinned_messages` em `SYNC_TABLES` e `TABLES`; revisões, conflitos e cursores passam a incluí-la.
- [x] `normalizeData` valida `pinned_messages` (objeto de arrays, `id`/`message_id` string), descarta registros inválidos em vez de rejeitar o backup inteiro quando possível.
- [x] `mergeData` e `mergeList` tratam a tabela; ordenação por `created_at` como em `messages`/`tags`.
- [x] `mergeChats` apaga `pinned_messages[chatId]` no tombstone do chat.
- [x] `pushService`: `indexLocal`, `remoteRow` (`chat_id`, `message_id`), `orderOperations` (upserts depois de tags; deletes antes de tags).
- [x] `pullService`: inicializar `revisions.pinned_messages` e não quebrar cursores antigos.
- [x] `findRow`/`rowPayload` em `sync.js` encontram a fixação pelo formato aninhado e enviam `chat_id`.
- [x] `enqueueAll` reenvia `pinned_messages` após importação.
- [x] `reconcileImportedRows` inclui a tabela nova (o laço usa `TABLES`).
- [x] `prepareImportedData`: remapear id, atualizar `message_id` remapeado, descartar órfãos e contar no relatório de importação.
- [x] Backup export/import contém `pinned_messages`; importar backup antigo funciona; importar backup novo com a build nova preserva as fixações.
- [ ] Teste com dois clientes/mocks: fixar em A, pull em B; desafixar em B, pull em A; conflito de revisão; tombstone de nota/chat.
- [x] Nenhuma migration aplicada em produção sem backup + revisão + autorização explícita.

#### (e) Testes, documentação e validação

- [x] Atualizar `tests/data.test.mjs`: chaves de `nomande.data` passam a incluir `pinned_messages`, versão continua 1, backup/importação preservam a chave.
- [x] Atualizar testes que esperam `#chat-edit-btn`/`#chat-summary-btn` ou ausência de `#chat-share-btn`.
- [x] Testes headless de teclado: entrada sem foco, envio pelo botão com foco preservado, envio sem foco, resize/re-pin, overlays fechando o teclado.
- [x] Testes headless de seleção/compartilhar/encaminhar: seleção, Voltar cancela, forward cria cópias com ids novos e não altera a origem, share recebe Markdown puro.
- [x] Testes headless de fixação: pin/unpin persiste após reload, cascata em delete, `goToMessage` carrega página antiga e destaca a nota, folha vazia.
- [x] Testes de sync: ordem de push, cascata no pull, tombstone, conflito de revisão, outbox após importação.
- [x] Rodar `npm test` (ou script equivalente) e `git diff --check`; se tocar imports, rodar o `check:imports`.
- [x] Atualizar `README.md` (comportamento visível) e `TODO.md` (este checklist, decisões e riscos).
- [ ] Validação física: Galaxy A05 (ou aparelho atual), conversa longa, teclado aberto/fechado, Gboard/Samsung Keyboard, rotação, seleção, share chooser, fixar/ir para nota, dois aparelhos.
- [ ] Solicitar a **porta ADB atual** antes de qualquer build/instalação.
- [x] Nenhum commit/push sem autorização explícita; nenhum segredo/keystore/config.js commitado.

### 5.10 Critérios de aceite

1. Nenhum botão visível do header do chat é inerte; os dois botões fazem exatamente o que o rótulo promete.
2. Compartilhar envia **Markdown puro** pelo chooser do Android e nunca o HTML renderizado.
3. Encaminhar cria cópias independentes (`is_own: true`, ids novos) e não altera a origem.
4. Fixar/desafixar persiste localmente, sobrevive a reload, sincroniza e não muda o `updated_at`/conteúdo da nota.
5. “Ir para nota” encontra a nota mesmo fora das 50 renderizadas, carrega as páginas necessárias e destaca o alvo.
6. Excluir nota/chat remove as fixações correspondentes, sem deixar lixo no storage nem na nuvem.
7. Entrar no chat **não** abre o teclado; enviar pelo botão mantém o teclado se ele já estava aberto; overlays fecham o teclado.
8. Com o teclado aberto, a última nota continua visível (ou a rolagem é repinada) em retrato e paisagem.
9. `content` continua Markdown puro em todas as operações; nenhum HTML é persistido.
10. Formato `nomande.data` continua v1; backup/importação preservam notas, tags e fixações; dados antigos continuam abrindo.
11. Sync mantém a ordem de dependências, respeita RLS/LWW/tombstones e não perde intenções pendentes.
12. Migration `0003` só é aplicada após backup/revisão/autorização; testes e validação física registrados.

### 5.11 Riscos e cuidados

- **Share nativo:** plugin mobile exige Rust + Kotlin + capability; validar o registro e o `FLAG_ACTIVITY_NEW_TASK` no WebView real. Texto muito grande pode ser truncado por alguns apps; avisar/limitar.
- **Seleção e histórico:** o modo de seleção precisa cancelar no Voltar do Android sem sair do chat; o overlay sem DOM é o caminho escolhido, mas testar troca de overlay (`selectNotes` → `forwardNotes` → volta) e restauração da seleção.
- **Paginação:** `goToMessage` não pode perder a janela, a rolagem preservada nem a memória por chat; conversas grandes exigem carregar várias páginas.
- **Sync de fixações:** `id` determinístico + tombstone é o ponto delicado; re-pin após desafixação precisa de id novo quando já existe revisão remota. Testar conflito e re-pin offline.
- **Cascata:** excluir mensagem/chat precisa remover pins antes/depois na ordem correta; um pin órfão não pode quebrar o pull.
- **Backup:** build antiga perde pins ao salvar; documentar e evitar importar backup novo em build antiga.
- **Teclado/OEM:** `interactive-widget`, `adjustResize`, edge-to-edge e `visualViewport` variam por WebView/fabricante; a validação física é obrigatória.
- **Foco:** refocar após envio não pode roubar o foco de quem tocou em outro controle; usar o flag capturado no `pointerdown`.
- **Acessibilidade:** checkboxes, rótulos, ordem de foco e alvos de toque; não depender só de cor para indicar seleção/fixação.
- **Segurança:** nenhum HTML persistido; share só com Markdown; sanitização existente continua valendo para a prévia das fixadas.
- **Escopo:** não transformar a feature em reescrita do chat; manter edição de conversa no toque longo e o resumo local como ação secundária.

### 5.12 Ordem recomendada e portões

1. F5.0 (linha de base) → F5.1 (teclado) → validar suíte.
2. F5.2 (header/fluxo) → F5.3 (seleção/share) → validar no navegador headless.
3. F5.4 (forward) → F5.5 (pins local/UI) → validar reload e paginação.
4. F5.6 (sync/migration/backup) → validar com mocks e, se possível, dois clientes locais.
5. F5.7 (fechamento) → pedir porta ADB, gerar build, instalar e validar no aparelho.
6. Só então propor commit/push, com autorização explícita.

---

## Feature 6 — Fixar notas por seleção e barra de notas fixadas (estilo WhatsApp)

**Status:** 🛠️ código implementado, testado em headless (88/88) e validado fisicamente no Galaxy A05 (2026-12-14); faltam a aplicação da migration `0003` (revisão/backup/autorização) e o commit (autorização)
**Prioridade:** 7 (próxima feature de produto; depende da F5)
**Dependências:** F5.2/F5.3 (seleção e header), F5.5/F5.6 (pins locais/sync), F5.1 (teclado/foco)
**Alvo:** celular (WebView Android). Desktop continua **fora do escopo**.
**Regras de ouro:** `content` continua Markdown puro; HTML renderizado nunca é persistido; nenhuma migration nova é necessária (`pinned_messages` já existe); nenhum commit/push sem pedido explícito.

### 6.1 Objetivo

Mudar a forma de **fixar** e dar visibilidade às notas fixadas:

1. **Botão do topo direito:** tocar em `#chat-pinned-btn` passa a abrir o **modo de seleção de notas** (como o compartilhar). O usuário marca uma ou várias notas e confirma; só então elas são fixadas.
2. **Barra de fixadas:** a linha onde hoje ficam as **tags** (`.chat-tags`, logo acima do composer) passa a mostrar as **notas já fixadas**, em estilo próximo ao das mensagens fixadas do WhatsApp. Tocar em uma fixada leva à nota; tocar no contador/ícone abre a lista completa.
3. **Desafixar:** continua com as funções existentes — **Desafixar nota** no toque longo e **Desafixar** na folha de notas fixadas. Nada disso é removido.
4. **Tags:** a UI de tags sai dessa linha; o modelo, os dados, o backup e o sync de tags continuam intactos. Esta feature não apaga tags existentes nem muda `nomande.data`.

### 6.2 Decisões de produto

| Tema | Decisão |
| --- | --- |
| Entrada de fixar | `#chat-pinned-btn` abre **seleção direta** (sem folha intermediária), no mesmo padrão visual do compartilhar. |
| Seleção | Checkboxes nas bolhas, barra inferior com contagem, **Todas** e **Fixar N nota(s)**; Voltar do Android, botão do header e Escape cancelam sem fixar. |
| Já fixadas | Aparecem marcadas com selo/ícone de fixada, não entram na contagem e não são selecionáveis; **Todas** marca apenas as ainda não fixadas. |
| Confirmação | Fixa em lote, mostra toast (“N notas fixadas”), sai da seleção e atualiza a barra. Se nada novo foi escolhido, não cria fixações duplicadas. |
| Barra de fixadas | Substitui a linha de tags no chat; aparece só quando há pelo menos uma fixação; rola na horizontal; fica oculta no modo de seleção. |
| Item da barra | Mostra ícone de fixar + prévia **em texto puro** (Markdown cru, sem renderizar HTML). Tocar leva à nota com o destaque de ~1,5 s já existente. |
| Contador/lista | O botão inicial da barra (“N fixadas”) abre a folha atual (`pinnedNotes`), preservando **Ir para nota**, **Desafixar** e **Resumo rápido**. |
| Desafixar | Continua no toque longo (`menuNote`) e na folha; a barra **não** ganha “×” por item nesta feature, para evitar toque acidental. |
| Fixar pelo toque longo | Continua existindo como atalho (“Fixar nota”/“Desafixar nota”); a nova seleção é o caminho principal do header. |
| Conteúdo e LWW | Fixar/desafixar não altera `content`, `updated_at`, a ordem da conversa nem a LWW de `messages`. A fixação continua sendo referência por `message_id`. |
| Tags | O container/UI de tags sai do chat; dados e sincronização permanecem. Uma futura entrada para tags (menu da conversa) fica fora desta feature. |
| Desktop | Fora do escopo. |

### 6.3 UX detalhada

#### Fixar por seleção

1. Tocar em `#chat-pinned-btn` → `nav.dispatch("openPinNotes", { chatId })`.
2. A tela entra em modo de seleção com título **“Fixar notas”** e barra inferior:
   - contagem (`0 notas selecionadas` → `N notas selecionadas`);
   - **Todas** (apenas não fixadas);
   - **Fixar N nota(s)** (desabilitado com 0).
3. Notas já fixadas recebem um selo **“Fixada”** e checkbox preenchido/desabilitado (`aria-disabled="true"`); não podem ser alternadas.
4. Confirmar → `actions.pins.pinMany(chatId, ids)` → toast → `setSelectionMode(false)` → barra de fixadas atualizada, mesma rolagem.
5. Cancelar (Voltar do Android, botão do header, Escape) → nenhuma fixação criada, seleção limpa, chat no estado anterior.

#### Barra de notas fixadas

- Ocupa o lugar de `#chat-tags`, entre `#chat-messages` e `#chat-selection-bar`.
- Estrutura visual:
  - botão inicial com ícone de fixar + `N fixadas` (abre a folha);
  - chips horizontais com prévia da nota (máx. ~40–60 caracteres), um por fixação deduplicada por `message_id`;
  - rolagem horizontal sem quebrar linha; alvos de toque ≥ 44×44 dp.
- Sem fixações: a barra fica com `hidden` (não ocupa espaço).
- Fixação órfã (nota apagada por sync/outra corrida): não aparece na barra, mas continua listada na folha como **“Desafixar nota indisponível”**.
- Toque em um chip → `messages.goToMessage(messageId)` + destaque; se a nota não existir, toast **“Nota não encontrada”** e nenhuma fixação é alterada.
- A barra é atualizada ao entrar no chat, após fixar/desafixar, após editar/excluir nota e em reentradas (volta de overlay). Pull remoto em chat aberto continua seguindo o comportamento atual (atualiza na próxima reentrada).

### 6.4 Modelo e ações

Nenhuma mudança de schema, migration ou `DATA_VERSION`. Reutilizar `pinned_messages` e a regra atual de id canônico/re-pin.

Adicionar em `src-tauri/dist/js/actions/pins.js`:

- `pinMany(chatId, messageIds)`:
  - valida chat e notas existentes;
  - deduplica ids e ignora os que já estão fixados;
  - calcula ids canônicos/re-pin com a mesma regra de `pin`;
  - grava **uma vez** com `storage.savePinned` (evita lote parcial);
  - só depois da gravação bem-sucedida enfileira `changes.record("pinned_messages", "upsert", ...)` por fixação;
  - retorna a quantidade efetivamente fixada (0 se nada novo/falha);
  - mostra toast apenas no chamador (evitar toast duplicado).

Manter `pin`, `unpin`, `toggle`, `list`, `removeByMessage` e `removeByChat` como estão. `list` continua deduplicando por `message_id` e ordenando por `created_at`.

### 6.5 Fluxo de navegação

| Origem | Evento | Destino |
| --- | --- | --- |
| `chat` | `openPinNotes` (novo, botão do header) | `pinNotes` |
| `chat` | `openPinned` (barra de fixadas) | `pinnedNotes` (folha atual) |
| `pinNotes` | `dismiss` | `chat` |
| `pinnedNotes` | `refresh` / `goToMessage` / `dismiss` | como hoje |

- `pinNotes` é um overlay **sem DOM próprio**, parent `chat`, que só liga/desliga `setSelectionMode(true, "pin")`; a confirmação é local ao chat, como o compartilhar.
- `selectNotes` (compartilhar/encaminhar) continua existindo com `setSelectionMode(true, "share")`.
- `pinnedNotes` não muda: a barra apenas passa a ser a nova entrada para ele.

### 6.6 Arquivos afetados

| Arquivo | Mudança |
| --- | --- |
| `src-tauri/dist/index.html` | Trocar `#chat-tags` por `#chat-pinned-bar`; adicionar `#selection-pin-btn`; manter ids da seleção atual. |
| `src-tauri/dist/js/screens/chatScreen.js` | `setSelectionMode(enabled, mode)`, `pinSelected`, render da barra, botão do header → `openPinNotes`, entrada da barra → `openPinned`. |
| `src-tauri/dist/js/screens/chat/messagesView.js` | Suportar marcação de já fixadas e bloquear alternância delas no modo `pin`; expor ids fixados ao render. |
| `src-tauri/dist/js/screens/chat/tagsView.js` | Remover o uso no chat; decidir entre apagar o arquivo ou mantê-lo sem importação (preferir apagar se não houver outro uso). |
| `src-tauri/dist/js/screens/chat/pinnedBar.js` | Novo: renderizar contador + chips, escapar prévia, emitir salto/abrir folha. |
| `src-tauri/dist/js/actions/pins.js` | Novo `pinMany`; manter desafixar como está. |
| `src-tauri/dist/js/flows/appFlow.js` | Nó `pinNotes` e arestas `openPinNotes`/`dismiss`; `openPinned` continua indo para `pinnedNotes`. |
| `src-tauri/dist/js/ui/overlays.js` (ou `overlays/pins.js`) | Registrar o overlay `pinNotes` sem DOM. |
| `src-tauri/dist/css/components.css` | Remover/bloquear estilos `.chat-tags`/`.tag-chip`; criar `.chat-pinned-bar`, `.pinned-note-chip`, contador e rolagem horizontal. |
| `src-tauri/dist/css/screens.css` | `is-selecting` esconde a barra de fixadas; estado “Fixada”/checkbox desabilitado; selo visual. |
| `tests/ui-flows.test.mjs` | Novos testes de seleção/fixação/barra; substituir o teste da UI de tags. |
| `tests/data.test.mjs` | Importação/migração deixam de verificar tags por `#chat-tags`; verificar no storage/backup. |
| `tests/storage.test.mjs` | `pinMany` grava uma vez, falha sem perda e mantém `updated_at` da nota. |
| `tests/sync.test.mjs` | Fixação em lote gera outbox na ordem/depois da gravação local; pull continua aplicando. |
| `README.md` | Atualizar funcionalidades, fluxo, diagrama, seção de tags e textos de notas fixadas. |
| `TODO.md` | Marcar esta feature e registrar decisões/validações. |

### 6.7 Fases de implementação

1. **F6.1 — Generalizar a seleção**: `setSelectionMode(enabled, mode)`, barra com botões por modo, `pinNotes` no fluxo e no header.
2. **F6.2 — Fixar em lote**: `actions.pins.pinMany`, estado “Fixada”, confirmação, toasts, testes de storage/sync.
3. **F6.3 — Barra de fixadas**: substituir a linha de tags, renderizar chips/contador, salto com destaque, estados vazio/órfão e CSS.
4. **F6.4 — Remover a UI de tags**: apagar `tagsView.js` e referências, ajustar testes e documentação, mantendo dados/sync de tags.
5. **F6.5 — Fechamento**: suíte completa, `check:imports`, build/instalação e validação física; commit/push somente com autorização.

### 6.8 Checklist detalhado

#### (a) Seleção para fixar

- [x] `chatScreen.setSelectionMode(enabled, mode = "share")` com `mode` propagado para a barra e para `messagesView`.
- [x] `#chat-pinned-btn` dispara `openPinNotes`; nenhuma folha intermediária.
- [x] Nó `pinNotes` no fluxo (parent `chat`, `dismiss: "chat"`) e overlay sem DOM registrado.
- [x] Título **“Fixar notas”** e barra inferior com **Todas** + **Fixar N nota(s)**; **Compartilhar**/**Encaminhar** ocultos nesse modo.
- [x] Botão de fixar começa desabilitado com 0 selecionadas e atualiza com a contagem.
- [x] Marcar/desmarcar bolhas por toque continua funcionando; composer e barra de fixadas somem durante a seleção.
- [x] Notas já fixadas exibem selo **“Fixada”**, checkbox preenchido/desabilitado e `aria-disabled="true"`; toque não alterna.
- [x] **Todas** seleciona apenas notas não fixadas.
- [x] Confirmar chama `actions.pins.pinMany` com os ids selecionados; nada é fixado se a lista estiver vazia.
- [x] `pinMany` grava uma única vez, ignora duplicadas, respeita id canônico/re-pin e enfileira a outbox somente após sucesso.
- [x] Confirmar sai da seleção, limpa os checkboxes, mantém a rolagem e atualiza a barra.
- [x] Toast de sucesso com plural correto; falha de gravação mantém a seleção e não cria fixação parcial.
- [x] Voltar do Android, `#chat-back` e Escape cancelam a seleção sem fixar e sem sair do chat.
- [x] Fixar/desafixar pelo toque longo continua funcionando (`menuNote`).
- [x] Fixar não altera `message.updated_at`, `chat.updated_at`, a ordem das notas nem `content`.

#### (b) Barra de notas fixadas no lugar das tags

- [x] Trocar `<div id="chat-tags" class="chat-tags">` por `<div id="chat-pinned-bar" class="chat-pinned-bar hidden">`.
- [x] Criar `screens/chat/pinnedBar.js` (ou equivalente) com `render()` e callbacks `onGoTo(messageId)` / `onOpenList()`.
- [x] Renderizar contador + chips na ordem atual de `actions.pins.list(chatId)`.
- [x] Prévia em **texto puro**, escapada, com reticências; nunca injetar HTML renderizado.
- [x] Deduplicar por `message_id`; ignorar órfãs na barra.
- [x] Chip toca → `messages.goToMessage` + destaque; nota ausente → toast **“Nota não encontrada”**.
- [x] Contador/ícone toca → `nav.dispatch("openPinned", { chatId })`, abrindo a folha atual.
- [x] Barra oculta quando não há fixações e durante `#chat-detail.is-selecting`.
- [x] Rolagem horizontal, sem quebra de linha, com alvos de toque ≥ 44×44 dp e `aria-label` por chip.
- [x] Atualizar a barra ao entrar no chat, depois de fixar/desafixar, editar/excluir nota e em reentradas.
- [x] Manter **Ir para nota**, **Desafixar**, **Resumo rápido** e o estado vazio na folha `pinnedNotes`.
- [x] Manter o caso de fixação órfã na folha (“Desafixar nota indisponível”).

#### (c) Remover a UI de tags do chat

- [x] Remover `createTagsView`, `tagsContainer` e a chamada `tags.render()` de `chatScreen.js`.
- [x] Remover o import e apagar `screens/chat/tagsView.js` se não houver outro uso (`grep` + `check:imports`).
- [x] Remover os estilos `.chat-tags`/`.tag-chip` ou deixá-los apenas se ainda usados fora do chat (preferir remover).
- [x] **Não** alterar `actions/tags.js`, `tags` em `nomande.data`, `SYNC_TABLES`, backup, importação ou migration.
- [x] Ajustar `tests/ui-flows.test.mjs` que usam `#chat-tags`/`.tag-chip`.
- [x] Ajustar `tests/data.test.mjs` para validar tags importadas/migradas no storage, não na UI.
- [x] Atualizar o README: tags continuam nos dados/sync, mas sem entrada no chat nesta versão.

#### (d) Testes headless

- [x] Header: `#chat-pinned-btn` entra em seleção (não abre folha), título **“Fixar notas”**, botão **Fixar** desabilitado.
- [x] Fixar uma nota: confirmar cria exatamente uma fixação, mostra toast e faz a barra aparecer com a prévia.
- [x] Fixar várias: contagem/plural, lote, ids únicos e nenhuma duplicata ao repetir.
- [x] Já fixada: selo, checkbox desabilitado, **Todas** não a inclui, `pinMany` não duplica.
- [x] Cancelar por `#chat-back` e Escape não cria fixação e mantém o chat.
- [x] Barra: chip leva à nota e destaca; contador abre a folha; **Desafixar** na folha remove o chip; toque longo **Desafixar** também remove.
- [x] Nota editada atualiza a prévia da barra; nota excluída remove o chip e mantém a folha coerente.
- [x] Sem fixações: barra oculta; com fixações: barra visível; durante seleção: barra oculta.
- [x] `pinMany` não altera `updated_at` da nota nem a posição da conversa.
- [x] Falha de `savePinned` não cria parte do lote e mantém a seleção para nova tentativa.
- [x] Outbox: cada fixação nova gera um `pinned_messages/upsert`; a ordem `chats → messages → pinned_messages` continua.
- [x] Teclado: entrar na seleção de fixar fecha o teclado; confirmar/cancelar não abre o teclado sozinho.
- [x] Rodar `npm test` e `npm run check:imports`; zero falhas e zero violações.

#### (e) Documentação e fechamento

- [x] Atualizar `README.md`: funcionalidades, seleção para fixar, barra no lugar das tags, fluxo/diagrama e nota de que tags permanecem nos dados.
- [x] Atualizar `TODO.md`: marcar itens desta feature e registrar decisões de validação.
- [x] Documentar no `README.md` e no `TODO.md` a F6 (entrada de fixar, barra e tags).
- [x] Pedir a **porta ADB atual** antes de build/instalação. (porta `37303`)
- [x] Gerar release assinado, instalar por cima (preservar dados) e validar no Galaxy A05. (APK `app-universal-release.apk` instalado com `adb install -r`; conversas e notas preservadas)
- [x] Validar: fixar em lote, barra/chips, salto/destaque, desafixar pelas duas entradas, edição/exclusão refletindo na barra e teclado. (fixar 1 e lote de 2/3, **Todas** ignorando fixadas, contador/chips/rolagem horizontal, salto com destaque confirmado por diff de pixels, **Ir para nota**/**Resumo rápido**, edição e exclusão refletidas na barra, desafixar pela folha e pelo toque longo, barra oculta ao esvaziar; fonte 1,3× sem sobrepor o composer)
- [x] Nenhuma migration nova adicionada; `pinned_messages` continua em `0003`, que segue **não aplicada** na nuvem (pendente de revisão/backup/autorização).
- [ ] Commit/push somente após autorização explícita.

### 6.9 Critérios de aceite

1. Tocar no botão do topo direito abre a seleção de notas; confirmar fixa as escolhidas e só então a barra as mostra.
2. Notas já fixadas não são duplicadas e ficam claramente marcadas na seleção.
3. A linha de tags foi substituída pela barra de fixadas; a barra mostra as notas fixadas e permite saltar para elas.
4. O contador da barra abre a folha atual, mantendo **Ir para nota**, **Desafixar** e **Resumo rápido**.
5. Desafixar continua funcionando pelo toque longo e pela folha, com a barra atualizando em seguida.
6. Fixar/desafixar não altera conteúdo, `updated_at`, ordem da conversa ou LWW; nada de HTML é persistido.
7. Tags continuam preservadas nos dados, backup e sync, mesmo sem UI no chat.
8. Teclado/foco/rolagem da F5 continuam válidos; a seleção de fixar fecha o teclado e não o reabre sozinha.
9. Testes headless, `check:imports` e validação física no aparelho passam; nenhum commit/push sem autorização.

### 6.10 Riscos e pontos a confirmar

- **Remoção da UI de tags:** é uma mudança visível. Confirmar que as tags podem ficar sem entrada no chat nesta versão; os dados continuam intactos.
- **Espaço vertical:** a barra de fixadas não pode roubar espaço do composer quando vazia; usar `hidden` e testar com fonte grande/teclado aberto.
- **Seleção ambígua:** deixar claro o que é “selecionar para fixar” x “selecionar para compartilhar”; títulos, botões e toasts precisam ser distintos.
- **Duplicidade:** `pinMany` precisa ser idempotente por `message_id`, inclusive com pin órfão/re-pin após tombstone.
- **Barra e sync:** pull remoto em chat aberto pode não refletir na hora; documentar que a barra atualiza na reentrada, como as notas hoje.
- **Acessibilidade:** chips, contador e selo “Fixada” precisam de rótulos e estados que não dependam só de cor.
- **Regressão da F5:** não quebrar compartilhar/encaminhar, o modo de seleção existente, o destaque de `goToMessage` nem a cascata de exclusão.

### 6.11 Ordem recomendada e portões

1. F6.1 (seleção generalizada + fluxo) → suíte verde.
2. F6.2 (`pinMany` + confirmação + testes de storage/sync) → suíte verde.
3. F6.3 (barra no lugar das tags + salto/folha) → testes de UI.
4. F6.4 (remoção da UI de tags + testes/documentação) → `check:imports`.
5. F6.5 (build/instalação/validação física) → só então propor commit/push.

---

## Pendências imediatas

1. **Sync entre dois aparelhos:** validar fisicamente com duas instalações (backend/RLS já validados com dois usuários temporários).
2. **Logout real no aparelho:** executar a saída (apaga o cache local) e validar “Sair e guardar/descartar” com pendências na outbox.
3. **Exportar/importar no aparelho:** executar o fluxo completo no release e conferir a preservação do Markdown cru.
4. **Sessão revogada com outbox:** revogar no Supabase e confirmar que o app volta ao login sem apagar dados/outbox.
5. **Keyring no desktop:** **fora do escopo por decisão** — por ora o app é somente para celular; reavaliar se o alvo mudar.
6. **Porta ADB:** solicitar a porta atual antes de qualquer build/instalação; ela muda quando o Wi-Fi é reciclado.
7. **Aparelho de teste bloqueado por PIN:** desbloquear antes de ajustar os dados deixados pela validação da F6 (duas fixações em `R6 reslease` e a nota `Office release` excluída).
8. **Dados pendentes da F6:** após o desbloqueio, decidir se a nota de teste é recriada e se as duas fixações restantes são desafixadas; não alterar dados reais sem confirmação.

_O checklist manual completo (preparação, fluxos Android, dois aparelhos, sessão/logout, navegação e desktop) fica no `README.md`, em “Roteiro de validação manual”. A migration `0002` foi aplicada e verificada em produção; o release assinado foi instalado e validado no Galaxy A05. A F6 foi commitada e enviada em `b8da9af`; a migration `0003` segue não aplicada na nuvem (revisão/backup/autorização). O relatório temporário `docs/VARREDURA_CHAT_E_TECLADO.md` foi consolidado aqui e removido._

---

## Plano de refatoração — estabilização de compartilhamento, notas fixadas e teclado

**Status:** ⚠️ P0–P6 e P8 implementados e validados em headless (100/100); P7 não aplicado; validações físicas e em dois aparelhos permanecem pendentes.

**Referência técnica:** varredura de 12 a 14/12/2026, consolidada nesta frente em 15/12/2026.

**HEAD analisado:** `b8da9af` (Feature 6 commitada e enviada; Feature 5 em `99f5187`). **Base desta frente:** `57df655`.

**Plataforma prioritária:** Android (Tauri/WebView); desktop **fora do escopo**.

**Arquitetura:** local-first com Supabase.

**Estado de referência:** F5 e F6 implementadas; correções locais P1–P6 e P8 commitadas em `9e63c6e`; migration `0003` e validações físicas ainda pendentes.

### Objetivo da frente

- [x] Corrigir inconsistências de persistência e sincronização das notas fixadas antes de ativar o sync remoto.
- [x] Melhorar o acesso e o gerenciamento das notas fixadas.
- [x] Corrigir a folha de fixadas e o resumo rápido.
- [x] Fazer dados recebidos de outros aparelhos refletirem na tela já aberta.
- [x] Estabilizar teclado, foco e viewport no Android (código e cobertura headless; falta repetir no aparelho).
- [x] Validar compartilhamento, encaminhamento e navegação entre conversas sem regressão.
- [x] Reduzir código duplicado e manter a documentação alinhada à implementação.

### Contratos já implementados — preservar, não refazer

- [x] Compartilhamento: `#chat-share-btn`, seleção múltipla, Markdown cru, encaminhamento para várias conversas, cópias com ids independentes, outbox e fluxo nativo Android previsto.
- [x] Notas fixadas: `#chat-pinned-btn`, seleção parametrizada, fixação individual/em lote, barra horizontal, `goToMessage` com destaque, desafixação pela folha e pelo toque longo, persistência local, `pinned_messages` no sync e compatibilidade com importação.
- [x] Teclado: fechado ao entrar no chat, foco explícito no composer, refoco condicional após envio, política de fechamento de overlays e monitoramento de viewport/rolagem.
- [x] `content` permanece Markdown puro; nenhum HTML renderizado é persistido ou sincronizado.
- [x] `nomande.data` v1, outbox, cursores, RLS, LWW/tombstones e formato de backup permanecem compatíveis.

### Diagnóstico consolidado da F6

- [x] **F6-3 (crítica antes do sync remoto):** corrigido — mutações usam a lista crua e tombstonam todas as duplicatas; push/pull sem reaparição coberto por teste.
- [x] **F6-1 (alta):** corrigido — “Gerenciar fixadas” no menu do chat abre a folha com zero, válidas ou somente órfãs.
- [x] **F6-4 (alta):** corrigido — falha de `toggle` não dispara `pinChanged` e o menu permanece aberto.
- [x] **F6-2 (média):** corrigido — resumo em folha, toast com quebra/rolagem e teste com título/nota longos.
- [x] **F6-5 (média):** corrigido — `refresh` preserva `scrollTop`, foco e ação acionada.
- [x] **F6-6 (média):** corrigido — órfãs identificadas por data/id, remoção em lote e contagem alinhada à barra.
- [x] **F6-7 (baixa):** corrigido — código morto/duplicado removido.
- [x] Herdados: corrigido — `onApplied` redesenha chat/barra/folha; `scrollLeft` preservado; desempate de lote determinístico.
- [ ] Físico: cabeçalho acompanha `visualViewport` em teste headless; falta confirmar no Galaxy A05 com teclados reais.

### P0 — Linha de base e guardrails

- [x] Verificar HEAD e árvore de trabalho: `57df655`, árvore limpa no início da frente.
- [x] Rodar `npm test` e registrar a contagem: linha de base `88/88` em `57df655`; fechamento desta frente: **100/100**. `npm run check:imports`: 74 arquivos/0 violações; `git diff --check`: limpo.
- [x] Conferir módulos de fixação/sync e as migrations existentes, sem aplicar nada na nuvem.
- [x] Confirmar versão do modelo local (`nomande.data` v1) e compatibilidade de outbox/cursores/backup.
- [x] Registrar linha de base e regressões anteriores antes de tocar no código.
- [x] Uma fase por vez; só avançar com suíte verde e resultado registrado.
- [x] Manter mudanças de comportamento e limpeza estrutural separadas em arquivos; nenhum commit foi criado nesta frente.
- [x] Nenhuma migration em produção sem revisão, backup e autorização explícita; nenhum segredo, keystore ou `config.js` tocado.
- [x] Pedir a porta ADB antes de build/instalação — não houve build nem instalação nesta frente.
- [x] Nenhum commit/push sem pedido explícito.

**Resultado (P0):** linha de base confirmada; nenhuma migration aplicada e nenhum dado remoto alterado.

### P1 — Integridade das notas fixadas (F6-3 e F6-4)

Arquivos: `src-tauri/dist/js/actions/pins.js`, `actions/messages.js`, `actions/chats.js`, `core/storage/`, `core/sync/`.

- [x] Separar lista bruta de fixações da lista deduplicada usada pela interface (`actions/pins.js`, função `raw`).
- [x] Usar a lista bruta em **todas** as mutações de fixação (`pin`, `pinMany`, `unpin`).
- [x] Ao desafixar, localizar todos os registros com o mesmo `message_id` e gerar tombstone para cada id.
- [x] Persistir a nova lista e enfileirar todos os deletes somente após confirmar a gravação local.
- [x] Revalidar deduplicação também em importação e merge (duplicatas preservadas com ids distintos; teste de push/pull sem reaparição).
- [x] Diferenciar em `toggle`: `true`/`false` = sucesso, `null` = falha de gravação, `undefined` = sem alteração.
- [x] Verificar o retorno antes de navegar; não disparar `pinChanged` quando houver falha, reabrindo o menu.
- [x] Manter rótulo/estado visual consistente com o armazenamento e mostrar erro sem fechar indevidamente a folha.
- [x] Teste obrigatório: duas fixações com ids diferentes para o mesmo `message_id` → desafixar, confirmar os dois tombstones, push, pull e nenhuma reaparição.
- [x] **Aceite:** nenhuma duplicata da mesma referência sobrevive à desafixação; falha de gravação nunca é exibida como sucesso.

### P2 — Acesso e gerenciamento das fixadas (F6-1, F6-6 e F6-5)

Arquivos: `screens/chat/pinnedBar.js`, `screens/chatScreen.js`, `ui/overlays/pins.js`, `flows/appFlow.js`.

- [x] Manter o toque normal no botão do cabeçalho para iniciar a seleção de fixação.
- [x] Disponibilizar uma entrada secundária persistente — “Gerenciar fixadas” — no menu de ações do chat, independentemente da barra.
- [x] Abrir `pinnedNotes` por essa entrada com zero fixações, fixações válidas ou somente órfãs.
- [x] Apresentar estado vazio informativo com ação para iniciar a seleção.
- [x] Diferenciar visualmente cada fixação órfã (data + id resumido), sem inventar prévia para nota inexistente.
- [x] Permitir desafixar órfãs individualmente e em lote, com confirmação para o lote.
- [x] Padronizar a contagem da barra e da folha (ambas contam apenas fixações com nota visível).
- [x] Preferir atualizar o overlay existente em vez de recriá-lo no `refresh` — a recriação é mantida, mas restaura o estado.
- [x] Se a recriação for inevitável, preservar `scrollTop`, elemento focado, estado do botão acionado e posição da lista.
- [x] Garantir que desafixar várias notas em sequência não force o usuário a voltar ao topo.
- [x] **Aceite:** folha sempre acessível; órfãs identificáveis e removíveis; foco e posição preservados.

### P3 — Atualização visual e consistência da barra

- [x] Criar notificação de dados relevantes após o merge ser persistido, sem gerar nova operação de outbox (`createSync({ onApplied })`).
- [x] Atualizar a barra de fixações quando houver alteração remota com o chat aberto (`screens.chat.refreshFromSync`).
- [x] Atualizar o estado da folha quando ela estiver aberta (`refresh`).
- [x] Evitar ciclos redundantes de sincronização: o callback apenas redesenha a UI.
- [x] Registrar `scrollLeft` antes de reconstruir a barra e restaurá-lo depois.
- [x] Se o chip ativo desaparecer, o navegador limita a posição ao novo intervalo válido em vez de forçar o início.
- [x] Definir desempate estável para fixações com o mesmo `created_at` (`created_at`, ordem local da operação, `message_id` e `id`).
- [x] Garantir que a ordem escolhida permaneça igual após pull e reinicialização.
- [x] **Aceite:** barra e folha refletem alterações remotas sem interromper a navegação e sem perder posição.

### P4 — Resumo rápido sem overflow (F6-2)

Arquivos: `src-tauri/dist/js/ui/overlays/pins.js`, `src-tauri/dist/css/components.css`.

- [x] Manter o resumo local, sem IA.
- [x] Substituir o toast por uma folha compacta com nome da conversa, quantidade de notas, prévia, formatação adequada e botão de fechar.
- [x] Aplicar quebra de linha, `overflow-wrap: anywhere`, altura máxima e rolagem vertical também no toast, como defesa adicional.
- [x] Testar título e nota longos.
- [x] **Aceite:** nenhuma prévia ultrapassa a largura disponível nem fica escondida atrás do limite da tela.

### P5 — Teclado, foco e viewport no Android

Arquivos: `screens/chatScreen.js`, `screens/chat/composer.js`, `screens/chat/messagesView.js`, `core/viewportManager.js`, `ui/actionSheet.js`, `ui/modal.js`, `src-tauri/gen/android/app/src/main/AndroidManifest.xml`, `src-tauri/dist/index.html`.

- [x] Entrar no chat: teclado fechado.
- [x] Abrir composer: teclado abre.
- [x] Enviar pelo botão: mantém aberto somente se o composer estava focado.
- [x] Enviar com Ctrl/Cmd+Enter: mantém foco.
- [x] Compartilhar ou fixar: fecha teclado.
- [x] Abrir menu de nota: fecha teclado.
- [x] Abrir modal de edição: foca o campo editável.
- [x] Fechar seleção/folha: não reabre o teclado automaticamente.
- [x] Rotação: recalcula layout preservando a posição de leitura.
- [x] Investigar `visualViewport.offsetTop`/`resize` e atualizar as dimensões do chat para manter o cabeçalho alcançável (`core/viewportManager.js`).
- [x] Garantir que compartilhar e fixar possam ser acionados sem exigir um toque extra apenas para fechar o teclado.
- [x] Ao fim da conversa, reaplicar rolagem até o fim após resize; no meio, preservar a nota visível; em salto para nota fixada, não executar repin automático para o fim.
- [x] Avaliar `adjustResize` e `interactive-widget=resizes-content`: já presentes; Manifest e viewport não foram alterados.
- [ ] Validar em Galaxy A05: Gboard, Samsung Keyboard, teclado flutuante, tela pequena, fonte ampliada, rotação, conversa longa e teclado aberto ao iniciar compartilhamento/fixação.
- [ ] **Aceite físico:** o teclado não esconde controles, não causa deslocamentos inesperados e não exige repetir toques. Cobertura headless implementada; falta repetir no aparelho.

### P6 — Limpeza estrutural (F6-7)

- [x] Verificar referências antes de remover `removeByMessage` e `removeByChat` (sem chamadores); funções removidas.
- [x] Eliminar a implementação duplicada de `quickSummary`, mantendo uma única fonte de verdade na folha de fixadas.
- [x] Remover `messagesView.selectionCount` sem uso; `selectionCount` do chat continua em uso para o texto da barra.
- [x] Remover metadados de fluxo não consumidos (`actions: { search/backup }`); nenhum id antigo ou CSS órfão relacionado à F6 permaneceu.
- [x] Conferir que nenhum teste depende indiretamente das funções removidas.
- [x] Rodar `check:imports` (74/0) e a suíte (100/100) após a limpeza.

### P7 — Migration e sincronização remota

Arquivo: `supabase/migrations/0003_pinned_messages.sql` — **ainda não aplicada na nuvem**.

- [ ] Revisar integralmente a migration e a dependência da `0002`.
- [ ] Conferir trigger, índices, FK e policies RLS.
- [ ] Verificar possibilidade de duplicidades e corrigir P1 antes de ativar o remoto.
- [ ] Criar/validar backup e preparar script de reversão.
- [ ] Aplicar primeiro em desenvolvimento e documentar a validação com duas contas e dois dispositivos.
- [ ] Aplicar em produção **somente com autorização explícita**.
- [ ] Preservar ordem de upserts: `chats → messages → tags → pinned_messages`.
- [ ] Preservar ordem de deletes: `pinned_messages → tags → messages → chats`.
- [ ] Testar fixação/desafixação offline, tombstones, exclusão em cascata, duplicatas com ids diferentes, re-pin após desafixação, importação de backup e pull em chat aberto.
- [ ] Confirmar que nenhuma operação de fixação altera `content`, `updated_at` da nota ou ordem da conversa.
- [ ] **Aceite:** estado converge entre aparelhos sem ressurreição de fixações excluídas.

### P8 — Testes de regressão

- [x] Zero fixações: folha acessível, estado vazio e ação para iniciar a seleção.
- [x] Apenas órfãs: possibilidade de desafixar individualmente e em lote.
- [x] Duas fixações para a mesma nota: todas removidas, tombstonadas, enviadas e sem reaparição após pull.
- [x] Falha de `toggle`: nenhuma navegação de sucesso; o menu permanece aberto.
- [x] Resumo com conteúdo longo: sem overflow (`scrollWidth <= clientWidth`).
- [x] Atualização remota: `onApplied` notifica sem criar outbox; `refreshFromSync` redesenha barra/folha sem reentrar no chat.
- [x] Desafixação em lote: foco e `scrollTop` preservados na folha.
- [x] Barra: `scrollLeft` mantido após atualização.
- [x] Compartilhamento Android: Markdown puro recebido no aplicativo destino (mock `plugin:share|share_text`).
- [x] Navegação até nota antiga: nota carregada e destacada.
- [x] Teclado e cabeçalho: botões alcançáveis com `visualViewport.offsetTop`.
- [ ] Sincronização entre aparelhos: estado convergente (depende de dois aparelhos e da migration `0003`; coberto parcialmente por push/pull headless).
- [x] Nenhum teste existente removido apenas para fazer a suíte passar.

**Resultado (P8):** suíte ampliada de 88 para **100 testes**, todos passando; nenhuma regressão existente removida.

### Ordem de execução e fechamento

- [ ] P0 → P1 → P2 → P3 → P4 → P5 → P6 → P7 → P8, com suíte verde entre fases — **parcial**: P7 e validações físicas pendentes.
- [x] Duplicatas de fixações não reaparecem após pull.
- [x] Falhas de gravação não simulam sucesso.
- [x] Folha acessível sem fixações.
- [x] Fixações órfãs podem ser removidas.
- [x] Folha mantém foco e posição de rolagem.
- [x] Barra atualiza com dados remotos e preserva rolagem horizontal.
- [x] Resumo rápido não causa overflow.
- [x] Cabeçalho permanece alcançável com teclado aberto em headless; validação física pendente.
- [x] Voltar do Android continua cancelando a seleção.
- [x] Compartilhamento preserva Markdown.
- [x] Exclusões removem as fixações correspondentes.
- [ ] Migration revisada e validada; Android validado — desktop fora do escopo.
- [x] Documentação atualizada (`README.md`, `TODO.md`); relatório temporário da varredura consolidado e removido.

### Política de entrega

- [ ] Uma frente por commit, sem misturar aplicação de migration com limpeza local — nenhum commit criado nesta frente.
- [ ] Mensagens sugeridas: `fix: tombstone all duplicate pin references`, `fix: prevent navigation after failed pin toggle`, `fix: expose pinned manager without visible pins`, `fix: preserve action sheet scroll and focus`, `fix: render long quick summaries without overflow`, `fix: refresh pinned bar after remote sync`, `fix: preserve header visibility with virtual keyboard`, `refactor: remove duplicated pin and summary helpers`, `test: add pin synchronization regression cases`, `docs: update pinned messages architecture`.
- [x] Nenhum commit/push sem autorização explícita.

**Diretriz final:** corrigir primeiro a integridade dos dados, depois a interface e, por último, a limpeza da arquitetura. Não reimplementar o que já está concluído nem ativar alterações remotas antes de validar a segurança.

---

## Plano de refatoração — consolidação pós-Feature 4

**Status:** ✅ concluído — R0–R6 executadas; R6 validou o release no Galaxy A05 e encerrou com pendências de validação física registradas abaixo.
**Prioridade:** 5 (depois da F4; absorve a conclusão da F2.19–F2.21)
**Referências:** `README.md` (conta/sync, modelo da nota, limitações e roteiro de validação manual), `ARCHITECTURE.md`, seção “Refatoração planejada — F2.14 a F2.21” e este TODO
**Objetivo:** reduzir o risco de perda de dados e a dívida estrutural sem mudar o comportamento visível, preservando o `content` como Markdown puro, o local-first, a outbox, o LWW/tombstones e a compatibilidade com dados e backups existentes.

> **Base persistente (2026-12-09):**
> - Suíte em **43/43**, cobrindo Markdown/XSS, editor, sync, outbox, sessão e logout.
> - Feature 4 concluída; nenhum HTML renderizado é gravado no `localStorage` ou no Supabase.
> - F2.14–F2.18 concluídas; **F2.19 (revision/conflitos)**, F2.20 (validação) e F2.21 (release/docs) pendentes.
> - Limitações confirmadas: LWW por registro inteiro, relógio do cliente, sem Realtime, sem paginação de notas, rascunho só em memória, falha de storage sem UI, importação não espelhada, `id` global, keyring desktop não validado, caches de outras contas após logout, tombstones sem retenção e requisições em voo não abortadas.
> - Maiores módulos: `storage.js` (425 linhas), `navigate.js` (334), `sync.js` (308), `storage/model.js` (283), `main.js` (262), `chatScreen.js` (241), `profileScreen.js` (239), `auth.js` (215), `overlays.js` (210) e `tests/parity.test.mjs` (2082).

> **Regras desta frente:**
> - Uma fase por vez; só avançar com a suíte verde e o resultado registrado.
> - Refatoração estrutural e mudança de comportamento em commits separados.
> - Nenhuma alteração de schema, `DATA_VERSION`, outbox, cursores ou merge sem migration e plano de recuperação próprios.
> - Nenhuma migration em produção sem revisão e backup; nenhum segredo, keystore ou `config.js` commitado.
> - Pedir a porta ADB atual antes de qualquer build/instalação.
> - Nenhum commit/push sem pedido explícito.

> **Fora deste plano:** features de produto como Markdown v2 (imagens, tabelas, task lists, split view), Realtime, anexos, menções, reações, edição colaborativa e criptografia em repouso. Elas exigem decisão de produto e serão tratadas em frentes próprias.

### R0 — Linha de base e guardrails

- [x] Rodar `npm test` e registrar **43/43** como piso antes de tocar em qualquer módulo.
- [x] Revisar os imports reais e comparar com as regras de dependência do `README.md`/`ARCHITECTURE.md`; divergências registradas e guardrail criado em `npm run check:imports` (`43` arquivos, `0` violações).
- [x] Medir a abertura do chat e a renderização de uma conversa longa (200 notas): **713–736 ms** no Chromium headless (420×820), mediana de ~716 ms; `scrollHeight` de 20.989 px e 160 elementos Markdown renderizados. Reproduzível com `npm run measure:chat`.
- [x] Congelar os contratos que não podem mudar nesta frente: formato de `nomande.data` (versão 1), Markdown cru no `content`, chaves da outbox/cursores, RLS e LWW/tombstones.
- [x] Criar um checklist manual curto para Android, absorvido no `README.md` (“Roteiro de validação manual”), cobrindo rotação/landscape, Voltar com teclado/modal/prévia, toque longo físico, exportar/importar e desktop.
- [x] Garantir que `git diff --check` e a revisão de segredos entram no fechamento de cada fase (regra registrada; executar em toda fase).

**Contratos congelados na R0:**

- `nomande.data*` continua na versão `1`, com `chats`, `messages`, `tags` e o mesmo formato de cada registro.
- O `content` continua sendo Markdown puro no `localStorage`, na outbox e no Supabase; HTML renderizado só existe no DOM.
- As chaves e o formato da outbox/cursores permanecem compatíveis com os dados já gravados.
- RLS, LWW/tombstones e a regra de nunca enviar `deleted_at: null` em upsert não mudam sem migration e plano de recuperação próprios.
- `npm test` é a porta única da suíte; `npm run check:imports` é o guardrail de dependências.

**Resultado (R0, 2026-12-09):** linha de base registrada, imports auditados sem violações, benchmark de 200 notas medido e checklist manual documentado. Nenhum código de produção foi alterado; apenas o guardrail `scripts/check-imports.mjs` e a documentação.

### R1 — Sync e integridade dos dados (núcleo da F2.19)

> Os checkboxes detalhados de schema, conflito e segurança continuam na seção “Refatoração planejada — F2.14 a F2.21”. Esta fase ordena a execução e registra o aceite.

- [x] Definir o contrato de versão: `revision` monotônica, `baseRevision`, `updated_at` do servidor, `deleted_at` e resposta explícita de conflito. Registrado no `README.md` (“Conta, sessão e sincronização” e “Modelo remoto”).
- [x] Criar migration incremental com `revision` e os índices necessários; instruções de aplicação e recuperação em [`supabase/migrations/0002_sync_revision.sql`](supabase/migrations/0002_sync_revision.sql) (aplicada e verificada em produção em 2026-12-11).
- [ ] Validar a `0002` em desenvolvimento com dois clientes de teste (Docker/stack Supabase local indisponível na execução).
- [x] Implementar conflito explícito no push condicional, preservando a versão local e registrando a remota em `nomande.conflicts.<uid>`.
- [x] Versionar a outbox por operação e conta; remover a operação só após confirmação remota ou conflito explícito.
- [x] Impedir que uma confirmação antiga substitua uma operação pendente mais recente (`opId` + compactação + avanço de `baseRevision`).
- [x] Abortar requisições em voo no `stop()` via `AbortController`, sem descartar a outbox.
- [ ] Definir retenção/limpeza de tombstones (não implementada nesta fase).
- [x] Testar que uma exclusão remota (tombstone) não é ressuscitada por uma edição/upsert local.
- [x] Adicionar testes de retry/backoff, conflito local/remoto, falha de rede, abort e migração da outbox.
- [ ] Validar fisicamente a sincronização entre dois aparelhos e a sessão revogada com outbox pendente no aparelho.
- [x] Atualizar `README.md`, `ARCHITECTURE.md` e este TODO com o contrato final.

**Resultado (R1, 2026-12-10):** outbox v2 com migração automática da v1, confirmação por `opId`, push condicional (`revision`/`baseRevision`), conflito explícito com log por conta, pull que preserva operações pendentes e grava revisões, abort no `stop()` e contagem de conflitos no Perfil. Suíte **53/53** e `check:imports` verdes. Em 2026-12-11 a `0002` foi aplicada e verificada em produção; falta a validação local com dois clientes e a sincronização física entre dois aparelhos.

**Aceite:** parcial — código e regressões concluídos; falta a validação local com dois clientes e a sincronização física entre dois aparelhos.

### R2 — Sessão, logout e isolamento por conta

- [ ] Executar o logout real no aparelho, incluindo “Sair e guardar” e “Sair e descartar” com pendências na outbox.
- [x] Garantir que o logout limpa caches/flags da conta ativa sem apagar operações recuperáveis de outras contas (regressão com duas contas e recuperação isolada).
- [x] Impedir gravações no namespace antigo quando a conta muda durante push/pull (teste de corrida para pull e para confirmação de push).
- [ ] Validar o keyring no desktop e o fallback para memória; documentar quando a sessão não sobrevive ao fechamento (comportamento documentado; falta a validação física no desktop).
- [ ] Validar OAuth/callback, navegação e logout no desktop.
- [x] Adicionar regressões para sessão expirada/revogada sem perda de outbox.

**Resultado (R2, 2026-12-10):** logout passou a preservar a recuperação quando há conflito não resolvido mesmo sem outbox pendente, com dados, outbox, revisões e conflitos no pacote; “Sair e guardar”/“Sair e descartar” consideram conflitos e limpam somente a conta ativa. Regressões cobrem isolamento entre contas, recuperação só de conflito, confirmação de push/pull em voo após troca de namespace e sessão expirada/revogada sem perda de outbox. Suíte **59/59** e `check:imports` verdes.

**Aceite:** parcial — código e regressões concluídos; faltam a validação física no aparelho (guardar/descartar com pendências) e no desktop (keyring, OAuth/callback e logout).

### R3 — Camada de dados local

- [x] Dividir `core/storage.js` (425 linhas) em fachada + stores de dados, outbox, cursores e migração, preservando a API pública e o formato em disco.
- [x] Adicionar carregamento paginado de notas no chat (hoje a lista inteira é lida e renderizada).
- [x] Decidir e implementar a persistência de rascunhos por conversa no `localStorage` (ou registrar formalmente que continuam só em memória).
- [x] Tratar falha de escrita com toast e caminho de recuperação, em vez de apenas propagar a exceção.
- [x] Reconciliar importação com a nuvem para que linhas só remotas não “reapareçam” após o pull.
- [x] Resolver colisão de `id` global em importações entre contas (namespace ou validação explícita).
- [x] Registrar a decisão sobre criptografia em repouso: implementar com chave por conta no keyring/rotação ou manter explicitamente fora do escopo.

**Resultado (R3, 2026-12-11):** `storage.js` virou fachada sobre stores (`data/outbox/revisions/conflicts/cursor/drafts/flags/recovery/migration`) com a mesma API/chaves. O chat carrega as últimas 50 notas e oferece “Carregar notas anteriores” preservando a rolagem. Rascunhos passaram a ser persistidos por conta/conversa em `nomande.drafts.<uid>` (Markdown puro), limpos no logout e separados de `nomande.data`. Falhas de gravação mostram toast, restauram o cache confirmado e as actions deixam de enfileirar sync quando a escrita falha. Importação remapeia ids que colidem com outras contas locais, marca reconciliação pendente e, antes do push, enfileira exclusões para linhas remotas ausentes no backup (evita “ressurreição” pelo pull); conflitos `23505` no caminho de compatibilidade também viram conflito explícito. Criptografia em repouso segue **fora do escopo** nesta fase: exigiria chave por conta no keyring, rotação/recuperação, migração do formato e impacto em backup/exportação — decisão registrada, sem implementação.

**Aceite:** código e regressões concluídos; comportamento/formato preservados. Falta validação manual de conversas grandes/importação real no aparelho/desktop.

### R4 — Estrutura de UI, telas e responsabilidades

- [x] Extrair de `chatScreen.js` o compositor, a renderização da lista de notas e os handlers de editar/excluir.
- [x] Extrair de `profileScreen.js` as estatísticas e as ações da conta.
- [x] Reduzir `overlays.js` a um controlador genérico + fluxos específicos de edição/exclusão.
- [x] Revisar `navigate.js` e `main.js` para manter composição, sessão e sync fora das telas.
- [x] Preservar as regras: `screens/` só escreve via `actions/`, `ui/` não importa `actions/`, `core/` não conhece telas.
- [x] Implementar ou remover o botão de compartilhar inerte (`share: "inert"` em `appFlow.js`).
- [x] Revisar foco, labels, abas, contraste e navegação por teclado no editor e nos overlays.

**Resultado (R4, 2026-12-11):** `chatScreen.js` virou composição de `chat/composer.js`, `chat/messagesView.js` e `chat/tagsView.js`; `profileScreen.js` delega status/sync, estatísticas, backup e conta a `profile/*`. `ui/overlays.js` agrega fluxos (`overlays/sidebar|chats|notes.js`) sobre `ui/overlayController.js`. O botão de compartilhar inerte foi removido do HTML e do fluxo. Acessibilidade: abas com `role="tablist"`/setas/Home/End e `aria-controls`, textareas rotulados, folha de ações com foco inicial, foco preso, Escape e restauração de foco, contraste da aba ativa ajustado e `:focus-visible` visível. `navigate.js`/`main.js` revisados sem mover sessão/sync para telas.

**Aceite:** telas e overlays sem regra de negócio; imports verdes (`check:imports`, 68 arquivos); comportamento visual/gestos preservados. Suíte **65/65**.

### R5 — Testes, documentação e qualidade

- [x] Dividir `tests/parity.test.mjs` (2082 linhas) em arquivos por domínio + helpers compartilhados, sem reduzir a cobertura.
- [x] Adicionar regressões de rotação/landscape, Voltar com teclado/modal/prévia e toque longo físico no aparelho.
- [x] Adicionar teste de exportação/importação com Markdown e XSS.
- [x] Adicionar teste de falha de storage com toast e recuperação.
- [x] Manter `npm test` como porta única e atualizar a contagem no `README.md`/TODO a cada fase.
- [x] Atualizar `ARCHITECTURE.md` e `README.md` ao final de cada fase que mudar contratos.

**Resultado (R5, 2026-12-11):** a suíte foi dividida em `tests/{ui-flows,markdown,data,auth,sync,storage}.test.mjs`, com `tests/helpers/harness.mjs` compartilhando servidor, Chromium, sessão e utilidades (toque longo, voltar, criar conversa). A cobertura subiu para **73 testes** com regressões de rotação para paisagem, Voltar com modal/prévia e rascunho, exportação/importação Markdown+XSS e navegação por teclado; falha de gravação com toast já era coberta. O toque longo físico no aparelho continua como validação manual da R6. Documentação atualizada no `README.md` e no `ARCHITECTURE.md` (paginação, rascunho persistido e contagem real).

**Aceite:** suíte organizada por domínio, verde (73/73) e com regressões para os fluxos citados; documentação reflete o código real.

### R6 — Release e validação real

- [x] Solicitar a porta ADB atual antes de cada build/instalação.
- [x] Decidir sobre a instalação do APK release assinado (desinstalar a debug apaga cache local e sessão; a nuvem permanece).
- [ ] Validar no Galaxy A05: login, sync, offline, logout, exportar/importar, rotação e Voltar.
- [x] Validar o desktop: **fora do escopo por decisão do usuário** — por ora o app é somente para celular; a validação desktop fica para uma fase futura se o alvo mudar.
- [x] Rodar o checklist de publicação: `npm test`, `git diff --check`, revisão de segredos e backup.
- [x] Registrar resultados, limitações e pendências neste TODO e no `README.md`.

**Resultado (R6, 2026-12-11):** a migration `0002` estava pendente no remoto; foi verificada por `supabase migration list`, aplicada e conferida (`revision` bigint default 1, linhas em 1, triggers `bump_revision` e índices `*_updated_id_idx`). O backup foi dispensado pelo usuário. O APK release foi gerado (assinado, 18,8 MB) e instalado por cima da debug com `adb install -r`, preservando dados e sessão.

**Falha encontrada e corrigida:** com sessão expirada e rede indisponível, `refreshSession()` podia ficar pendurado e o `restore()` bloqueava a primeira tela (app em branco, sem notas). `core/auth.js` agora usa o retrato local imediatamente quando `navigator.onLine` é falso e limita `getSession`/`refreshSession` a 3 s, caindo para o cache local. Duas regressões novas cobrem offline e refresh pendurado; suíte em **75/75**.

**Validado no Galaxy A05 (release):** login Google, criação online e sync (`R6 reslease`/`Syncy realease`), criação offline com sync ao voltar a rede (`Office release` e `Fix offline 2` após relançar), cold start offline com as notas visíveis, sessão restaurada após `force-stop`, rotação paisagem/retrato e botão Voltar sem crash. **Fora do escopo por decisão:** desktop (app por ora só para celular). **Pendências:** exportar/importar e logout no aparelho (pulados nesta rodada); sincronização entre dois aparelhos; sessão revogada com outbox.

**Aceite:** build release instalada e validada, ou decisão registrada; nenhum dado perdido; documentação e status atualizados.

### Critérios de aceite do plano

- [ ] `npm test` continua verde e cresce com as regressões novas.
- [ ] O `content` permanece Markdown puro; nenhum HTML renderizado é persistido ou sincronizado.
- [ ] Nenhuma edição, exclusão ou operação da outbox é perdida em logout, troca de conta, conflito ou falha de rede.
- [ ] O contrato de sync e as migrations estão documentados, são incrementais e foram validados em desenvolvimento.
- [ ] Os módulos têm responsabilidades claras e os imports respeitam `screens → actions → core`, `ui` sem `actions` e `core` sem telas.
- [x] Android validado nos cenários críticos; desktop **fora do escopo por decisão** (app por ora somente celular).
- [ ] Nenhum commit/push, migration em produção ou uso de credenciais sem pedido explícito.

### Riscos e cuidados

- **Refatoração sem rede de segurança:** dividir módulos e testes só depois de registrar a linha de base e os contratos.
- **Migração de outbox:** qualquer mudança precisa preservar operações antigas e a última intenção do usuário.
- **`revision` e conflitos:** não trocar LWW por sobrescrita silenciosa; conflito sem resposta explícita é perda de dados.
- **Logout/troca de conta:** a limpeza de cache não pode competir com push/pull em andamento.
- **Paginação:** não quebrar ordenação por `created_at`, busca, rolagem preservada nem o retorno do chat.
- **Rascunhos:** persistir texto no `localStorage` exige namespace por conta e limpeza no logout.
- **Escopo:** não transformar o plano em reescrita; cada fase precisa resolver um risco identificado e manter o comportamento fora do alvo.
- **Validação real:** dois aparelhos, release e desktop não podem ser considerados concluídos apenas por teste headless.

---

## Próximas features

_A frente de estabilização — compartilhamento, notas fixadas e teclado — permanece registrada acima em checklist, com P7 (migration) e validações físicas pendentes. A **Feature 6** foi implementada, validada fisicamente e commitada/enviada (`b8da9af`); a **Feature 5** está commitada (`99f5187`). A base concluída é o **Plano de refatoração — consolidação pós-Feature 4** (R0–R6)._

_A próxima frente de produto está planejada: **Feature 7 — Personalização e arquivos das conversas** (foto de perfil, fundo, anexos de fotos/PDFs e biblioteca por conversa), registrada abaixo. O plano foi recebido e documentado nesta rodada; **nenhuma implementação foi iniciada**._

_Concluída recentemente: **R6 — release e validação real** — migration `0002` aplicada, APK release assinado instalado por cima do debug (dados preservados) e validado no Galaxy A05 (login, sync, offline, cold start, rotação e Voltar), com a correção do restore offline e **75 testes** verdes. Desktop **fora do escopo por decisão** (app por ora somente celular); ficam como pendências exportar/importar e logout no aparelho, dois aparelhos e sessão revogada com outbox. Antes dela, **R5 — testes, documentação e qualidade** (suíte dividida por domínio com harness compartilhado, regressões de rotação, Voltar e exportação/importação Markdown+XSS), **R4 — estrutura de UI, telas e responsabilidades**, **R3 — camada de dados local**, **R2 — sessão, logout e isolamento por conta** e **R1 — sync e integridade dos dados**._

---

## Feature 7 — Personalização e arquivos das conversas (em andamento)

**Status:** 🚧 F7.1 (seletor + validação + cópia privada) implementada e validada em headless; `0004_chat_media.sql` criada/revisada no repo (não aplicada). Validação Android e demais fases pendentes.
**Prioridade:** 8 (próxima frente de produto; depende da frente de estabilização, da migration `0003` e das validações físicas pendentes)
**Dependências:** F5/F6 concluídas; P0–P6/P8 da estabilização concluídos; P7 (`0003`) e validações físicas pendentes
**Alvo:** Android/Tauri WebView. Desktop continua **fora do escopo**.
**Referência de diagnóstico:** `DIAGNOSTICO_CONSOLIDADO.md` (seção “Varredura da edição de conversa”: modelo, sync, UI, riscos e pontos de extensão)
**Regras de ouro:** `content` continua Markdown puro; binários nunca entram no `localStorage`, na outbox JSON nem no banco como base64; HTML renderizado nunca é persistido; bucket privado; anon key apenas; nenhuma migration em produção sem backup/revisão/autorização; nenhum commit/push sem pedido explícito.

### 7.0 Auditoria e preparação (Fase 0 do plano)

- [x] HEAD conferido: `235af73`, `main` alinhada a `origin/main`; documentos locais criados/atualizados nesta rodada.
- [x] `npm test` rodado: **100/100**; `npm run check:imports`: **74 arquivos, 0 violações**; `git diff --check` limpo.
- [x] Contratos de armazenamento/sync e integração com UI revisados e consolidados em `DIAGNOSTICO_CONSOLIDADO.md`.
- [x] Dependências Tauri atuais conferidas: `Cargo.toml` já declara `deep-link`, `opener`, `keyring-store` e `share` (plugin local); **Dialog e File System ainda não declarados**. `capabilities/default.json` concede `core:default`, `deep-link:default`, `opener:default`, `keyring-store:default`, `share:default`.
- [x] CSP atual em `tauri.conf.json`: `img-src 'self' data: https:`. A exibição de arquivos privados exigirá avaliar `blob:`, protocolo de assets/scope do plugin FS e permissões de leitura sem ampliar indevidamente o escopo.
- [x] Migrations existentes: `0001_accounts_and_sync.sql`, `0002_sync_revision.sql` (aplicada) e `0003_pinned_messages.sql` (**não aplicada**). Próxima migration planejada: `0004_chat_media.sql`.
- [x] Integração de compartilhamento externo identificada: `src-tauri/dist/js/core/share.js` e plugin `share`; confirmar na F7.9 se o plugin cobre compartilhamento de arquivos além de texto.
- [x] Integração Android SAF/Tauri preparada na F7.1: `tauri-plugin-dialog` + `tauri-plugin-fs` declarados em `Cargo.toml`/`src/lib.rs`; capabilities mínimas para Dialog/FS escopadas em `$APPLOCALDATA/nomande/**/*`; CSP ampliada para `blob:`/`asset:` em mídia. (validação física no WebView/SAF Android pendente)
- [x] Limites iniciais definidos e codificados em `core/media/mediaValidator.js`: imagem **10 MB**, PDF **20 MB**, até **100 anexos por conversa**, cache local **100 MB** (ajustáveis depois).

### 7.1 Decisões de produto

| Tema | Decisão |
|---|---|
| Escopo | Quatro frentes: foto de perfil por conversa, fundo por conversa, anexos de fotos/PDFs e biblioteca de arquivos do chat. |
| Notas Markdown | Contrato inalterado: `messages[].content` permanece Markdown puro. Anexos são itens próprios do histórico, não um novo formato de nota. |
| Entrada de arquivos | Botão de clipe no composer → folha com **Selecionar imagem** e **Selecionar documento PDF**. Android usa SAF; sem permissão irrestrita de armazenamento. |
| Tipos aceitos | JPEG, PNG, WebP e PDF. Validar MIME, extensão, assinatura real e tamanho; não confiar apenas no nome. |
| Cópia interna | Todo arquivo selecionado é copiado para armazenamento privado com nome baseado em ID interno. Mover/excluir o original não invalida o anexo. |
| Histórico | Notas e anexos aparecem em ordem cronológica. A janela de paginação atual (50) deve ser adaptada sem carregar binários de toda a conversa. |
| Biblioteca | Área **“Arquivos desta conversa”** com abas/seções **Fotos** e **PDFs**. Serve os editores de perfil e fundo; reutilizar imagem não duplica o arquivo fisicamente. |
| Foto de perfil | Fluxo independente: foto atual, arquivo do aparelho, foto da biblioteca, prévia, enquadramento quadrado, exibição circular (`object-fit: cover`), confirmação e remoção para avatar padrão. |
| Fundo | Fluxo independente (`chatBackground`): padrão, cor sólida, imagem do aparelho ou imagem da biblioteca; prévia, enquadramento, modo de preenchimento, camada de contraste e restauração do padrão. |
| PDFs na biblioteca | Podem ser visualizados/abertos; **nunca** aplicados como avatar ou fundo. |
| Dados e binários | Metadados em PostgreSQL; cópias locais em armazenamento privado; cópias remotas em Supabase Storage. Outbox continua para metadados, nunca para bytes. |
| Sincronização | Fila de upload separada e persistente; download sob demanda; funcionamento offline e retomada ao reconectar. |
| Isolation | Isolamento por `user_id` em tabelas, RLS e Storage; chave `service_role` nunca no app. |
| Plataforma | Android/Tauri WebView primeiro; desktop fora do escopo visual. |

### 7.2 Arquitetura alvo de dados

**Local (privado por conta/conversa):**

```text
AppLocalData/
└── nomande/
    └── users/<user_id>/
        └── chats/<chat_id>/
            └── attachments/<attachment_id>.<ext>
```

- Nome físico usa ID interno, nunca o nome informado pelo usuário nem o caminho original.
- Índice/manifesto local de anexos deve ser isolado por conta e chat, sem gravar bytes em `nomande.data*`.
- `nomande.data` v1 e backups antigos continuam aceitos; definir na F7.10 se o manifesto de anexos vai em arquivo separado ou em versão nova do backup (com importação/exportação de ZIP opcional).

**Remoto (migration `0004_chat_media.sql`, planejada):**

- `chat_attachments`: `id`, `user_id`, `chat_id`, `original_name`, `mime_type`, `size_bytes`, `storage_path`, `created_at`, `updated_at`, `deleted_at`, `revision`.
- `chat_appearance`: `id`, `user_id`, `chat_id`, `avatar_attachment_id`, `background_type` (`default`/`color`/`image`), `background_attachment_id`, `background_color`, `updated_at`, `deleted_at`, `revision`; unicidade por (`user_id`, `chat_id`).
- FKs compostas e RLS impedindo que um usuário referencie anexo ou conversa de outra conta.
- Índices, grants, trigger de `updated_at`/`revision` e policies de `storage.objects` no mesmo plano de migration.
- Bucket privado `chat-media/` com chaves `<user_id>/<chat_id>/<attachment_id>`; URLs assinadas apenas quando necessário.

> A migration `0003` precisa ter estado confirmado antes de qualquer aplicação da `0004`. Nenhuma das duas deve ser aplicada em produção nesta rodada.

### 7.3 Fluxo de envio e sincronização

```text
selecionar arquivo → validar tipo/tamanho/assinatura → copiar para armazenamento privado
→ persistir metadados → exibir no chat → enfileirar upload separado
→ upload para Supabase Storage → confirmar objeto remoto → sincronizar metadados
```

- **Outbox existente:** continua sincronizando `chats`, `messages`, `tags` e `pinned_messages`.
- **Fila de arquivos:** estado persistente por operação (pendente, processando, concluída, falha), tentativas, cancelamento e recuperação após reinício; bytes nunca são serializados na outbox JSON.
- **Pull:** chegam metadados novos; o app verifica cache local e baixa somente o arquivo ausente necessário para a tela atual. Não baixar todos os anexos ao abrir o chat.
- **Offline:** anexos já locais continuam visíveis; novas importações e personalizações com arquivos locais ficam pendentes; retomada automática quando a rede volta, sem descartar intenções.
- **Exclusão:** antes de apagar o binário, verificar outras referências válidas (anexo no histórico, avatar, fundo); respeitar tombstones e operações pendentes; tratar falhas com recuperação para não deixar metadado sem arquivo nem arquivo órfão definitivo.

### 7.4 Pontos de integração no código

| Camada / arquivo | Papel planejado |
|---|---|
| `src-tauri/dist/index.html` | Botão de clipe no composer; containers dos editores de perfil/fundo, biblioteca, visualizador de mídia e cartões de anexo. |
| `src-tauri/dist/js/screens/chat/composer.js` | Disparar folha de seleção de imagem/PDF sem abrir teclado por acidente; preservar rascunho Markdown. |
| `src-tauri/dist/js/screens/chat/messagesView.js` | Combinar notas e anexos na janela cronológica, manter rolagem/seleção e renderizar miniaturas/cartões com escape. |
| `src-tauri/dist/js/screens/chatScreen.js` | Coordenar abertura dos editores, biblioteca e visualizador; integrar atualização após upload/download e sync. |
| `src-tauri/dist/js/screens/chatsScreen.js` e header do chat | Exibir avatar/identidade visual por conversa sem quebrar busca, ordenação e navegação. |
| `src-tauri/dist/js/actions/chatAttachments.js` (novo) | Registrar/remover anexos, validar referências e enfileirar metadados/upload. |
| `src-tauri/dist/js/actions/chatAppearance.js` (novo) | Definir/limpar avatar e fundo por conversa, com validação de attachment. |
| `src-tauri/dist/js/core/media/*` (novo) | `filePicker`, `localFileStore`, `attachmentRepository`, `mediaValidator`, `thumbnailService`, `uploadQueue`, `downloadManager` — criar conforme necessidade real. |
| `src-tauri/dist/js/core/sync/mediaSync.js` + `remoteMediaAdapter.js` (novos) | Fila de binários, download sob demanda, status/retry e integração com o ciclo de sync sem misturar bytes na outbox. |
| `src-tauri/dist/js/core/storage/model.js`, `sync.js`, `sync/*`, `importIds.js` | Novas tabelas/cursores/revisões, payloads explícitos e remapeamento de IDs em backup; manter compatibilidade v1. |
| `src-tauri/dist/js/ui/overlays/chatInfo.js`, `chatProfile.js`, `chatBackground.js`, `chatMediaPicker.js` (novos) | Fluxos declarativos de perfil, fundo, seleção de arquivo e biblioteca. |
| `src-tauri/dist/js/flows/appFlow.js` + `ui/overlays.js` + `main.js` | Novos nós/arestas e composição; sobrepor um único overlay por vez, usando `replaceOverlay` quando necessário. |
| `src-tauri/dist/css/components.css`, `screens.css` | Miniaturas, cartões PDF, crop/circular, fundo com contraste, estados vazio/carregando/erro e áreas seguras. |
| `src-tauri/Cargo.toml`, `capabilities/default.json`, `tauri.conf.json` | Dialog/FS, permissões mínimas, `content://`, CSP para arquivos locais e compartilhamento de arquivos. |
| `supabase/migrations/0004_chat_media.sql` | Tabelas, RLS, Storage policies, grants e índices — **criar/revisar, não aplicar sem autorização**. |
| `tests/*.test.mjs` | Regressões de picker, validação, anexos, biblioteca, personalização, sync, exclusão, backup e compatibilidade. |

### 7.5 Fases de implementação

#### F7.1 — Seletor de arquivos

- [x] Botão de clipe no composer com folha “Selecionar imagem” / “Selecionar documento PDF” (`#attach-btn`, `attachMenu`, fluxo `appFlow`).
- [x] Dialog/FS no Tauri e fallback `<input type="file">` no WebView/testes; seleção usa `plugin:dialog|open` com filtros MIME/extensão e `fileAccessMode: copy` (SAF/`content://` a validar no aparelho).
- [x] Tipo real detectado por MIME, extensão, assinatura e tamanho; combinações inválidas recusadas (`mediaValidator.js`).
- [x] Limites iniciais configurados: imagem 10 MB, PDF 20 MB, 100 anexos por conversa e cache local 100 MB.
- [ ] Validação física no Galaxy A05: SAF/`content://`, provedor de nuvem, cancelamento, original movido/apagado e reinício após importação.

#### F7.2 — Armazenamento local e metadados

- [x] Arquivo copiado para área privada (`$APPLOCALDATA/nomande/users/<uid>/chats/<chatId>/attachments/<attachment_id>.<ext>`), com ID interno.
- [x] Manifesto local de metadados separado dos bytes e do histórico Markdown (sem `localStorage`/outbox/base64).
- [x] A cópia privada não depende do caminho original após a importação (código/contrato; pendente teste físico).
- [x] Metadados locais mínimos persistidos: `id`, `chat_id`, `kind`, `mime_type`, `original_name`, `display_name`, `size_bytes`, `extension`, `created_at`, `local_path`.
- [ ] Registrar também `updated_at`/`deleted_at`/`storage_path`/`sha256`/dimensões/duração conforme F7.7+.
- [ ] Recuperar índice e arquivos após reinício do app (validar no Android).

#### F7.3 — Anexos no histórico

- [x] Itens de foto e PDF próprios renderizados como cartão separado, sem alterar `messages[].content`.
- [x] Notas e anexos importados mesclados em ordem cronológica (por `created_at`), preservando janela de 50 e rolagem.
- [x] Cartão leve (nome/tipo/tamanho/horário), sem carregar binários para renderizar a lista.
- [x] Associação por `chat_id` no manifesto local (isolamento por conta/conversa).
- [ ] Miniatura real de imagem (thumbnail) — F7.5/F7.10.
- [ ] Ações do anexo (abrir/compartilhar/excluir) — F7.5/F7.9.

#### F7.4 — Biblioteca de arquivos da conversa

- [x] Área “Arquivos desta conversa” no cabeçalho do chat, com filtros Todos/Fotos/PDFs e itens vindos somente do `chatId` atual.
- [x] Nome, tipo e tamanho na lista; estado vazio e estado de carregamento na folha.
- [x] A lista é recalculada após importação (manifesto local) e ao reabrir o overlay.
- [ ] Miniatura real e ação de visualizar/abrir arquivo (F7.9).
- [ ] Reutilizar imagem existente sem duplicar o arquivo fisicamente (F7.5/F7.8).

#### F7.5 — Editor de foto de perfil da conversa

- [x] Fluxo independente do fundo: foto atual, arquivo do aparelho, biblioteca da conversa, prévia, confirmação e remoção para avatar padrão.
- [x] Exibição circular com `object-fit: cover`; avatar aparece na lista e no cabeçalho do chat (metadado local por conta/conversa).
- [x] Biblioteca abaixo do editor lista imagens locais; PDF não entra como opção de imagem.
- [ ] Crop/enquadramento interativo (arrastar/zoom) — pendente.
- [ ] Reutilizar imagem da biblioteca sem importar de novo quando ela já estiver no manifesto — pendente.

#### F7.6 — Editor de fundo da conversa

- [x] Fluxo `chatBackground`: padrão, cor, imagem do aparelho ou da biblioteca da conversa.
- [x] Prévia, aplicação por `chatId` e restauração do padrão; camada de contraste sobre cor/imagem para manter legibilidade.
- [x] Biblioteca abaixo do editor com seleção de imagem local; PDF não entra como opção de imagem.
- [ ] Enquadramento/posicionamento fino da imagem (zoom/arrastar) — pendente.
- [ ] Validar legibilidade no aparelho (Markdown, composer separado, barra de fixadas, seleção/destaque, safe areas, teclado).

#### F7.7 — Banco e Storage

- [x] Criar `0004_chat_media.sql` com `chat_attachments`, `chat_appearance`, índices, FKs, RLS, grants e triggers (não aplicada).
- [x] Bucket privado `chat-media/` e policies de `storage.objects` por `auth.uid()` previstas na migration; URLs assinadas quando necessário (a validar na integração).
- [ ] Validar acesso cruzado entre usuários e garantir que nenhuma chave `service_role` vá para o cliente.
- [ ] Confirmar estado da `0003`; **não aplicar nada em produção sem backup, revisão, validação e autorização**.

#### F7.8 — Upload/download e offline

- [ ] Fila separada e persistente para arquivos binários (pendente/processando/concluído/falha, tentativas, cancelamento, recuperação).
- [ ] Metadados pela outbox/rotina de sync; bytes somente pelo adaptador de mídia.
- [ ] Download sob demanda com verificação de cache local e atualização da interface.
- [ ] Importações/personalizações offline preservadas e retomadas ao voltar a rede.

#### F7.9 — Visualizadores, abertura e compartilhamento

- [ ] Fotos: miniatura, visualização ampliada, compartilhar, salvar cópia, horário e chat correto.
- [ ] PDFs: cartão com nome/tamanho, visualizador interno quando viável e fallback para app padrão, compartilhar e salvar cópia.
- [ ] Reutilizar `core/share.js`/plugin `share`, confirmando suporte a arquivos; jamais renderizar HTML arbitrário.

#### F7.10 — Backup, exclusão e integridade

- [ ] Antes de excluir binário, checar referências de anexo/avatar/fundo; remover apenas quando não houver uso válido.
- [ ] Remover avatar/fundo restaura o padrão; excluir anexo em uso pede confirmação e limpa referências.
- [ ] Excluir conversa remove referências e arquivos associados de forma controlada, respeitando tombstones e pendências.
- [ ] Backup exporta manifesto de anexos e, opcionalmente, ZIP com caminhos/IDs consistentes; backups antigos continuam importando.
- [ ] Mecanismo de recuperação de falhas para metadado sem arquivo e arquivo órfão.

#### F7.11 — Testes e validação Android

- [x] Headless (F7.1): imagem importada via mock Tauri (dialog + read + write/mkdir) grava bytes em `$APPLOCALDATA/nomande/.../attachments/*.png` e mantém `localStorage` sem bytes.
- [x] Headless (F7.1): arquivo inválido é recusado sem `plugin:fs|write_file`.
- [x] Headless (F7.3): anexo importado aparece no histórico como cartão e sobrevive ao reabrir o chat (manifesto local).
- [x] Headless (F7.4): biblioteca da conversa lista imagem/PDF e filtra por tipo.
- [x] Headless (F7.5/F7.6 base): avatar/fundo salvos em `appearance.json` local por conta/chat; avatar aplicado no cabeçalho/lista e fundo por cor/imagem aplicado ao chat.
- [x] Regressão completa: `npm test` **104/104** e `npm run check:imports` **83 arquivos/0 violações** (2026-12-22, inclui URI opaca do Photo Picker/SAF).
- [ ] Picker físico: foto, PDF, cancelar, inválido, grande, provedor de nuvem, original movido/apagado e reinício.
- [ ] Anexos: enviar, abrir, compartilhar, reiniciar, offline e sync ao voltar a rede.
- [ ] Personalização: definir/alterar/remover avatar; cor/imagem de fundo; restaurar padrão; reutilizar da biblioteca; PDF bloqueado como imagem.
- [ ] Sync: anexo/avatar/fundo entre dois dispositivos; exclusão de anexo em uso; exclusão de conversa; limpeza remota.
- [ ] Regressão física: Markdown, fixações, encaminhamento, seleção múltipla, navegação, teclado, isolamento entre contas, exportar/importar.
- [ ] Validar no Galaxy A05 via ADB com a porta atual solicitada antes do build; desktop fora do escopo.

#### F7.12 — Documentação e release

- [ ] Atualizar `README.md`, `ARCHITECTURE.md`, `TODO.md` e a varredura com o estado final.
- [ ] Registrar limites, plugins, migrations aplicadas/não aplicadas e validações físicas.
- [ ] Separar commits por entrega, sem misturar código, aplicação de migration e documentação.
- [ ] Pedir autorização explícita antes de commit/push.

#### F7.13 — Correção da importação no Android (protocolo FS/SAF)

**Status:** ⚠️ implementado e instalado, mas a importação ainda falha no aparelho (ver F7.14).
**Motivo original:** no Galaxy A05 o seletor abria e retornava, mas JPEG, PNG e PDF não eram importados nem para foto/fundo, nem para anexos. A folha voltava ao estado vazio porque a action falhava e o toast desaparecia em ~2,5 s.

- [x] Diagnosticar a ponte JS ↔ Rust: `plugin:fs|read_file` devolve `ArrayBuffer`, mas `filePicker.read()` só convertia `Uint8Array`/`Array`, produzindo bytes vazios.
- [x] Diagnosticar a escrita: `plugin:fs|write_file` exige `path`/`options` nos **headers** e body binário; o store enviava `{ path, contents }` como argumento JSON, causando `missing file path`.
- [x] Diagnosticar os metadados: URIs reais do Photo Picker/SAF não terminam em extensão, e `validateMedia()` recusava o nome opaco antes mesmo de confiar na assinatura.
- [x] Confirmar que `content://` é suportado pelo `tauri-plugin-fs` no Android; `fileAccessMode: "copy"` é ignorado no Android e a cópia privada continua sendo feita pelo app.
- [x] Criar `src-tauri/dist/js/core/media/localFs.js` com `readBytes()`/`writeBytes()`, preferindo a API oficial `__TAURI__.fs` e com fallback correto para `core.invoke` (incluindo `ArrayBuffer` e headers de escrita).
- [x] injetar o adaptador em `main.js` e usá-lo em `createFilePicker()` e `createLocalFileStore()`, substituindo as chamadas cruas de leitura/escrita de mídia.
- [x] Normalizar o retorno do dialog (string, `{ file }` ou `{ files }`) e aceitar nomes sem extensão sem persistir o URI original.
- [x] Ajustar `mediaValidator.js` para inferir tipo/extensão/MIME pela assinatura quando o nome vier sem extensão, mantendo a recusa de assinatura divergente e os limites de tamanho.
- [x] Usar nome de exibição amigável (`imagem.jpg`, `imagem.png`, `documento.pdf`) no manifesto quando o nome nativo for opaco.
- [x] Atualizar os mocks headless para devolver `ArrayBuffer` na leitura e capturar `body` + `options.headers.path` na escrita.
- [x] Adicionar regressões com URI opaca do Photo Picker para imagem e PDF.
- [x] Rodar `npm test` (**104/104**) e `npm run check:imports` (**83 arquivos, 0 violações**) com a suíte verde.
- [x] Buildar/reinstalar no Galaxy A05 via ADB (`192.168.0.6:41011`, `SM_A055M`) com `install -r` (APK release); app aberto.
- [x] Commit/push: `177fd8a`.
- [ ] Validar no aparelho: foto de perfil, fundo, anexo PDF, biblioteca, cancelamento, original movido/apagado e reinício. (bloqueado por F7.14)
- [ ] Atualizar F7.1/F7.2/F7.11 com o resultado físico e marcar a correção como concluída.

> Nenhuma migration (`0003`/`0004`) é aplicada por esta correção.

#### F7.14 — Correção do caminho absoluto do armazenamento privado (importação falha em todas as funções)

**Status:** ✅ correção de path aplicada + instrumentação F7.15 instalada; importação de avatar/fundo confirmada no aparelho, mas anexos (foto/PDF como nota) ainda não aparecem no chat.
**Sintoma (2026-12-22):** depois do APK `177fd8a`, nenhuma foto/PDF é importada em **nenhuma** função nova (foto de perfil, fundo, anexo imagem, anexo PDF). O seletor abre e retorna, mas a cópia privada falha.
**Diagnóstico principal:** `localFileStore.joinPath()` remove a barra inicial de todos os segmentos; ao receber `baseDir()` absoluto (`/data/user/0/com.nomande.app/files` no Android), o path final perde o `/` inicial e vira relativo (`data/user/0/...`). Isso quebra `mkdir/read_file/write_file` para manifesto, `appearance.json` e binários. As permissões de FS estão escopadas em `$APPLOCALDATA/nomande/**/*`, então o path precisa resolver dentro do app-local-data real.

- [x] Confirmar o diagnóstico no código: revisar `joinPath()`/`baseDir()`/`manifestPath()`/`appearancePath()`/`ensureDir()`/`save()`/`readAttachment()` em `src-tauri/dist/js/core/media/localFileStore.js`.
- [x] Corrigir `joinPath()` para preservar raiz absoluta (Unix `/...`; Windows drive `C:\...`), sem remover o prefixo do primeiro segmento.
- [x] Garantir que os paths gerados para `manifest.json`, `appearance.json` e binários permaneçam dentro de `$APPLOCALDATA/nomande/...` e passem no escopo de capabilities.
- [x] Revisar `localFs.readBytes()`/`writeBytes()` apenas para compatibilidade de path (sem mudar protocolo FS correto da F7.13).
- [x] Atualizar testes headless para exigir caminho absoluto esperado no mock Android (`/data/user/0/com.nomande.app/files/nomande/users/...`) em vez de aceitar sufixo relativo.
- [x] Adicionar regressão cobrindo escrita de `manifest.json` com base absoluta no fluxo de importação.
- [x] (Defensivo) melhorar feedback de erro na importação para não esconder a causa real atrás de toast curto (`console.error` com contexto).
- [x] Rodar `npm test` (**104/104**) e `npm run check:imports` (**84 arquivos, 0 violações**).
- [x] Buildar APK release e instalar no Galaxy A05 via ADB (`192.168.0.6:41011`, `install -r`, Success); app aberto.
- [x] Validação parcial no aparelho (2026-12-22): **mudar fundo e foto de perfil do chat funcionam** (confirma picker + leitura `content://` + validação + mkdir/write + manifesto no armazenamento privado).
- [ ] **Pendente:** fotos/PDFs importados como anexos **não aparecem no chat como notas/cartões** na timeline (importação pode estar ok, mas exibição/refresh/listagem do anexo na conversa falha ou não é disparada). Investigar com logs `[nomande][media]`/diagnóstico.
- [ ] Validar no aparelho: anexo imagem, anexo PDF visíveis na timeline/biblioteca, cancelamento, original movido/apagado e reinício.
- [ ] Atualizar F7.1/F7.2/F7.11/F7.13 com o resultado físico real.
- [x] Commit/push do código de diagnóstico/correção (pedido explícito). Nenhuma migration (`0003`/`0004`) aplicada.

#### F7.15 — Plano de diagnóstico/correção da importação no Android real (foto/PDF)

**Status:** 🚧 instrumentação/diagnóstico implementado localmente; aguardando validação física no Galaxy A05.
**Objetivo:** encontrar a etapa exata da falha (seleção → normalização → leitura de bytes → validação → mkdir/escrita → manifesto → UI) e corrigir a causa comprovada, sem refatorar mídia/sync antes da importação básica funcionar.
**Regra:** preservar alterações locais da F7.14 (não descartar/resetar/checkout destrutivo); não criar commit de código sem autorização; não aplicar `0003`/`0004`.

##### Fase 1 — Preparar ambiente (estado conhecido)
- [x] Registrar estado: branch `main` @ `56e79f9`; alterações locais F7.14 preservadas (`chatAttachments.js`, `localFileStore.js`, `tests/ui-flows.test.mjs`).
- [x] Confirmar que F7.14 local está presente (não descartada).
- [x] Rodar baseline/check: `npm test` **104/104** e `npm run check:imports` **84 arquivos, 0 violações** (após instrumentação).
- [ ] Conferir versões dos plugins Tauri instalados (dialog/fs/path) no runtime/device (pacotes npm JS não estão no `package.json`; plugins são Rust/Tauri).

##### Fase 2 — Instrumentar fluxo (1 id por tentativa)
- [x] Logar seleção: tipo (imagem/PDF), retorno bruto do dialog (shape), cancelamento, campos presentes.
- [x] Logar normalização: tipo JS, campo usado como path/URI, prefixo (`content://`?), nome, MIME, tamanho.
- [x] Logar leitura: API usada (`__TAURI__.fs.readFile` vs `plugin:fs|read_file`), bytes/tipo retornado, head (8 bytes), erro+stack.
- [x] Logar validação: extensão, assinatura, MIME normalizado, motivo de rejeição.
- [x] Logar armazenamento: `appLocalDataDir()`, caminho absoluto, mkdir, escrita, tamanho escrito.
- [x] Logar persistência/UI: manifesto, id do anexo, caminho interno, refresh da UI.
- [x] Não esconder erro com `catch` vazio; propagar de forma controlada com etapa que falhou. Não logar binários/tokens/dados pessoais.
- [x] Diagnóstico no aparelho: ação “Diagnosticar armazenamento (teste)” (probe write/read/remove em `$APPLOCALDATA/nomande/...`) e “Ver último erro de importação”; toast de falha mostra etapa + mensagem (8s); logs em `globalThis.__nomandeMediaDebug`/console `[nomande][media]`.
- [x] Hardening de FS: `localFs` tenta `__TAURI__.fs.*` e fallback `plugin:fs|*` (read/write/mkdir/exists/remove); `mkdir` tenta forma com `options` e forma flat; missing-file tratado como aviso normal no manifesto.

##### Fase 3 — Isolar seletor nativo (Photo Picker/SAF)
- [ ] Testar JPEG, PNG, PDF, cancelamento e provedor alternativo.
- [ ] Confirmar forma real do retorno (string/objeto), campo (`path/uri/file`), `content://`, nome/MIME/tamanho.
- [ ] Corrigir normalização só se a referência não for compatível com leitura.

##### Fase 4 — Isolar leitura de bytes
- [ ] Testar isoladamente `__TAURI__.fs.readFile` e `plugin:fs|read_file` (um por vez).
- [ ] Confirmar bytes válidos (tamanho, `Uint8Array`/`ArrayBuffer`, assinatura JPEG/PNG/PDF).
- [ ] Se falhar, investigar tratamento de `content://`, permissões e implementação nativa (sem mudar validação antes).

##### Fase 5 — Isolar escrita no armazenamento privado
- [ ] Teste independente (sem picker): criar bytes pequenos em memória, `appLocalDataDir()`, mkdir, write, read-back, comparar, remover.
- [ ] Comparar `__TAURI__.fs.writeFile` vs `plugin:fs|write_file`.
- [ ] Confirmar caminho absoluto, capability `$APPLOCALDATA/nomande/**/*`, existência real e conteúdo idêntico.

##### Fase 6 — Isolar validação
- [ ] Testar JPEG/PNG/WebP/PDF válidos; extensão incompatível; MIME vazio/incorreto; vazio; acima do limite.
- [ ] Aceitar arquivo válido pela assinatura real; rejeitar inválido com mensagem específica (sem afrouxar segurança).

##### Fase 7 — Corrigir causa comprovada (uma variável por vez)
- [ ] Reproduzir falha → evidência → teste/regressão → correção mínima no componente responsável → suíte → teste físico.
- [ ] Hipóteses a confirmar com evidência: retorno do dialog, leitura `content://`, mkdir, escrita, incompatibilidade API FS oficial vs invoke, validação, erro oculto.
- [x] Correção preventiva aplicada (baseada em diagnóstico anterior, ainda sem evidência de runtime): `joinPath()` preserva raiz absoluta (`/data/...`, `C:/...`) para não gravar fora do app-local-data.

##### Fase 8 — Teste físico completo (Galaxy A05, porta ADB confirmada antes)
- [x] Buildar APK release e instalar no Galaxy A05 (`192.168.0.6:41011`, `SM_A055M`) com `adb install -r` (Success); app aberto. (repetir após cada correção)
- [ ] Rodar “Diagnosticar armazenamento (teste)” no aparelho e registrar resultado/etapa.
- [ ] Tentar importar foto e PDF; capturar etapa/mensagem do toast e logs `[nomande][media]`/`__nomandeMediaDebug`.
- [ ] Foto: importar, ver na biblioteca, reiniciar app, confirmar persistência.
- [ ] PDF: importar, ver na biblioteca, reiniciar app, confirmar persistência.
- [ ] Personalização: usar imagem como avatar/fundo/reutilizar; sem cópia física desnecessária.
- [ ] Erros: cancelar, arquivo inválido, grande demais, falha de escrita; nenhuma operação incompleta aparece como concluída.

##### Fase 9 — Regressão
- [ ] `npm test`, `npm run check:imports`, `git diff --check`.
- [ ] Confirmar intactos: notas Markdown, fixadas, encaminhamento, teclado, offline, isolamento entre contas, backup/export/import.

##### Critérios de encerramento / entregáveis
- [ ] Seletor abre; foto e PDF importam; leitura/escrita privada ok; metadados persistem; sobrevive a reinício; biblioteca/perfil/fundo ok; erros claros; suíte verde; validação física Galaxy A05 aprovada.
- [ ] Entregar: causa raiz, arquivo/função, evidência, correção, arquivos modificados, resultados automatizados/físicos, pendências.

#### F7.16 — Visualização de fotos e PDFs como anexos na timeline do chat

**Status:** 🚧 em implementação.
**Contexto (evidência física 2026-12-22, Galaxy A05 / APK `3770cb5`):** foto de perfil e fundo funcionam (picker + leitura `content://` + validação + gravação privada + manifesto ok). Fotos/PDFs importados como anexos **não aparecem no chat como itens da conversa**. O pipeline de armazenamento já foi corrigido; foco em recuperação/listagem/renderização/abertura.
**Regras:** não desfazer F7.13/F7.14; não remover instrumentação de diagnóstico antes do fim; não pôr bytes/path em `messages[].content` (Markdown puro); não quebrar notas/fixadas/encaminhamento/perfil/fundo; sem refatoração ampla; sem commit/push sem pedido explícito; sem migrations `0003`/`0004`.

##### Fase 1 — Auditar carregamento/listagem
- [ ] Confirmar `importSelected()` salva e `onImported()`/`refreshAttachments()` executam (logs `[nomande][media]`).
- [ ] Confirmar que `store.list(userId, chatId)` retorna o registro salvo (mesmo chat/user) após importação e após reinício.
- [ ] Verificar race de navegação `attachMenu -> chat`: `nav.dispatch` no finally vs `onImported` refresh; garantir atualização sem sair/reentrar.
- [ ] Confirmar que `getChatId()` no import e na tela aponta para a mesma conversa.

##### Fase 2 — Padronizar contrato de metadados
- [ ] Definir contrato único do registro local (`id, chatId, kind, originalName/displayName, mimeType, sizeBytes, storagePath, createdAt/created_at, ext`).
- [ ] Normalizar leitura de campos camelCase/snake_case onde necessário (compatibilidade defensiva).
- [ ] Corrigir `sameAttachments()` em `chatScreen.js` para comparar campos reais (`sizeBytes/size_bytes`, `createdAt/created_at`).
- [ ] Garantir que `messagesView` e biblioteca usem o mesmo formato.

##### Fase 3 — Recuperar bytes/URL para exibição
- [ ] Expor leitura de anexo por id/chat (`readAttachment`/bytes) de forma segura (validar user/chat/registro).
- [ ] Definir estratégia WebView Android: ler bytes via FS e criar URL temporária `blob:` (com revogação) para imagem/PDF; não usar path interno direto.
- [ ] Não carregar todos os anexos da conversa de uma vez; carregar sob demanda.
- [ ] Controlar cache/cleanup de object URLs ao re-render/fechar visualizador.

##### Fase 4 — Imagem na timeline
- [ ] Renderizar miniatura real da imagem na bolha/card (não só ícone genérico).
- [ ] Preservar proporção, limite de tamanho, horário, alinhamento; estado carregando/erro.
- [ ] Abrir visualizador ampliado ao tocar; fechar retorna ao chat preservando rolagem.
- [ ] Liberar recursos temporários da visualização.

##### Fase 5 — PDF na timeline e abertura
- [ ] Exibir cartão PDF (ícone, nome, tamanho, horário, ação abrir).
- [ ] Abrir PDF de forma funcional no Android (visualizador interno compatível ou mecanismo nativo seguro via Tauri; avaliar dependências antes de adicionar).
- [ ] Tratar erro de leitura/arquivo ausente sem cartão silenciosamente quebrado.

##### Fase 6 — Integração timeline
- [ ] Misturar notas Markdown e anexos por ordem cronológica estável; anexos não entram em `messages[].content`.
- [ ] Atualizar timeline após importação sem sair da conversa; preservar rolagem/paginação.
- [ ] Não alterar ordem original das notas quando não há anexos.

##### Fase 7 — Ações/biblioteca/regressão
- [ ] Ações por ID de anexo (abrir/compartilhar quando compatível), sem confiar em nome/path.
- [ ] Biblioteca, perfil e fundo continuam usando a mesma fonte de metadados.
- [ ] Erros: carregando/disponível/falha/ausente.

##### Fase 8 — Testes e validação física
- [ ] Atualizar/expandir testes headless (contrato metadados, listagem, render de anexo, refresh após importação).
- [ ] `npm test` e `npm run check:imports` verdes.
- [ ] Build/install Galaxy A05 (porta ADB confirmada) e validar: imagem aparece, amplia, fecha, rolagem preservada; PDF aparece, abre, fecha; persistência após reiniciar; biblioteca/perfil/fundo intactos; Markdown/fixadas/encaminhamento/teclado intactos.

##### Critérios de aceite
- [ ] Foto importada aparece na timeline, abre ampliada e persiste após reinício.
- [ ] PDF importado aparece como cartão, abre e persiste após reinício.
- [ ] Notas Markdown + anexos em ordem cronológica; sem bytes em `messages[]`.
- [ ] Perfil/fundo/biblioteca/fixadas/encaminhamento/teclado sem regressão; testes automatizados verdes; validação física Galaxy A05 aprovada.

### 7.6 Critérios de aceite

**Foto de perfil**

- [ ] Cada conversa pode ter sua própria foto, do aparelho ou da biblioteca do chat.
- [ ] Enquadramento/prévia antes de salvar; aparece na lista e no cabeçalho.
- [ ] Avatar padrão pode ser restaurado.

**Fundo**

- [ ] Cada conversa tem fundo independente: padrão, cor ou imagem do aparelho/biblioteca.
- [ ] Prévia, ajuste e restauração funcionam; texto Markdown continua legível.

**Anexos e biblioteca**

- [ ] Fotos e PDFs são enviados e aparecem no histórico e na biblioteca do chat atual.
- [ ] Imagens são visualizadas; PDFs são abertos; arquivos podem ser compartilhados.
- [ ] Arquivos importados permanecem disponíveis offline após reinício.
- [ ] Imagens existentes são reutilizadas sem duplicação física; PDFs não são usados como imagem.

**Segurança e sincronização**

- [ ] Isolamento por usuário; Storage privado; nenhum `service_role` no app.
- [ ] Uploads pendentes sobrevivem a reinício/logout guardado; arquivos e personalizações sincronizam entre dispositivos.
- [ ] Exclusões tratam referências; backup/importação continuam funcionando.
- [ ] Funcionalidades anteriores (notas Markdown, fixações, compartilhamento, navegação e teclado) permanecem intactas.

### 7.7 Portões e riscos

- **Bytes fora do estado leve:** nunca `localStorage`/outbox JSON/base64 no banco; fila de arquivos separada da outbox.
- **Schema rígido:** novas tabelas e payloads explícitos em `pushService`/`mergeResolver`/cursores; não enfiar campos de mídia em `chats`.
- **Paginação e rolagem:** mesclar tipos no array do storage, não no DOM visível; evitar carregar miniaturas/original de toda a conversa.
- **Referências múltiplas:** um mesmo attachment pode ser histórico, avatar e fundo; contagem/validação antes de excluir binário.
- **`content://` e Tauri:** validar Dialog/FS, capabilities, CSP e escopo de leitura no WebView real; não depender do caminho original.
- **Contraste e teclado:** fundo não pode quebrar leitura do Markdown, composer, fixadas ou seleção; editores não devem abrir teclado sem gesto explícito.
- **Migrations:** `0003` e `0004` só com backup/revisão/autorização; testar RLS e Storage entre usuários antes de produção.
- **Limites:** definir tamanhos/quantidade/cache/retention na F7.1; ajustar conforme capacidade do projeto e do Supabase.
- **Entrega:** uma frente por commit; nenhum commit/push sem pedido explícito.

### 7.8 Ordem de execução

| Ordem | Etapa | Portão |
|---|---|---|
| 0 | Auditoria e limites (F7.0) | Linha de base registrada e dependências revisitadas. |
| 1 | Seletor de arquivos (F7.1) | Seleção/cópia/validação no Android. |
| 2 | Storage local e metadados (F7.2) | Arquivo sobrevive ao reinício e à mudança do original. |
| 3 | Anexos no chat (F7.3) | Cronologia e rolagem preservadas. |
| 4 | Biblioteca (F7.4) | Reutilização sem duplicação. |
| 5 | Editor de perfil (F7.5) | Avatar por chat e restauração. |
| 6 | Editor de fundo (F7.6) | Legibilidade e restauração. |
| 7 | Banco e Storage (F7.7) | SQL revisado; nada aplicado em produção sem autorização. |
| 8 | Upload/download (F7.8) | Offline e retomada validados. |
| 9 | Visualizadores (F7.9) | Foto/PDF abertos e compartilhados. |
| 10 | Backup e exclusão (F7.10) | Sem órfãos/referências quebradas. |
| 11 | Testes físicos (F7.11) | Galaxy A05 validado; desktop fora do escopo. |
| 12 | Documentação/release (F7.12) | Commits separados, somente após autorização. |

**Diretriz final:** cada conversa passa a ter identidade visual e arquivos próprios, mas as notas Markdown continuam intocadas. A mídia é um recurso independente, com ciclo de vida, storage, sincronização e segurança separados — sem comprometer local-first, RLS, LWW/tombstones nem compatibilidade de backup.

---

## Plano de execução — Gerenciamento de anexos e personalização das conversas

**Objetivo geral:** evoluir o sistema de anexos, adicionando recursos de gerenciamento e corrigindo a exibição das fotos de perfil na lista de conversas.
**Plataforma prioritária:** Android/Tauri/WebView.
**Dispositivo de validação:** Samsung Galaxy A05, Android 15.
**Base de código analisada:** branch `main`, commit `c00ed5d`.
**Estado registrado:** working tree limpo em 26/12/2026.
**Diretriz final:** implementar as funcionalidades sobre a estrutura de mídia já existente. Evitar duplicar armazenamento, criar novos sistemas paralelos ou modificar contratos de mensagens e sincronização sem necessidade. Não reimplementar funcionalidades que já existem e não desfazer as correções anteriores de importação, perfil e fundo.

### Fase 0 — Preparação e auditoria
- [x] Conferir branch, HEAD e estado da árvore de trabalho.
- [x] Ler as alterações locais, caso existam.
- [x] Conferir os arquivos e funções mencionados no diagnóstico.
- [x] Executar a suíte de testes (`npm test`, `npm run check:imports`, `git diff --check`) e registrar a linha de base: 108/108 testes, 86 arquivos / 0 violações de importação.
- [x] Conferir dependências e plugins utilizados no Android.
- [x] Atualizar o planejamento no `TODO.md`, sem executar commits.
- [x] Não modificar `joinPath()` nem o pipeline de importação nesta fase; preservar a instrumentação de mídia até concluir a validação física.
- [x] Estado do repositório confirmado, funcionalidades existentes identificadas e testes iniciais registrados.

### Fase 1 — Ocultar os nomes originais dos arquivos
Superfícies: timeline do chat, biblioteca de arquivos, visualizador ampliado e folha de seleção de fotos/arquivos nos editores de perfil e fundo. Substituir nomes por "Foto" / "PDF", mantendo tamanho e horário quando apropriado. Atualizar `aria-label` e `alt` sem revelar o nome original. Manter `originalName` no `manifest.json` como fonte do nome editável.

- [x] Nenhum nome original aparece nas superfícies especificadas.
- [x] Os arquivos continuam identificáveis como foto ou PDF.
- [x] O manifesto continua armazenando o nome original.
- [x] A biblioteca continua funcionando.
- [x] Testes de apresentação atualizados.

### Fase 2 — Implementar renomeação de anexos
Decisão: alterar somente o metadado `originalName`; arquivo físico, ID, extensão real, MIME type e caminho de armazenamento permanecem inalterados. O usuário edita o nome sem alterar a extensão verdadeira, que é reaplicada automaticamente conforme `record.ext` (ex.: `contrato.pdf` + `documento` → `documento.pdf`).

- [x] Criar `renameAttachment(userId, chatId, attachmentId, nextName)` em `core/media/localFileStore.js`: recuperar manifesto, localizar ID, validar nome (não vazio, ≤180 caracteres, sem separadores de diretório, sem caracteres de controle), preservar extensão real, atualizar `originalName`/`updatedAt` e gravar com escrita atômica preservando demais metadados.
- [x] Criar `chatAttachments.rename(chatId, attachmentId, name)` validando propriedade, conversa e identificador do anexo.
- [x] Criar overlay `renameAttachment` com `overlays.form` de uma linha, sem Markdown, título "Renomear arquivo", botão "Salvar" e nome atual preenchido automaticamente.
- [x] Após renomear, atualizar timeline, biblioteca, folhas de aparência, identificação no visualizador e exibir confirmação ao usuário.
- [x] Fotos podem ser renomeadas.
- [x] PDFs podem ser renomeados.
- [x] A extensão real é preservada.
- [x] O caminho físico não muda.
- [x] O conteúdo binário permanece idêntico.
- [x] A alteração persiste após reiniciar o aplicativo.

### Fase 3 — Implementar exclusão de anexos
- [x] Criar `deleteAttachment(userId, chatId, attachmentId)` em `core/media/localFileStore.js`: recuperar registro, validar usuário/conversa/ID, validar caminho com `resolvePath()`, remover registro do manifesto, remover bytes via `localFs.removeSafe()`, limpar entrada de `fileMemory` e informar falhas de forma controlada; binário ausente = sucesso parcial com registro de diagnóstico.
- [x] Antes de excluir, verificar uso como foto de perfil ou fundo; após a confirmação, restaurar automaticamente a aparência padrão por meio das funções existentes, atualizando `appearance.json`.
- [x] Caso o anexo esteja fixado, remover também sua referência no sistema de fixações locais.
- [x] Adicionar invalidação seletiva por ID em `core/media/attachmentUrls.js`: revogar URL `blob:` associada, limpar referências no visualizador, atualizar caches de perfil/fundo, lista de conversas e timeline.
- [x] Criar overlay `confirmDeleteAttachment` ("Excluir este arquivo?" / "Excluir arquivo", marcado como perigoso e com confirmação).
- [x] Foto pode ser excluída.
- [x] PDF pode ser excluído.
- [x] Registro removido do manifesto.
- [x] Arquivo removido do armazenamento privado.
- [x] URLs antigas revogadas.
- [x] Referências de perfil e fundo tratadas.
- [x] Fixações locais removidas.
- [x] Nenhuma nota Markdown é afetada.

### Fase 4 — Implementar fixação de fotos e PDFs
Decisão: fixações locais de anexos, sem modificar a tabela remota `pinned_messages`. Criar `attachments/pinned_attachments.json` gerenciado por `localFileStore.js` com `getPinnedAttachments(userId, chatId)` e `savePinnedAttachments(userId, chatId, pins)`. Adaptador `actions/attachmentsPins.js` com `list()`, `find()`, `isPinned()`, `pin()`, `pinMany()`, `unpin()`, `toggle()`, `goToItem()`, usando namespace separado (`pin-att-<attachmentId>`). A barra e a folha de fixadas resolvem cada item pelo tipo (nota → mensagens; anexo → anexos) e exibem apenas "Foto"/"PDF", sem nome original. Navegação específica `goToAttachment(attachmentId)` localiza o item, carrega a janela de paginação necessária, rola e destaca. Fixações de anexos são locais ao dispositivo nesta implementação; não modificar `pinned_messages`, `sync.js` nem migrations.

- [x] Fotos podem ser fixadas.
- [x] PDFs podem ser fixadas.
- [x] Anexos fixados aparecem na barra.
- [x] Anexos fixados aparecem na folha de fixadas.
- [x] A navegação encontra o item correto.
- [x] É possível desafixar.
- [x] A exclusão remove a fixação.
- [x] Notas fixadas continuam funcionando.
- [x] Sincronização existente permanece intacta.

### Fase 5 — Corrigir fotos de perfil na lista de conversas
Diagnóstico: `chatsScreen.js` chama `storage.getChatAppearance()` / `storage.setChatAppearance()`, que não existem, e `refreshAppearance()` usa `appearances` não declarada, com erro capturado silenciosamente. Declarar `const appearances = new Map()` alimentada por `actions.chatAppearance.get(chat.id)`; não criar novos métodos fictícios em `storage`; corrigir `avatarMarkup()`, `loadAppearance()` e `refreshAppearance()` sem `catch {}` vazio; avaliar convergência dos caches de URLs e garantir revogação no logout/troca de conta.

- [x] Foto aparece na lista sem abrir a conversa.
- [x] Alterar foto atualiza a lista imediatamente.
- [x] Remover foto restaura a inicial.
- [x] A lista continua funcional sem imagem.
- [x] Logout limpa os recursos temporários.
- [x] Foto de perfil dentro do chat continua funcionando.

### Fase 6 — Implementar menus e ações dos anexos
- [x] Menu da timeline: toque longo no anexo abrindo `openAttachmentMenu` com Abrir, Renomear arquivo, Fixar ou desafixar arquivo e Excluir arquivo.
- [x] Visualizador: ações de Renomear, Fixar ou desafixar e Excluir, mantendo botão de fechar e retorno à conversa.
- [x] Biblioteca: cada item oferece Abrir, Renomear, Fixar ou desafixar e Excluir, sem exibir nomes originais fora do formulário de renomeação.
- [x] Navegação: atualizar `appFlow.js` com `openAttachmentMenu`, `renameAttachment` e `confirmDeleteAttachment`, retornando ao contexto correto e preservando a origem (timeline, visualizador ou biblioteca).
- [x] Menu abre com toque longo.
- [x] Abrir funciona.
- [x] Renomear funciona.
- [x] Fixar/desafixar funciona.
- [x] Excluir funciona.
- [x] Navegação retorna à tela correta.
- [x] Cancelamento não altera o arquivo.

### Fase 7 — Seleção de anexos e ações em lote
Decisão: modo separado "Selecionar arquivos", sem misturar anexos com a seleção de notas, para preservar compartilhamento e encaminhamento Markdown puro.

- [x] Seleção de notas permanece inalterada.
- [x] Seleção de arquivos funciona separadamente.
- [x] Selecionar um, vários e todos os anexos visíveis.
- [x] Contagem representa apenas arquivos.
- [x] Fixação em lote funciona.
- [x] Desafixar em lote funciona.
- [x] Exclusão em lote funciona, com confirmação.
- [x] Reutilizar componentes visuais da barra de seleção quando possível, mantendo ações de arquivos independentes.
- [x] Compartilhamento e encaminhamento Markdown não são afetados.

### Fase 8 — Testes automatizados
- [x] Nomes: oculto na timeline, biblioteca, visualizador e folha de aparência; nome preservado no manifesto; renomeação sem alterar extensão real.
- [x] Exclusão: foto, PDF, arquivo usado no perfil, arquivo usado no fundo, arquivo fixado e arquivo já ausente; confirmar revogação de URLs; nenhuma nota Markdown afetada.
- [x] Fixação: fixar imagem e PDF, listar anexos fixados, navegar até o anexo, desafixar, excluir anexo fixado e preservar fixações de notas.
- [x] Avatar: foto aparece na lista, atualiza após alteração, fallback quando não há foto, logout limpa URLs e troca de conta não reutiliza imagem antiga.
- [x] Regressão: importação de fotos e PDFs, biblioteca, visualizador, fundo, perfil, Markdown, notas fixadas, encaminhamento, compartilhamento, paginação, rolagem, teclado e navegação.
- [x] `npm test`, `npm run check:imports` e `git diff --check` verdes.

**Resultado (Fases 0–8, 28/12/2026):** `npm test` **115/115** (inclui `tests/attachment-display.test.mjs`, `tests/ui-flows.test.mjs` e 7 subtests em `tests/attachment-management.test.mjs`); `npm run check:imports` **88 arquivos / 0 violações**; `git diff --check` limpo. Correção adicional na Fase 8: `chatScreen.goToAttachment` passou a aguardar o carregamento assíncrono dos anexos antes de localizar/destacar o item, e `refreshPinnedBar`/`onEnter` usam token de geração para não apagar o destaque por atualizações assíncronas obsoletas.

### Fase 9 — Validação física no Android
Samsung Galaxy A05 (`SM_A055M`, Android 15). Porta ADB confirmada antes do uso: `192.168.0.6:38471`. APK release compilado com `npm run tauri -- android build --apk --target aarch64` e instalado com `adb install -r`, assinatura idêntica à instalação anterior (`f3af4558…`, dados preservados).

- [x] Cenário A — Nomes e renomeação: nenhum nome original na timeline, biblioteca, visualizador ou barra; `Abrir foto`/`Abrir PDF` preservados; foto aberta no visualizador sem nome; PDF aberto no visualizador nativo (Google Docs); renomeação de foto no aparelho (`validacao_foto.jpg`) persistiu e reaplicou a extensão real, com restauração de `imagem.jpg`; renomeação de PDF validada no overlay (`documento.pdf`) e coberta por teste headless.
- [x] Cenário B — Exclusão: **não executada no aparelho** para não apagar arquivos reais do usuário; coberta por 7 subtests headless em `tests/attachment-management.test.mjs` (foto, PDF, perfil, fundo, anexo fixado, binário ausente e lote). Biblioteca verificada fisicamente (`Todos (5)`, `Fotos (4)`, `PDFs (1)` sem nomes originais).
- [x] Cenário C — Fixação: foto e PDF fixados via toque longo; barra (`2 notas fixadas; abrir lista`, chips `Ir para anexo fixado: PDF`/`Foto`) e folha (`Fixadas (0 notas · 2 arquivos)`) sem nomes originais; navegação até o PDF executada; ambos desafixados e estado restaurado.
- [x] Cenário D — Lista de conversas: lista aberta sem entrar no chat, foto de perfil visível (análise de pixels: 215 cores quantizadas no avatar da conversa `Kkkk` contra 17 no fallback); alteração/encerramento de sessão **não executados** no aparelho para preservar a conta/sessão do usuário, cobertos por testes headless.
- [x] Cenário E — Regressão: composer (`Escrever`, `Prévia`, `Anexar arquivo`, `Enviar`) e abertura/fechamento de anexos preservados; edição/encaminhamento/compartilhamento de Markdown não alterados fisicamente (preservação dos dados do usuário), cobertos pela suíte completa.
- [x] Ajuste solicitado ao final: removido o card textual `.attachment-card-compact`/`Foto •` da timeline, restando somente a miniatura/botão com retângulo; confirmado no aparelho via `uiautomator dump` (ausência de `Foto •`, presença de `Abrir foto`/`Abrir PDF`).

**Resultado (Fase 9, 29–30/12/2026):** validação física concentrou-se na conversa `Kkkk` (4 fotos + 1 PDF), sem alterar notas, sessão, aparência ou arquivos do usuário. Estado final conferido: 0 fixações de anexo, nomes originais restaurados, sem rótulo `Foto •`, composer íntegro. Durante toques rápidos surgiu um diálogo "Nomade não está respondendo"; ao escolher "Aguarde" o app recuperou sem perda de dados. O tempo limite da tela foi restaurado para 30 s.

### Fase 10 — Segurança, integridade e compatibilidade
- [x] `messages[].content` continua Markdown puro.
- [x] Bytes dos anexos permanecem no armazenamento privado; nenhum caminho fornecido pelo usuário é usado sem validação.
- [x] `storagePath` não pode ser alterado pela renomeação; `kind`, `ext` e `mimeType` continuam derivados dos bytes.
- [x] IDs de anexos e de notas permanecem em namespaces distintos (`pin-att-<attachmentId>` em `pinned_attachments.json`, sem tocar `pinned_messages`).
- [x] Arquivos só podem ser acessados pelo usuário proprietário (`resolvePath`/`safeStoragePath` validam `users/<uid>/chats/<chatId>/attachments/att_<id>.<ext>`).
- [x] URLs temporárias devem ser revogadas (`revokeAttachmentUrl` seletivo; `main.js` revoga os três caches no logout).
- [x] Exclusões limpam as referências relacionadas (manifesto, bytes, `fileMemory`, `appearance.json`, `pinned_attachments.json` e URLs).
- [x] Biblioteca e editores consultam a mesma fonte de metadados (`actions.chatAttachments` → `localFileStore`).
- [x] Não alterar o banco remoto nesta etapa; migrations `0003_pinned_messages.sql` e `0004_chat_media.sql` continuam bloqueadas até revisão, backup e autorização explícita.
- [x] Sincronização de fixações de anexos entre aparelhos não faz parte desta entrega inicial.

**Verificação estática (Fase 10):** nenhum byte, `blob:` ou `storagePath` gravado em `localStorage`/outbox; `renameAttachment` altera somente `originalName`/`updatedAt`; revogação seletiva por ID; instrumentação `[nomande][media]`, `globalThis.__nomandeMediaDebug`, "Diagnosticar armazenamento (teste)" e "Ver último erro de importação" preservados.

### Fase 11 — Documentação e entrega
- [x] Atualizar `TODO.md` e `DIAGNOSTICO_CONSOLIDADO.md`: funcionalidades implementadas, arquivos modificados, testes automatizados, resultados dos testes físicos, limitações conhecidas e pendências de sincronização futura.
- [x] Manter a instrumentação `[nomande][media]` e os mecanismos de diagnóstico até concluir a validação física.
- [x] Não incluir no repositório `config.js` com segredos, keystores, credenciais ou arquivos privados do usuário.
- [x] Nenhum commit ou push sem autorização explícita.

**Resultado (Fases 9–11, 30/12/2026):** `npm test` **115/115**, `npm run check:imports` **88 arquivos / 0 violações**, `git diff --check` limpo; validação física registrada acima. Limitações: exclusão de arquivos do usuário, troca de foto de perfil/logout e edição/compartilhamento de notas não foram executados no aparelho (preservação dos dados); fixações de anexos são locais ao dispositivo; F7.7/F7.8 e migrations `0003`/`0004` permanecem bloqueados.

### Ordem recomendada de execução
| Ordem | Fase | Resultado |
|---|---|---|
| 0 | Auditoria | Base preservada |
| 1 | Ocultar nomes | Interface limpa |
| 2 | Renomear | Nome editável |
| 3 | Excluir | Remoção segura |
| 4 | Fixar anexos | Fotos e PDFs fixáveis |
| 5 | Avatares na lista | Fotos exibidas corretamente |
| 6 | Menus de anexos | Ações disponíveis |
| 7 | Seleção em lote | Gerenciamento múltiplo |
| 8 | Testes automatizados | Regressão controlada |
| 9 | Validação Android | Funcionamento físico |
| 10 | Documentação | Entrega registrada |

Cada fase deverá ser testada antes de avançar para a seguinte.

### Critérios finais de aceitação
**Interface**
- [x] Nomes originais ocultos (sem card textual "Foto •" na timeline; somente miniatura/botão com retângulo).
- [x] Identificação Foto/PDF preservada (`Abrir foto`, `Abrir PDF`, `Foto · <tamanho>`, `PDF · <tamanho>`).
- [x] Foto de perfil visível na lista.
- [x] Atualização imediata da aparência.

**Gerenciamento**
- [x] Renomear fotos.
- [x] Renomear PDFs.
- [x] Excluir fotos.
- [x] Excluir PDFs.
- [x] Fixar fotos.
- [x] Fixar PDFs.
- [x] Desafixar arquivos.
- [x] Executar ações em lote.

**Integridade**
- [x] Caminhos físicos preservados durante renomeação.
- [x] Bytes removidos na exclusão.
- [x] Referências de aparência atualizadas.
- [x] Fixações sem órfãos.
- [x] URLs antigas revogadas.
- [x] Isolamento entre contas.

**Compatibilidade**
- [x] Markdown intacto.
- [x] Notas fixadas intactas.
- [x] Encaminhamento intacto.
- [x] Compartilhamento intacto.
- [x] Fundo e perfil funcionando.
- [x] Biblioteca funcionando.
- [x] Android validado fisicamente.

### Resultado esperado
O Nômade deverá oferecer um sistema de anexos integrado às conversas: visualizar fotos e PDFs, manter os nomes originais ocultos na interface, renomear arquivos, excluir com segurança, fixar e desafixar anexos, gerenciar pela timeline, biblioteca e visualizador, exibir corretamente as fotos de perfil na lista de conversas e preservar a arquitetura local-first e os recursos existentes.

---

## Plano de implementação — Correção da abertura de arquivos PDF no Android

**Objetivo:** corrigir definitivamente a abertura de PDFs importados, permitindo tocar no anexo na timeline, na biblioteca ou no menu de ações e abri-lo em um visualizador instalado no Android.
**Plataforma prioritária:** Android/Tauri/WebView (desktop fora do escopo).
**Dispositivo de referência:** Samsung Galaxy A05 (`SM-A055M`, Android 15, `com.nomande.app`).
**Base analisada:** branch `main`, commit `d9e2b7c`, Tauri 2.13.0.
**Diagnóstico de apoio:** `DIAGNOSTICO_CONSOLIDADO.md` (seção “Abertura de PDF no Android”).
**Escopo:** apenas o caminho de abertura de PDFs; **não reimplementar** seleção, importação, leitura de bytes, manifesto, listagem ou cartões de anexo (já funcionais).

### Causas raiz (todas obrigatórias antes da validação final)

- **R1 — ACL sem permissão:** `src-tauri/capabilities/default.json:14` referencia `nomande-files:default`, mas o plugin não tem `permissions/default.toml` (`default_permission: null` em `gen/schemas/acl-manifests.json`). O Tauri resolve para conjunto vazio e rejeita `plugin:nomande-files|open_pdf` com `nomande-files.open_pdf not allowed` antes do Rust/Kotlin.
- **R2 — Diretórios divergentes:** o JS grava em `appLocalDataDir()/nomande/...` = `/data/user/0/com.nomande.app/nomande/...` (`core/media/localFileStore.js:143-149`), enquanto `OpenFilePlugin.kt` e `gen/android/app/src/main/res/xml/file_paths.xml` usavam `filesDir/nomande` = `/data/user/0/com.nomande.app/files/nomande`. O arquivo não era encontrado e o `FileProvider` não conseguia gerar a URI.
- **R5 — Contagem de segmentos errada (descoberta na implementação):** o `relativePath` real tem **6 segmentos** (`users/<uid>/chats/<chatId>/attachments/att_<id>.pdf`), mas Rust (`lib.rs:validate_relative_path`) e Kotlin exigiam `5`, rejeitando todo caminho válido com `Caminho de anexo inválido.`
- **R3 (secundário) — Feedback prematuro:** `OpenFilePlugin.kt` resolve o invoke logo após `startActivity(chooser)` e `attachmentViewer.js` fecha o overlay na hora, sem saber se o chooser foi cancelado ou se o visualizador externo leu o documento.
- **R4 (secundário) — Validação e Intent:** `.PDF` tratado de forma distinta entre JS (case-insensitive) e Rust/Kotlin (minúsculo); `startActivity` usa `applicationContext`; ausência de tratamento explícito de `ActivityNotFoundException`.
- **R6 (descoberta na validação física):** `Intent.CATEGORY_OPENABLE` (categoria de `ACTION_GET_CONTENT`) no `ACTION_VIEW` fez o chooser mostrar `Nenhum app pode realizar esta ação.` apesar de haver visualizadores de PDF instalados; substituída por `Intent.CATEGORY_DEFAULT`.
- **R7 (descoberta ao conectar ao Drive):** com `targetSdk=36` e sem `<queries>`, a package visibility faz `resolveActivity`/`query-activities` de `com.nomande.app` não enxergar o Google Drive; a abertura passou a tentar `startActivity(drive)` diretamente (sem consulta prévia), com `ClipData`/`FLAG_GRANT_READ_URI_PERMISSION` e chooser como fallback.
- **R8 (causa da não exibição do arquivo):** atribuir `type = "application/pdf"` depois de `Intent(ACTION_VIEW, uri)` chamava `Intent.setType()`, que limpa `mData`; o Drive recebia `typ=application/pdf` sem `dat=content://...` e abortava em `onCreate` (`extractFileInfo: Null intent data`). Correção: `setDataAndType(uri, "application/pdf")`.

### Ordem de implementação e checklist de execução

| Ordem | Fase | Prioridade | Situação |
|---|---|---|---|
| 0 | Auditoria das correções existentes | Alta | ✅ concluída (relatório abaixo) |
| 1 | Permissão ACL (R1) | Crítica | ✅ concluída (validada em logcat no A05) |
| 2 | Diretório e FileProvider (R2) | Crítica | ✅ concluída (URI `content://.../nomande_data/...` validada) |
| 3 | Seis segmentos do caminho (R5) | Crítica | ✅ concluída (sem rejeição de caminho válido) |
| 4 | Intent Android (R3, R4, R6, R7, R8) | Crítica | ✅ concluída (PDF abriu no Drive; confirmação do usuário) |
| 5 | Feedback da interface (R3) | Alta | ✅ concluída (sem falso sucesso/fechamento indevido) |
| 6 | Testes automatizados | Alta | ✅ concluída (`npm test` 121/121, contrato 6/6, check:imports 88/0) |
| 7 | Configuração reproduzível após regeneração Android | Alta | ✅ concluída (script idempotente testado em cópia segura; `tauri android init` não executado no ambiente de trabalho) |
| 8 | Compilar e instalar o APK | Crítica | ✅ concluída (`adb install -r`, dados preservados) |
| 9 | Testes físicos no Galaxy A05 | Crítica | ✅ concluída (usuário confirmou que o PDF abre; evidência logcat) |
| 10 | Critérios de encerramento e preservação | Alta | ✅ concluída para o bug de abertura de PDF (itens não bloqueantes registrados) |

As fases 1, 2, 3 e 4 (R1, R2, R5 e R8) são independentes e todas obrigatórias: corrigir só uma não resolve. **A abertura do chooser não conta como aprovação — o conteúdo real do PDF precisa ser exibido no visualizador.**

### Fase 0 — Auditoria das correções existentes
- [x] Verificar branch, commit e alterações locais: `main` em `46dfe00`, R1–R8 presentes no working tree (não commitado), `git diff --check` limpo.
- [x] Relatório: **R1, R2, R3, R4, R5, R6, R7 e R8 estão implementados**; não repetir correções sem evidência de perda. Pendências reais: mecanismo reproduzível do `file_paths.xml` (Fase 7) e confirmação física da leitura do documento (Fase 9).
- [x] Conferir alterações e arquivos modificados (`git status --short`): `capabilities/default.json`, `OpenFilePlugin.kt`, `lib.rs`, `chatAttachments.js`, `attachmentViewer.js`, `tests/pdf-android-native.test.mjs`, `TODO.md`, `DIAGNOSTICO_CONSOLIDADO.md`, `file_paths.xml`.
- [x] Conferir configuração atual do `FileProvider`: autoridade `com.nomande.app.fileprovider`, `grantUriPermissions=true`, `<root-path name="nomande_data" path="data/user/0/com.nomande.app/nomande/" />` (verificado no APK em `res/8K.xml`).
- [x] Identificar arquivos Android gerados e ignorados pelo Git: `src-tauri/gen/android/**` (inclusive `res/xml/file_paths.xml`); fonte versionada é o CLI Tauri + `applicationId = "com.nomande.app"` em `app/build.gradle.kts`.
- [x] Preservar documentos, anexos, manifestos e aparências existentes; **não desinstalar, não limpar dados, não mover arquivos, nenhuma operação destrutiva no Git**.
- [x] Comandos de referência: `npm test`, `npm run check:imports` (88 arquivos / 0 violações), `git diff --check`.

### Fase 1 — Validar a permissão ACL (R1)
- [x] `src-tauri/capabilities/default.json` contém `"nomande-files:allow-open-pdf"`; nenhuma dependência de `nomande-files:default` (conjunto vazio) e nenhum `permissions/default.toml` duplicado.
- [x] A permissão autogerada existe no plugin (`permissions/autogenerated/commands/open_pdf.toml`).
- [x] O build regenera `gen/schemas/acl-manifests.json`, `capabilities.json`, `android-schema.json` e `mobile-schema.json` com `open_pdf` autorizado (confirmado no APK: `nomande-filesallow-open-pdf`, `plugin:nomande-files|open_pdf`).
- [x] Validação física: ausência de `nomande-files.open_pdf not allowed` (Fase 9/logcat).

### Fase 2 — Validar o diretório e o FileProvider (R2)
- [x] **Decisão arquitetural:** manter `appLocalDataDir()` no JS; adaptar o nativo aos arquivos já gravados. **`baseDir()` e `joinPath()` inalterados; nenhum anexo movido.**
- [x] `OpenFilePlugin.kt` usa `File(activity.dataDir, "nomande").canonicalFile`, preservando `startsWith(root.path + File.separator)` e `target.isFile`.
- [x] `file_paths.xml` expõe `<root-path name="nomande_data" path="data/user/0/com.nomande.app/nomande/" />`, com package ID `com.nomande.app` e autoridade `${applicationId}.fileprovider`; acesso restrito ao armazenamento privado do app.
- [x] Contrato estático valida a mesma raiz entre JS, Kotlin e FileProvider.
- [x] Validação física: abertura bem-sucedida no Drive com URI `content://com.nomande.app.fileprovider/nomande_data/users/.../att_*.pdf` (logcat, Fase 9). Verificação direta do `isFile` no aparelho não é possível no release (sem `run-as`), mas a abertura confirma a leitura.
- [ ] Mecanismo reproduzível para `nomande_data` após regeneração Android (Fase 7).

### Fase 3 — Validar os seis segmentos do caminho (R5)
- [x] Formato único em JS, Rust e Kotlin: `users/{uid}/chats/{chatId}/attachments/att_{id}.pdf` (**6 segmentos**, `parts[4] == "attachments"`), sem `..`, sem absoluto e sem saída da raiz autorizada.
- [x] Extensão `.pdf`/`.PDF` aceita de forma consistente (`eq_ignore_ascii_case` no Rust, `ignoreCase = true` no Kotlin, `/i` no JS), sem alterar nome físico nem anexos existentes.
- [x] Validação mantida: IDs/segmentos `[A-Za-z0-9_-]+`, ID do anexo não vazio, proteção contra traversal e barras invertidas, existência do arquivo.
- [x] Casos cobertos: caminho válido, ID vazio, segmentos ausentes/extra, `..`, absoluto, `\`, extensão inválida ou maiúscula, nome fora de `att_{id}`; testes Rust isolados (`rustc --test` 2/2) + contrato JS/Rust/Kotlin.
- [x] Validação física: nenhum `Caminho de anexo inválido.` para arquivos reais (Fase 9).

### Fase 4 — Validar a construção do Intent Android (R3, R4, R6, R7, R8)

**R8 — URI e MIME type**
- [x] `Intent(ACTION_VIEW).apply { setDataAndType(uri, "application/pdf") }`; **não** atribuir `type` depois da URI (`Intent.setType()` limpa `mData` e causava `extractFileInfo: Null intent data` no Drive).
- [x] Evidência física (logcat, 02/01/2027): `START ... dat=content://com.nomande.app.fileprovider/... typ=application/pdf ... cmp=com.google.android.apps.docs/.PdfViewerActivity` (sem `Null intent data`).

**R6 — Categoria**
- [x] `Intent.CATEGORY_DEFAULT` no `ACTION_VIEW`; **sem** `CATEGORY_OPENABLE` (categoria de `ACTION_GET_CONTENT`, incompatível com os visualizadores testados).
- [x] Evidência física: nenhum `Nenhum app pode realizar esta ação.` (Fase 9).

**R7 — Package visibility e Google Drive**
- [x] Abrir direto no Drive com `setPackage("com.google.android.apps.docs")` e `activity.startActivity(drive)`, **sem** `resolveActivity(packageManager)` (ocultado pela package visibility com `targetSdk=36` e sem `<queries>`).
- [x] `ActivityNotFoundException` → fallback `Intent.createChooser("Escolha um aplicativo para abrir o documento")`.
- [x] Evidência física: `com.google.android.apps.docs/com.google.android.apps.viewer.PdfViewerActivity` iniciado (Fase 9). Fallback do chooser não exercitado (requer Drive indisponível, não testado).

**R4 — Compartilhamento de URI**
- [x] `FLAG_GRANT_READ_URI_PERMISSION`, `ClipData.newUri(activity.contentResolver, "PDF", uri)`, MIME `application/pdf` e `activity.startActivity()` (não `applicationContext`).
- [x] Caminho inválido, arquivo ausente ou falha do `FileProvider` rejeitam o invoke com mensagem clara, sem retornar sucesso indevido.

**R3 — Feedback de abertura**
- [x] Distinguir falha ao gerar URI, falha ao iniciar visualizador e início da atividade externa; **não** afirmar que o conteúdo foi lido só porque o Intent foi entregue.
- [x] Contrato estático cobre Intent, contexto, Drive, fallback e `ActivityNotFoundException`.
- [x] Validação física: abertura sem toast de erro/mensagem falsa de sucesso; cancelamento do chooser não exercitado (fluxo atual abre direto no Drive).

### Fase 5 — Corrigir e validar o feedback da interface (R3)
- [x] `openPdf()` propaga erros do plugin, preserva `[nomande][media]` / `pdf.open_failed` e exibe mensagem compreensível.
- [x] `attachmentViewer.js` não fecha o overlay quando a abertura falha; retorna ao chat somente quando a solicitação externa foi iniciada com sucesso.
- [x] Mensagens: `"Não foi possível abrir o PDF. Verifique o arquivo e tente novamente."`; `"Não foi encontrado um aplicativo para abrir este PDF."`; chooser `"Escolha um aplicativo para abrir o documento."`
- [x] Preservam-se contexto de origem (timeline, biblioteca, menu), retorno ao chat, `globalThis.__nomandeMediaDebug`, "Diagnosticar armazenamento (teste)" e "Ver último erro de importação".
- [x] Teste de falha do `open_pdf` verifica toast, mensagem no visualizador e `pdf.open_failed` sem `pdf.opened`.
- [ ] Validar cancelamento do chooser fisicamente (Fase 9).

### Fase 6 — Fortalecer os testes automatizados
- [x] `tests/pdf-android-native.test.mjs` cobre ACL, `dataDir`/JS/FileProvider, 6 segmentos, traversal, `setDataAndType`, `CATEGORY_DEFAULT`, ausência de `CATEGORY_OPENABLE`, URI+MIME, `FLAG_GRANT_READ_URI_PERMISSION`, `ClipData`, Drive sem `resolveActivity`, fallback do chooser, `ActivityNotFoundException` e falha da UI sem fechar o overlay.
- [x] Sem depender apenas do mock de sucesso em `tests/helpers/mockTauri.mjs:45`.
- [x] Revalidado nesta sessão: `npm test` **121/121**, `npm run check:imports` **88 arquivos / 0 violações**, `git diff --check` limpo; contrato `tests/pdf-android-native.test.mjs` **6/6**.

### Fase 7 — Garantir que a configuração sobreviva à regeneração Android
- [x] Identificar o ponto correto de configuração-fonte: `nomande_data` existia **apenas** como edição local em `src-tauri/gen/android/app/src/main/res/xml/file_paths.xml` (gerado e gitignored; `tauri android init` cria o arquivo só com `my_images`/`my_cache_images`).
- [x] Criar script de pós-geração: `scripts/ensure-android-file-provider.mjs` (idempotente; lê `applicationId` de `src-tauri/gen/android/app/build.gradle.kts` e reinsere `<root-path name="nomande_data" path="data/user/0/<appId>/nomande/" />` sem remover entradas do Tauri). Comando: `npm run android:ensure-file-provider`.
- [x] Documentar a etapa de regeneração: após `tauri android init` (ou qualquer regeneração que recrie `file_paths.xml`), rodar `npm run android:ensure-file-provider` antes do build Android.
- [x] Testado em cópia segura (`/tmp`): o script reaplicou `nomande_data` num `file_paths.xml` no formato gerado pelo Tauri e foi idempotente na 2ª execução. **Não** executei `tauri android init` no ambiente de trabalho.
- [x] APK release instalado/validado nesta sessão contém `root-path`/`nomande_data` (`data/user/0/com.nomande.app/nomande/`) e autoridade `com.nomande.app.fileprovider` com `grantUriPermissions=true` (inspeção prévia do APK/reportada no diagnóstico). Para APK regenerado no futuro: rodar `npm run android:ensure-file-provider` antes do build e reinspecionar.

### Fase 8 — Compilar e instalar o APK
- [x] Regenerar schemas ACL, compilar Rust e Kotlin e gerar APK release: `npm run tauri -- android build --apk --target aarch64`.
- [x] Inspecionar o APK: package `com.nomande.app`, `root-path`/`nomande_data`/`data/user/0/com.nomande.app/nomande/` (em `res/8K.xml`), `nomande-filesallow-open-pdf`, `plugin:nomande-files|open_pdf`, `setDataAndType`, assinatura v2 `f3af4558...` compatível com `~/.config/nomande/nomande-release.jks`.
- [x] Confirmar conexão e porta ADB ativa (`192.168.0.6:45571`, `SM-A055M`, Android 15); instalar como atualização com `adb install -r src-tauri/gen/android/app/build/outputs/apk/universal/release/app-universal-release.apk` → `Success`, dados preservados (sem desinstalar nem limpar dados).
- [ ] Repetir build + `adb install -r` se houver qualquer alteração futura em Kotlin, ACL ou `FileProvider`.

### Fase 9 — Testes físicos no Galaxy A05
**Atenção:** a abertura do chooser **não** conta como aprovação; o conteúdo real do documento precisa aparecer.

**Teste A — PDF existente (Google Drive)**
- [x] Abrir conversa com PDF importado e tocar em `Abrir PDF`.
- [x] Confirmado por logcat (02/01/2027, `192.168.0.6:38515`, SM-A055M Android 15): `com.google.android.apps.docs/.PdfViewerActivity` iniciado com `dat=content://com.nomande.app.fileprovider/...` e `typ=application/pdf` (`ACTION_VIEW`, `CATEGORY_DEFAULT`, `FLAG_GRANT_READ_URI_PERMISSION`, `clip={application/pdf}`).
- [x] Usuário confirmou visualmente que o PDF abre/exibe conteúdo. Sem `extractFileInfo: Null intent data`, sem toast de erro, sem `Nenhum app pode realizar esta ação.`

**Teste B — Fallback**
- [ ] Não exercitado no aparelho (exigiria desabilitar o Google Drive, ação invasiva). Caminho de fallback coberto por contrato estático (`ActivityNotFoundException` → chooser `"Escolha um aplicativo para abrir o documento"`) e por código.

**Teste C — Cancelamento**
- [ ] Não exercitado no aparelho (fluxo atual abre direto no Drive; chooser só aparece no fallback B). Não houve mensagem falsa de sucesso na abertura bem-sucedida.

**Teste D — Outras superfícies**
- [x] Timeline: abrir PDF e confirmar conteúdo (usuário confirmou; logcat OK).
- [x] Biblioteca de arquivos (`Arquivos da conversa`): abrir PDF confirmado por logcat/UI (Drive abriu `att_myea3svwp4iijchxbqc.pdf`, pág. 2/31).
- [ ] Menu de ações do anexo (toque longo → `Abrir`): não exercitado fisicamente nesta sessão.

**Teste E — Persistência**
- [ ] Não exercitado como ciclo fechar/reabrir dedicado nesta sessão; APK instalado por `adb install -r` (dados preservados) e PDFs existentes permaneceram disponíveis.

**Evidências registradas**
- [x] Logcat: `START u0 ... dat=content://com.nomande.app.fileprovider/... typ=application/pdf ... cmp=com.google.android.apps.docs/.PdfViewerActivity` (sucesso); ausência de `extractFileInfo: Null intent data` após R8.
- [x] URI entregue com MIME `application/pdf`; aplicativo externo iniciado; confirmação visual do usuário.
- [x] Ausência de `nomande-files.open_pdf not allowed`, `Arquivo não encontrado.`, `Caminho de anexo inválido.` e `extractFileInfo: Null intent data`.

**Resultado (02/01/2027):** bug reportado (“PDF não abre”) concluído com confirmação visual do usuário e evidência de intent/logcat no Galaxy A05. Itens B/C/menu-toque-longo/ciclo reabrir ficam como validações complementares não bloqueantes.

### Fase 10 — Critérios de encerramento e preservação dos dados

**Permissão e caminho**
- [x] ACL concede `open_pdf`; manifestos Tauri regenerados; sem erro `not allowed` no código.
- [x] JS e Kotlin usam a mesma raiz `dataDir/nomande`; `FileProvider` reconhece a raiz; 6 segmentos válidos e proteção contra traversal ativos.
- [x] PDFs existentes abriram sem mover arquivos (Fase 9, confirmação do usuário + logcat); nenhum anexo foi movido.

**Intent**
- [x] URI preservada em `intent.data` via `setDataAndType`; MIME `application/pdf`; `CATEGORY_DEFAULT` (sem `OPENABLE`); `FLAG_GRANT_READ_URI_PERMISSION` + `ClipData`; Drive direto sem `resolveActivity`; chooser de fallback; falhas propagadas.
- [x] Conteúdo exibido no Google Drive (confirmado pelo usuário). Outro visualizador não testado fisicamente; fallback/chooser coberto por contrato/código.

**Funcionamento real**
- [x] PDF existente: timeline e biblioteca abriram com conteúdo visível no Drive. Menu toque-longo/cancelamento de chooser/ciclo fechar-reabrir dedicados não exercitados (não bloqueantes).
- [ ] “Outro aplicativo recebe o documento” (fallback sem Drive) não exercitado fisicamente.

**Regressão e preservação**
- [x] `npm test` 121/121, `npm run check:imports` 88/0, `git diff --check` limpo (revalidado). Manifestos/aparências não alterados; nenhuma migration/movimentação de arquivos executada; `adb install -r` preservou dados.
- [ ] Regressão manual ampla (importação nova de PDF/foto, perfil/fundo, notas/fixadas) não reexecutada nesta sessão.

**Documentação**
- [x] `DIAGNOSTICO_CONSOLIDADO.md` atualizado com R1–R8, correções, evidências e demais diagnósticos/varredura.
- [x] Resultado final da Fase 9 registrado neste `TODO.md` e no diagnóstico.
- [x] Sem commit/push sem autorização explícita (commit/push anteriores foram autorizados; alterações da Fase 7/registro final aguardam instrução).

### Guardrails e invariantes
- [ ] Não alterar `baseDir()` nem `joinPath()`; não mover anexos existentes.
- [ ] Não apagar dados locais nem desinstalar o app como procedimento de teste; usar sempre `adb install -r`.
- [ ] Não enfraquecer a validação Rust/Kotlin nem aceitar caminhos livres do usuário; não ampliar acesso ao armazenamento sem necessidade.
- [ ] Não adicionar `CATEGORY_OPENABLE` ao `ACTION_VIEW`.
- [ ] Não voltar a usar `setType()` depois de definir a URI (usar `setDataAndType`).
- [ ] Não depender de `resolveActivity()` para detectar o Google Drive.
- [ ] Não considerar a abertura do chooser como prova de que o PDF foi aberto.
- [ ] Não alterar `messages[].content` (Markdown puro), sincronização nem migrations/policies do Supabase.
- [ ] Não incluir `service_role`, secrets, keystore ou `config.js` no repositório.
- [ ] Não executar commit ou push sem autorização explícita.

**Resultado esperado:** o Nômade localiza o PDF no armazenamento privado, valida o caminho com segurança, autoriza a abertura pelo Tauri, gera URI segura pelo `FileProvider`, preserva URI e MIME no Intent (`setDataAndType`), aciona o Google Drive diretamente (chooser como fallback) e apresenta erros reais quando a operação não puder ser concluída — exibindo o conteúdo real do documento em todas as superfícies que compartilham `actions.chatAttachments.openPdf()`, com as correções preservadas após regeneração Android, atualização ou reinício do dispositivo.

---

## Plano de refatoração — Nômade (estrutural, 02/01/2027)

**Objetivo geral:** realizar uma refatoração estrutural gradual para melhorar organização, modularidade, consistência e manutenção do código, preservando as funcionalidades existentes, reduzindo acoplamento entre interface, ações, armazenamento local, plugins nativos e sincronização, sem reescrita geral nem regressões.

**Plataforma principal:** Android (Tauri/WebView). **Secundária:** Desktop.
**Arquitetura:** local-first, armazenamento privado e sincronização Supabase.
**Referência técnica:** `DIAGNOSTICO_CONSOLIDADO.md`.

### Linha de base registrada (02/01/2027)

- [x] `npm test` — **121/121** aprovados (reexecutar no início da Fase 0).
- [x] `npm run check:imports` — **88 arquivos / 0 violações**.
- [x] `git diff --check` — sem problemas.
- [x] Abertura de PDF no Android corrigida e validada no Galaxy A05 (logcat + confirmação do usuário); configuração reproduzível do FileProvider via `scripts/ensure-android-file-provider.mjs` (`npm run android:ensure-file-provider`), a verificar após regenerações Android.
- [ ] Incidente histórico `fs.write_not_found` da importação de mídia **não revalidado**; não presumir resolução definitiva sem novo teste físico.

### Estado atual a preservar

| Área | Estado registrado |
|---|---|
| Autenticação e contas | Implementadas |
| Armazenamento local por conta | Implementado |
| Sincronização Supabase | Implementada |
| Markdown | Implementado |
| Notas fixadas | Implementadas (`pinned_messages`) |
| Compartilhamento e encaminhamento | Implementados |
| Importação de imagens e PDFs | Implementada; carece de revalidação física do cenário histórico |
| Foto de perfil e fundo | Implementados |
| Visualização de imagens | Implementada |
| Abertura de PDFs no Android | Corrigida e validada |
| Renomeação de anexos | Implementada |
| Exclusão de anexos | Implementada |
| Fixação de anexos | Implementada localmente (`pinned_attachments.json`) |
| Foto de perfil na lista de conversas | Implementada no código |
| Edição de nome do chat | Implementada |
| Editor completo de conversa | Ainda não implementado |

### Fase 0 — Auditoria e preparação
- [ ] Confirmar branch, HEAD e situação da árvore de trabalho (`git status --short`, `git branch --show-current`, `git log -1 --oneline`, `git diff --check`).
- [ ] Identificar alterações locais não commitadas antes de iniciar qualquer mudança estrutural.
- [ ] Conferir módulos existentes e mapear dependências entre `core/`, `actions/`, `ui/`, `screens/`, `flows/` e `src-tauri/plugins/`.
- [ ] Identificar duplicações de responsabilidades e pontos de acoplamento.
- [ ] Identificar funções não utilizadas (código morto comprovado, sem remoção especulativa).
- [ ] Verificar contratos de armazenamento e sincronização (invariantes locais/remotos).
- [ ] Executar `npm test` e `npm run check:imports`; registrar linha de base atualizada.
- [ ] Entregável: documento/segmento de auditoria com estrutura, dependências, duplicações, código obsoleto, pontos de acoplamento, riscos de regressão e linha de base dos testes.
- [ ] Critério: nenhum módulo refatorado sem conhecer sua responsabilidade e consumidores.

### Fase 1 — Organização das camadas arquiteturais
**Direção evolutiva (não criar pastas nem mover arquivos de uma vez):**
```text
UI (screens/, components/, overlays/)
  → Application (actions/, flows/, controllers/)
    → Domain (models/, validators/, services/)
      → Infrastructure (storage/, media/, sync/, adapters/)
        → Native (Rust / Kotlin)
```
- [ ] Documentar responsabilidades das camadas UI, Application, Domain, Infrastructure e Native sem quebrar `scripts/check-imports.mjs`.
- [ ] UI: manter apenas exibição, interação, estados visuais e eventos; sem persistência nem manipulação direta de arquivos.
- [ ] Application: coordenar criação/edição de conversa, notas, importação/renomeação/exclusão de anexos, fixações e aparência.
- [ ] Domain: centralizar validação, normalização, regras de propriedade/integridade e contratos de modelos, sem dependência de UI.
- [ ] Infrastructure: persistência local, arquivos binários, URLs temporárias e integração Supabase.
- [ ] Native: operações dependentes do sistema operacional.
- [ ] Evitar importações circulares e dependência de UI em serviços de domínio.
- [ ] Não duplicar regras de validação; usar injeção de dependências onde simplificar testes.
- [ ] Garantir a sequência previsível: `Interface → Action → Serviço de domínio → Repositório/adaptador → Persistência/nativo`.
- [ ] Validar `npm run check:imports` e testes após cada ajuste de fronteira.

### Fase 2 — Refatoração do armazenamento local
**Módulos:** `core/storage/`, `core/media/localFileStore.js`, `core/media/localFs.js`, `core/storage/model.js`.
**Tipos distintos a manter separados:** dados estruturados, metadados de anexos, binários, aparência, fixações locais de anexos e dados de sincronização.
- [ ] Separar responsabilidades de leitura, escrita e normalização.
- [ ] Padronizar acesso aos dados por repositórios (proposta evolutiva: `dataRepository.js`, `chatRepository.js`, `messageRepository.js`, `tagRepository.js`, `storageModel.js`, `migrations/`), **sem duplicar serviços que já existem**.
- [ ] Manter o sistema de mídia separado: `core/media/{localFileStore,localFs,filePicker,payload,mediaValidator,attachmentUrls,mediaDebug}.js`.
- [ ] Centralizar validação de identificadores.
- [ ] Padronizar tratamento de erros e persistência de manifestos.
- [ ] Preservar compatibilidade dos dados existentes, sem migração destrutiva.
- [ ] Garantir bytes fora de `localStorage`; `messages[].content` Markdown puro; `storagePath` validado; isolamento por conta.
- [ ] Manter aparência e fixações locais separadas do conteúdo das mensagens.
- [ ] Critério: a interface não precisa conhecer detalhes físicos de persistência.

### Fase 3 — Consolidar a arquitetura de mídia e anexos
**Módulos:** `filePicker.js`, `payload.js`, `mediaValidator.js`, `localFs.js`, `localFileStore.js`, `attachmentUrls.js`, `mediaDebug.js`, `chatAttachments.js`.
- [ ] Revisar contratos entre todos os módulos de mídia.
- [ ] Manter responsabilidades: picker normaliza retornos Android/desktop; payload normaliza binários; validator valida tipo/assinatura/extensão/tamanho; localFs executa E/S; localFileStore administra manifesto/caminhos; attachmentUrls gerencia cache/revogação; mediaDebug centraliza diagnósticos; chatAttachments orquestra operações.
- [ ] Eliminar validações repetidas e padronizar formato de retorno.
- [ ] Consolidar tratamento de erros.
- [ ] Garantir leitura de bytes sob demanda, sem leituras duplicadas.
- [ ] Garantir revogação de URLs após exclusão e logout.
- [ ] Preservar identificação dos anexos por ID e o único fluxo de abertura de PDF.
- [ ] Revalidar importação física Android: JPEG, PNG, WebP, PDF, Photo Picker, Downloads e provedor alternativo.
- [ ] Se `fs.write_not_found` reaparecer, usar `[nomande][media]`/`__nomandeMediaDebug` para diagnosticar; **não modificar fluxo de caminhos por precaução**.
- [ ] Critério: um único fluxo de mídia para todas as operações, sem duplicação de armazenamento/validação.

### Fase 4 — Consolidar integração Android e plugin nativo
**Componentes:** `tauri-plugin-nomande-files`, `OpenFilePlugin.kt`, `lib.rs`, `capabilities/default.json`, `scripts/ensure-android-file-provider.mjs`, `file_paths.xml`.
- [ ] Isolar operações nativas em adaptadores (sem reescrever o plugin funcionante).
- [ ] Documentar contratos IPC (`plugin:nomande-files|open_pdf`, `{ relativePath }`).
- [ ] Padronizar mensagens de erro entre UI/JS/Rust/Kotlin.
- [ ] Manter validações equivalentes de 6 segmentos e proteção contra traversal em Rust/Kotlin.
- [ ] Garantir ACL mínima (`nomande-files:allow-open-pdf`).
- [ ] Garantir reaplicação do FileProvider após regeneração Android via `npm run android:ensure-file-provider`.
- [ ] Criar verificações automatizadas da configuração (ACL, FileProvider, caminhos, Intent).
- [ ] Preservar compatibilidade com arquivos existentes.
- [ ] **Não alterar** os pontos validados: `ACTION_VIEW`, `setDataAndType()`, `CATEGORY_DEFAULT`, `FLAG_GRANT_READ_URI_PERMISSION`, `ClipData`, caminho de 6 segmentos, raiz `dataDir/nomande`, Drive direto sem `resolveActivity`, fallback por `ActivityNotFoundException`.
- [ ] **Não reintroduzir** `CATEGORY_OPENABLE` nem `setType()` após definir URI.
- [ ] Critério: interface nativa previsível e configuração reproduzível após regeneração Android.

### Fase 5 — Unificar gerenciamento de recursos visuais
**Módulos:** `actions/chatAppearance.js`, `screens/chatsScreen.js`, `screens/chatScreen.js`, `core/media/attachmentUrls.js`.
- [ ] Confirmar única fonte de verdade para metadados de aparência (`appearance`).
- [ ] Evitar caches duplicados de bytes.
- [ ] Utilizar o repositório de URLs de anexos para avatar/fundo.
- [ ] Padronizar invalidação por ID.
- [ ] Garantir revogação no logout e troca de conta.
- [ ] Atualizar foto da lista após alteração; atualizar fundo/avatar dentro do chat.
- [ ] Preservar fallback visual quando não houver imagem.
- [ ] Interface conceitual desejada (reutilizar actions existentes antes de criar abstrações): `ChatAppearance { get, save, remove, getAvatarUrl, getBackgroundUrl, refresh }`.
- [ ] Critério: fotos e fundos usam leitura/cache/invalidação consistentes; troca de conta não reaproveita URLs da conta anterior.

### Fase 6 — Refatorar timeline de notas e anexos
**Módulos:** `screens/chat/messagesView.js`, `screens/chatScreen.js`, `screens/chat/pinnedBar.js`.
- [ ] Normalizar itens visuais apenas na camada da timeline (`TimelineItem`: `MessageItem` com Markdown / `AttachmentItem` com `kind`, `attachmentId`, metadados).
- [ ] Manter mensagens e anexos em seus modelos de armazenamento atuais.
- [ ] Separar renderização de notas e anexos.
- [ ] Padronizar ordenação cronológica e centralizar ações de navegação.
- [ ] Preservar paginação, rolagem e abertura de arquivos.
- [ ] Preservar seleção de notas e seleção de arquivos como operações distintas.
- [ ] Critério: timeline compõe tipos diferentes sem depender de um formato único de armazenamento.

### Fase 7 — Consolidar sistema de fixações
- [ ] Manter separação obrigatória: notas em `pinned_messages`; fotos/PDFs em `pinned_attachments.json`.
- [ ] Padronizar interfaces de consulta e alteração.
- [ ] Centralizar resolução de itens por tipo (`PinnedItem`: `message` / `attachment`).
- [ ] Evitar IDs conflitantes (`pin-att-<attachmentId>`).
- [ ] Padronizar navegação para notas e anexos.
- [ ] Limpar referências órfãs.
- [ ] Integrar exclusão de anexo com exclusão da fixação correspondente.
- [ ] Preservar sincronização das notas e não sincronizar fixações locais de anexos nesta etapa.
- [ ] Critério: interface consistente para notas/anexos sem alterar contratos remotos.

### Fase 8 — Refatorar navegação, overlays e edição de conversa
**Módulos:** `flows/appFlow.js`, `core/navigate.js`, `ui/overlays/chats.js`, `ui/overlays/chat.js`, `screens/chatsScreen.js`.
- [ ] Revisar transições entre lista, menu da conversa, edição do nome, edição de anexos, visualizador, biblioteca, editor de perfil e editor de fundo.
- [ ] Garantir que cada overlay conheça origem, tela de retorno, parâmetros, confirmação e cancelamento.
- [ ] Avaliar `editChat` em `ui/overlays/chat.js`: integrar conscientemente ou remover se comprovadamente obsoleto; não manter duas implementações sem necessidade.
- [ ] Padronizar escapamento de strings interpoladas em overlays (nomes de conversas/arquivos e conteúdo do usuário), preservando sanitização Markdown.
- [ ] Registrar que a edição de conversa atual é apenas renomeação; planejar evolução futura (editor completo) reunindo nome, foto de perfil, fundo, arquivos e preferências visuais sem duplicar aparência.
- [ ] Critério: fluxos previsíveis, sem overlays órfãos, transições inválidas ou ações duplicadas.

### Fase 9 — Padronizar erros, logs e observabilidade
**Componentes:** `mediaDebug.js`, actions, repositórios, adaptadores nativos, fluxos de sincronização.
- [ ] Padronizar categorias de erro: validação, persistência, leitura, rede e interface.
- [ ] Separar erro de validação, persistência, leitura, rede e UI.
- [ ] Evitar `catch {}` silenciosos.
- [ ] Preservar logs `[nomande][media]`, `globalThis.__nomandeMediaDebug`, “Diagnosticar armazenamento (teste)” e “Ver último erro de importação”.
- [ ] Evitar registrar dados sensíveis.
- [ ] Incluir identificadores de operação para correlacionar logs.
- [ ] Garantir resposta objetiva para: o que foi solicitado, usuários/conversas por IDs internos, etapa executada, onde falhou, o que foi persistido e qual recuperação é segura.
- [ ] Critério: erros compreensíveis + informações técnicas suficientes para diagnóstico.

### Fase 10 — Refatoração da sincronização
**Módulos:** `core/sync.js`, push, pull, conflitos, modelo de armazenamento, adaptadores Supabase.
- [ ] Separar construção de payload e transporte.
- [ ] Padronizar normalização de registros.
- [ ] Centralizar tratamento de conflitos.
- [ ] Preservar tombstones e ordenação de dependências.
- [ ] Evitar sincronizar caminhos locais; bytes de anexos fora da outbox JSON.
- [ ] Preservar isolamento por usuário.
- [ ] Revisar comportamento após logout e troca de conta.
- [ ] **Restrições:** sem alterações não autorizadas no schema Supabase, sem novas migrations, sem mudanças improvisadas em `pinned_messages`, sem sincronização remota de fixações locais de anexos. Qualquer contrato remoto novo exige planejamento, revisão, backup e autorização separada.
- [ ] Critério: sincronização com modelos atuais, responsabilidades e interfaces mais claras.

### Fase 11 — Testes e qualidade arquitetural
- [ ] Cada fase adiciona testes antes ou junto da alteração; não adiar cobertura para o final.
- [ ] Testes unitários: validação, normalização, regras de propriedade, construção de caminhos, comparação de registros, resolução de fixados.
- [ ] Testes de integração: actions + repositórios, store + FS, timeline + mensagens/anexos, aparência + URLs, sincronização + adaptadores.
- [ ] Testes de contrato: ACL, FileProvider, caminhos JS/Rust/Kotlin, modelos de anexos e mensagens.
- [ ] Testes físicos Android: importar foto, importar PDF, abrir PDF, visualizar imagem, excluir/renomear/fixar anexo, trocar perfil/fundo, reiniciar app, trocar de conta.
- [ ] Critério: nenhuma etapa concluída apenas porque compila; validar por testes adequados à camada alterada.

### Fase 12 — Reprodutibilidade de build e documentação
- [ ] Revisar scripts de `package.json` e `scripts/ensure-android-file-provider.mjs`.
- [ ] Garantir idempotência dos scripts de preparação.
- [ ] Documentar geração Android e plugins nativos.
- [ ] Documentar contratos dos módulos.
- [ ] Atualizar `TODO.md`, `DIAGNOSTICO_CONSOLIDADO.md` e registros de testes físicos.
- [ ] Critério: ambiente limpo reproduz build com configurações necessárias, sem edições manuais não documentadas.

### Arquitetura de referência evolutiva
```text
src-tauri/dist/js/
├── actions/        chats.js, messages.js, chatAttachments.js, chatAppearance.js, attachmentsPins.js
├── core/           auth/, storage/, media/, sync/, navigation/, domain/
├── screens/        chatsScreen.js, chatScreen.js
├── screens/chat/   messagesView.js, pinnedBar.js
├── ui/             components/, overlays/
└── flows/          appFlow.js

src-tauri/
├── plugins/tauri-plugin-nomande-files/  src/, android/
├── capabilities/
└── scripts/

tests/              unit/, integration/, contracts/, android/
```
Migração gradual, aproveitando módulos atuais e evitando mudanças de caminho desnecessárias.

### Ordem recomendada de execução
| Ordem | Fase | Prioridade | Resultado |
|---|---|---|---|
| 0 | Auditoria | Crítica | Base conhecida |
| 1 | Camadas arquiteturais | Alta | Responsabilidades definidas |
| 2 | Armazenamento local | Alta | Persistência organizada |
| 3 | Sistema de mídia | Crítica | Anexos centralizados |
| 4 | Integração Android | Crítica | Plugin reproduzível |
| 5 | Recursos visuais | Alta | Cache e aparência consistentes |
| 6 | Timeline | Alta | Modelo visual unificado |
| 7 | Fixações | Alta | Interface consistente |
| 8 | Navegação e overlays | Média | Fluxos previsíveis |
| 9 | Erros e logs | Alta | Diagnóstico melhor |
| 10 | Sincronização | Alta | Camadas desacopladas |
| 11 | Testes | Crítica | Regressões controladas |
| 12 | Build e documentação | Alta | Projeto reproduzível |

A ordem pode ser ajustada conforme dependências da auditoria; contratos e testes acompanham cada mudança.

### Guardrails obrigatórios do plano de refatoração
- [ ] Preservar `messages[].content` como Markdown puro.
- [ ] Não armazenar bytes em `localStorage`, `nomande.data` ou outbox.
- [ ] Não mover anexos existentes.
- [ ] Não desfazer as correções de abertura de PDF (R1–R8).
- [ ] Não alterar `baseDir()` ou `joinPath()` sem evidência.
- [ ] Não remover mecanismos de diagnóstico antes de validar a importação física.
- [ ] Preservar fixações locais de anexos e fixações remotas de notas.
- [ ] Não misturar seleção de arquivos e notas sem decisão arquitetural específica.
- [ ] Preservar isolamento por usuário; não enfraquecer RLS nem segurança de caminhos.
- [ ] Não aplicar migrations sem revisão, backup e autorização.
- [ ] Não executar commit ou push sem autorização (autorização desta solicitação limita-se ao commit/push do plano em `TODO.md` e da consolidação de documentos em `DIAGNOSTICO_CONSOLIDADO.md`).
- [ ] Não adicionar dependências quando os módulos atuais já resolvem o problema.
- [ ] Não realizar reescrita geral da aplicação.

### Critérios finais de aceitação (refatoração)
**Arquitetura**
- [ ] Responsabilidades dos módulos documentadas.
- [ ] Dependências circulares eliminadas.
- [ ] Persistência separada da interface.
- [ ] Integração nativa isolada.
- [ ] Contratos padronizados.

**Mídia e anexos**
- [ ] Importação preservada (com revalidação física documentada).
- [ ] Leitura de bytes centralizada.
- [ ] Renomeação, exclusão e fixação preservadas.
- [ ] URLs temporárias gerenciadas corretamente.
- [ ] Abertura de PDF preservada.

**Conversas**
- [ ] Markdown intacto.
- [ ] Timeline integrada.
- [ ] Notas fixadas intactas.
- [ ] Fotos de perfil e fundos corretos.
- [ ] Navegação consistente.

**Qualidade**
- [ ] Testes automatizados aprovados.
- [ ] Verificação de imports aprovada.
- [ ] Build Android reproduzível.
- [ ] Testes físicos executados.
- [ ] Documentação atualizada.

**Resultado esperado:** arquitetura modular com separação clara entre interface, regras e infraestrutura; sistema de arquivos centralizado; integração nativa reproduzível; recursos visuais consistentes; timeline desacoplada dos modelos de armazenamento; fixações extensíveis; navegação previsível; erros centralizados; sincronização com responsabilidades definidas; base preparada para o futuro editor completo de conversa — sem alterar desnecessariamente o comportamento atual.
