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

**Status:** 📋 plano refinado aplicado — aguardando sua aprovação para executar
**Prioridade:** 2
**Dependências:** projeto no Supabase + credenciais Google Cloud + keystore de release fixa + porta ADB para validar no aparelho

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
| `src-tauri/dist/js/core/sync.js` (novo) | Outbox, push/pull, merge, tombstones e status. |
| `src-tauri/dist/js/core/storage.js` | Namespace por usuário e suporte a `updated_at`/`deleted_at`. |
| `src-tauri/dist/js/flows/appFlow.js` | Novo nó `auth` e transições de entrada/saída da conta. |
| `src-tauri/dist/js/screens/authScreen.js` (novo) | Botão Google, estados de carregando/erro/offline e aviso de privacidade. |
| `src-tauri/dist/js/screens/profileScreen.js` | Avatar, nome, e-mail, status/último sync, sincronizar agora e sair. |
| `src-tauri/dist/js/main.js` | Bootstrap condicional (auth ou chats) e composição das novas dependências. |
| `src-tauri/dist/index.html` / CSS | Marcação e estilos da tela de login, perfil e status de sync. |
| `tests/parity.test.mjs` | Novos testes de gate, namespace, outbox, merge, tombstones, logout e migração. |
| `README.md` / `ARCHITECTURE.md` / `TODO.md` | Documentar contas, sync, privacidade e o novo fluxo. |

### Checklist de execução

#### F2.0 — Aprovação e pré-requisitos

- [ ] Aprovar este plano refinado (conta obrigatória, Supabase, Google OAuth, cache por usuário, logout apaga cache).
- [ ] Confirmar o deep link `com.nomande.app://auth/callback`.
- [ ] Confirmar a estratégia de armazenamento protegido da sessão.
- [ ] Criar o projeto no Supabase e informar URL + anon key.
- [ ] Configurar o Google Cloud e informar Client ID/Secret ao Supabase.
- [ ] Criar a keystore de release fixa, com backup fora do repositório.
- [ ] Garantir que segredos e keystore fiquem fora do git.

#### F2.1 — Backend

- [ ] Rodar o SQL de `profiles`, `chats`, `messages` e `tags`.
- [ ] Criar índices de `user_id`, `chat_id` e `updated_at`.
- [ ] Criar triggers de `updated_at` no servidor.
- [ ] Habilitar RLS em todas as tabelas.
- [ ] Criar políticas de `select/insert/update/delete` por `auth.uid()`.
- [ ] Em `messages`/`tags`, validar que o `chat_id` pertence ao mesmo `auth.uid()` (evita escrita cruzada).
- [ ] Validar que um usuário não enxerga nem altera dados de outro.
- [ ] Configurar Google como provider no Supabase.
- [ ] Adicionar `com.nomande.app://auth/callback` aos redirects permitidos.

#### F2.2 — Tauri e Android

- [ ] Adicionar os plugins Rust e as permissões de capabilities.
- [ ] Configurar `plugins.deep-link` (mobile + desktop) e `plugins.opener`.
- [ ] Configurar `single-instance` no desktop com suporte a deep link.
- [ ] Adicionar o domínio do Supabase ao `connect-src` da CSP.
- [ ] Validar o intent-filter gerado no `AndroidManifest.xml`.
- [ ] Tratar deep link no cold start (`getCurrent`) e com o app aberto (`onOpenUrl`).
- [ ] Ignorar callback duplicado e validar scheme/host/path antes de trocar o código.
- [ ] Testar o callback no Android via `adb shell am start -a android.intent.action.VIEW`.

#### F2.3 — Autenticação

- [ ] Vendorizar o `supabase-js` com versão documentada.
- [ ] Criar `core/auth.js` com cliente, PKCE e storage adapter protegido.
- [ ] Implementar `signInWithOAuth`, `exchangeCodeForSession`, `getSession`, renovação e `signOut`.
- [ ] Manter access token em memória e refresh token protegido.
- [ ] Tratar cancelamento, erro de rede e sessão revogada.
- [ ] Permitir uso offline com sessão local válida e cache da conta.

#### F2.4 — Login e gate obrigatório

- [ ] Criar a tela `auth` no `appFlow.js` (sem menu, busca ou FAB).
- [ ] Implementar `authScreen.js` com botão “Entrar com Google” e estados.
- [ ] Permitir que o bootstrap escolha a tela inicial (`auth` ou `chats`).
- [ ] Bloquear qualquer acesso às telas de dados sem sessão.
- [ ] Mostrar aviso de privacidade e consentimento no primeiro login.
- [ ] Ao autenticar, carregar o espaço de dados e entrar em `chats`.

#### F2.5 — Espaço de dados por usuário

- [ ] Criar namespace por `user_id`: `nomande.data.<uid>`, `nomande.outbox.<uid>`, `nomande.lastSync.<uid>` e metadados da conta.
- [ ] Adaptar `createStorage` para receber o namespace sem mudar a API das telas.
- [ ] Manter a chave legada `nomande.data` apenas como fonte de migração.
- [ ] Detectar troca de conta e recarregar o storage correto.
- [ ] No logout, apagar o cache local da conta e voltar para `auth`.
- [ ] Testar duas contas no mesmo aparelho sem vazamento de dados.

#### F2.6 — Modelo local e actions

