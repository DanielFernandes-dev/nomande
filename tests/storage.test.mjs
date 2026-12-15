import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

test("storage local e rascunhos", async t => {

  await t.test("rascunho persiste por conta e conversa após recarregar", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Rascunho");
    await page.fill("#message-input", "rascunho persistido");
    await page.waitForTimeout(350);

    const stored = await page.evaluate((uid) =>
      localStorage.getItem(`nomande.drafts.${uid}`)
    , TEST_UID);
    assert.match(stored || "", /rascunho persistido/);

    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".chat-list-item");
    await page.locator(".chat-list-item", { hasText: "Rascunho" }).locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    assert.equal(await page.inputValue("#message-input"), "rascunho persistido");

    // Draft de outra conta não vaza.
    const leak = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const storage = createStorage();
      storage.setNamespace("outra-conta");
      return storage.getDraft("qualquer");
    });
    assert.equal(leak, "");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("chat pagina notas antigas sob demanda", async () => {
    const { context, page, errors } = await openPage();
    await page.evaluate((key) => {
      const at = "2026-01-01T00:00:00.000Z";
      const messages = Array.from({ length: 60 }, (_, index) => ({
        id: `m-${index + 1}`,
        content: `nota ${index + 1}`,
        is_own: true,
        created_at: at,
        updated_at: at,
      }));
      localStorage.setItem(key, JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Paginação", created_at: at, updated_at: at }],
        messages: { c1: messages },
        tags: {},
      }));
    }, DATA_KEY);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".chat-list-item");

    await page.locator(".chat-list-item", { hasText: "Paginação" }).locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");

    assert.equal(await page.locator(".message-bubble").count(), 50);
    assert.equal(await page.locator(".load-older-btn").count(), 1);
    assert.match(await page.locator(".load-older-btn").innerText(), /10/);
    assert.equal((await page.locator(".message-bubble").last().innerText()).includes("nota 60"), true);

    await page.locator(".load-older-btn").click();
    assert.equal(await page.locator(".message-bubble").count(), 60);
    assert.equal(await page.locator(".load-older-btn").count(), 0);
    assert.match(await page.locator(".message-bubble").first().innerText(), /nota 1/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("falha de gravação mostra toast e mantém estado anterior", async () => {
    const { context, page } = await openPage();
    await createChat(page, "Falha");
    await page.fill("#message-input", "nota antes da falha");
    await page.click("#send-btn");
    await page.waitForSelector(".message-bubble");

    const result = await page.evaluate(async (key) => {
      const { createStorage } = await import("/js/core/storage.js");
      const before = localStorage.getItem(key);
      const messages = [];
      const originalError = console.error;
      console.error = (...args) => { messages.push(args.map(String).join(" ")); };
      let calls = 0;
      const storage = createStorage({
        onWriteError: () => { calls += 1; },
      });
      storage.setNamespace("test-user");

      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, value) {
        if (k === key) throw new Error("quota");
        return original.call(this, k, value);
      };
      let returned;
      try {
        returned = storage.saveChats([{ id: "x", name: "quebrado", created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" }]);
      } finally {
        Storage.prototype.setItem = original;
        console.error = originalError;
      }

      return {
        returned,
        calls,
        kept: localStorage.getItem(key) === before,
        name: JSON.parse(localStorage.getItem(key)).chats[0].name,
        logged: messages.some(message => message.includes("Não foi possível salvar os dados")),
      };
    }, DATA_KEY);

    assert.equal(result.returned, false);
    assert.equal(result.calls, 1);
    assert.equal(result.kept, true);
    assert.equal(result.name, "Falha");
    assert.equal(result.logged, true);
    await context.close();
  });

  await t.test("pinMany grava o lote uma vez e não altera a nota", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createPinActions } = await import("/js/actions/pins.js");

      const at = "2026-01-01T00:00:00.000Z";
      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Lote", created_at: at, updated_at: at }],
        messages: {
          c1: ["m1", "m2", "m3"].map(id => ({
            id,
            content: `nota ${id}`,
            is_own: true,
            created_at: at,
            updated_at: at,
          })),
        },
        tags: {},
        pinned_messages: {},
      });

      const recorded = [];
      const pins = createPinActions(storage, {
        record: (...args) => recorded.push(args),
      });
      pins.pin("c1", "m1");
      const before = storage.getMessages("c1").map(message => message.updated_at);
      const count = pins.pinMany("c1", ["m1", "m2", "m2", "sumiu"]);
      const after = storage.getMessages("c1").map(message => message.updated_at);
      const saved = storage.getPinned("c1").map(pin => pin.message_id);
      const recordedAfter = recorded.length;

      const rawBefore = localStorage.getItem("nomande.data.u1");
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = () => {
        throw new Error("quota");
      };
      let failed;
      try {
        failed = pins.pinMany("c1", ["m3"]);
      } finally {
        Storage.prototype.setItem = original;
      }
      const rawAfter = localStorage.getItem("nomande.data.u1");

      return {
        count,
        before,
        after,
        saved,
        recordedAfter,
        failed,
        kept: rawBefore === rawAfter,
        savedAfterFailure: storage.getPinned("c1").map(pin => pin.message_id),
      };
    });

    assert.equal(result.count, 1);
    assert.deepEqual(result.after, result.before);
    assert.deepEqual(result.saved, ["m1", "m2"]);
    assert.equal(result.recordedAfter, 2);
    assert.equal(result.failed, null);
    assert.equal(result.kept, true);
    assert.deepEqual(result.savedAfterFailure, ["m1", "m2"]);
    // A falha de cota é esperada neste teste; o app avisa e mantém o estado.
    assert.equal(errors.length, 1);
    assert.match(errors[0], /Não foi possível salvar os dados/);
    await context.close();
  });

  await t.test("desafixar remove todas as duplicatas da mesma nota", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createPinActions } = await import("/js/actions/pins.js");

      const at = "2026-01-01T00:00:00.000Z";
      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Duplicatas", created_at: at, updated_at: at }],
        messages: {
          c1: ["m1", "m2"].map(id => ({
            id,
            content: `nota ${id}`,
            is_own: true,
            created_at: at,
            updated_at: at,
          })),
        },
        tags: {},
        pinned_messages: {
          c1: [
            { id: "pin-m1", message_id: "m1", created_at: at, updated_at: at },
            { id: "pin-outro", message_id: "m1", created_at: at, updated_at: at },
            { id: "pin-m2", message_id: "m2", created_at: at, updated_at: at },
          ],
        },
      });

      const recorded = [];
      const pins = createPinActions(storage, {
        record: (...args) => recorded.push(args),
      });
      const listed = pins.list("c1").map(pin => pin.message_id);
      const removed = pins.unpin("c1", "m1");

      return {
        listed,
        removed,
        stored: storage.getPinned("c1").map(pin => pin.id),
        recorded,
      };
    });

    assert.deepEqual(result.listed, ["m1", "m2"]);
    assert.equal(result.removed, true);
    assert.deepEqual(result.stored, ["pin-m2"]);
    assert.deepEqual(result.recorded, [
      ["pinned_messages", "delete", "pin-m1"],
      ["pinned_messages", "delete", "pin-outro"],
    ]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("ir para nota fixada expande a janela e destaca a nota antiga", async () => {
    const { context, page, errors } = await openPage();
    await page.evaluate(key => {
      const at = "2026-01-01T00:00:00.000Z";
      const messages = Array.from({ length: 60 }, (_, index) => ({
        id: `m-${index + 1}`,
        content: `nota ${index + 1}`,
        is_own: true,
        created_at: at,
        updated_at: at,
      }));
      localStorage.setItem(key, JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Janela", created_at: at, updated_at: at }],
        messages: { c1: messages },
        tags: {},
        pinned_messages: {
          c1: [
            {
              id: "pin-m-1",
              message_id: "m-1",
              created_at: at,
              updated_at: at,
            },
          ],
        },
      }));
    }, DATA_KEY);
    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".chat-list-item");

    await page.locator(".chat-list-item", { hasText: "Janela" }).locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    assert.equal(await page.locator(".message-bubble").count(), 50);

    await page.locator(".pinned-bar-count").click();
    await page.getByRole("button", { name: /Ir para nota · nota 1$/ }).click();
    await page.waitForSelector(".message-bubble.highlight");

    // A nota mais antiga não estava na janela: o salto carrega o histórico.
    assert.equal(await page.locator(".message-bubble").count(), 60);
    assert.match(await page.locator(".message-bubble").first().innerText(), /nota 1/);
    await page.waitForTimeout(1600);
    assert.equal(await page.locator(".message-bubble.highlight").count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
