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

  await t.test("chat não mostra mais tags e a barra de fixadas começa oculta", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Sem tags");

    assert.equal(await page.locator("#chat-tags").count(), 0);
    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), false);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("cabeçalho do chat abre a seleção para fixar notas", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Fixar");
    await page.fill("#message-input", "conteúdo");
    await page.click("#send-btn");

    assert.equal(await page.locator("#chat-summary-btn").count(), 0);
    assert.equal(await page.locator("#chat-edit-btn").count(), 0);
    assert.equal(await page.locator("#chat-share-btn").isVisible(), true);
    assert.equal(await page.locator("#chat-pinned-btn").isVisible(), true);

    await page.click("#message-input");
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );

    await page.click("#chat-pinned-btn");
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), true);
    assert.equal(await page.locator("#chat-detail-title").innerText(), "Fixar notas");
    assert.equal(await page.locator("#selection-pin-btn").isVisible(), true);
    assert.equal(await page.locator("#selection-pin-btn").isDisabled(), true);
    assert.equal(await page.locator("#selection-share-btn").isVisible(), false);
    assert.equal(await page.locator("#selection-forward-btn").isVisible(), false);
    // Entrar na seleção fecha o teclado sem reabri-lo ao cancelar.
    assert.notEqual(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );

    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), false);
    assert.equal(await page.locator("#chat-detail").isVisible(), true);
    assert.notEqual(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("gerenciar fixadas fica acessível sem nenhuma fixação", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Vazia");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");

    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), false);
    await page.click("#chat-share-btn");
    assert.match(await page.locator("#action-sheet").innerText(), /Gerenciar fixadas/);
    await page.getByRole("button", { name: "Gerenciar fixadas" }).click();

    assert.match(await page.locator("#action-sheet").innerText(), /Notas fixadas \(nenhuma\)/);
    assert.match(await page.locator("#action-sheet").innerText(), /Segure uma nota/);
    assert.match(await page.locator("#action-sheet").innerText(), /Resumo rápido/);

    await page.getByRole("button", { name: "Selecionar notas para fixar" }).click();
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), true);
    assert.equal(await page.locator("#chat-detail-title").innerText(), "Fixar notas");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#chat-selection-bar", { state: "hidden" });
    assert.equal(await page.locator("#chat-detail").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("resumo rápido longo cabe na largura da folha", async () => {
    const seed = () => {
      const at = "2026-06-01T00:00:00.000Z";
      const name = "Conversa com título muito longo para testar quebra de linha";
      const content = "nota longa ".repeat(30);
      localStorage.setItem("nomande.data.test-user", JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name, created_at: at, updated_at: at }],
        messages: {
          c1: [{ id: "m1", content, is_own: true, created_at: at, updated_at: at }],
        },
        tags: {},
        pinned_messages: { c1: [] },
      }));
    };

    const { context, page, errors } = await openPage({ seed });
    await page.locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Gerenciar fixadas" }).click();
    await page.getByRole("button", { name: "Resumo rápido" }).click();
    assert.match(await page.locator("#action-sheet").innerText(), /Prévia:/);

    const widths = await page.locator("#action-sheet").evaluate(el => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    assert.ok(widths.scrollWidth <= widths.clientWidth + 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("fixações órfãs são identificadas e removidas em lote", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Órfãs");
    await page.fill("#message-input", "nota que vai sumir");
    await page.click("#send-btn");

    await page.click("#chat-pinned-btn");
    await page.locator(".message-bubble").first().click();
    await page.click("#selection-pin-btn");
    await page.waitForSelector("#chat-selection-bar", { state: "hidden" });

    const chatId = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.chats[0].id;
    }, DATA_KEY);
    await page.evaluate(({ key, id }) => {
      const data = JSON.parse(localStorage.getItem(key));
      data.messages[id] = [];
      localStorage.setItem(key, JSON.stringify(data));
    }, { key: DATA_KEY, id: chatId });
    await page.reload({ waitUntil: "load" });
    await page.locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Gerenciar fixadas" }).click();
    assert.match(
      await page.locator("#action-sheet").innerText(),
      /Desafixar nota indisponível · \d{4}-\d{2}-\d{2}/
    );
    assert.match(
      await page.locator("#action-sheet").innerText(),
      /Remover 1 fixação indisponível/
    );

    await page.getByRole("button", { name: /Remover 1 fixação indisponível/ }).click();
    await page.getByRole("button", { name: "Remover" }).click();
    assert.match(await page.locator("#action-sheet").innerText(), /Notas fixadas \(nenhuma\)/);

    const pins = await page.evaluate(({ key, id }) => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.pinned_messages[id] || [];
    }, { key: DATA_KEY, id: chatId });
    assert.deepEqual(pins, []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("desafixar em lote preserva foco e rolagem da folha", async () => {
    const seed = () => {
      const at = "2026-05-10T00:00:00.000Z";
      const messages = Array.from({ length: 16 }, (_, index) => ({
        id: `m-${index + 1}`,
        content: `nota ${index + 1}`,
        is_own: true,
        created_at: at,
        updated_at: at,
      }));
      const pins = messages.map((message, index) => ({
        id: `pin-${message.id}`,
        message_id: message.id,
        created_at: new Date(Date.parse(at) + index * 60_000).toISOString(),
        updated_at: at,
      }));
      localStorage.setItem("nomande.data.test-user", JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Foco", created_at: at, updated_at: at }],
        messages: { c1: messages },
        tags: {},
        pinned_messages: { c1: pins },
      }));
    };

    const { context, page, errors } = await openPage({ seed });
    await page.locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Gerenciar fixadas" }).click();

    await page.getByRole("button", { name: "Resumo rápido" }).focus();
    await page.locator("#action-sheet").evaluate(el => {
      el.scrollTop = 120;
    });
    const before = await page.evaluate(() => ({
      scroll: document.querySelector("#action-sheet").scrollTop,
      focus: document.activeElement.textContent.replace(/\s+/g, " ").trim(),
    }));
    assert.ok(before.scroll > 0);
    assert.equal(before.focus, "Resumo rápido");

    await page
      .getByRole("button", { name: "Desafixar · nota 3", exact: true })
      .dispatchEvent("click");
    assert.match(await page.locator("#action-sheet").innerText(), /Notas fixadas \(15\)/);
    const after = await page.evaluate(() => ({
      scroll: document.querySelector("#action-sheet").scrollTop,
      focus: document.activeElement.textContent.replace(/\s+/g, " ").trim(),
    }));
    assert.ok(after.scroll > 0);
    assert.equal(after.focus, "Resumo rápido");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("falha ao fixar pelo toque longo não reentra como sucesso", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Falha toggle");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");

    await page.evaluate(() => {
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (
          key.startsWith("nomande.data.") &&
          /"pinned_messages"/.test(value) &&
          /pin-/.test(value)
        ) {
          throw new Error("quota");
        }
        return original.call(this, key, value);
      };
      window.__restoreSetItem = () => {
        Storage.prototype.setItem = original;
      };
    });

    await longPress(page, page.locator(".message-bubble"));
    await page.getByRole("button", { name: "Fixar nota", exact: true }).click();
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), true);
    assert.match(await page.locator("#action-sheet").innerText(), /Fixar nota/);
    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), false);

    const pins = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.pinned_messages[data.chats[0].id] || [];
    }, DATA_KEY);
    assert.deepEqual(pins, []);
    assert.ok(errors.some(message => /Não foi possível salvar os dados/.test(message)));
    await page.evaluate(() => window.__restoreSetItem());
    await context.close();
  });

  await t.test("cabeçalho acompanha o viewport visual deslocado", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Viewport");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");

    await page.evaluate(() => {
      const vv = window.visualViewport;
      Object.defineProperty(vv, "offsetTop", { configurable: true, get: () => 120 });
      Object.defineProperty(vv, "offsetLeft", { configurable: true, get: () => 0 });
      Object.defineProperty(vv, "height", { configurable: true, get: () => 600 });
      Object.defineProperty(vv, "width", { configurable: true, get: () => 420 });
      vv.dispatchEvent(new Event("resize"));
    });

    const box = await page.locator("#chat-detail").boundingBox();
    assert.ok(box.y >= 110 && box.y <= 130);
    assert.equal(await page.locator("#chat-back").isVisible(), true);
    assert.equal(await page.locator("#chat-pinned-btn").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("barra de fixadas preserva a rolagem horizontal ao atualizar", async () => {
    const seed = () => {
      const at = "2026-05-01T00:00:00.000Z";
      const messages = Array.from({ length: 12 }, (_, index) => ({
        id: `m-${index + 1}`,
        content: `nota ${index + 1}`,
        is_own: true,
        created_at: at,
        updated_at: at,
      }));
      const pins = messages.map((message, index) => ({
        id: `pin-${message.id}`,
        message_id: message.id,
        created_at: new Date(Date.parse(at) + index).toISOString(),
        updated_at: at,
      }));
      localStorage.setItem("nomande.data.test-user", JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Rolagem", created_at: at, updated_at: at }],
        messages: { c1: messages },
        tags: {},
        pinned_messages: { c1: pins },
      }));
    };

    const { context, page, errors } = await openPage({ seed });
    await page.locator(".chat-main").click();
    await page.waitForSelector("#chat-pinned-bar:not(.hidden)");
    const before = await page.evaluate(() => {
      const bar = document.querySelector("#chat-pinned-bar");
      bar.scrollLeft = 180;
      return bar.scrollLeft;
    });
    assert.ok(before > 0);

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Gerenciar fixadas" }).click();
    await page.getByRole("button", { name: "Desafixar · nota 1", exact: true }).click();
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    const after = await page.evaluate(
      () => document.querySelector("#chat-pinned-bar").scrollLeft
    );
    assert.ok(after > 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("teclado só abre no toque e permanece após enviar", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Foco");

    // Entrar no chat não pode abrir o teclado sozinho.
    assert.notEqual(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );

    await page.click("#message-input");
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );

    await page.fill("#message-input", "nota com foco");
    await page.click("#send-btn");
    assert.equal(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );

    // Abrir o menu da nota precisa fechar o teclado antes do overlay.
    await longPress(page, page.locator(".message-bubble"));
    assert.notEqual(
      await page.evaluate(() => document.activeElement?.id),
      "message-input"
    );
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("fixa por seleção, mostra a barra, vai para a nota e desafixa", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Fixadas");
    await page.fill("#message-input", "nota fixada");
    await page.click("#send-btn");

    const updatedBefore = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.messages[data.chats[0].id][0].updated_at;
    }, DATA_KEY);

    await page.click("#chat-pinned-btn");
    assert.equal(await page.locator("#chat-detail-title").innerText(), "Fixar notas");
    await page.locator(".message-bubble").first().click();
    assert.match(await page.locator("#selection-count").innerText(), /1 nota selecionada/);
    assert.match(await page.locator("#selection-pin-btn").innerText(), /Fixar 1 nota/);

    await page.click("#selection-pin-btn");
    assert.match(await page.locator("#toast").innerText(), /1 nota fixada/);
    await page.waitForSelector("#chat-selection-bar", { state: "hidden" });

    const stored = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      const chatId = data.chats[0].id;
      return {
        pins: data.pinned_messages[chatId] || [],
        updatedAt: data.messages[chatId][0].updated_at,
      };
    }, DATA_KEY);
    assert.equal(stored.pins.length, 1);
    assert.equal(stored.updatedAt, updatedBefore);
    assert.equal(
      stored.pins[0].message_id,
      await page.locator(".message-bubble").first().getAttribute("data-msg-id")
    );

    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), true);
    assert.match(await page.locator(".pinned-bar-count").innerText(), /1 fixada/);
    assert.match(await page.locator(".pinned-note-chip").innerText(), /nota fixada/);

    // O chip da barra leva à nota, como as mensagens fixadas do WhatsApp.
    await page.locator(".pinned-note-chip").click();
    await page.waitForSelector(".message-bubble.highlight");
    assert.equal(await page.locator("#chat-detail").isVisible(), true);

    await page.click(".pinned-bar-count");
    assert.match(await page.locator("#action-sheet").innerText(), /Notas fixadas/);
    assert.match(await page.locator("#action-sheet").innerText(), /Ir para nota · nota fixada/);
    assert.match(await page.locator("#action-sheet").innerText(), /Resumo rápido/);

    // O resumo rápido abre uma folha com o texto completo, sem toast estourado.
    await page.getByRole("button", { name: "Resumo rápido" }).click();
    assert.match(await page.locator("#action-sheet").innerText(), /Resumo de Fixadas/);
    assert.match(await page.locator("#action-sheet").innerText(), /O chat "Fixadas" tem 1 nota/);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    await page.click(".pinned-bar-count");
    await page.getByRole("button", { name: /Desafixar · nota fixada/ }).click();
    assert.match(await page.locator("#action-sheet").innerText(), /Notas fixadas \(nenhuma\)/);
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    const pinsAfter = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.pinned_messages[data.chats[0].id] || [];
    }, DATA_KEY);
    assert.deepEqual(pinsAfter, []);
    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), false);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("não duplica fixada, todas ignora fixadas e toque longo desafixa", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Já fixada");
    await page.fill("#message-input", "primeira");
    await page.click("#send-btn");
    await page.fill("#message-input", "segunda");
    await page.click("#send-btn");

    await longPress(page, page.locator(".message-bubble").first());
    await page.getByRole("button", { name: "Fixar nota", exact: true }).click();
    assert.match(await page.locator(".pinned-bar-count").innerText(), /1 fixada/);

    await page.click("#chat-pinned-btn");
    assert.equal(await page.locator(".message-bubble.pin-locked").count(), 1);
    assert.equal(
      await page.locator(".message-bubble.pin-locked").getAttribute("aria-disabled"),
      "true"
    );
    assert.equal(await page.locator("#selection-pin-btn").isDisabled(), true);

    // Tocar na fixada não seleciona (aria-disabled impede o clique normal).
    await page.locator(".message-bubble.pin-locked").dispatchEvent("click");
    assert.match(await page.locator("#selection-count").innerText(), /Selecione notas/);
    assert.equal(await page.locator("#selection-pin-btn").isDisabled(), true);

    // “Todas” seleciona só a nota ainda não fixada.
    await page.click("#selection-all-btn");
    assert.match(await page.locator("#selection-count").innerText(), /1 nota selecionada/);
    await page.click("#selection-pin-btn");
    assert.match(await page.locator("#toast").innerText(), /1 nota fixada/);
    assert.match(await page.locator(".pinned-bar-count").innerText(), /2 fixadas/);

    const pins = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.pinned_messages[data.chats[0].id] || [];
    }, DATA_KEY);
    assert.equal(pins.length, 2);
    assert.equal(new Set(pins.map(pin => pin.message_id)).size, 2);

    await longPress(page, page.locator(".message-bubble").first());
    await page.getByRole("button", { name: "Desafixar nota" }).click();
    assert.match(await page.locator(".pinned-bar-count").innerText(), /1 fixada/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("editar e excluir a nota atualizam a barra de fixadas", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Barra viva");
    await page.fill("#message-input", "versão um");
    await page.click("#send-btn");

    await page.click("#chat-pinned-btn");
    await page.locator(".message-bubble").first().click();
    await page.click("#selection-pin-btn");
    assert.match(await page.locator(".pinned-note-chip").innerText(), /versão um/);

    await longPress(page, page.locator(".message-bubble").first());
    await page.getByRole("button", { name: "Editar nota" }).click();
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    await page.fill("#modal-input", "versão dois");
    await page.click("#modal-confirm");
    assert.match(await page.locator(".pinned-note-chip").innerText(), /versão dois/);

    await longPress(page, page.locator(".message-bubble").first());
    await page.getByRole("button", { name: "Excluir nota" }).click();
    await page.getByRole("button", { name: "Excluir nota" }).click();
    await page.waitForSelector("#chat-pinned-bar", { state: "hidden" });

    const pins = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.pinned_messages[data.chats[0].id] || [];
    }, DATA_KEY);
    assert.deepEqual(pins, []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("Voltar e Escape cancelam a seleção sem sair do chat", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Cancelar seleção");
    await page.fill("#message-input", "nota");
    await page.click("#send-btn");

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Selecionar notas" }).click();
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), true);

    await page.click("#chat-back");
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), false);
    assert.equal(await page.locator("#chat-detail").isVisible(), true);

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Selecionar notas" }).click();
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), true);

    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), false);
    assert.equal(await page.locator("#chat-detail").isVisible(), true);

    // O mesmo cancelamento vale para a seleção de fixar.
    await page.click("#chat-pinned-btn");
    await page.locator(".message-bubble").first().click();
    await page.click("#chat-back");
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), false);

    await page.click("#chat-pinned-btn");
    await page.locator(".message-bubble").first().click();
    await page.keyboard.press("Escape");
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), false);
    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), false);

    const pins = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return data.pinned_messages[data.chats[0].id] || [];
    }, DATA_KEY);
    assert.deepEqual(pins, []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("seleciona notas e encaminha sem alterar a origem", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Origem");
    await page.fill("#message-input", "nota um");
    await page.click("#send-btn");
    await page.fill("#message-input", "nota dois");
    await page.click("#send-btn");
    await goToList(page);

    await createChat(page, "Destino");
    await goToList(page);

    await page
      .locator(".chat-list-item", { hasText: "Origem" })
      .locator(".chat-main")
      .click();
    await page.waitForSelector("#chat-detail:not(.hidden)");

    await page.click("#chat-share-btn");
    assert.match(await page.locator("#action-sheet").innerText(), /Selecionar notas/);
    await page.getByRole("button", { name: "Selecionar notas" }).click();
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), true);

    // Em modo de seleção o composer some para não disputar o teclado.
    assert.equal(await page.locator("#composer-editor").isVisible(), false);

    await page.locator(".message-bubble").first().click();
    assert.match(await page.locator("#selection-count").innerText(), /1 nota selecionada/);

    await page.click("#selection-forward-btn");
    await page.waitForSelector("#forward-overlay:not(.hidden)");
    assert.equal(await page.locator(".forward-item").count(), 1);
    assert.match(await page.locator(".forward-item").innerText(), /Destino/);

    await page.locator(".forward-item").click();
    assert.match(await page.locator("#forward-confirm").innerText(), /1 nota para 1 conversa/);
    await page.click("#forward-confirm");
    await page.waitForSelector("#forward-overlay", { state: "hidden" });
    assert.match(await page.locator("#toast").innerText(), /1 nota encaminhada para 1 conversa/);

    const result = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      const byName = Object.fromEntries(data.chats.map(chat => [chat.name, chat.id]));
      return {
        source: data.messages[byName.Origem] || [],
        target: data.messages[byName.Destino] || [],
        sourcePins: data.pinned_messages[byName.Origem] || [],
      };
    }, DATA_KEY);

    assert.deepEqual(result.source.map(item => item.content), ["nota um", "nota dois"]);
    assert.deepEqual(result.target.map(item => item.content), ["nota um"]);
    assert.equal(result.target[0].is_own, true);
    assert.notEqual(result.target[0].id, result.source[0].id);
    assert.deepEqual(result.sourcePins, []);
    assert.equal(await page.locator("#chat-selection-bar").isVisible(), false);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("compartilhar a conversa avisa quando não há app nativo", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Compartilhar");
    await page.fill("#message-input", "texto **markdown**");
    await page.click("#send-btn");

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Compartilhar a conversa" }).click();
    assert.match(
      await page.locator("#toast").innerText(),
      /Compartilhamento não disponível neste aparelho/
    );
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("compartilhamento nativo recebe Markdown puro", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Markdown");
    await page.fill("#message-input", "texto **negrito** e `código`");
    await page.click("#send-btn");

    await page.evaluate(() => {
      window.__shareCalls = [];
      globalThis.__TAURI__ = {
        core: {
          async invoke(command, args) {
            window.__shareCalls.push({ command, args });
          },
        },
      };
    });

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Compartilhar a conversa" }).click();
    const calls = await page.evaluate(() => window.__shareCalls);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].command, "plugin:share|share_text");
    assert.match(calls[0].args.text, /\*\*negrito\*\*/);
    assert.match(calls[0].args.text, /`código`/);
    assert.doesNotMatch(calls[0].args.text, /<strong>/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("anexo de imagem é validado e copiado para o armazenamento privado", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Anexos F7");

    await page.evaluate(() => {
      window.__mediaCalls = [];
      const png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13];
      globalThis.__TAURI__ = {
        core: {
          async invoke(command, args, options) {
            window.__mediaCalls.push({ command, args, options });
            if (command === "plugin:dialog|open") {
              return "content://media/external/images/media/42/photo.png";
            }
            if (command === "plugin:fs|read_file") {
              if (String(args.path).endsWith("manifest.json")) throw new Error("not found");
              // Tauri 2 devolve binário como ArrayBuffer.
              return Uint8Array.from(png).buffer;
            }
            if (command === "plugin:fs|mkdir") return null;
            if (command === "plugin:fs|write_file") return null;
            throw new Error(`comando inesperado: ${command}`);
          },
        },
        path: {
          async appLocalDataDir() {
            return "/data/user/0/com.nomande.app/files";
          },
        },
      };
    });

    await page.click("#attach-btn");
    assert.equal(await page.locator("#action-sheet-overlay").isVisible(), true);
    await page.getByRole("button", { name: "Selecionar imagem" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    const calls = await page.evaluate(() => window.__mediaCalls);
    const dialog = calls.find(call => call.command === "plugin:dialog|open");
    assert.ok(dialog);
    assert.equal(dialog.args.options.multiple, false);
    assert.deepEqual(dialog.args.options.filters[0].extensions.slice(0, 3), [
      "image/jpeg",
      "image/png",
      "image/webp",
    ]);
    const writes = calls.filter(call => call.command === "plugin:fs|write_file");
    assert.equal(writes.length, 2);
    const binary = writes.find(call => {
      const body = call.args;
      const first = body instanceof ArrayBuffer ? new Uint8Array(body)[0] : body?.[0];
      return first === 137 && call.options?.headers?.path;
    });
    assert.ok(binary, "bytes da imagem foram gravados fora do localStorage");
    const binaryPath = decodeURIComponent(binary.options.headers.path);
    assert.match(binaryPath, /^\/data\/user\/0\/com\.nomande\.app\/files\/nomande\/users\/test-user\/chats\/[^/]+\/attachments\/att_[^/]+\.png$/);
    const manifestWrite = writes.find(call => decodeURIComponent(call.options?.headers?.path || "").endsWith("/attachments/manifest.json"));
    assert.ok(manifestWrite, "manifesto local deve ser gravado no caminho absoluto");
    assert.match(decodeURIComponent(manifestWrite.options.headers.path), /^\/data\/user\/0\/com\.nomande\.app\/files\/nomande\/users\/test-user\/chats\/[^/]+\/attachments\/manifest\.json$/);
    assert.match(await page.locator("#toast").innerText(), /Imagem importada/);
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).sort()), [
      DATA_KEY,
      `nomande.migration.${TEST_UID}`,
      "nomande.session",
    ]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("anexo inválido é recusado sem gravar arquivo", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Anexo inválido");

    await page.evaluate(() => {
      window.__mediaCalls = [];
      const html = new TextEncoder().encode("<html>nao é pdf</html>").buffer;
      globalThis.__TAURI__ = {
        core: {
          async invoke(command, args, options) {
            window.__mediaCalls.push({ command, args, options });
            if (command === "plugin:dialog|open") return "file:///tmp/falso.pdf";
            if (command === "plugin:fs|read_file") {
              if (String(args.path).endsWith("manifest.json")) throw new Error("not found");
              return html;
            }
            if (command === "plugin:fs|mkdir" || command === "plugin:fs|write_file") return null;
            throw new Error(`comando inesperado: ${command}`);
          },
        },
        path: { async appLocalDataDir() { return "/data/user/0/com.nomande.app/files"; } },
      };
    });

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar documento PDF" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    const calls = await page.evaluate(() => window.__mediaCalls);
    assert.equal(calls.some(call => call.command === "plugin:fs|write_file"), false);
    assert.match(await page.locator("#toast").innerText(), /conteúdo do arquivo/i);
    const pageErrors = errors.filter(e => !e.startsWith("console: [nomande] Falha ao importar arquivo:") && !e.startsWith("console: [nomande][media]"));
    assert.deepEqual(pageErrors, []);
    await context.close();
  });

  await t.test("anexo importado aparece no histórico como cartão e sobrevive ao reabrir o chat", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Biblioteca");

    await page.evaluate(() => {
      window.__mediaCalls = [];
      const png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13];
      const pdf = [37, 80, 68, 70, 45, 49, 46, 52, 10, 37];
      const files = new Map();
      globalThis.__TAURI__ = {
        core: {
          async invoke(command, args, options) {
            window.__mediaCalls.push({ command, args, options });
            if (command === "plugin:dialog|open") {
              const kind = args.options?.filters?.[0]?.extensions?.includes("application/pdf") ? "pdf" : "image";
              return kind === "pdf"
                ? "content://com.android.providers.downloads/documents/contrato.pdf"
                : "content://media/external/images/media/42/foto.png";
            }
            if (command === "plugin:fs|read_file") {
              if (files.has(args.path)) return files.get(args.path);
              if (String(args.path).endsWith("manifest.json")) throw new Error("not found");
              if (String(args.path).endsWith(".pdf")) return Uint8Array.from(pdf).buffer;
              return Uint8Array.from(png).buffer;
            }
            if (command === "plugin:fs|mkdir") return null;
            if (command === "plugin:fs|write_file") {
              const path = options?.headers?.path ? decodeURIComponent(options.headers.path) : args?.path;
              files.set(path, Array.from(new Uint8Array(args)));
              return null;
            }
            throw new Error(`comando inesperado: ${command}`);
          },
        },
        path: {
          async appLocalDataDir() {
            return "/data/user/0/com.nomande.app/files";
          },
        },
      };
    });

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar imagem" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 1);

    assert.equal(await page.locator(".attachment-bubble").count(), 1);
    assert.equal(await page.locator(".attachment-card-compact").count(), 0);
    assert.equal(await page.locator(".attachment-media-btn").getAttribute("aria-label"), "Abrir foto");
    assert.doesNotMatch(await page.locator(".attachment-bubble").first().innerText(), /Foto|foto\.png/);

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar documento PDF" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);

    const texts = await page.locator(".attachment-bubble").allInnerTexts();
    assert.doesNotMatch(texts.join("\n"), /foto\.png|contrato\.pdf/);
    assert.match(texts.join("\n"), /PDF/);

    // Biblioteca da conversa: filtros e itens vêm somente do chat atual.
    await page.click("#chat-attachments-btn");
    await page.waitForSelector("#action-sheet-overlay:not(.hidden)");
    await page.getByRole("button", { name: "Fotos (1)" }).waitFor();
    const library = await page.locator("#action-sheet").innerText();
    assert.match(library, /Arquivos da conversa/);
    assert.match(library, /Foto ·/);
    assert.match(library, /PDF ·/);
    assert.doesNotMatch(library, /foto\.png|contrato\.pdf/);

    await page.getByRole("button", { name: "PDFs (1)" }).click();
    await page.getByRole("button", { name: /^PDF ·/ }).waitFor();
    const pdfOnly = await page.locator("#action-sheet").innerText();
    assert.match(pdfOnly, /PDF ·/);
    assert.doesNotMatch(pdfOnly, /foto\.png|contrato\.pdf/);
    await page.keyboard.press("Escape");
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    // Reabre o chat: o manifesto local deve renderizar os anexos.
    await page.click("#chat-back");
    await page.waitForSelector("#chat-detail", { state: "hidden" });
    await page.locator(".chat-list-item").first().click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    assert.equal(await page.locator(".attachment-bubble").count(), 2);

    assert.deepEqual(errors, []);
    await context.close();
  });


  await t.test("Photo Picker pode retornar URI opaca sem extensão (imagem e PDF)", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "SAF opaco");

    await page.evaluate(() => {
      window.__mediaCalls = [];
      const png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13];
      const pdf = [37, 80, 68, 70, 45, 49, 46, 52, 10, 37];
      const files = new Map();
      globalThis.__TAURI__ = {
        core: {
          async invoke(command, args, options) {
            window.__mediaCalls.push({ command, args, options });
            if (command === "plugin:dialog|open") {
              const kind = args.options?.filters?.[0]?.extensions?.includes("application/pdf") ? "pdf" : "image";
              return kind === "pdf"
                ? "content://com.android.providers.media.documents/document/image%3A1000000123"
                : "content://com.google.android.apps.photopicker/0/1/mediakey%3A%2Flocal%253Aabc-123";
            }
            if (command === "plugin:fs|read_file") {
              if (files.has(args.path)) return files.get(args.path);
              if (String(args.path).endsWith("manifest.json")) throw new Error("not found");
              if (String(args.path).includes("documents/document")) return Uint8Array.from(pdf).buffer;
              return Uint8Array.from(png).buffer;
            }
            if (command === "plugin:fs|mkdir") return null;
            if (command === "plugin:fs|write_file") {
              const path = options?.headers?.path ? decodeURIComponent(options.headers.path) : args?.path;
              files.set(path, Array.from(new Uint8Array(args)));
              return null;
            }
            throw new Error(`comando inesperado: ${command}`);
          },
        },
        path: { async appLocalDataDir() { return "/data/user/0/com.nomande.app/files"; } },
      };
    });

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar imagem" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 1);

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar documento PDF" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);

    const texts = await page.locator(".attachment-bubble").allInnerTexts();
    assert.equal(await page.locator('.attachment-bubble[data-attachment-kind="image"] .attachment-preview').getAttribute("alt"), "Foto");
    assert.match(texts.join("\n"), /PDF/);
    assert.doesNotMatch(texts.join("\n"), /Foto|imagem\.png|imagem\.jpg|documento\.pdf/i);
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
