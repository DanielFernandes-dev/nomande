# Validação manual — Android e desktop

Checklist curto e reutilizável para as fases do plano de refatoração. Ele não
substitui `npm test`; cobre o que só aparece no WebView real, no teclado virtual
e nos gestos do aparelho.

## Preparação

- [ ] Pedir/confirmar a porta ADB atual (`adb devices`); ela muda quando o Wi-Fi é reciclado.
- [ ] Rodar `npm test` e `npm run check:imports` antes do build.
- [ ] Confirmar que a migration `0002_sync_revision.sql` foi aplicada no projeto Supabase de teste/produção **antes** de instalar uma build que envie `baseRevision` (sem a coluna `revision`, o push condicional falha).
- [ ] Buildar a variante correta (`npm run tauri -- android build --debug --target aarch64` ou release).
- [ ] Instalar com `adb install -r` (release sobre debug pode exigir desinstalar; isso apaga cache e sessão locais).
- [ ] Abrir o app e confirmar que não há erro no console/logcat.
- [ ] Se for usar CDP: `adb forward tcp:9222 localabstract:webview_devtools_remote_<pid>` e recriar o forward se ele cair.

## Android — fluxos principais

- [ ] Login Google real, callback e restauração da sessão após fechar/reabrir.
- [ ] Criar conversa, abrir, enviar nota e voltar para a lista.
- [ ] Editar e excluir nota pelo toque longo físico; cancelar e confirmar.
- [ ] Criar, aplicar e remover tag; busca filtra e sobrevive ao retorno do chat.
- [ ] Perfil mostra as contagens corretas.
- [ ] Markdown: escrever, alternar Escrever/Prévia, usar a toolbar e enviar.
- [ ] Enter/Shift+Enter quebram linha; Ctrl/Cmd+Enter envia; o botão de envio funciona.
- [ ] Edição de nota aceita múltiplas linhas e preserva o Markdown original.
- [ ] Com o teclado virtual aberto, composer e textarea continuam visíveis.
- [ ] Bloco de código e URL longa rolam dentro do próprio elemento, sem overflow horizontal.
- [ ] Link `http:`/`https:` abre no navegador do sistema sem navegar o WebView.
- [ ] HTML bruto/XSS aparecem como texto e não executam.
- [ ] Nota criada/editada/excluída offline entra na fila e sincroniza ao voltar a rede.
- [ ] Persistência após reload e após `am force-stop` + relançamento.
- [ ] Backup: exportar, importar e conferir que o Markdown cru foi preservado.
- [ ] Logout: “Sair e guardar” e “Sair e descartar” com pendências na outbox.
- [ ] Login em outra conta não mostra dados da conta anterior.

## Android — sincronização entre dois aparelhos (R1)

- [ ] Aplicar a migration `0002` no ambiente de teste e confirmar `revision = 1` nas linhas existentes.
- [ ] Editar uma nota no aparelho A e confirmar que o B recebe a versão nova no próximo ciclo.
- [ ] Excluir uma conversa no A, deixar o B offline, editar a mesma conversa no B e religar: o tombstone do A não pode ser ressuscitado.
- [ ] Editar a mesma nota nos dois aparelhos com intervalos diferentes: o conflito aparece como contagem no Perfil, a versão local permanece e a remota fica no log (`nomande.conflicts.<uid>`).
- [ ] Após um conflito, confirmar que o pull não sobrescreve o registro local.
- [ ] Sair com outbox pendente, entrar de novo na mesma conta e confirmar que as operações continuam e sincronizam.
- [ ] Confirmar que uma build antiga (sem `baseRevision`) continua sincronizando após a migration.

## Android e desktop — sessão e logout (R2)

- [ ] Sair com pendências na outbox e escolher **guardar**: reentrar na mesma conta e confirmar que dados, outbox e conflitos voltaram.
- [ ] Sair com pendências e escolher **descartar**: confirmar que a recuperação daquela conta sumiu e que outra conta já guardada no aparelho continua intacta.
- [ ] Provocar um conflito de revisão, sair escolhendo guardar e reentrar: o conflito continua no log e o pull não sobrescreve a versão local.
- [ ] Deixar a rede cair durante a renovação de sessão expirada e confirmar que a outbox permanece e o app continua utilizável offline.
- [ ] Revogar a sessão no Supabase, abrir o app e confirmar que volta ao login sem apagar `nomande.data.<uid>`/`nomande.outbox.<uid>`.

## Android — navegação e layout

- [ ] Botão Voltar fecha teclado, modal/prévia, overlay e só depois troca de tela.
- [ ] Rotação/landscape mantém composer, mensagens e overlays utilizáveis.
- [ ] Rolagem da lista de conversas e do chat preserva a posição ao voltar.
- [ ] Tema escuro mantém contraste de texto, links, código e placeholders.

## Desktop

- [ ] Login, callback e restauração da sessão (keyring ou fallback documentado).
- [ ] Navegação por telas, overlays e History API.
- [ ] Criar/editar/excluir conversa e nota; Markdown e prévia.
- [ ] Sync, logout e limpeza do cache da conta.
- [ ] Janela redimensionada (ex.: 900×620, 1024×700, 1440×900) sem overflow horizontal.

## Registro

- [ ] Anotar data, aparelho/navegador, build, porta ADB e resultados no `TODO.md`.
- [ ] Registrar falhas com passos de reprodução, console/logcat e se houve perda de dados.
- [ ] Nenhum commit/push sem pedido explícito.
