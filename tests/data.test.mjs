import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

test("dados, migração e backup", async t => {

  await t.test("migra chaves antigas para nomande.data", async () => {
    const seed = () => {
      localStorage.setItem("nomande.chats", JSON.stringify([
        { id: "c1", name: "Legada", created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" },
      ]));
      localStorage.setItem("nomande.messages.c1", JSON.stringify([
        { id: "m1", content: "nota legada", is_own: true, created_at: "2026-01-01T00:00:00.000Z" },
      ]));
      localStorage.setItem("nomande.tags.c1", JSON.stringify([
        { id: "t1", name: "antiga", created_at: "2026-01-01T00:00:00.000Z" },
      ]));
    };

    const { context, page, errors } = await openPage({ seed, migrationDone: false });
    await page.waitForSelector("#migration-device");
    assert.match(await page.locator("#app-content").innerText(), /Este aparelho/);

    await page.click("#migration-device");
    await page.waitForSelector(".chat-list-item");
    assert.equal(await page.locator(".chat-name").innerText(), "Legada");

    const stored = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      return {
        data,
        legacyKeys: Object.keys(localStorage).filter(
          name =>
            name === "nomande.chats" ||
            name.startsWith("nomande.messages.") ||
            name.startsWith("nomande.tags.")
        ),
      };
    }, DATA_KEY);

    assert.equal(stored.data.chats[0].id, "c1");
    assert.equal(stored.data.messages.c1[0].content, "nota legada");
    assert.equal(stored.data.tags.c1[0].name, "antiga");
    assert.deepEqual(stored.legacyKeys, []);
    assert.equal(
      await page.evaluate(() => localStorage.getItem("nomande.data")),
      null
    );

    await page.locator(".chat-main").click();
    assert.equal(await page.locator(".message-text").innerText(), "nota legada");
    // As tags continuam nos dados, mas não têm mais UI no chat.
    assert.equal(await page.locator("#chat-tags").count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("migração não apaga a origem quando a gravação falha", async () => {
    const seed = () => {
      const at = "2026-01-01T00:00:00.000Z";
      localStorage.setItem(
        "nomande.data",
        JSON.stringify({
          chats: [{ id: "c1", name: "Legada", created_at: at, updated_at: at }],
          messages: {},
          tags: {},
        })
      );

      // Simula falta de espaço só na chave da conta.
      const original = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (String(key).startsWith("nomande.data.")) {
          throw new Error("quota");
        }
        return original.call(this, key, value);
      };
    };

    const { context, page } = await openPage({ seed, migrationDone: false });
    await page.waitForSelector("#migration-device");
    await page.click("#migration-device");
    await page.waitForFunction(() =>
      document.querySelector("#migration-status")?.textContent.includes("Não foi possível concluir")
    );

    const state = await page.evaluate(uid => ({
      preAccount: localStorage.getItem("nomande.data") !== null,
      account: localStorage.getItem(`nomande.data.${uid}`),
      migrationDone: localStorage.getItem(`nomande.migration.${uid}`),
      deviceEnabled: !document.querySelector("#migration-device").disabled,
    }), TEST_UID);

    assert.equal(state.preAccount, true);
    assert.equal(state.account, null);
    assert.equal(state.migrationDone, null);
    assert.equal(state.deviceEnabled, true);
    await context.close();
  });

  await t.test("mantém o formato de nomande.data ao criar e editar", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Formato");
    await page.fill("#message-input", "nota formatada");
    await page.click("#send-btn");

    const stored = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      const chat = data.chats[0];
      return {
        keys: Object.keys(data).sort(),
        version: data.version,
        chatKeys: Object.keys(chat).sort(),
        chatName: chat.name,
        messageKeys: Object.keys(data.messages[chat.id][0]).sort(),
        messageContent: data.messages[chat.id][0].content,
        localStorageKeys: Object.keys(localStorage).sort(),
      };
    }, DATA_KEY);

    assert.deepEqual(stored.keys, [
      "chats",
      "messages",
      "pinned_messages",
      "tags",
      "version",
    ]);
    assert.equal(stored.version, 1);
    assert.deepEqual(stored.chatKeys, ["created_at", "id", "name", "updated_at"]);
    assert.equal(stored.chatName, "Formato");
    assert.deepEqual(stored.messageKeys, ["content", "created_at", "id", "is_own", "updated_at"]);
    assert.equal(stored.messageContent, "nota formatada");
    assert.deepEqual(stored.localStorageKeys, [
      DATA_KEY,
      `nomande.migration.${TEST_UID}`,
      "nomande.session",
    ]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("versiona o formato e recusa versões futuras", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-01-01T00:00:00.000Z";
      const legacy = { chats: [], messages: {}, tags: {} };

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Atual", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      const before = localStorage.getItem("nomande.data.u1");
      const exportVersion = JSON.parse(storage.export()).version;
      const future = storage.import(
        JSON.stringify({ ...legacy, version: 99 })
      );
      const afterFuture = localStorage.getItem("nomande.data.u1");
      const invalidReplace = storage.replaceAll({
        chats: [{ id: 1 }],
        messages: {},
        tags: {},
      });
      const afterReplace = localStorage.getItem("nomande.data.u1");
      const importedLegacy = storage.import(JSON.stringify(legacy));
      const afterLegacy = JSON.parse(localStorage.getItem("nomande.data.u1"));

      return {
        beforeVersion: JSON.parse(before).version,
        exportVersion,
        future,
        futureKept: before === afterFuture,
        invalidReplace,
        replaceKept: before === afterReplace,
        importedLegacy,
        legacyVersion: afterLegacy.version,
      };
    });

    assert.deepEqual(result, {
      beforeVersion: 1,
      exportVersion: 1,
      future: false,
      futureKept: true,
      invalidReplace: null,
      replaceKept: true,
      importedLegacy: true,
      legacyVersion: 1,
    });
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("normaliza fixações inválidas sem perder as notas", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-01-01T00:00:00.000Z";

      localStorage.setItem("nomande.data.u1", JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Conversa", created_at: at, updated_at: at }],
        messages: {
          c1: [{ id: "m1", content: "nota", is_own: true, created_at: at, updated_at: at }],
        },
        tags: {},
        pinned_messages: {
          c1: [
            null,
            { id: "pin-sem-nota" },
            { id: "pin-ok", message_id: "m1", created_at: at, updated_at: at },
            { id: 5, message_id: "m1" },
          ],
        },
      }));

      const storage = createStorage();
      storage.setNamespace("u1");
      const data = storage.getAll();
      return {
        chats: data.chats.length,
        messages: data.messages.c1.length,
        pins: data.pinned_messages.c1.map(pin => pin.id),
      };
    });

    assert.deepEqual(result, { chats: 1, messages: 1, pins: ["pin-ok"] });
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("migração legada mantém a origem se a gravação falhar", async () => {
    const { context, page } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { migrateLegacyKeys } = await import("/js/core/storage.js");
      const at = "2026-01-01T00:00:00.000Z";

      localStorage.setItem(
        "nomande.chats",
        JSON.stringify([{ id: "c1", name: "Antiga", created_at: at, updated_at: at }])
      );
      localStorage.setItem(
        "nomande.messages.c1",
        JSON.stringify([{ id: "m1", content: "nota", is_own: true, created_at: at }])
      );

      const original = Storage.prototype.setItem;
      let migrated;
      Storage.prototype.setItem = function (key, value) {
        if (key === "nomande.data") throw new Error("quota");
        return original.call(this, key, value);
      };
      try {
        migrated = migrateLegacyKeys();
      } finally {
        Storage.prototype.setItem = original;
      }

      return {
        migrated,
        chats: localStorage.getItem("nomande.chats") !== null,
        messages: localStorage.getItem("nomande.messages.c1") !== null,
        data: localStorage.getItem("nomande.data"),
      };
    });

    assert.deepEqual(result, {
      migrated: false,
      chats: true,
      messages: true,
      data: null,
    });
    await context.close();
  });

  await t.test("exporta e importa dados validados", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Backup");
    await page.fill("#message-input", "nota backup");
    await page.click("#send-btn");
    await goToList(page);
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector("#profile-content, .profile-content");

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#export-btn"),
    ]);
    assert.equal(download.suggestedFilename(), "nomande-backup.json");

    const backup = {
      chats: [{ id: "c1", name: "Importada", created_at: "2026-01-01T00:00:00.000Z", updated_at: "2026-01-01T00:00:00.000Z" }],
      messages: { c1: [{ id: "m1", content: "veio do arquivo", is_own: true, created_at: "2026-01-01T00:00:00.000Z" }] },
      tags: { c1: [{ id: "t1", name: "tag", created_at: "2026-01-01T00:00:00.000Z" }] },
    };

    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.click("#import-btn"),
    ]);
    await chooser.setFiles({
      name: "backup.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(backup)),
    });
    await page.waitForSelector(".chat-list-item");
    assert.equal(await page.locator(".chat-name").innerText(), "Importada");
    await page.locator(".chat-main").click();
    assert.equal(await page.locator(".message-text").innerText(), "veio do arquivo");
    const importedTags = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      const chat = data.chats.find(item => item.name === "Importada");
      return (data.tags[chat.id] || []).map(tag => tag.name);
    }, DATA_KEY);
    assert.deepEqual(importedTags, ["tag"]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("importação inválida não troca os dados", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Preservada");
    await goToList(page);
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");

    const [chooser] = await Promise.all([
      page.waitForEvent("filechooser"),
      page.click("#import-btn"),
    ]);
    await chooser.setFiles({
      name: "invalido.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ chats: [{ id: 1 }] })),
    });
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent === "Erro ao importar dados");
    await page.click("#header-back");
    assert.equal(await page.locator(".chat-name").innerText(), "Preservada");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("namespace isola dados de contas diferentes", async () => {
    const { context, page } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const storage = createStorage();

      storage.setNamespace("conta-a");
      storage.saveChats([
        {
          id: "a1",
          name: "Da conta A",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        },
      ]);

      storage.setNamespace("conta-b");
      const bBefore = storage.getChats().length;

      storage.setNamespace("conta-a");
      return {
        bBefore,
        aAfter: storage.getChats().map(chat => chat.name),
      };
    });

    assert.equal(result.bBefore, 0);
    assert.deepEqual(result.aAfter, ["Da conta A"]);
    await context.close();
  });

  await t.test("importação remapeia ids que colidem com outra conta local", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-01-01T00:00:00.000Z";

      // Outra conta local já possui os mesmos ids.
      localStorage.setItem("nomande.data.other", JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Outra", created_at: at, updated_at: at }],
        messages: { c1: [{ id: "m1", content: "outra", is_own: true, created_at: at, updated_at: at }] },
        tags: { c1: [{ id: "t1", name: "outra", created_at: at, updated_at: at }] },
      }));

      const storage = createStorage();
      storage.setNamespace("test-user");
      const ok = storage.import(JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Importada", created_at: at, updated_at: at }],
        messages: { c1: [{ id: "m1", content: "minha", is_own: true, created_at: at, updated_at: at }] },
        tags: { c1: [{ id: "t1", name: "minha", created_at: at, updated_at: at }] },
      }));

      const data = storage.getAll();
      const report = storage.getLastImportReport();
      const other = JSON.parse(localStorage.getItem("nomande.data.other"));
      return {
        ok,
        remapped: report?.remapped > 0,
        chatId: data.chats[0].id,
        chatName: data.chats[0].name,
        messageId: data.messages[data.chats[0].id][0].id,
        tagId: data.tags[data.chats[0].id][0].id,
        otherUntouched: other.chats[0].id === "c1" && other.messages.c1[0].id === "m1",
      };
    });

    assert.equal(result.ok, true);
    assert.equal(result.remapped, true);
    assert.notEqual(result.chatId, "c1");
    assert.equal(result.chatName, "Importada");
    assert.notEqual(result.messageId, "m1");
    assert.notEqual(result.tagId, "t1");
    assert.equal(result.otherUntouched, true);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("importação remapeia fixações e descarta órfãs", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-01-01T00:00:00.000Z";

      localStorage.setItem("nomande.data.other", JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Outra", created_at: at, updated_at: at }],
        messages: {
          c1: [{ id: "m1", content: "outra", is_own: true, created_at: at, updated_at: at }],
        },
        tags: {},
        pinned_messages: {
          c1: [{ id: "pin-m1", message_id: "m1", created_at: at, updated_at: at }],
        },
      }));

      const storage = createStorage();
      storage.setNamespace("test-user");
      const ok = storage.import(JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Importada", created_at: at, updated_at: at }],
        messages: {
          c1: [{ id: "m1", content: "minha", is_own: true, created_at: at, updated_at: at }],
        },
        tags: {},
        pinned_messages: {
          c1: [
            { id: "pin-m1", message_id: "m1", created_at: at, updated_at: at },
            { id: "pin-orfa", message_id: "sumiu", created_at: at, updated_at: at },
          ],
        },
      }));

      const data = storage.getAll();
      const chatId = data.chats[0].id;
      return {
        ok,
        chatId,
        messageId: data.messages[chatId][0].id,
        pins: data.pinned_messages[chatId] || [],
      };
    });

    assert.equal(result.ok, true);
    assert.notEqual(result.chatId, "c1");
    assert.notEqual(result.messageId, "m1");
    assert.equal(result.pins.length, 1);
    assert.notEqual(result.pins[0].id, "pin-m1");
    assert.equal(result.pins[0].message_id, result.messageId);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("importação preserva duplicatas locais com ids distintos", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-01-01T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      const ok = storage.import(JSON.stringify({
        version: 1,
        chats: [{ id: "c1", name: "Duplicatas", created_at: at, updated_at: at }],
        messages: {
          c1: [{ id: "m1", content: "nota", is_own: true, created_at: at, updated_at: at }],
        },
        tags: {},
        pinned_messages: {
          c1: [
            { id: "pin-a", message_id: "m1", created_at: at, updated_at: at },
            { id: "pin-b", message_id: "m1", created_at: at, updated_at: at },
          ],
        },
      }));

      return {
        ok,
        pins: storage.getPinned("c1").map(pin => pin.id),
      };
    });

    assert.equal(result.ok, true);
    assert.deepEqual(result.pins, ["pin-a", "pin-b"]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("importação autoritativa remove no servidor linhas ausentes no backup", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-05-01T00:00:00.000Z";
      const remoteAt = "2026-05-02T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c-local", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      const pushed = [];
      const remote = {
        async pushOperation(op) {
          pushed.push({ table: op.table, type: op.type, recordId: op.recordId, baseRevision: op.baseRevision });
          return { status: "applied", row: { id: op.recordId, revision: 9 } };
        },
        async pull(table) {
          if (table === "chats") {
            return [
              { id: "c-local", name: "Local", created_at: at, updated_at: at, revision: 1 },
              { id: "c-remote-only", name: "Remota", created_at: at, updated_at: remoteAt, revision: 7 },
            ];
          }
          return [];
        },
      };

      const sync = createSync({
        remote,
        storage,
        getUserId: () => "u1",
      });

      sync.handleImport();
      await sync.flush();

      return {
        pushed,
        importPending: storage.hasImportPending(),
        outbox: Object.values(storage.getOutbox().operations).map(op => ({
          table: op.table, type: op.type, recordId: op.recordId,
        })),
      };
    });

    assert.equal(result.importPending, false);
    assert.ok(result.pushed.some(op => op.table === "chats" && op.type === "delete" && op.recordId === "c-remote-only" && op.baseRevision === 7));
    assert.ok(result.pushed.some(op => op.table === "chats" && op.recordId === "c-local"));
    assert.deepEqual(result.outbox, []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("exportação e importação preservam Markdown e bloqueiam XSS", async () => {
    const chatId = "md-xss";
    const content = [
      "# Título exportado",
      "",
      "**forte** e [link](https://example.com)",
      "",
      '<script>window.__xss = 1</script>',
      '<img src=x onerror="window.__xss = 2">',
      "[perigo](javascript:window.__xss = 3)",
    ].join("\n");

    const first = await openPage();
    await first.page.evaluate(({ key, chatId, content }) => {
      localStorage.setItem(key, JSON.stringify({
        version: 1,
        chats: [{
          id: chatId,
          name: "Backup Markdown",
          created_at: "2026-01-01T00:00:00.000Z",
          updated_at: "2026-01-01T00:00:00.000Z",
        }],
        messages: {
          [chatId]: [{
            id: "m1",
            content,
            is_own: true,
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
          }],
        },
        tags: {},
      }));
    }, { key: DATA_KEY, chatId, content });
    await first.page.reload({ waitUntil: "load" });
    await first.page.waitForSelector(".chat-list-item");
    await first.page.click("#menu-btn");
    await first.page.click("#sidebar-profile");
    await first.page.waitForSelector(".profile-content");

    const [download] = await Promise.all([
      first.page.waitForEvent("download"),
      first.page.click("#export-btn"),
    ]);
    const stream = await download.createReadStream();
    const chunks = [];
    for await (const chunk of stream) chunks.push(chunk);
    const exported = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    assert.equal(exported.messages[chatId][0].content, content);
    assert.match(exported.messages[chatId][0].content, /<script>window\.__xss/);
    assert.deepEqual(first.errors, []);
    await first.context.close();

    const second = await openPage();
    await second.page.click("#menu-btn");
    await second.page.click("#sidebar-profile");
    await second.page.waitForSelector(".profile-content");

    const [chooser] = await Promise.all([
      second.page.waitForEvent("filechooser"),
      second.page.click("#import-btn"),
    ]);
    await chooser.setFiles({
      name: "backup-markdown.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await second.page.waitForSelector(".chat-list-item");
    await second.page.locator(".chat-main").click();
    await second.page.waitForSelector(".message-text");

    assert.equal(await second.page.locator(".message-text h1").innerText(), "Título exportado");
    assert.equal(await second.page.locator(".message-text strong").innerText(), "forte");
    assert.equal(
      await second.page.locator('.message-text a[href="https://example.com"]').count(),
      1
    );

    const security = await second.page.evaluate(key => ({
      xss: window.__xss,
      dangerousTags: document.querySelectorAll(
        ".message-text script, .message-text img, .message-text svg"
      ).length,
      dangerousHrefs: document.querySelectorAll(
        '.message-text a[href^="javascript:"], .message-text a[href^="data:"]'
      ).length,
      stored: JSON.parse(localStorage.getItem(key)).messages["md-xss"][0].content,
    }), DATA_KEY);

    assert.equal(security.xss, undefined);
    assert.equal(security.dangerousTags, 0);
    assert.equal(security.dangerousHrefs, 0);
    assert.equal(security.stored, content);
    assert.deepEqual(second.errors, []);
    await second.context.close();
  });
});
