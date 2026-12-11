import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

test("fluxos de interface e navegação", async t => {

  await t.test("abre na lista, sem erros de console", async () => {
    const { context, page, errors } = await openPage();
    await page.waitForSelector("#app-content");
    assert.match(await page.locator("#app-content").innerText(), /Nenhuma conversa ainda/);
    assert.equal(await page.locator("#app-header").isVisible(), true);
    assert.equal(await page.locator("#menu-btn").isVisible(), true);
    assert.equal(await page.locator("#search-input").isVisible(), true);
    assert.equal(await page.locator("#new-chat-fab").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("modal responde a Enter e Escape", async () => {
    const { context, page, errors } = await openPage();
    await page.click("#new-chat-fab");
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    await page.fill("#modal-input", "Cancelada");
    await page.press("#modal-input", "Escape");
    await page.waitForSelector("#modal-overlay", { state: "hidden" });
    assert.equal(await page.locator(".chat-list-item").count(), 0);

    await page.click("#new-chat-fab");
    await page.fill("#modal-input", "Confirmada");
    await page.press("#modal-input", "Enter");
    await page.waitForSelector("#chat-detail:not(.hidden)");
    assert.equal(await page.locator("#chat-detail-title").innerText(), "Confirmada");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("no celular os botoes inline somem e o toque longo assume", async () => {
    const { context, page, errors } = await openPage({ touch: true });
    await createChat(page, "Toque");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");
    await goToList(page);

    const displays = await page.evaluate(() => ({
      chatActions: getComputedStyle(document.querySelector(".chat-actions")).display,
      messageActions: getComputedStyle(document.querySelector(".message-actions")).display,
    }));

    assert.deepEqual(displays, { chatActions: "none", messageActions: "none" });
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("cria conversa, abre o chat, envia nota e volta", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Trabalho");
    assert.equal(await page.locator("#chat-detail-title").innerText(), "Trabalho");
    assert.equal(await page.locator("#app-header").isVisible(), false);

    await page.fill("#message-input", "primeira nota");
    await page.click("#send-btn");
    assert.equal(await page.locator(".message-text").last().innerText(), "primeira nota");

    await goToList(page);
    assert.equal(await page.locator(".chat-name").innerText(), "Trabalho");
    assert.equal(await page.locator("#app-header").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("backdrop da folha de ações fecha o menu", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Backdrop");
    await goToList(page);
    await longPress(page, page.locator(".chat-list-item").first());
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), true);
    await page.waitForTimeout(300);
    await page.mouse.click(8, 8);
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    assert.equal(await page.locator("#chat-detail").isVisible(), false);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("toque longo na conversa edita e exclui", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Original");
    await goToList(page);

    await longPress(page, page.locator(".chat-list-item"));
    assert.match(await page.locator("#action-sheet").innerText(), /Editar conversa/);
    assert.match(await page.locator("#action-sheet").innerText(), /Excluir conversa/);
    await page.getByRole("button", { name: "Editar conversa" }).click();
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    assert.equal(await page.inputValue("#modal-input"), "Original");
    await page.fill("#modal-input", "Renomeada");
    await page.click("#modal-confirm");
    await page.waitForSelector("#modal-overlay", { state: "hidden" });
    assert.equal(await page.locator(".chat-name").innerText(), "Renomeada");

    await longPress(page, page.locator(".chat-list-item"));
    await page.getByRole("button", { name: "Excluir conversa" }).click();
    assert.match(await page.locator("#action-sheet").innerText(), /Excluir a conversa "Renomeada"\?/);
    await page.getByRole("button", { name: "Excluir conversa" }).click();
    await page.waitForSelector(".chat-list-item", { state: "detached" });
    assert.match(await page.locator("#app-content").innerText(), /Nenhuma conversa ainda/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("toque longo na nota edita e exclui com confirmação", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Notas");
    await page.fill("#message-input", "nota original");
    await page.click("#send-btn");

    await longPress(page, page.locator(".message-bubble"));
    assert.match(await page.locator("#action-sheet").innerText(), /Editar nota/);
    await page.getByRole("button", { name: "Editar nota" }).click();
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    await page.fill("#modal-input", "nota editada");
    await page.click("#modal-confirm");
    assert.equal(await page.locator(".message-text").innerText(), "nota editada");

    await longPress(page, page.locator(".message-bubble"));
    await page.getByRole("button", { name: "Excluir nota" }).click();
    assert.match(await page.locator("#action-sheet").innerText(), /Excluir esta nota\?/);
    await page.getByRole("button", { name: "Excluir nota" }).click();
    assert.match(await page.locator("#chat-messages").innerText(), /Nenhuma nota ainda/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("busca filtra e sobrevive ao retorno do chat", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Alfa");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");
    await goToList(page);

    await page.click("#new-chat-fab");
    await page.fill("#modal-input", "Beta");
    await page.click("#modal-confirm");
    await goToList(page);

    await page.fill("#search-input", "alf");
    assert.equal(await page.locator(".chat-list-item").count(), 1);
    assert.equal(await page.locator(".chat-name").innerText(), "Alfa");

    await page.locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    await goToList(page);
    assert.equal(await page.inputValue("#search-input"), "alf");
    assert.equal(await page.locator(".chat-list-item").count(), 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("menu lateral só na lista, perfil com contagens e voltar", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Perfil");
    await page.fill("#message-input", "uma");
    await page.click("#send-btn");
    await page.fill("#message-input", "duas");
    await page.click("#send-btn");
    await goToList(page);

    await page.click("#menu-btn");
    assert.equal(await page.locator("#sidebar-overlay").isVisible(), true);
    await page.click("#sidebar-profile");
    await page.waitForSelector("#sidebar-overlay", { state: "hidden" });
    assert.equal(await page.locator(".stat-value").first().innerText(), "1");
    assert.equal(await page.locator(".stat-value").last().innerText(), "2");
    assert.equal(await page.locator("#header-back").isVisible(), true);
    assert.equal(await page.locator("#menu-btn").isVisible(), false);
    assert.equal(await page.locator("#new-chat-fab").isVisible(), false);

    await page.click("#header-back");
    await page.waitForSelector(".chat-list-item");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("tags usam prompt e removem sem confirmação", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Tags");

    page.once("dialog", dialog => dialog.accept("importante"));
    await page.locator("#chat-tags .tag-chip").last().click();
    assert.equal(await page.locator("#chat-tags .tag-chip").first().innerText(), "importante\n×");

    await page.locator("#chat-tags .tag-chip button").first().click();
    assert.equal(await page.locator("#chat-tags .tag-chip").count(), 1);
    assert.equal(await page.locator("#chat-tags .tag-chip").innerText(), "+");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("resumo continua toast e botão de compartilhar foi removido", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Resumo");
    await page.fill("#message-input", "conteúdo");
    await page.click("#send-btn");

    await page.click("#chat-summary-btn");
    assert.match(await page.locator("#toast").innerText(), /O chat "Resumo" tem 1 nota/);
    assert.equal(await page.locator("#toast").isVisible(), true);

    assert.equal(await page.locator("#chat-share-btn").count(), 0);
    await page.click("#chat-edit-btn");
    assert.equal(await page.locator("#chat-detail").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("voltar do Android fecha overlay antes de trocar de tela", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Histórico");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");

    await longPress(page, page.locator(".message-bubble"));
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), true);
    await historyBack(page);
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), false);
    assert.equal(await page.locator("#chat-detail").isVisible(), true);

    await historyBack(page);
    assert.equal(await page.locator("#chat-detail").isVisible(), false);
    assert.equal(await page.locator(".chat-list-item").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("abas do editor e folha de ações funcionam por teclado", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Teclado");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");

    const writeTab = page.locator('#composer-tabs [data-mode="write"]');
    const previewTab = page.locator('#composer-tabs [data-mode="preview"]');
    await writeTab.focus();
    await page.keyboard.press("ArrowRight");
    assert.equal(await previewTab.getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#composer-editor [data-preview]").isVisible(), true);

    await page.keyboard.press("ArrowLeft");
    assert.equal(await writeTab.getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#message-input").isVisible(), true);

    await longPress(page, page.locator(".message-bubble"));
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), true);
    assert.equal(
      await page.evaluate(() => document.activeElement?.getAttribute("data-action-index")),
      "0"
    );
    await page.keyboard.press("Escape");
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    assert.equal(await page.locator("#chat-detail").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("contratos do navegador e do fluxo", async () => {
    const { context, page } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { appFlow } = await import("/js/flows/appFlow.js");
      const { createNavigator } = await import("/js/core/navigate.js");
      const calls = [];
      const screens = {
        chats: { onEnter: (params, meta) => calls.push(["chats", params, meta]) },
        chat: { onEnter: (params, meta) => calls.push(["chat", params, meta]) },
        profile: { onEnter: (params, meta) => calls.push(["profile", params, meta]) },
      };
      const overlays = {};
      for (const [name, node] of Object.entries(appFlow.nodes)) {
        if (node.type === "overlay") overlays[name] = { onEnter: params => calls.push([name, params]) };
      }

      let invalidMessage = "";
      let brokenFlowMessage = "";
      const nav = createNavigator({ flow: appFlow, screens, overlays, applyChrome: () => {} });
      nav.start();

      try {
        nav.dispatch("naoExiste");
      } catch (error) {
        invalidMessage = error.message;
      }

      nav.dispatch("openChat", { chatId: "abc" });
      const afterOpen = nav.current();

      nav.dispatch("openNoteMenu", { chatId: "abc", messageId: "m1" });
      const afterOverlay = nav.current();

      nav.dispatch("editNote", { chatId: "abc", messageId: "m1" });
      const afterReplace = nav.current();

      const broken = {
        initial: "a",
        nodes: { a: { type: "screen", on: { go: "sumiu" } } },
      };
      try {
        createNavigator({ flow: broken, screens: {}, overlays: {}, applyChrome: () => {} });
      } catch (error) {
        brokenFlowMessage = error.message;
      }

      return {
        calls,
        invalidMessage,
        brokenFlowMessage,
        afterOpen,
        afterOverlay,
        afterReplace,
      };
    });

    assert.match(result.invalidMessage, /não declarada/);
    assert.match(result.brokenFlowMessage, /nó inexistente "sumiu"/);
    assert.equal(result.afterOpen.screen, "chat");
    assert.deepEqual(result.afterOpen.params, { chatId: "abc" });
    assert.equal(result.afterOverlay.overlay, "menuNote");
    assert.equal(result.afterReplace.overlay, "editNote");
    const chatEnter = result.calls.find(call => call[0] === "chat");
    assert.deepEqual(chatEnter[1], { chatId: "abc" });
    await context.close();
  });

  await t.test("rotação para paisagem mantém chat e envio", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Rotação");
    await page.fill("#message-input", "nota retrato");
    await page.click("#send-btn");

    await page.setViewportSize({ width: 820, height: 420 });
    assert.equal(await page.locator("#chat-detail").isVisible(), true);
    assert.equal(await page.locator("#message-input").isVisible(), true);
    assert.equal(await page.locator("#send-btn").isVisible(), true);

    await page.fill("#message-input", "nota paisagem");
    await page.click("#send-btn");
    await page.setViewportSize({ width: 420, height: 820 });

    assert.equal(await page.locator(".message-text").last().innerText(), "nota paisagem");
    assert.equal(await page.locator(".message-text").count(), 2);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("Voltar fecha modal e preserva rascunho em prévia", async () => {
    const { context, page, errors } = await openPage();

    await page.click("#new-chat-fab");
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    await historyBack(page);
    await page.waitForSelector("#modal-overlay", { state: "hidden" });
    assert.equal(await page.locator("#app-content").isVisible(), true);

    await createChat(page, "Voltar");
    await page.fill("#message-input", "rascunho em prévia");
    await page.locator('#composer-tabs [data-mode="preview"]').click();
    assert.equal(await page.locator("#composer-editor [data-preview]").isVisible(), true);

    await historyBack(page);
    await page.waitForSelector("#chat-detail", { state: "hidden" });

    // Viewport reduzido simula o teclado virtual aberto ao reabrir.
    await page.setViewportSize({ width: 420, height: 400 });
    await page.locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");

    assert.equal(await page.inputValue("#message-input"), "rascunho em prévia");
    assert.equal(await page.locator("#message-input").isVisible(), true);
    assert.equal(
      await page.locator('#composer-tabs [data-mode="write"]').getAttribute("aria-selected"),
      "true"
    );
    assert.equal(await page.locator("#composer-editor [data-preview]").isVisible(), false);

    await page.setViewportSize({ width: 420, height: 820 });
    assert.deepEqual(errors, []);
    await context.close();
  });
});
