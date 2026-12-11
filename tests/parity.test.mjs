import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve("src-tauri/dist");
const TEST_UID = "test-user";
const DATA_KEY = `nomande.data.${TEST_UID}`;
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

let server;
let browser;
let baseUrl;

function startServer() {
  return new Promise(resolve => {
    server = http.createServer((request, response) => {
      let pathname = decodeURIComponent(request.url.split("?")[0]);
      if (pathname === "/") pathname = "/index.html";
      if (pathname === "/favicon.ico") {
        response.writeHead(204);
        response.end();
        return;
      }

      // Os testes nunca devem falar com o Supabase real: serve o config.js
      // com as credenciais zeradas, mantendo o comportamento offline.
      if (pathname === "/js/config.js") {
        const source = fs
          .readFileSync(path.join(ROOT, "js/config.js"), "utf8")
          .replace(/supabaseUrl:\s*"[^"]*"/, 'supabaseUrl: ""')
          .replace(/supabaseAnonKey:\s*\n?\s*"[^"]*"/, 'supabaseAnonKey: ""');
        response.writeHead(200, { "content-type": MIME[".js"] });
        response.end(source);
        return;
      }

      const file = path.join(ROOT, pathname);

      if (!file.startsWith(ROOT) || !fs.existsSync(file)) {
        response.writeHead(404);
        response.end("not found");
        return;
      }

      response.writeHead(200, {
        "content-type": MIME[path.extname(file)] || "application/octet-stream",
      });
      fs.createReadStream(file).pipe(response);
    });
    server.listen(0, "127.0.0.1", () => {
      baseUrl = `http://127.0.0.1:${server.address().port}/`;
      resolve();
    });
  });
}

async function openPage({
  blank = false,
  seed = null,
  touch = false,
  session = true,
  migrationDone = true,
} = {}) {
  const context = await browser.newContext({
    viewport: { width: 420, height: 820 },
    hasTouch: touch,
    isMobile: touch,
  });
  if (seed) await context.addInitScript(seed);
  if (session) {
    await context.addInitScript(({ uid, migrationDone }) => {
      localStorage.setItem(
        "nomande.session",
        JSON.stringify({
          user: {
            id: uid,
            email: "teste@nomande.app",
            name: "Conta de teste",
            avatar_url: "",
          },
          access_token: "test-token",
          refresh_token: "test-refresh",
          expires_at: 4102444800,
        })
      );
      if (migrationDone) localStorage.setItem(`nomande.migration.${uid}`, "done");
    }, { uid: TEST_UID, migrationDone });
  }
  const page = await context.newPage();
  const errors = [];

  page.on("console", message => {
    if (message.type() === "error") errors.push(`console: ${message.text()}`);
  });
  page.on("pageerror", error => errors.push(`pageerror: ${error.message}`));

  if (blank) {
    await page.route(baseUrl, route => route.fulfill({
      status: 200,
      contentType: "text/html",
      body: "<!doctype html><html><body></body></html>",
    }));
  }

  await page.goto(blank ? baseUrl : baseUrl, { waitUntil: "load" });
  if (!blank) {
    await page.waitForSelector("#app-content > *", { timeout: 10000 });
  } else {
    await page.waitForTimeout(120);
  }

  return { context, page, errors };
}

async function createChat(page, name) {
  await page.click("#new-chat-fab");
  await page.waitForSelector("#modal-overlay:not(.hidden)");
  await page.fill("#modal-input", name);
  await page.click("#modal-confirm");
  await page.waitForSelector("#chat-detail:not(.hidden)");
}

async function goToList(page) {
  await page.click("#chat-back");
  await page.waitForSelector("#chat-detail", { state: "hidden" });
}

