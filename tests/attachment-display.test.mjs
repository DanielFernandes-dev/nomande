import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, historyBack } = useHarness();

const PNG_BYTES = [
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2,
  0, 0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 0, 0,
  3, 1, 1, 0, 201, 254, 146, 239, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];
const PDF_BYTES = [37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 37, 69, 79, 70, 10];

async function installMockTauri(page) {
  await page.evaluate(() => {
    const files = new Map();
    window.__mediaCalls = [];
    window.__nativePdfOpens = [];

    function filePath(path) {
      return path ? decodeURIComponent(String(path)) : "";
    }

    globalThis.__TAURI__ = {
      core: {
        async invoke(command, args, options) {
          window.__mediaCalls.push({ command, args, options });
          if (command === "plugin:dialog|open") {
            const pdf = args.options?.filters?.[0]?.extensions?.includes("application/pdf");
            return pdf
              ? "content://com.android.providers.downloads/documents/contrato.pdf"
              : "content://media/external/images/media/42/foto.png";
          }
          if (command === "plugin:fs|read_file") {
            const path = filePath(args.path);
            if (!files.has(path)) throw new Error("not found");
            return Uint8Array.from(files.get(path)).buffer;
          }
          if (command === "plugin:fs|mkdir") return null;
          if (command === "plugin:fs|write_file") {
            const path = filePath(options?.headers?.path || args?.path);
            files.set(path, Array.from(new Uint8Array(args)));
            return null;
          }
          if (command === "plugin:fs|remove") {
            files.delete(filePath(args.path));
            return null;
          }
          if (command === "plugin:nomande-files|open_pdf") {
            window.__nativePdfOpens.push(args);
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

  await page.evaluate(({ png, pdf }) => {
    window.__sourceBytes = {
      png: Uint8Array.from(png).buffer,
      pdf: Uint8Array.from(pdf).buffer,
    };
    const originalInvoke = globalThis.__TAURI__.core.invoke;
    globalThis.__TAURI__.core.invoke = async (command, args, options) => {
      if (command === "plugin:fs|read_file") {
        const path = decodeURIComponent(String(args.path));
        if (path.includes("contrato.pdf")) return window.__sourceBytes.pdf;
        if (path.includes("content://") || path.includes("foto.png")) return window.__sourceBytes.png;
      }
      return originalInvoke(command, args, options);
    };
  }, { png: PNG_BYTES, pdf: PDF_BYTES });
}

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
    assert.match(await page.locator(".attachment-bubble").innerText(), /foto\.png/);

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
    assert.equal(await page.locator("#attachment-viewer-title").innerText(), "foto.png");
    assert.match(await page.locator("#attachment-viewer-meta").innerText(), /Imagem/);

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
    assert.match(card, /contrato\.pdf/);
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
    await page.getByRole("button", { name: /Imagem · foto\.png/ }).click();
    await page.waitForSelector("#attachment-viewer-overlay:not(.hidden)");
    assert.equal(await page.locator("#attachment-viewer-title").innerText(), "foto.png");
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
