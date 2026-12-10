#!/usr/bin/env node
// Benchmark de desenvolvimento: mede a renderização síncrona de uma conversa
// longa (200 notas) no Chromium headless, no mesmo viewport dos testes.
//
// Uso: npm run measure:chat
// O número inclui apenas o clique em .chat-main e o render síncrono das notas;
// não inclui o boot do app nem o tempo de rede (o Supabase fica desativado).

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const ROOT = path.resolve("src-tauri/dist");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

const server = http.createServer((request, response) => {
  let pathname = decodeURIComponent(request.url.split("?")[0]);
  if (pathname === "/") pathname = "/index.html";
  if (pathname === "/favicon.ico") {
    response.writeHead(204);
    response.end();
    return;
  }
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

await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch({
  headless: true,
  executablePath: "/usr/bin/google-chrome",
  args: ["--no-sandbox"],
});
const context = await browser.newContext({ viewport: { width: 420, height: 820 } });

const at = "2026-12-09T12:00:00.000Z";
const notes = Array.from({ length: 200 }, (_, index) => ({
  id: `m${index}`,
  content:
    index % 5 === 0
      ? `## Nota ${index}\n\nTexto **forte** com [link](https://example.com/${index}) e \`código\`.`
      : `Nota ${index} com um texto de tamanho médio para simular uma conversa real.`,
  is_own: index % 2 === 0,
  created_at: new Date(Date.parse(at) + index * 60000).toISOString(),
  updated_at: new Date(Date.parse(at) + index * 60000).toISOString(),
}));
const data = {
  version: 1,
  chats: [{ id: "c1", name: "Conversa longa", created_at: at, updated_at: at }],
  messages: { c1: notes },
  tags: {},
};

await context.addInitScript(({ payload }) => {
  localStorage.setItem(
    "nomande.session",
    JSON.stringify({
      user: { id: "test-user", email: "teste@nomande.app", name: "Teste", avatar_url: "" },
      access_token: "test-token",
      refresh_token: "test-refresh",
      expires_at: 4102444800,
    })
  );
  localStorage.setItem("nomande.migration.test-user", "done");
  localStorage.setItem("nomande.data.test-user", JSON.stringify(payload));
}, { payload: data });

const page = await context.newPage();
await page.goto(baseUrl, { waitUntil: "load" });
await page.waitForSelector(".chat-list-item");

const renderMs = await page.evaluate(() => {
  const start = performance.now();
  document.querySelector(".chat-main").click();
  return performance.now() - start;
});
await page.waitForFunction(() => document.querySelectorAll(".message-bubble").length === 200);

const details = await page.evaluate(() => ({
  bubbles: document.querySelectorAll(".message-bubble").length,
  height: document.querySelector("#chat-messages")?.scrollHeight ?? 0,
  markdownNodes: document.querySelectorAll(
    ".message-text h2, .message-text strong, .message-text a, .message-text code"
  ).length,
}));

console.log(
  JSON.stringify({ renderMs: Number(renderMs.toFixed(1)), ...details }, null, 2)
);

await context.close();
await browser.close();
await new Promise(resolve => server.close(resolve));
