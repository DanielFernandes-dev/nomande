import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";
import { installMockTauri } from "./helpers/mockTauri.mjs";

const { openPage, createChat, goToList, historyBack } = useHarness();

test("visualização de anexos na timeline", async t => {
  await t.test("imagem aparece com miniatura real, amplia e fecha preservando o chat", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Fotos na timeline");
    await installMockTauri(page);

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar imagem" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    await page.waitForFunction(() => {
      const img = document.querySelector(".attachment-preview");
      return img && !img.classList.contains("hidden") && img.src.startsWith("blob:") && img.naturalWidth === 1;
    });

    assert.equal(await page.locator(".attachment-preview").getAttribute("src").then(v => v?.startsWith("blob:")), true);
    assert.equal(await page.locator(".attachment-card-compact").count(), 0);
    assert.doesNotMatch(await page.locator(".attachment-bubble").innerText(), /Foto|foto\.png/);
    assert.equal(await page.locator(".attachment-media-btn").getAttribute("aria-label"), "Abrir foto");
    assert.equal(await page.locator(".attachment-preview").getAttribute("alt"), "Foto");

    // Nenhum byte nem caminho privado entra no armazenamento de mensagens.
    const stored = await page.evaluate(key => localStorage.getItem(key), DATA_KEY);
    assert.ok(stored);
    assert.doesNotMatch(stored, /storagePath|att_|blob:/);

    await page.click(".attachment-media-btn");
    await page.waitForSelector("#attachment-viewer-overlay:not(.hidden)");
    await page.waitForFunction(() => {
      const img = document.querySelector("#attachment-viewer-img");
      return img && !img.classList.contains("hidden") && img.src.startsWith("blob:") && img.naturalWidth === 1;
    });
    assert.equal(await page.locator("#attachment-viewer-title").innerText(), "Foto");
    assert.match(await page.locator("#attachment-viewer-meta").innerText(), /Foto/);

    await page.click("#attachment-viewer-close");
    await page.waitForSelector("#attachment-viewer-overlay", { state: "hidden" });
    assert.equal(await page.locator("#chat-detail").isVisible(), true);
    assert.equal(await page.locator(".attachment-bubble").count(), 1);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("PDF aparece como cartão e abre pelo plugin nativo com caminho relativo", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "PDFs na timeline");
    await installMockTauri(page);

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar documento PDF" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="pdf"]');

    const card = await page.locator(".attachment-bubble").innerText();
    assert.doesNotMatch(card, /contrato\.pdf/);
    assert.match(card, /PDF/);
    assert.match(card, /Abrir/);

    await page.click(".attachment-doc-btn");
    await page.waitForFunction(() => window.__nativePdfOpens.length === 1);
    const opens = await page.evaluate(() => window.__nativePdfOpens);
    assert.match(opens[0].relativePath, /^users\/test-user\/chats\/[^/]+\/attachments\/att_[^/]+\.pdf$/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("biblioteca abre anexo por id e anexos persistem ao reabrir conversa", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Biblioteca F7.16");
    await installMockTauri(page);

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar imagem" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForSelector(".attachment-preview:not(.hidden)");

    await page.click("#attach-btn");
    await page.getByRole("button", { name: "Selecionar documento PDF" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);

    await page.click("#chat-attachments-btn");
    await page.waitForSelector("#action-sheet-overlay:not(.hidden)");
    await page.getByRole("button", { name: /^Foto ·/ }).click();
    await page.waitForSelector("#attachment-viewer-overlay:not(.hidden)");
    assert.equal(await page.locator("#attachment-viewer-title").innerText(), "Foto");
    await historyBack(page);
    await page.waitForSelector("#attachment-viewer-overlay", { state: "hidden" });

    await goToList(page);
    await page.locator(".chat-list-item").first().click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    await page.waitForFunction(() => {
      const img = document.querySelector(".attachment-preview");
      return img && !img.classList.contains("hidden") && img.src.startsWith("blob:");
    });
    assert.deepEqual(errors, []);
    await context.close();
  });
});