async function longPress(page, locator) {
  const box = await locator.boundingBox();
  assert.ok(box, "elemento visível para toque longo");
  await page.mouse.move(box.x + Math.min(24, box.width / 2), box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(620);
  await page.mouse.up();
  await page.waitForTimeout(80);
}

async function historyBack(page) {
  await page.evaluate(() => history.back());
  await page.waitForTimeout(160);
}

before(async () => {
  await startServer();
  browser = await chromium.launch({
    headless: true,
    executablePath: "/usr/bin/google-chrome",
    args: ["--no-sandbox"],
  });
});

after(async () => {
  await browser?.close();
  await new Promise(resolve => server?.close(resolve));
});

test("paridade e contratos da refatoração", async t => {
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
    assert.match(await page.locator("#chat-tags").innerText(), /antiga/);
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

    assert.deepEqual(stored.keys, ["chats", "messages", "tags", "version"]);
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

  await t.test("conteúdo do usuário é renderizado como texto", async () => {
    const { context, page, errors } = await openPage();
    const name = `<script>window.__xss = 1</script>`;
    const note = `<img src=x onerror="window.__xss = 2"> & "aspas"`;
    await createChat(page, name);

    assert.equal(await page.locator("#chat-detail-title").innerText(), name);
    assert.equal(await page.evaluate(() => window.__xss), undefined);

    await page.fill("#message-input", note);
    await page.click("#send-btn");
    assert.equal(await page.locator(".message-text").innerText(), note);
    assert.equal(await page.evaluate(() => window.__xss), undefined);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("Markdown renderiza a sintaxe da v1 e bloqueia XSS", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { render } = await import("/js/core/markdown/markdownRenderer.js");

      const markdown = [
        "# Título",
        "",
        "**negrito** *itálico* ~~riscado~~",
        "",
        "- item",
        "- outro",
        "",
        "1. um",
        "2. dois",
        "",
        "> citação",
        "",
        "`código`",
        "",
        "```",
        "<script>window.__xss = 1</script>",
        "```",
        "",
        "[link](https://example.com)",
        "",
        "---",
      ].join("\n");

      const html = render(markdown);
      const host = document.createElement("div");
      host.innerHTML = html;

      const link = host.querySelector("a");
      const basic = {
        heading: host.querySelector("h1")?.textContent,
        strong: host.querySelector("strong")?.textContent,
        em: host.querySelector("em")?.textContent,
        del: host.querySelector("del")?.textContent,
        listItems: host.querySelectorAll("ul li").length,
        orderedItems: host.querySelectorAll("ol li").length,
        quote: host.querySelector("blockquote")?.textContent.trim(),
        code: host.querySelector("code")?.textContent,
        pre: host.querySelector("pre")?.textContent,
        link: link?.getAttribute("href"),
        linkRel: link?.getAttribute("rel"),
        linkTarget: link?.getAttribute("target"),
        hr: host.querySelectorAll("hr").length,
        scriptTags: host.querySelectorAll("script").length,
      };

      const vectors = [
        "<script>window.__xss = 2</script>",
        '<img src=x onerror="window.__xss = 3">',
        '<a href="javascript:window.__xss = 4">clique</a>',
        "[clique](javascript:window.__xss = 5)",
        "[clique](data:text/html,<script>window.__xss = 6</script>)",
        '**<svg onload="window.__xss = 7">**',
        "`<img src=x onerror=\"window.__xss = 8\">`",
      ];
      const attackHost = document.createElement("div");
      document.body.appendChild(attackHost);
      attackHost.innerHTML = vectors.map(vector => render(vector)).join("");
      await new Promise(resolve => setTimeout(resolve, 100));

      const security = {
        xss: window.__xss,
        dangerousTags: attackHost.querySelectorAll("script, img, svg, iframe").length,
        javascriptHrefs: attackHost.querySelectorAll('a[href^="javascript:"]').length,
        dataHrefs: attackHost.querySelectorAll('a[href^="data:"]').length,
        rawHtmlLiteral: (() => {
          const raw = document.createElement("div");
          raw.innerHTML = render("<b>bruto</b>");
          return {
            boldTags: raw.querySelectorAll("b").length,
            text: raw.textContent,
          };
        })(),
        imageLiteral: (() => {
          const image = document.createElement("div");
          image.innerHTML = render("![alt](https://example.com/x.png)");
          return {
            imageTags: image.querySelectorAll("img").length,
            text: image.textContent,
          };
        })(),
      };

      attackHost.remove();
      return { basic, security };
    });

    assert.deepEqual(result.basic, {
      heading: "Título",
      strong: "negrito",
      em: "itálico",
      del: "riscado",
      listItems: 2,
      orderedItems: 2,
      quote: "citação",
      code: "código",
      pre: '<script>window.__xss = 1</script>\n',
      link: "https://example.com",
      linkRel: "noopener noreferrer",
      linkTarget: "_blank",
      hr: 1,
      scriptTags: 0,
    });

    assert.equal(result.security.xss, undefined);
    assert.equal(result.security.dangerousTags, 0);
    assert.equal(result.security.javascriptHrefs, 0);
    assert.equal(result.security.dataHrefs, 0);
    assert.equal(result.security.rawHtmlLiteral.boldTags, 0);
    assert.equal(result.security.rawHtmlLiteral.text.trim(), "<b>bruto</b>");
    assert.equal(result.security.imageLiteral.imageTags, 0);
    assert.equal(result.security.imageLiteral.text.trim(), "![alt](https://example.com/x.png)");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("editor aceita multilinha, prévia, toolbar e rascunho por conversa", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Editor");

    await page.fill("#message-input", "linha 1");
    await page.press("#message-input", "Enter");
    await page.keyboard.type("linha 2");
    assert.equal(await page.locator(".message-bubble").count(), 0);
    assert.equal(await page.inputValue("#message-input"), "linha 1\nlinha 2");

    await page.press("#message-input", "Control+Enter");
    await page.waitForSelector(".message-bubble");
    assert.equal(await page.locator(".message-text").innerText(), "linha 1\nlinha 2");
    assert.equal(await page.inputValue("#message-input"), "");

    await page.fill("#message-input", "# Título\n\n**forte**");
    await page.click('#composer-tabs [data-mode="preview"]');
    const preview = page.locator("#composer-editor [data-preview]");
    assert.equal(await preview.isVisible(), true);
    assert.equal(await preview.locator("h1").innerText(), "Título");
    assert.equal(await preview.locator("strong").innerText(), "forte");
    assert.equal(await page.locator("#message-input").isVisible(), false);

    await page.click('#composer-tabs [data-mode="write"]');
    await page.fill("#message-input", "texto");
    await page.evaluate(() => {
      const input = document.querySelector("#message-input");
      input.setSelectionRange(0, input.value.length);
    });
    await page.click('#composer-toolbar [data-action="bold"]');
    assert.equal(await page.inputValue("#message-input"), "**texto**");

    await page.fill("#message-input", "rascunho do editor");
    await goToList(page);
    await createChat(page, "Outra");
    assert.equal(await page.inputValue("#message-input"), "");

    await page.fill("#message-input", "rascunho outro");
    await goToList(page);
    await page.locator(".chat-list-item", { hasText: "Editor" }).locator(".chat-main").click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    assert.equal(await page.inputValue("#message-input"), "rascunho do editor");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("edição de nota aceita Markdown multilinha", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Editar Markdown");
    await page.fill("#message-input", "**forte**\n\n- item");
    await page.press("#message-input", "Control+Enter");
    await page.waitForSelector(".message-bubble");

    await longPress(page, page.locator(".message-bubble"));
    await page.getByRole("button", { name: "Editar nota" }).click();
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    assert.equal(await page.inputValue("#modal-input"), "**forte**\n\n- item");
    assert.equal(await page.locator("#modal-editor-tabs").isVisible(), true);

    await page.fill("#modal-input", "# Editado\n\nnova linha");
    await page.press("#modal-input", "Control+Enter");
    await page.waitForSelector("#modal-overlay", { state: "hidden" });
    assert.equal(await page.locator(".message-text h1").innerText(), "Editado");
    assert.match(await page.locator(".message-text").innerText(), /nova linha/);

    const storedContent = await page.evaluate(key => {
      const data = JSON.parse(localStorage.getItem(key));
      const chat = data.chats[0];
      return data.messages[chat.id][0].content;
    }, DATA_KEY);
    assert.equal(storedContent, "# Editado\n\nnova linha");

    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("conteúdo remoto ou importado renderiza Markdown sem XSS", async () => {
    const { context, page, errors } = await openPage();
    const chatId = "imported-chat";
    const content = [
      "# Título importado",
      "",
      "**forte** e [link](https://example.com)",
      "",
      '<script>window.__xss = 1</script>',
      '<img src=x onerror="window.__xss = 2">',
      "[perigo](javascript:window.__xss = 3)",
    ].join("\n");

    await page.evaluate(({ key, chatId, content }) => {
      localStorage.setItem(key, JSON.stringify({
        version: 1,
        chats: [{
          id: chatId,
          name: "Importada segura",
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

    await page.reload({ waitUntil: "load" });
    await page.waitForSelector(".chat-list-item");
    await page.locator(".chat-main").click();
    await page.waitForSelector(".message-text");

    assert.equal(await page.locator(".message-text h1").innerText(), "Título importado");
    assert.equal(await page.locator(".message-text strong").innerText(), "forte");
    assert.equal(await page.locator('.message-text a[href="https://example.com"]').count(), 1);

    const security = await page.evaluate(key => ({
      xss: window.__xss,
      dangerousTags: document.querySelectorAll(".message-text script, .message-text img, .message-text svg").length,
      dangerousHrefs: document.querySelectorAll('.message-text a[href^="javascript:"], .message-text a[href^="data:"]').length,
      stored: JSON.parse(localStorage.getItem(key)).messages["imported-chat"][0].content,
    }), DATA_KEY);

    assert.equal(security.xss, undefined);
    assert.equal(security.dangerousTags, 0);
    assert.equal(security.dangerousHrefs, 0);
    assert.equal(security.stored, content);
    assert.deepEqual(errors, []);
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
    assert.match(await page.locator("#chat-tags").innerText(), /tag/);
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

  await t.test("sem sessão o app mostra login e esconde os dados", async () => {
    const { context, page, errors } = await openPage({ session: false });
    assert.equal(await page.locator("#google-signin").isVisible(), true);
    assert.equal(await page.locator("#app-header").isVisible(), false);
    assert.equal(await page.locator("#new-chat-fab").isVisible(), false);
    assert.equal(await page.locator(".chat-list-item").count(), 0);
    assert.match(await page.locator("#app-content").innerText(), /Contas ainda não configuradas/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("logout apaga o cache da conta e volta ao login", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Cache local");
    await goToList(page);
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector("#logout-btn");

    await page.click("#logout-btn");
    await page.locator("#action-sheet").getByRole("button", { name: "Sair", exact: true }).click();
    await page.waitForSelector("#google-signin");

    const stored = await page.evaluate(key => ({
      data: localStorage.getItem(key),
      session: localStorage.getItem("nomande.session"),
    }), DATA_KEY);

    assert.equal(stored.data, null);
    assert.equal(stored.session, null);

    await historyBack(page);
    assert.equal(await page.locator("#google-signin").isVisible(), true);
    assert.equal(await page.locator("#app-content .chat-list-item").count(), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("sair e guardar preserva outbox, conflito e outras contas", async () => {
    const seed = () => {
      const at = "2026-05-01T00:00:00.000Z";
      const uid = "test-user";
      const data = {
        version: 1,
        chats: [{ id: "c1", name: "Pendente", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      };
      localStorage.setItem(`nomande.data.${uid}`, JSON.stringify(data));
      localStorage.setItem(
        `nomande.outbox.${uid}`,
        JSON.stringify({
          version: 2,
          operations: {
            "op-1": {
              id: "op-1",
              table: "chats",
              recordId: "c1",
              type: "update",
              payload: data.chats[0],
              baseRevision: 1,
              at,
            },
          },
        })
      );
      localStorage.setItem(
        `nomande.conflicts.${uid}`,
        JSON.stringify({
          version: 1,
          items: [
            {
              id: "cf-1",
              table: "chats",
              recordId: "c1",
              reason: "revision",
              local: data.chats[0],
              remote: { ...data.chats[0], name: "Remoto", revision: 4 },
              baseRevision: 1,
              at,
            },
          ],
        })
      );
      localStorage.setItem(
        "nomande.data.other-account",
        JSON.stringify({
          version: 1,
          chats: [{ id: "o1", name: "Outra conta", created_at: at, updated_at: at }],
          messages: {},
          tags: {},
        })
      );
      localStorage.setItem(
        "nomande.outbox.other-account",
        JSON.stringify({
          version: 2,
          operations: {
            "op-other": {
              id: "op-other",
              table: "chats",
              recordId: "o1",
              type: "update",
              payload: { id: "o1" },
              baseRevision: 1,
              at,
            },
          },
        })
      );
      localStorage.setItem(
        "nomande.recovery.other-account",
        JSON.stringify({
          version: 1,
          savedAt: at,
          data: {
            version: 1,
            chats: [{ id: "o2", name: "Guardada", created_at: at, updated_at: at }],
            messages: {},
            tags: {},
          },
          outbox: { version: 2, operations: {} },
          revisions: { version: 1, chats: {}, messages: {}, tags: {} },
          conflicts: { version: 1, items: [] },
        })
      );
    };

    const { context, page, errors } = await openPage({ seed });
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector("#logout-btn");
    await page.click("#logout-btn");
    await page
      .locator("#action-sheet")
      .getByRole("button", { name: "Sair e guardar alterações", exact: true })
      .click();
    await page.waitForSelector("#google-signin");

    const stored = await page.evaluate(() => {
      const recovery = JSON.parse(
        localStorage.getItem("nomande.recovery.test-user") || "null"
      );
      return {
        data: localStorage.getItem("nomande.data.test-user"),
        outbox: localStorage.getItem("nomande.outbox.test-user"),
        conflicts: localStorage.getItem("nomande.conflicts.test-user"),
        session: localStorage.getItem("nomande.session"),
        recovery: {
          chats: recovery?.data.chats.map(chat => chat.id),
          operations: Object.keys(recovery?.outbox.operations || {}),
          conflicts: recovery?.conflicts.items.map(item => item.id),
        },
        other: {
          data: localStorage.getItem("nomande.data.other-account") !== null,
          outbox: localStorage.getItem("nomande.outbox.other-account") !== null,
          recovery: localStorage.getItem("nomande.recovery.other-account") !== null,
        },
      };
    });

    assert.equal(stored.data, null);
    assert.equal(stored.outbox, null);
    assert.equal(stored.conflicts, null);
    assert.equal(stored.session, null);
    assert.deepEqual(stored.recovery, {
      chats: ["c1"],
      operations: ["op-1"],
      conflicts: ["cf-1"],
    });
    assert.deepEqual(stored.other, {
      data: true,
      outbox: true,
      recovery: true,
    });
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("sair com só conflito também oferece guardar", async () => {
    const seed = () => {
      const at = "2026-05-01T00:00:00.000Z";
      const uid = "test-user";
      const chat = { id: "c1", name: "Conflito", created_at: at, updated_at: at };
      localStorage.setItem(
        `nomande.data.${uid}`,
        JSON.stringify({ version: 1, chats: [chat], messages: {}, tags: {} })
      );
      localStorage.setItem(
        `nomande.conflicts.${uid}`,
        JSON.stringify({
          version: 1,
          items: [
            {
              id: "cf-only",
              table: "chats",
              recordId: "c1",
              reason: "revision",
              local: chat,
              remote: { ...chat, name: "Remoto", revision: 2 },
              baseRevision: 1,
              at,
            },
          ],
        })
      );
    };

    const { context, page, errors } = await openPage({ seed });
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector("#logout-btn");
    await page.click("#logout-btn");
    await page
      .locator("#action-sheet")
      .getByRole("button", { name: "Sair e guardar alterações", exact: true })
      .click();
    await page.waitForSelector("#google-signin");

    const stored = await page.evaluate(() => {
      const recovery = JSON.parse(
        localStorage.getItem("nomande.recovery.test-user") || "null"
      );
      return {
        data: localStorage.getItem("nomande.data.test-user"),
        conflicts: localStorage.getItem("nomande.conflicts.test-user"),
        recoveryConflicts: recovery?.conflicts.items.map(item => item.id),
      };
    });

    assert.equal(stored.data, null);
    assert.equal(stored.conflicts, null);
    assert.deepEqual(stored.recoveryConflicts, ["cf-only"]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("sair e descartar limpa só a conta ativa", async () => {
    const seed = () => {
      const at = "2026-05-01T00:00:00.000Z";
      const uid = "test-user";
      localStorage.setItem(
        `nomande.data.${uid}`,
        JSON.stringify({
          version: 1,
          chats: [{ id: "c1", name: "Pendente", created_at: at, updated_at: at }],
          messages: {},
          tags: {},
        })
      );
      localStorage.setItem(
        `nomande.outbox.${uid}`,
        JSON.stringify({
          version: 2,
          operations: {
            "op-1": {
              id: "op-1",
              table: "chats",
              recordId: "c1",
              type: "update",
              payload: { id: "c1" },
              baseRevision: 1,
              at,
            },
          },
        })
      );
      localStorage.setItem("nomande.data.other-account", "{\"chats\":[]}");
      localStorage.setItem(
        "nomande.recovery.other-account",
        JSON.stringify({
          version: 1,
          savedAt: at,
          data: {
            version: 1,
            chats: [{ id: "o1", name: "Guardada", created_at: at, updated_at: at }],
            messages: {},
            tags: {},
          },
          outbox: { version: 2, operations: {} },
          revisions: { version: 1, chats: {}, messages: {}, tags: {} },
          conflicts: { version: 1, items: [] },
        })
      );
    };

    const { context, page, errors } = await openPage({ seed });
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector("#logout-btn");
    await page.click("#logout-btn");
    await page
      .locator("#action-sheet")
      .getByRole("button", { name: "Sair e descartar alterações", exact: true })
      .click();
    await page.waitForSelector("#google-signin");

    const stored = await page.evaluate(() => ({
      data: localStorage.getItem("nomande.data.test-user"),
      outbox: localStorage.getItem("nomande.outbox.test-user"),
      recovery: localStorage.getItem("nomande.recovery.test-user"),
      otherData: localStorage.getItem("nomande.data.other-account"),
      otherRecovery: localStorage.getItem("nomande.recovery.other-account"),
    }));

    assert.equal(stored.data, null);
    assert.equal(stored.outbox, null);
    assert.equal(stored.recovery, null);
    assert.notEqual(stored.otherData, null);
    assert.notEqual(stored.otherRecovery, null);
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

  await t.test("callback do login valida scheme, host, path e código", async () => {
    const { context, page } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { parseCallback } = await import("/js/core/auth.js");
      let errorMessage = "";

      try {
        parseCallback("com.nomande.app://auth/callback?error=access_denied");
      } catch (error) {
        errorMessage = error.message;
      }

      return {
        ok: parseCallback("com.nomande.app://auth/callback?code=abc123"),
        wrongScheme: parseCallback("https://auth/callback?code=abc"),
        wrongHost: parseCallback("com.nomande.app://evil/callback?code=abc"),
        wrongPath: parseCallback("com.nomande.app://auth/other?code=abc"),
        errorMessage,
      };
    });

    assert.equal(result.ok, "abc123");
    assert.equal(result.wrongScheme, null);
    assert.equal(result.wrongHost, null);
    assert.equal(result.wrongPath, null);
    assert.equal(result.errorMessage, "access_denied");
    await context.close();
  });

  await t.test("outbox compacta, merge LWW vence e tombstones removem", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [
          {
            id: "c1",
            name: "Local",
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-02T00:00:00.000Z",
          },
          {
            id: "c3",
            name: "Remover",
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        messages: {
          c3: [
            {
              id: "m3",
              content: "nota removida",
              is_own: true,
              created_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-01T00:00:00.000Z",
            },
          ],
        },
        tags: {
          c3: [
            {
              id: "t3",
              name: "tag removida",
              created_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-01T00:00:00.000Z",
            },
          ],
        },
      });

      const pushed = [];
      const tombstoned = [];
      const remote = {
        async push(table, rows) {
          pushed.push({ table, rows });
        },
        async tombstone(table, ids, now) {
          tombstoned.push({ table, ids, now });
        },
        async pull(table) {
          if (table !== "chats") return [];
          return [
            {
              id: "c1",
              name: "Remoto antigo",
              created_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-01T12:00:00.000Z",
              deleted_at: null,
            },
            {
              id: "c2",
              name: "Novo remoto",
              created_at: "2026-01-03T00:00:00.000Z",
              updated_at: "2026-01-03T00:00:00.000Z",
              deleted_at: null,
            },
            {
              id: "c3",
              name: "Remover",
              created_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-03T00:00:00.000Z",
              deleted_at: "2026-01-03T00:00:00.000Z",
            },
          ];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });

      sync.record("chats", "upsert", "c1", "2026-01-02T00:00:00.000Z");
      sync.record("chats", "upsert", "c1", "2026-01-02T01:00:00.000Z");
      sync.record("chats", "delete", "c3", "2026-01-02T02:00:00.000Z");

      const pendingBefore = sync.getStatus().pending;
      await sync.flush();

      const data = storage.getAll();
      const status = sync.getStatus();

      return {
        pendingBefore,
        pendingAfter: status.pending,
        state: status.state,
        pushChats: pushed.find(item => item.table === "chats")?.rows.map(row => row.id) || [],
        pushedHasDeletedAt:
          pushed
            .find(item => item.table === "chats")
            ?.rows.map(row => Object.prototype.hasOwnProperty.call(row, "deleted_at")) || [],
        tombstoned: tombstoned.find(item => item.table === "chats")?.ids || [],
        chats: data.chats
          .map(chat => ({ id: chat.id, name: chat.name }))
          .sort((a, b) => a.id.localeCompare(b.id)),
        messagesC3: data.messages.c3 || [],
        tagsC3: data.tags.c3 || [],
        storedChats: JSON.parse(localStorage.getItem("nomande.data.u1")).chats.length,
        cursors: JSON.parse(localStorage.getItem("nomande.lastSync.u1")),
      };
    });

    assert.equal(result.pendingBefore, 2);
    assert.deepEqual(result.pushChats, ["c1"]);
    assert.deepEqual(result.pushedHasDeletedAt, [false]);
    assert.deepEqual(result.tombstoned, ["c3"]);
    assert.deepEqual(result.chats, [
      { id: "c1", name: "Local" },
      { id: "c2", name: "Novo remoto" },
    ]);
    assert.deepEqual(result.messagesC3, []);
    assert.deepEqual(result.tagsC3, []);
    assert.equal(result.pendingAfter, 0);
    assert.equal(result.state, "idle");
    assert.equal(result.storedChats, 2);
    assert.deepEqual(result.cursors, {
      chats: { updated_at: "2026-01-03T00:00:00.000Z", id: "c3" },
    });
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("outbox v2 migra, compacta e versiona por operação", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-01T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      storage.saveOutbox({ chats: { c1: { op: "upsert", at } } });
      const migrated = storage.getOutbox();

      const sync = createSync({
        remote: {
          async push() {},
          async tombstone() {},
          async pull() {
            return [];
          },
        },
        storage,
        getUserId: () => "u1",
      });

      sync.record("chats", "upsert", "c1", "2026-06-01T00:00:01.000Z");
      const first = storage.getOutbox();

      sync.record("chats", "upsert", "c1", "2026-06-01T00:00:02.000Z");
      const compacted = storage.getOutbox();

      storage.setRevision("chats", "c1", 3);
      sync.record("chats", "upsert", "c1", "2026-06-01T00:00:03.000Z");
      const versioned = storage.getOutbox();

      sync.record("chats", "delete", "c1", "2026-06-01T00:00:04.000Z");
      const deleted = storage.getOutbox();
      sync.stop();

      const operations = box => Object.values(box.operations);

      return {
        migratedVersion: migrated.version,
        migrated: operations(migrated)[0],
        firstCount: operations(first).length,
        firstPayload: operations(first)[0]?.payload,
        compactedCount: operations(compacted).length,
        compactedAt: operations(compacted)[0]?.at,
        versionedType: operations(versioned)[0]?.type,
        versionedBase: operations(versioned)[0]?.baseRevision,
        deletedType: operations(deleted)[0]?.type,
        deletedPayloadName: operations(deleted)[0]?.payload?.name,
      };
    });

    assert.equal(result.migratedVersion, 2);
    assert.equal(result.migrated.type, "upsert");
    assert.equal(result.migrated.baseRevision, null);
    assert.equal(result.firstCount, 1);
    assert.equal(result.firstPayload.name, "Local");
    assert.equal(result.compactedCount, 1);
    assert.equal(result.compactedAt, "2026-06-01T00:00:02.000Z");
    assert.equal(result.versionedType, "update");
    assert.equal(result.versionedBase, 3);
    assert.equal(result.deletedType, "delete");
    assert.equal(result.deletedPayloadName, "Local");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("confirmação antiga não apaga a edição mais recente", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-02T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Original", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      let releasePush;
      const gate = new Promise(resolve => {
        releasePush = resolve;
      });
      let markStarted;
      const started = new Promise(resolve => {
        markStarted = resolve;
      });
      const calls = [];

      const remote = {
        async pushOperation(op) {
          calls.push({ type: op.type, base: op.baseRevision, name: op.row?.name });
          markStarted();
          await gate;
          return {
            status: "applied",
            row: { ...op.row, revision: 1, updated_at: "2026-06-02T00:00:05.000Z" },
          };
        },
        async pull() {
          return [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", at);
      const running = sync.flush();
      await started;

      // Edição nova entra enquanto o envio anterior está em voo.
      const chats = storage.getChats();
      chats[0].name = "Editado durante";
      chats[0].updated_at = "2026-06-02T00:00:04.000Z";
      storage.saveChats(chats);
      sync.record("chats", "upsert", "c1", chats[0].updated_at);

      releasePush();
      await running;

      const afterFirst = {
        pending: sync.getStatus().pending,
        operations: Object.values(storage.getOutbox().operations).map(operation => ({
          type: operation.type,
          base: operation.baseRevision,
          payload: operation.payload?.name,
        })),
      };

      await sync.flush();
      const afterSecond = {
        pending: sync.getStatus().pending,
        operations: Object.keys(storage.getOutbox().operations).length,
      };
      sync.stop();

      return {
        calls,
        afterFirst,
        afterSecond,
        name: storage.getChats()[0].name,
      };
    });

    assert.deepEqual(result.calls, [
      { type: "upsert", base: null, name: "Original" },
      { type: "update", base: 1, name: "Editado durante" },
    ]);
    assert.equal(result.afterFirst.pending, 1);
    assert.deepEqual(result.afterFirst.operations, [
      { type: "update", base: 1, payload: "Editado durante" },
    ]);
    assert.equal(result.afterSecond.pending, 0);
    assert.equal(result.afterSecond.operations, 0);
    assert.equal(result.name, "Editado durante");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("conflito preserva as duas versões e sai do retry", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-03T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      storage.setRevision("chats", "c1", 3);

      let calls = 0;
      const remoteRow = {
        id: "c1",
        name: "Remoto",
        revision: 7,
        created_at: at,
        updated_at: "2026-06-03T01:00:00.000Z",
        deleted_at: null,
      };
      const remote = {
        async pushOperation() {
          calls += 1;
          return {
            status: "conflict",
            reason: "revision",
            row: { ...remoteRow },
          };
        },
        async pull(table) {
          return table === "chats" ? [{ ...remoteRow }] : [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", "2026-06-03T00:00:01.000Z");
      await sync.flush();

      const first = {
        pending: sync.getStatus().pending,
        conflicts: sync.getStatus().conflicts,
        name: storage.getChats()[0].name,
        items: storage.getConflicts().items,
      };

      await sync.flush();
      sync.stop();

      return {
        calls,
        first,
        second: {
          pending: sync.getStatus().pending,
          conflicts: sync.getStatus().conflicts,
          name: storage.getChats()[0].name,
          revision: storage.getRevision("chats", "c1"),
        },
      };
    });

    assert.equal(result.first.pending, 0);
    assert.equal(result.first.conflicts, 1);
    assert.equal(result.first.name, "Local");
    assert.equal(result.first.items.length, 1);
    assert.equal(result.first.items[0].table, "chats");
    assert.equal(result.first.items[0].recordId, "c1");
    assert.equal(result.first.items[0].reason, "revision");
    assert.equal(result.first.items[0].baseRevision, 3);
    assert.equal(result.first.items[0].local.name, "Local");
    assert.equal(result.first.items[0].remote.name, "Remoto");
    assert.equal(result.first.items[0].remote.revision, 7);
    assert.equal(result.calls, 1);
    assert.equal(result.second.pending, 0);
    assert.equal(result.second.conflicts, 1);
    // O conflito sem resolução protege o local: o pull não sobrescreve.
    assert.equal(result.second.name, "Local");
    assert.equal(result.second.revision, 7);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("pull não sobrescreve edição pendente com relógio atrasado", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-04T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      const remote = {
        async push() {},
        async tombstone() {},
        async pull(table) {
          if (table !== "chats") return [];
          return [
            {
              id: "c1",
              name: "Remoto mais novo",
              created_at: at,
              updated_at: "2026-06-05T00:00:00.000Z",
              deleted_at: null,
              revision: 5,
            },
          ];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", at);
      await sync.pullNow();
      sync.stop();

      return {
        name: storage.getChats()[0].name,
        revision: storage.getRevision("chats", "c1"),
        pending: Object.keys(storage.getOutbox().operations).length,
      };
    });

    // O relógio local está atrás do remoto, mas a intenção pendente manda.
    assert.equal(result.name, "Local");
    assert.equal(result.revision, 5);
    assert.equal(result.pending, 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("stop aborta a requisição em voo e mantém a outbox", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-06T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      let abortObserved = false;
      let markStarted;
      const started = new Promise(resolve => {
        markStarted = resolve;
      });

      const remote = {
        async pushOperation(op, signal) {
          markStarted();
          await new Promise((resolve, reject) => {
            if (signal?.aborted) {
              abortObserved = true;
              reject(new DOMException("Aborted", "AbortError"));
              return;
            }
            signal?.addEventListener(
              "abort",
              () => {
                abortObserved = true;
                reject(new DOMException("Aborted", "AbortError"));
              },
              { once: true }
            );
          });
        },
        async pull() {
          return [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", at);
      const running = sync.flush();
      await started;
      sync.stop();
      await running;

      return {
        abortObserved,
        pending: sync.getStatus().pending,
        operations: Object.keys(storage.getOutbox().operations).length,
        state: sync.getStatus().state,
      };
    });

    assert.equal(result.abortObserved, true);
    assert.equal(result.pending, 1);
    assert.equal(result.operations, 1);
    assert.notEqual(result.state, "error");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("retry respeita backoff e pode ser cancelado", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createRetryManager } = await import("/js/core/sync/retryManager.js");

      let calls = 0;
      const manager = createRetryManager({
        canRetry: () => true,
        onRetry: () => {
          calls += 1;
        },
        baseDelay: 10,
        maxDelay: 20,
      });

      manager.schedule();
      await new Promise(resolve => setTimeout(resolve, 30));
      const afterFire = calls;

      manager.clear();
      await new Promise(resolve => setTimeout(resolve, 30));
      const afterClear = calls;

      const blocked = createRetryManager({
        canRetry: () => false,
        onRetry: () => {
          calls += 1;
        },
        baseDelay: 5,
        maxDelay: 5,
      });
      blocked.schedule();
      await new Promise(resolve => setTimeout(resolve, 20));

      return { afterFire, afterClear, calls };
    });

    assert.equal(result.afterFire, 1);
    assert.equal(result.afterClear, 1);
    assert.equal(result.calls, 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("adaptador usa update condicional e devolve conflito", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createSupabaseRemote } = await import("/js/core/sync.js");

      const calls = [];
      const results = [];

      function builder(state) {
        const query = {
          select(columns) {
            state.select = columns;
            return query;
          },
          insert(rows) {
            state.op = "insert";
            state.rows = rows;
            return query;
          },
          update(patch) {
            state.op = "update";
            state.patch = patch;
            return query;
          },
          upsert(rows, options) {
            state.op = "upsert";
            state.rows = rows;
            state.options = options;
            return query;
          },
          eq(column, value) {
            state.eqs.push([column, value]);
            return query;
          },
          limit(count) {
            state.limit = count;
            return query;
          },
          abortSignal(signal) {
            state.signal = signal;
            return query;
          },
          then(resolve) {
            resolve(results.shift() || { data: [], error: null });
          },
        };
        return query;
      }

      const client = {
        from(table) {
          const state = { table, eqs: [], select: null };
          calls.push(state);
          return builder(state);
        },
      };

      const remote = createSupabaseRemote(client);
      const row = {
        id: "c1",
        user_id: "u1",
        name: "Local",
        created_at: "2026-06-07T00:00:00.000Z",
        updated_at: "2026-06-07T00:00:00.000Z",
      };

      results.push({ data: [{ ...row, revision: 4 }], error: null });
      const applied = await remote.pushOperation({
        table: "chats",
        recordId: "c1",
        type: "update",
        baseRevision: 3,
        row,
      });
      const appliedCall = calls.splice(0)[0];

      results.push(
        { data: [], error: null },
        {
          data: [{ ...row, name: "Remoto", revision: 7 }],
          error: null,
        }
      );
      const conflict = await remote.pushOperation({
        table: "chats",
        recordId: "c1",
        type: "update",
        baseRevision: 3,
        row,
      });
      const conflictCalls = calls.splice(0);

      results.push(
        { data: null, error: { code: "23505" } },
        { data: [{ ...row, revision: 2 }], error: null }
      );
      const exists = await remote.pushOperation({
        table: "chats",
        recordId: "c1",
        type: "create",
        baseRevision: null,
        row,
      });

      results.push({ data: [], error: null }, { data: [], error: null });
      const missingDelete = await remote.pushOperation({
        table: "chats",
        recordId: "c2",
        type: "delete",
        baseRevision: 2,
        row: null,
      });

      return {
        applied,
        appliedOp: appliedCall.op,
        appliedEqs: appliedCall.eqs,
        conflict,
        conflictEqs: conflictCalls[0].eqs,
        conflictLookup: {
          select: conflictCalls[1]?.select,
          eqs: conflictCalls[1]?.eqs,
          limit: conflictCalls[1]?.limit,
        },
        exists,
        missingDelete,
      };
    });

    assert.equal(result.applied.status, "applied");
    assert.equal(result.applied.row.revision, 4);
    assert.equal(result.appliedOp, "update");
    assert.deepEqual(result.appliedEqs, [
      ["id", "c1"],
      ["revision", 3],
    ]);
    assert.equal(result.conflict.status, "conflict");
    assert.equal(result.conflict.reason, "revision");
    assert.equal(result.conflict.row.revision, 7);
    assert.deepEqual(result.conflictEqs, [
      ["id", "c1"],
      ["revision", 3],
    ]);
    assert.deepEqual(result.conflictLookup, {
      select: "*",
      eqs: [["id", "c1"]],
      limit: 1,
    });
    assert.equal(result.exists.status, "conflict");
    assert.equal(result.exists.reason, "exists");
    assert.equal(result.missingDelete.status, "applied");
    assert.equal(result.missingDelete.row, null);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("falha de rede mantém a outbox e agenda retry", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-08T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      let calls = 0;
      const remote = {
        async pushOperation() {
          calls += 1;
          throw new Error("network down");
        },
        async pull() {
          return [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", at);
      await sync.flush();
      const status = sync.getStatus();
      const operations = Object.keys(storage.getOutbox().operations).length;
      sync.stop();

      return { calls, status, operations };
    });

    assert.equal(result.calls, 1);
    assert.equal(result.status.state, "error");
    assert.match(result.status.error, /network down/);
    assert.equal(result.status.pending, 1);
    assert.equal(result.operations, 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("tombstone remoto não é ressuscitado por operação pendente", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-06-09T00:00:00.000Z";
      const deletedAt = "2026-06-09T00:00:30.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Local antigo", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      const remoteRow = {
        id: "c1",
        name: "Remoto",
        created_at: at,
        updated_at: deletedAt,
        deleted_at: deletedAt,
        revision: 6,
      };
      let pushedRow = null;

      const remote = {
        async pushOperation(op) {
          pushedRow = op.row;
          // Simula um upsert que preserva o tombstone existente.
          remoteRow.revision += 1;
          remoteRow.updated_at = "2026-06-09T00:01:00.000Z";
          return {
            status: "applied",
            row: { ...remoteRow, deleted_at: remoteRow.deleted_at },
          };
        },
        async pull(table) {
          return table === "chats" ? [{ ...remoteRow }] : [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", "2026-06-09T00:00:40.000Z");

      // Antes do push, o pull não pode derrubar a edição pendente.
      await sync.pullNow();
      const duringPull = {
        chats: storage.getChats().map(chat => chat.id),
        pending: Object.keys(storage.getOutbox().operations).length,
      };

      await sync.flush();
      const afterFirst = {
        chats: storage.getChats().map(chat => chat.id),
        pending: Object.keys(storage.getOutbox().operations).length,
      };

      await sync.flush();
      const afterSecond = {
        chats: storage.getChats().map(chat => chat.id),
      };
      sync.stop();

      return {
        pushedHasDeletedAt: Object.prototype.hasOwnProperty.call(
          pushedRow || {},
          "deleted_at"
        ),
        remoteDeletedAt: remoteRow.deleted_at,
        duringPull,
        afterFirst,
        afterSecond,
      };
    });

    // O upsert antigo nunca envia `deleted_at`; o tombstone remoto permanece.
    // Com a operação pendente o pull preserva o local; depois do push, o pull
    // seguinte aplica o tombstone e não há ressurreição.
    assert.equal(result.pushedHasDeletedAt, false);
    assert.equal(result.remoteDeletedAt, "2026-06-09T00:00:30.000Z");
    assert.deepEqual(result.duringPull.chats, ["c1"]);
    assert.equal(result.duringPull.pending, 1);
    assert.deepEqual(result.afterFirst.chats, []);
    assert.equal(result.afterFirst.pending, 0);
    assert.deepEqual(result.afterSecond.chats, []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("perfil mostra a contagem de conflitos", async () => {
    const { context, page, errors } = await openPage();
    await page.evaluate(uid => {
      localStorage.setItem(
        `nomande.conflicts.${uid}`,
        JSON.stringify({
          version: 1,
          items: [
            {
              id: "cf1",
              table: "chats",
              recordId: "c1",
              reason: "revision",
              local: null,
              remote: null,
              baseRevision: 3,
              at: new Date().toISOString(),
            },
          ],
        })
      );
    }, TEST_UID);

    await page.reload({ waitUntil: "load" });
    await page.waitForSelector("#app-content > *");
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector(".profile-content");

    assert.match(await page.locator("#sync-state").innerText(), /1 conflito/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("flush em voo não grava depois da troca de namespace", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("conta-a");
      storage.replaceAll({
        chats: [
          {
            id: "a1",
            name: "Conta A",
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        messages: {},
        tags: {},
      });

      let releasePull;
      let markStarted;
      const gate = new Promise(resolve => {
        releasePull = resolve;
      });
      const started = new Promise(resolve => {
        markStarted = resolve;
      });

      const remote = {
        async push() {},
        async tombstone() {},
        async pull() {
          markStarted();
          await gate;
          return [
            {
              id: "a2",
              name: "Remoto A",
              created_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-02T00:00:00.000Z",
              deleted_at: null,
            },
          ];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => storage.getNamespace() });
      const running = sync.flush();
      await started;

      // Simula logout/troca de conta antes de a requisição terminar.
      sync.stop();
      storage.setNamespace("conta-b");
      storage.replaceAll({
        chats: [
          {
            id: "b1",
            name: "Conta B",
            created_at: "2026-01-01T00:00:00.000Z",
            updated_at: "2026-01-01T00:00:00.000Z",
          },
        ],
        messages: {},
        tags: {},
      });

      releasePull();
      await running;

      return {
        bChats: storage.getAll().chats.map(chat => chat.id),
        bCursor: localStorage.getItem("nomande.lastSync.conta-b"),
        preAccount: localStorage.getItem("nomande.data"),
        aCursor: localStorage.getItem("nomande.lastSync.conta-a"),
        aChats: JSON.parse(localStorage.getItem("nomande.data.conta-a") || "{}").chats.map(
          chat => chat.id
        ),
      };
    });

    assert.deepEqual(result.bChats, ["b1"]);
    assert.equal(result.bCursor, null);
    assert.equal(result.preAccount, null);
    assert.equal(result.aCursor, null);
    assert.deepEqual(result.aChats, ["a1"]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("confirmação de push em voo não grava no namespace novo", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");
      const at = "2026-01-01T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("conta-a");
      storage.replaceAll({
        chats: [{ id: "a1", name: "Conta A", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      let releasePush;
      let markStarted;
      const gate = new Promise(resolve => {
        releasePush = resolve;
      });
      const started = new Promise(resolve => {
        markStarted = resolve;
      });

      const remote = {
        async pushOperation() {
          markStarted();
          await gate;
          return {
            status: "applied",
            row: { id: "a1", revision: 9 },
          };
        },
        async pull() {
          return [];
        },
      };

      const sync = createSync({
        remote,
        storage,
        getUserId: () => storage.getNamespace(),
      });
      sync.record("chats", "upsert", "a1");
      const running = sync.flush();
      await started;

      // Troca de conta antes de a confirmação do push chegar.
      sync.stop();
      storage.setNamespace("conta-b");
      storage.replaceAll({
        chats: [{ id: "b1", name: "Conta B", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });

      releasePush();
      await running;

      return {
        bChats: storage.getAll().chats.map(chat => chat.id),
        bOutbox: storage.getOutbox(),
        bRevisions: localStorage.getItem("nomande.revisions.conta-b"),
        aOutbox: JSON.parse(localStorage.getItem("nomande.outbox.conta-a") || "{}"),
        aRevisions: localStorage.getItem("nomande.revisions.conta-a"),
      };
    });

    assert.deepEqual(result.bChats, ["b1"]);
    assert.deepEqual(result.bOutbox.operations, {});
    assert.equal(result.bRevisions, null);
    // A confirmação era da conta A: a operação continua pendente nela.
    assert.equal(
      Object.values(result.aOutbox.operations)[0].recordId,
      "a1"
    );
    assert.equal(result.aRevisions, null);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("pedido de flush concorrente é reexecutado", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({ chats: [], messages: {}, tags: {} });

      let pulls = 0;
      let releaseFirst;
      let markStarted;
      const gate = new Promise(resolve => {
        releaseFirst = resolve;
      });
      const started = new Promise(resolve => {
        markStarted = resolve;
      });

      const remote = {
        async push() {},
        async tombstone() {},
        async pull() {
          pulls += 1;
          if (pulls === 1) {
            markStarted();
            await gate;
          }
          return [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1");

      const first = sync.flush();
      await started;
      const second = sync.flush();

      releaseFirst();
      await first;
      await second;

      for (let i = 0; i < 100 && pulls < 2; i += 1) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }

      const status = sync.getStatus();
      return { pulls, pending: status.pending, state: status.state };
    });

    assert.ok(result.pulls >= 2);
    assert.equal(result.pending, 0);
    assert.equal(result.state, "idle");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("cursor não avança se a gravação local falhar", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({ chats: [], messages: {}, tags: {} });

      const remote = {
        async push() {},
        async tombstone() {},
        async pull() {
          return [
            {
              id: "c1",
              name: "Remoto",
              created_at: "2026-02-01T00:00:00.000Z",
              updated_at: "2026-02-01T00:00:00.000Z",
              deleted_at: null,
            },
          ];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });

      // Simula falha de persistência local (por exemplo, quota excedida).
      storage.replaceAll = () => {
        throw new Error("quota");
      };

      await sync.flush();
      const status = sync.getStatus();
      sync.stop();

      return {
        cursor: localStorage.getItem("nomande.lastSync.u1"),
        chats: JSON.parse(localStorage.getItem("nomande.data.u1") || "{}").chats,
        state: status.state,
      };
    });

    assert.equal(result.cursor, null);
    assert.deepEqual(result.chats, []);
    assert.equal(result.state, "error");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("cursor composto não perde empates na borda da página", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({ chats: [], messages: {}, tags: {} });

      const tie = "2026-03-01T00:00:00.000Z";
      const makeRow = index => ({
        id: `r${String(index).padStart(4, "0")}`,
        name: `Chat ${index}`,
        created_at: tie,
        updated_at: tie,
        deleted_at: null,
      });

      const seen = [];
      const remote = {
        async push() {},
        async tombstone() {},
        async pull(table, cursor) {
          if (table !== "chats") return [];
          seen.push(cursor);
          if (!cursor.id) {
            return Array.from({ length: 1000 }, (_, index) => makeRow(index));
          }
          return [makeRow(1000)];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      await sync.flush();
      sync.stop();

      return {
        calls: seen.map(cursor => ({
          updated_at: cursor?.updated_at,
          id: cursor?.id ?? null,
        })),
        chats: storage.getAll().chats.length,
        cursor: JSON.parse(localStorage.getItem("nomande.lastSync.u1") || "null"),
      };
    });

    assert.equal(result.calls.length, 2);
    assert.equal(result.calls[0].id, null);
    assert.equal(result.calls[1].updated_at, "2026-03-01T00:00:00.000Z");
    assert.equal(result.calls[1].id, "r0999");
    assert.equal(result.chats, 1001);
    assert.deepEqual(result.cursor, {
      chats: { updated_at: "2026-03-01T00:00:00.000Z", id: "r1000" },
    });
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("edição local durante o pull não é perdida", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [
          {
            id: "c1",
            name: "Original",
            created_at: "2026-02-01T00:00:00.000Z",
            updated_at: "2026-02-01T00:00:00.000Z",
          },
        ],
        messages: {},
        tags: {},
      });

      let release;
      const gate = new Promise(resolve => {
        release = resolve;
      });
      let markPulled;
      const pulled = new Promise(resolve => {
        markPulled = resolve;
      });

      const remote = {
        async push() {},
        async tombstone() {},
        async pull(table) {
          if (table !== "chats") return [];
          markPulled();
          await gate;
          return [
            {
              id: "c1",
              name: "Remoto antigo",
              created_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-01T00:00:00.000Z",
              deleted_at: null,
            },
          ];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      const flushing = sync.flush();
      await pulled;

      // Edição feita enquanto o pull aguardava a resposta do servidor.
      storage.saveChats([
        {
          id: "c1",
          name: "Editado durante o sync",
          created_at: "2026-02-01T00:00:00.000Z",
          updated_at: "2026-03-01T00:00:00.000Z",
        },
      ]);

      release();
      await flushing;
      sync.stop();

      return {
        name: storage.getChats()[0]?.name,
        state: sync.getStatus().state,
      };
    });

    assert.equal(result.name, "Editado durante o sync");
    assert.equal(result.state, "idle");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("teto de páginas agenda um novo ciclo em vez de fingir que terminou", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({ chats: [], messages: {}, tags: {} });

      const row = {
        id: "c1",
        name: "Repetida",
        created_at: "2026-04-01T00:00:00.000Z",
        updated_at: "2026-04-01T00:00:00.000Z",
        deleted_at: null,
      };

      let calls = 0;
      const remote = {
        async push() {},
        async tombstone() {},
        async pull(table) {
          if (table !== "chats") return [];
          calls += 1;
          // 50 páginas cheias atingem o teto; a 51ª encerra o ciclo.
          if (calls <= 50) return Array.from({ length: 1000 }, () => row);
          return [row];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      await sync.flush();

      for (let i = 0; i < 300 && calls < 51; i += 1) {
        await new Promise(resolve => setTimeout(resolve, 10));
      }

      const status = sync.getStatus();
      sync.stop();

      return {
        calls,
        chats: storage.getAll().chats.length,
        state: status.state,
        pending: status.pending,
      };
    });

    assert.ok(result.calls >= 51);
    assert.equal(result.chats, 1);
    assert.equal(result.state, "idle");
    assert.equal(result.pending, 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("adaptador remoto usa cursor composto e mantém compatibilidade", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createSupabaseRemote } = await import("/js/core/sync.js");

      const calls = [];
      function builder() {
        const query = {
          select(columns) {
            calls.push(["select", columns]);
            return query;
          },
          or(expression) {
            calls.push(["or", expression]);
            return query;
          },
          gt(column, value) {
            calls.push(["gt", column, value]);
            return query;
          },
          order(column, options) {
            calls.push(["order", column, options]);
            return query;
          },
          limit(count) {
            calls.push(["limit", count]);
            return query;
          },
          then(resolve) {
            resolve({ data: [], error: null });
          },
        };
        return query;
      }

      const client = {
        from(table) {
          calls.push(["from", table]);
          return builder();
        },
      };

      const remote = createSupabaseRemote(client);
      const at = "2026-03-01T00:00:00+00:00";
      await remote.pull("chats", { updated_at: at, id: "r1" });
      const composite = calls.splice(0);

      await remote.pull("chats", { updated_at: at, id: null });
      const legacy = calls.splice(0);

      return { composite, legacy };
    });

    const compositeOr = result.composite.find(call => call[0] === "or");
    assert.equal(
      compositeOr?.[1],
      'updated_at.gt."2026-03-01T00:00:00+00:00",and(updated_at.eq."2026-03-01T00:00:00+00:00",id.gt."r1")'
    );
    assert.deepEqual(
      result.composite.filter(call => call[0] === "order"),
      [
        ["order", "updated_at", { ascending: true }],
        ["order", "id", { ascending: true }],
      ]
    );
    assert.ok(result.legacy.some(call => call[0] === "gt" && call[1] === "updated_at"));
    assert.equal(result.legacy.some(call => call[0] === "or"), false);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("restore recupera a sessão do SDK quando o retrato sumiu", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const fakeSession = {
        user: {
          id: "sdk-user",
          email: "sdk@example.com",
          user_metadata: { full_name: "Usuário do SDK" },
        },
        access_token: "access",
        refresh_token: "refresh",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };

      let persisted = null;
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: fakeSession }, error: null }),
            signOut: async () => ({ error: null }),
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async () => null,
        setItem: async (key, value) => {
          if (key === "nomande.session") persisted = JSON.parse(value);
        },
        removeItem: async () => {},
        isSecure: () => false,
      };

      const auth = createAuth({
        config: {
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "anon-key",
          redirectTo: "com.nomande.app://auth/callback",
        },
        store,
      });

      const session = await auth.restore();
      delete window.supabase;

      return {
        userId: session?.user?.id,
        persistedUserId: persisted?.user?.id,
      };
    });

    assert.equal(result.userId, "sdk-user");
    assert.equal(result.persistedUserId, "sdk-user");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("sessão expirada é renovada pelo refresh token", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const expired = {
        user: { id: "u1", email: "old@example.com" },
        access_token: "old",
        refresh_token: "refresh-old",
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };
      const renewed = {
        user: {
          id: "u1",
          email: "new@example.com",
          user_metadata: { full_name: "Renovado" },
        },
        access_token: "new",
        refresh_token: "refresh-new",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };

      let persisted = null;
      const refreshCalls = [];
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            refreshSession: async options => {
              refreshCalls.push(options);
              return { data: { session: renewed }, error: null };
            },
            signOut: async () => ({ error: null }),
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async key =>
          key === "nomande.session" ? JSON.stringify(expired) : null,
        setItem: async (key, value) => {
          if (key === "nomande.session") persisted = JSON.parse(value);
        },
        removeItem: async () => {},
      };

      const auth = createAuth({
        config: {
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "anon-key",
          redirectTo: "com.nomande.app://auth/callback",
        },
        store,
      });

      const session = await auth.restore();
      delete window.supabase;

      return {
        email: session?.user?.email,
        access: session?.access_token,
        persistedEmail: persisted?.user?.email,
        refreshCalls,
      };
    });

    assert.equal(result.email, "new@example.com");
    assert.equal(result.access, "new");
    assert.equal(result.persistedEmail, "new@example.com");
    assert.deepEqual(result.refreshCalls, [{ refresh_token: "refresh-old" }]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("sessão revogada limpa o retrato e volta ao login", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const expired = {
        user: { id: "u1", email: "old@example.com" },
        access_token: "old",
        refresh_token: "revoked",
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };

      let removed = [];
      let localSignOuts = 0;
      const at = "2026-05-01T00:00:00.000Z";
      const dataKey = "nomande.data.u1";
      const outboxKey = "nomande.outbox.u1";
      localStorage.setItem(
        dataKey,
        JSON.stringify({
          version: 1,
          chats: [{ id: "c1", name: "Pendente", created_at: at, updated_at: at }],
          messages: {},
          tags: {},
        })
      );
      localStorage.setItem(
        outboxKey,
        JSON.stringify({
          version: 2,
          operations: {
            "op-1": {
              id: "op-1",
              table: "chats",
              recordId: "c1",
              type: "update",
              payload: { id: "c1", name: "Pendente", created_at: at, updated_at: at },
              baseRevision: 3,
              at,
            },
          },
        })
      );
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            refreshSession: async () => ({
              data: { session: null },
              error: { message: "Invalid Refresh Token: refresh_token_not_found" },
            }),
            signOut: async options => {
              if (options?.scope === "local") localSignOuts += 1;
              return { error: null };
            },
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async key =>
          key === "nomande.session" ? JSON.stringify(expired) : null,
        setItem: async () => {},
        removeItem: async key => {
          removed.push(key);
        },
      };

      const auth = createAuth({
        config: {
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "anon-key",
          redirectTo: "com.nomande.app://auth/callback",
        },
        store,
      });

      const session = await auth.restore();
      delete window.supabase;

      return {
        session,
        removed,
        localSignOuts,
        data: localStorage.getItem(dataKey),
        outbox: localStorage.getItem(outboxKey),
      };
    });

    assert.equal(result.session, null);
    assert.ok(result.removed.includes("nomande.session"));
    assert.equal(result.localSignOuts, 1);
    // Revogar a sessão não pode apagar o cache nem a outbox: o usuário ainda
    // pode entrar de novo na mesma conta e retomar as pendências.
    assert.equal(JSON.parse(result.data).chats[0].id, "c1");
    assert.equal(JSON.parse(result.outbox).operations["op-1"].recordId, "c1");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("falha de rede na renovação mantém sessão e outbox", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const expired = {
        user: { id: "u1", email: "old@example.com" },
        access_token: "old",
        refresh_token: "refresh-old",
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };
      const at = "2026-05-01T00:00:00.000Z";
      const dataKey = "nomande.data.u1";
      const outboxKey = "nomande.outbox.u1";
      localStorage.setItem(
        dataKey,
        JSON.stringify({
          version: 1,
          chats: [{ id: "c1", name: "Offline", created_at: at, updated_at: at }],
          messages: {},
          tags: {},
        })
      );
      localStorage.setItem(
        outboxKey,
        JSON.stringify({
          version: 2,
          operations: {
            "op-1": {
              id: "op-1",
              table: "chats",
              recordId: "c1",
              type: "update",
              payload: { id: "c1", name: "Offline", created_at: at, updated_at: at },
              baseRevision: 2,
              at,
            },
          },
        })
      );

      let removed = [];
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            refreshSession: async () => {
              throw new Error("network down");
            },
            signOut: async () => ({ error: null }),
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async key =>
          key === "nomande.session" ? JSON.stringify(expired) : null,
        setItem: async () => {},
        removeItem: async key => {
          removed.push(key);
        },
      };

      const auth = createAuth({
        config: {
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "anon-key",
          redirectTo: "com.nomande.app://auth/callback",
        },
        store,
      });

      const session = await auth.restore();
      delete window.supabase;

      return {
        userId: session?.user?.id,
        removed,
        data: localStorage.getItem(dataKey),
        outbox: localStorage.getItem(outboxKey),
      };
    });

    assert.equal(result.userId, "u1");
    assert.deepEqual(result.removed, []);
    assert.equal(JSON.parse(result.data).chats[0].id, "c1");
    assert.equal(JSON.parse(result.outbox).operations["op-1"].baseRevision, 2);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("SDK é a fonte de verdade quando as duas sessões existem", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const snapshot = {
        user: { id: "old-user", email: "old@example.com" },
        access_token: "old",
        refresh_token: "old",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };
      const sdkSession = {
        user: {
          id: "sdk-user",
          email: "sdk@example.com",
          user_metadata: { full_name: "Usuário do SDK" },
        },
        access_token: "new",
        refresh_token: "new",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
      };

      let persisted = null;
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: sdkSession }, error: null }),
            signOut: async () => ({ error: null }),
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async key =>
          key === "nomande.session" ? JSON.stringify(snapshot) : null,
        setItem: async (key, value) => {
          if (key === "nomande.session") persisted = JSON.parse(value);
        },
        removeItem: async () => {},
      };

      const auth = createAuth({
        config: {
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "anon-key",
          redirectTo: "com.nomande.app://auth/callback",
        },
        store,
      });

      const session = await auth.restore();
      delete window.supabase;

      return {
        userId: session?.user?.id,
        persistedUserId: persisted?.user?.id,
      };
    });

    assert.equal(result.userId, "sdk-user");
    assert.equal(result.persistedUserId, "sdk-user");
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("logout preserva pendências por conta e restaura na mesma conta", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-05-01T00:00:00.000Z";

      const storage = createStorage();
      storage.setNamespace("u1");
      storage.replaceAll({
        chats: [{ id: "c1", name: "Pendente", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      storage.saveOutbox({ chats: { c1: { op: "upsert", at } } });

      const saved = storage.saveRecovery("u1");
      storage.clearNamespace("u1");
      const afterClear = {
        data: localStorage.getItem("nomande.data.u1"),
        outbox: localStorage.getItem("nomande.outbox.u1"),
        recovery: storage.hasRecovery("u1"),
      };

      const other = createStorage();
      other.setNamespace("u2");
      const restoredOther = other.restoreRecovery("u2");

      const same = createStorage();
      same.setNamespace("u1");
      const restored = same.restoreRecovery("u1");
      const resumed = {
        chats: same.getAll().chats.map(chat => chat.id),
        outbox: same.getOutbox(),
        recoveryAfter: same.hasRecovery("u1"),
      };

      const empty = createStorage();
      empty.setNamespace("u3");
      empty.replaceAll({ chats: [], messages: {}, tags: {} });
      empty.saveOutbox({});
      const savedEmpty = empty.saveRecovery("u3");

      const discarded = createStorage();
      discarded.setNamespace("u4");
      discarded.replaceAll({
        chats: [{ id: "c4", name: "Descartar", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      discarded.saveOutbox({ chats: { c4: { op: "upsert", at } } });
      discarded.saveRecovery("u4");
      discarded.clearRecovery("u4");

      const merged = createStorage();
      merged.setNamespace("u5");
      merged.replaceAll({
        chats: [{ id: "a", name: "A", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      merged.saveOutbox({ chats: { a: { op: "upsert", at } } });
      merged.saveRecovery("u5");
      merged.clearNamespace("u5");
      merged.replaceAll({
        chats: [{ id: "b", name: "B", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      merged.saveOutbox({ chats: { b: { op: "upsert", at } } });
      merged.saveRecovery("u5");
      const mergedRecovery = merged.readRecovery("u5");

      return {
        saved,
        afterClear,
        restoredOther,
        restored,
        resumed,
        savedEmpty,
        discardedRecovery: discarded.hasRecovery("u4"),
        mergedOutbox: Object.values(mergedRecovery?.outbox.operations || {})
          .map(operation => operation.recordId)
          .sort(),
        mergedChats: mergedRecovery?.data.chats.map(chat => chat.id).sort(),
      };
    });

    assert.equal(result.saved, true);
    assert.equal(result.afterClear.data, null);
    assert.equal(result.afterClear.outbox, null);
    assert.equal(result.afterClear.recovery, true);
    assert.equal(result.restoredOther, false);
    assert.equal(result.restored, true);
    assert.deepEqual(result.resumed.chats, ["c1"]);
    assert.deepEqual(result.resumed.outbox, {
      version: 2,
      operations: {
        "legacy:chats:c1": {
          id: "legacy:chats:c1",
          table: "chats",
          recordId: "c1",
          type: "upsert",
          payload: null,
          baseRevision: null,
          at: "2026-05-01T00:00:00.000Z",
        },
      },
    });
    assert.equal(result.resumed.recoveryAfter, false);
    assert.equal(result.savedEmpty, false);
    assert.equal(result.discardedRecovery, false);
    assert.deepEqual(result.mergedOutbox, ["a", "b"]);
    assert.deepEqual(result.mergedChats, ["a", "b"]);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("recovery preserva conflitos e isola outras contas", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const at = "2026-05-01T00:00:00.000Z";
      const remoteAt = "2026-05-02T00:00:00.000Z";

      // Conta sem outbox, mas com conflito não resolvido.
      const only = createStorage();
      only.setNamespace("u6");
      only.replaceAll({
        chats: [{ id: "c1", name: "Local", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      only.addConflict({
        id: "cf-1",
        table: "chats",
        recordId: "c1",
        reason: "revision",
        local: { id: "c1", name: "Local", created_at: at, updated_at: at },
        remote: {
          id: "c1",
          name: "Remoto",
          revision: 7,
          created_at: at,
          updated_at: remoteAt,
        },
        baseRevision: 1,
        at,
      });

      const saved = only.saveRecovery("u6");
      only.clearNamespace("u6");
      const afterClear = {
        data: localStorage.getItem("nomande.data.u6"),
        outbox: localStorage.getItem("nomande.outbox.u6"),
        conflicts: localStorage.getItem("nomande.conflicts.u6"),
        recovery: only.hasRecovery("u6"),
      };

      const resumedStorage = createStorage();
      resumedStorage.setNamespace("u6");
      const restored = resumedStorage.restoreRecovery("u6");
      const resumed = {
        chats: resumedStorage.getAll().chats.map(chat => chat.id),
        conflicts: resumedStorage.getConflicts().items.map(item => item.id),
      };

      // Uma recuperação de outra conta não pode ser tocada por este logout.
      const other = createStorage();
      other.setNamespace("u7");
      other.replaceAll({
        chats: [{ id: "c7", name: "Outra", created_at: at, updated_at: at }],
        messages: {},
        tags: {},
      });
      other.saveOutbox({ chats: { c7: { op: "delete", at } } });
      other.saveRecovery("u7");

      const clearer = createStorage();
      clearer.clearNamespace("u6");

      return {
        saved,
        afterClear,
        restored,
        resumed,
        other: {
          data: localStorage.getItem("nomande.data.u7") !== null,
          outbox: localStorage.getItem("nomande.outbox.u7") !== null,
          recovery: localStorage.getItem("nomande.recovery.u7") !== null,
        },
      };
    });

    assert.equal(result.saved, true);
    assert.equal(result.afterClear.data, null);
    assert.equal(result.afterClear.outbox, null);
    assert.equal(result.afterClear.conflicts, null);
    assert.equal(result.afterClear.recovery, true);
    assert.equal(result.restored, true);
    assert.deepEqual(result.resumed.chats, ["c1"]);
    assert.deepEqual(result.resumed.conflicts, ["cf-1"]);
    assert.deepEqual(result.other, {
      data: true,
      outbox: true,
      recovery: true,
    });
    assert.deepEqual(errors, []);
    await context.close();
  });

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
});
