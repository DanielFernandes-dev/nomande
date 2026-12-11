import { after, before } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

export const ROOT = path.resolve("src-tauri/dist");
export const TEST_UID = "test-user";
export const DATA_KEY = `nomande.data.${TEST_UID}`;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

function startServer() {
  return new Promise(resolve => {
    const server = http.createServer((request, response) => {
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
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}/` });
    });
  });
}

export function createHarness() {
  let server = null;
  let browser = null;
  let baseUrl = null;

  async function start() {
    const started = await startServer();
    server = started.server;
    baseUrl = started.baseUrl;
    browser = await chromium.launch({
      headless: true,
      executablePath: "/usr/bin/google-chrome",
      args: ["--no-sandbox"],
    });
  }

  async function stop() {
    await browser?.close();
    browser = null;
    await new Promise(resolve => server?.close(resolve));
    server = null;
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

  return { start, stop, openPage, createChat, goToList, longPress, historyBack };
}

export function useHarness() {
  const harness = createHarness();
  before(() => harness.start());
  after(() => harness.stop());
  return harness;
}