- [ ] Adicionar `updated_at` e `deleted_at` a conversas, notas e tags.
- [ ] Atualizar `normalizeData` e a migração do formato antigo.
- [ ] Atualizar as actions para gravar `updated_at` em toda escrita.
- [ ] Transformar exclusão em tombstone no cache e na outbox.
- [ ] Manter export/import compatível com backups antigos.

#### F2.7 — Motor de sincronização

- [ ] Implementar outbox com compactação por `(tabela, id)`.
- [ ] Implementar push em lote com retry/backoff.
- [ ] Implementar pull incremental por `updated_at > lastSync`.
- [ ] Implementar merge last-write-wins por `id`.
- [ ] Aplicar tombstones remotos no cache local.
- [ ] Evitar que o merge realimente a outbox.
- [ ] Ligar os gatilhos automáticos (login, start, `online`, escrita com debounce, intervalo e manual).
- [ ] Expor status e último sync para a UI.
- [ ] Implementar “Sincronizar agora” no Perfil.

#### F2.8 — Migração dos dados

- [ ] Detectar dados legados na primeira conta.
- [ ] Implementar “Enviar este aparelho”, “Usar nuvem” e “Mesclar”.
- [ ] Mostrar contagens e pedir confirmação antes de qualquer decisão.
- [ ] Registrar a decisão de migração por conta.
- [ ] Testar conta vazia, conta com dados e aparelho novo.

#### F2.9 — Perfil e conta

- [ ] Mostrar avatar, nome e e-mail da conta Google.
- [ ] Mostrar status de sincronização e último sync.
- [ ] Adicionar “Sincronizar agora”.
- [ ] Adicionar “Sair” com confirmação, limpeza do cache e retorno ao login.
- [ ] Se houver alterações pendentes na outbox, sincronizar ou avisar antes de sair.
- [ ] Preservar Exportar/Importar.

#### F2.10 — Segurança e privacidade

- [ ] Confirmar RLS ativo em todas as tabelas.
- [ ] Garantir que o app só usa a anon key.
- [ ] Guardar refresh token em armazenamento protegido.
- [ ] Validar o formato do deep link e impedir replay do mesmo código.
- [ ] Restringir a CSP ao necessário.
- [ ] Incluir aviso de que as notas passam a ficar na nuvem.
- [ ] Testar isolamento com duas contas reais.

#### F2.11 — Testes

- [ ] Manter os 19 testes atuais passando.
- [ ] Adicionar testes do gate de autenticação.
- [ ] Adicionar testes de namespace por usuário.
- [ ] Adicionar testes de outbox, compactação e retry.
- [ ] Adicionar testes de merge LWW e tombstones.
- [ ] Adicionar testes de logout e limpeza do cache.
- [ ] Adicionar testes de migração e conflito local/remoto.
- [ ] Adicionar testes de falha de rede e sessão revogada.
- [ ] Documentar os testes manuais de RLS e deep link.

#### F2.12 — Build e validação no aparelho

- [ ] Solicitar a porta ADB antes do build.
- [ ] Rodar `npm test`.
- [ ] Buildar o APK debug (`npm run tauri -- android build --debug --target aarch64`).
- [ ] Instalar via `adb install -r` e abrir no Galaxy A05.
- [ ] Validar login Google real no aparelho.
- [ ] Validar uso offline.
- [ ] Validar sincronização entre dois aparelhos.
- [ ] Validar logout, reinstalação e restauração.
- [ ] Validar com você e registrar o resultado.

#### F2.13 — Documentação e release

- [ ] Atualizar `README.md` com contas, sincronização, privacidade e configuração.
- [ ] Atualizar `ARCHITECTURE.md` com os novos módulos e nós do fluxo.
- [ ] Atualizar `TODO.md` ao final.
- [ ] Configurar a assinatura de release com a keystore fixa.
- [ ] Confirmar que nenhum segredo foi commitado.
- [ ] Só commitar/push com pedido explícito.

### Critérios de aceite

- [ ] “Entrar com Google” abre o navegador do sistema e retorna ao app.
- [ ] O Perfil mostra nome, e-mail e avatar da conta Google.
- [ ] A sessão permanece após fechar e reabrir o app.
- [ ] Criar/editar/excluir conversa, nota e tag reflete no Supabase.
- [ ] Reinstalar o app ou usar outro aparelho + login restaura tudo.
- [ ] Alterações offline entram na fila e sincronizam ao voltar a internet.
- [ ] Logout apaga o cache local da conta e retorna ao login.
- [ ] Duas contas não enxergam os dados uma da outra (RLS).
- [ ] Os dados legados migrados aparecem após a decisão de migração.
- [ ] Os 19 testes atuais continuam passando e os novos cobrem os fluxos acima.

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
## Pendências imediatas

1. **Você:** revisar/aprovar o plano refinado da Feature 2 antes de eu executar.
2. **Você:** informar a porta ADB quando eu solicitar, para o build/instalação no Galaxy A05.
3. **Você:** criar o projeto no Supabase e informar URL + anon key.
4. **Você:** configurar o Google Cloud e informar Client ID/Secret ao Supabase.
5. **Você:** criar a keystore de release fixa e guardar backup + senhas fora do repositório.
6. **Você:** recriar as 10 conversas e 85 notas manualmente na versão nova (se ainda necessário) para validar a migração.
7. **Eu:** após a aprovação, executar as fases F2.1 a F2.13 e registrar cada resultado neste checklist.

---

## Próximas features

_Aguardando você enviar a próxima. Cada uma será adicionada aqui com o mesmo nível de detalhe antes da execução._
