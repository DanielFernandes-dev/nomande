import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";
import { installMockTauri } from "./helpers/mockTauri.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

function lastWrite(page, suffix) {
  return page.evaluate(s => {
    const calls = window.__mediaCalls.filter(
      call => call.command === "plugin:fs|write_file" &&
        decodeURIComponent(call.options?.headers?.path || "").endsWith(s)
    );
    const last = calls.at(-1);
    if (!last) return null;
    const bytes = last.args instanceof ArrayBuffer
      ? new Uint8Array(last.args)
      : new Uint8Array(last.args);
    try {
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return Array.from(bytes);
    }
  }, suffix);
}

function readJsonFile(page, suffix) {
  return page.evaluate(s => {
    for (const [path, bytes] of window.__fsFiles.entries()) {
      if (path.endsWith(s)) return JSON.parse(new TextDecoder().decode(new Uint8Array(bytes)));
    }
    return null;
  }, suffix);
}

function trackRevocations(page) {
  return page.evaluate(() => {
    window.__blobState = { revoked: 0, urls: [] };
    const revoke = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = url => {
      window.__blobState.revoked += 1;
      window.__blobState.urls.push(url);
      return revoke(url);
    };
  });
}

async function importAttachment(page, buttonName) {
  await page.click("#attach-btn");
  await page.getByRole("button", { name: buttonName }).click();
  await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
}

test("gerenciamento de anexos e avatar na lista", async t => {
  await t.test("renomear foto e PDF altera só o manifesto e preserva bytes e caminho", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Renomear anexos");
    await installMockTauri(page);

    await importAttachment(page, "Selecionar imagem");
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    await importAttachment(page, "Selecionar documento PDF");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);

    const before = await lastWrite(page, "/attachments/manifest.json");
    assert.equal(before.length, 2);
    const image = before.find(item => item.kind === "image");
    const pdf = before.find(item => item.kind === "pdf");
    const bytesBefore = await page.evaluate(path =>
      Array.from(window.__fsFiles.get(`/data/user/0/com.nomande.app/files/nomande/${path}`) || []),
      image.storagePath
    );
    assert.ok(bytesBefore.length > 0);
    assert.equal(image.originalName, "foto.png");
    assert.equal(pdf.originalName, "contrato.pdf");

    // Renomear foto pelo menu de toque longo na timeline.
    await longPress(page, page.locator('.attachment-bubble[data-attachment-id="' + image.id + '"]'));
    await page.getByRole("button", { name: "Renomear arquivo" }).click();
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    assert.equal(await page.locator("#modal-input").inputValue(), "foto.png");
    await page.fill("#modal-input", "minha_foto");
    await page.click("#modal-confirm");
    await page.waitForSelector("#modal-overlay", { state: "hidden" });

    let after = await lastWrite(page, "/attachments/manifest.json");
    const renamedImage = after.find(item => item.id === image.id);
    assert.equal(renamedImage.originalName, "minha_foto.png");
    assert.equal(renamedImage.storagePath, image.storagePath);
    assert.equal(renamedImage.ext, image.ext);
    assert.equal(renamedImage.mimeType, image.mimeType);
    assert.equal(renamedImage.sizeBytes, image.sizeBytes);
    assert.equal(renamedImage.kind, "image");
    assert.equal(renamedImage.id, image.id);
    const bytesAfter = await page.evaluate(path =>
      Array.from(window.__fsFiles.get(`/data/user/0/com.nomande.app/files/nomande/${path}`) || []),
      image.storagePath
    );
    assert.deepEqual(bytesAfter, bytesBefore);

    // Renomear PDF pela biblioteca, mantendo a extensão real.
    await page.click("#chat-attachments-btn");
    await page.waitForSelector("#action-sheet-overlay:not(.hidden)");
    await page.getByRole("button", { name: "Gerenciar · PDF" }).click();
    await page.getByRole("button", { name: "Renomear arquivo" }).click();
    await page.waitForSelector("#modal-overlay:not(.hidden)");
    assert.equal(await page.locator("#modal-input").inputValue(), "contrato.pdf");
    await page.fill("#modal-input", "documento");
    await page.click("#modal-confirm");
    await page.waitForSelector("#modal-overlay", { state: "hidden" });
    await page.getByRole("button", { name: "Cancelar" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });

    after = await lastWrite(page, "/attachments/manifest.json");
    assert.equal(after.find(item => item.id === pdf.id).originalName, "documento.pdf");
    assert.equal(after.find(item => item.id === pdf.id).storagePath, pdf.storagePath);

    // Nomes continuam ocultos e o PDF renomeado continua abrindo.
    const bubbles = await page.locator(".attachment-bubble").allInnerTexts();
    assert.doesNotMatch(bubbles.join("\n"), /minha_foto|documento\.pdf|foto\.png|contrato\.pdf/);
    await page.locator(`.attachment-bubble[data-attachment-id="${pdf.id}"] .attachment-doc-btn`).click();
    await page.waitForFunction(() => window.__nativePdfOpens.length === 1);
    assert.equal(
      await page.evaluate(() => window.__nativePdfOpens[0].relativePath),
      pdf.storagePath
    );

    // Persistência após recarregar o app com o mesmo armazenamento privado.
    const filesSnapshot = await page.evaluate(() => Array.from(window.__fsFiles.entries()));
    await page.reload({ waitUntil: "load" });
    await installMockTauri(page, { initialFiles: filesSnapshot });
    await page.waitForSelector(".chat-list-item");
    await page.locator(".chat-list-item").first().click();
    await page.waitForSelector("#chat-detail:not(.hidden)");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    assert.deepEqual(await readJsonFile(page, "/attachments/manifest.json"), after);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("exclusão de foto, PDF, perfil, fundo e anexo fixado restaura padrões e revoga URLs", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Excluir anexos");
    await installMockTauri(page, { pickerNames: {
      image: "content://media/external/images/media/42/foto.png",
      pdf: "content://com.android.providers.downloads/documents/contrato.pdf",
    } });

    await importAttachment(page, "Selecionar imagem");
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    await importAttachment(page, "Selecionar documento PDF");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    await importAttachment(page, "Selecionar imagem");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 3);

    const manifest = await lastWrite(page, "/attachments/manifest.json");
    const [avatar, pdf, background] = manifest;

    // Define a primeira foto como perfil e a segunda como fundo.
    await page.click("#chat-profile-btn");
    await page.waitForSelector("#appearance-overlay:not(.hidden)");
    await page.locator(`.appearance-library-item[data-attachment="${avatar.id}"]`).click();
    await page.getByRole("button", { name: "Salvar foto" }).click();
    await page.waitForSelector("#appearance-overlay", { state: "hidden" });

    await page.click("#chat-background-btn");
    await page.waitForSelector("#appearance-overlay:not(.hidden)");
    await page.locator(`.appearance-library-item[data-attachment="${background.id}"]`).click();
    await page.getByRole("button", { name: "Aplicar fundo" }).click();
    await page.waitForSelector("#appearance-overlay", { state: "hidden" });

    // Fixa o PDF antes de excluir.
    await longPress(page, page.locator(`.attachment-bubble[data-attachment-id="${pdf.id}"]`));
    await page.getByRole("button", { name: "Fixar arquivo" }).click();
    await page.waitForFunction(() => (window.__mediaCalls || []).some(c =>
      c.command === "plugin:fs|write_file" &&
      decodeURIComponent(c.options?.headers?.path || "").endsWith("/pinned_attachments.json")
    ));
    await page.getByRole("button", { name: "Desafixar arquivo" }).waitFor();
    await page.locator("#action-sheet").getByRole("button", { name: "Voltar" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    assert.equal((await lastWrite(page, "/attachments/pinned_attachments.json"))[0].attachment_id, pdf.id);

    // Cria uma nota Markdown para confirmar que a exclusão não a afeta.
    await page.fill("#message-input", "**nota preservada**");
    await page.click("#send-btn");
    await page.waitForSelector(".message-bubble .markdown-body");

    await trackRevocations(page);

    // Exclui a foto usada como perfil.
    await longPress(page, page.locator(`.attachment-bubble[data-attachment-id="${avatar.id}"]`));
    await page.getByRole("button", { name: "Excluir arquivo" }).click();
    await page.getByRole("button", { name: "Excluir arquivo" }).last().click();
    await page.waitForFunction(id =>
      !(window.__mediaCalls || []).filter(c => c.command === "plugin:fs|write_file" &&
        decodeURIComponent(c.options?.headers?.path || "").endsWith("/manifest.json"))
        .at(-1)?.args?.some?.(b => String.fromCharCode(...new Uint8Array(b)).includes(id)),
      avatar.id
    );

    const afterAvatar = await lastWrite(page, "/attachments/manifest.json");
    assert.equal(afterAvatar.some(item => item.id === avatar.id), false);
    assert.equal((await lastWrite(page, "/appearance.json")).avatarAttachmentId, null);
    assert.equal(await page.locator("#chat-header-avatar.has-image").count(), 0);
    assert.equal(await page.evaluate(path =>
      window.__fsFiles.has(`/data/user/0/com.nomande.app/files/nomande/${path}`), avatar.storagePath), false);
    assert.ok(await page.evaluate(() => window.__blobState.revoked > 0));

    // Exclui o fundo.
    await longPress(page, page.locator(`.attachment-bubble[data-attachment-id="${background.id}"]`));
    await page.getByRole("button", { name: "Excluir arquivo" }).click();
    await page.getByRole("button", { name: "Excluir arquivo" }).last().click();
    await page.waitForFunction(() =>
      document.querySelector("#chat-detail")?.dataset.bg === "default"
    );
    const appearanceAfterBackground = await lastWrite(page, "/appearance.json");
    assert.equal(appearanceAfterBackground.backgroundType, "default");
    assert.equal(appearanceAfterBackground.backgroundAttachmentId, null);
    assert.equal(await page.evaluate(path =>
      window.__fsFiles.has(`/data/user/0/com.nomande.app/files/nomande/${path}`), background.storagePath), false);

    // Exclui o PDF fixado.
    await longPress(page, page.locator(`.attachment-bubble[data-attachment-id="${pdf.id}"]`));
    await page.getByRole("button", { name: "Excluir arquivo" }).click();
    await page.getByRole("button", { name: "Excluir arquivo" }).last().click();
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 0);
    assert.deepEqual(await lastWrite(page, "/attachments/manifest.json"), []);
    assert.deepEqual(await lastWrite(page, "/attachments/pinned_attachments.json"), []);
    assert.equal(await page.locator("#chat-pinned-bar").isVisible(), false);
    assert.equal(await page.evaluate(path =>
      window.__fsFiles.has(`/data/user/0/com.nomande.app/files/nomande/${path}`), pdf.storagePath), false);

    // Excluir arquivo já ausente é tratado sem quebrar a interface.
    const removeCalls = await page.evaluate(() =>
      window.__mediaCalls.filter(call => call.command === "plugin:fs|remove").length
    );
    assert.equal(removeCalls, 3);
    assert.match(await page.locator(".message-bubble .markdown-body").innerText(), /nota preservada/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("fixar foto e PDF aparece na barra e folha, navega e desafixa sem afetar notas", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Fixar anexos");
    await installMockTauri(page);

    await importAttachment(page, "Selecionar imagem");
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    await importAttachment(page, "Selecionar documento PDF");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    const items = await lastWrite(page, "/attachments/manifest.json");
    const [image, pdf] = items;

    // Nota fixada permanece convivendo com fixações de anexos.
    await page.fill("#message-input", "nota fixada antiga");
    await page.click("#send-btn");
    await page.waitForFunction(() => document.querySelectorAll(".message-text").length === 1);
    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Gerenciar fixadas" }).click();
    await page.getByRole("button", { name: "Selecionar notas para fixar" }).click();
    await page.waitForSelector("#chat-selection-bar:not(.hidden)");
    await page.locator(".message-bubble[data-msg-id]").first().click();
    await page.click("#selection-pin-btn");
    await page.waitForSelector("#chat-pinned-bar:not(.hidden)");
    assert.match(await page.locator(".pinned-bar-count").innerText(), /1 fixada/);

    for (const item of [image, pdf]) {
      await longPress(page, page.locator(`.attachment-bubble[data-attachment-id="${item.id}"]`));
      await page.getByRole("button", { name: "Fixar arquivo" }).click();
      await page.locator("#action-sheet").getByRole("button", { name: "Voltar" }).click();
      await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    }

    await page.waitForFunction(() => document.querySelector(".pinned-bar-count")?.innerText.includes("3 fixadas"));
    const chips = await page.locator(".pinned-note-chip").allInnerTexts();
    assert.ok(chips.includes("Foto"));
    assert.ok(chips.includes("PDF"));
    assert.match(chips.join("\n"), /nota fixada antiga/);
    assert.doesNotMatch(await page.locator("#chat-pinned-bar").innerText(), /foto\.png|contrato\.pdf/);
    assert.equal((await lastWrite(page, "/attachments/pinned_attachments.json")).length, 2);
    assert.ok((await lastWrite(page, "/attachments/pinned_attachments.json")).every(pin => pin.id.startsWith("pin-att-")));

    // Folha de fixadas mostra itens sem nome original e navega até o PDF.
    await page.click(".pinned-bar-count");
    await page.waitForSelector("#action-sheet-overlay:not(.hidden)");
    const sheetText = await page.locator("#action-sheet").innerText();
    assert.match(sheetText, /Ir para anexo · Foto/);
    assert.match(sheetText, /Ir para anexo · PDF/);
    assert.doesNotMatch(sheetText, /foto\.png|contrato\.pdf/);
    await page.getByRole("button", { name: "Ir para anexo · PDF" }).click();
    await page.waitForSelector("#action-sheet-overlay", { state: "hidden" });
    await page.waitForFunction(() =>
      document.querySelector(`.attachment-bubble[data-attachment-kind="pdf"]`)?.classList.contains("highlight")
    );

    // Desafixar os dois anexos pela folha preserva a nota fixada.
    await page.click(".pinned-bar-count");
    await page.getByRole("button", { name: "Desafixar · Foto" }).click();
    await page.waitForFunction(() => document.querySelector(".pinned-bar-count")?.innerText.includes("2 fixadas"));
    // A folha permanece aberta e se atualiza após desafixar.
    await page.getByRole("button", { name: "Desafixar · PDF" }).click();
    await page.waitForFunction(() => document.querySelector(".pinned-bar-count")?.innerText.includes("1 fixada"));
    assert.deepEqual(await lastWrite(page, "/attachments/pinned_attachments.json"), []);
    assert.match(await page.locator(".pinned-note-chip").innerText(), /nota fixada antiga/);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("excluir anexo com binário ausente remove o registro sem quebrar a interface", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Arquivo ausente");
    await installMockTauri(page);

    await importAttachment(page, "Selecionar imagem");
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    const [record] = await lastWrite(page, "/attachments/manifest.json");
    assert.ok(record.storagePath);

    // Simula perda física do arquivo no armazenamento privado.
    await page.evaluate(path => {
      window.__fsFiles.delete(`/data/user/0/com.nomande.app/files/nomande/${path}`);
    }, record.storagePath);

    await longPress(page, page.locator(`.attachment-bubble[data-attachment-id="${record.id}"]`));
    await page.getByRole("button", { name: "Excluir arquivo" }).click();
    await page.getByRole("button", { name: "Excluir arquivo" }).last().click();
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 0);
    assert.deepEqual(await lastWrite(page, "/attachments/manifest.json"), []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("foto de perfil aparece na lista, atualiza, restaura fallback e logout limpa URLs", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Avatar na lista");
    await installMockTauri(page);

    await importAttachment(page, "Selecionar imagem");
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    await importAttachment(page, "Selecionar imagem");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    const images = (await lastWrite(page, "/attachments/manifest.json")).filter(item => item.kind === "image");

    await page.click("#chat-profile-btn");
    await page.waitForSelector("#appearance-overlay:not(.hidden)");
    await page.locator(`.appearance-library-item[data-attachment="${images[0].id}"]`).click();
    await page.getByRole("button", { name: "Salvar foto" }).click();
    await page.waitForSelector("#appearance-overlay", { state: "hidden" });
    await page.waitForSelector("#chat-header-avatar.has-image");

    await goToList(page);
    await page.waitForSelector(".chat-list-item .chat-avatar-image");
    assert.equal(await page.locator(".chat-list-item .chat-avatar-image").getAttribute("src").then(v => v?.startsWith("blob:")), true);
    assert.doesNotMatch(await page.locator("#app-content").innerText(), /foto\.png|minha_foto/);

    // Trocar a foto atualiza a lista imediatamente.
    await page.locator(".chat-list-item").first().click();
    await page.click("#chat-profile-btn");
    await page.waitForSelector("#appearance-overlay:not(.hidden)");
    await page.locator(`.appearance-library-item[data-attachment="${images[1].id}"]`).click();
    await page.getByRole("button", { name: "Salvar foto" }).click();
    await page.waitForSelector("#appearance-overlay", { state: "hidden" });
    await goToList(page);
    assert.equal((await lastWrite(page, "/appearance.json")).avatarAttachmentId, images[1].id);
    await page.waitForSelector(".chat-list-item .chat-avatar-image");

    // Remover a foto restaura a inicial na lista.
    await page.locator(".chat-list-item").first().click();
    await page.click("#chat-profile-btn");
    await page.getByRole("button", { name: "Remover foto" }).click();
    await page.getByRole("button", { name: "Salvar foto" }).click();
    await page.waitForSelector("#appearance-overlay", { state: "hidden" });
    await goToList(page);
    assert.equal(await page.locator(".chat-list-item .chat-avatar-image").count(), 0);
    assert.equal(await page.locator(".chat-avatar-fallback").count(), 1);

    // Recoloca a foto e encerra sessão: nenhuma URL blob: pode sobreviver.
    await page.locator(".chat-list-item").first().click();
    await page.click("#chat-profile-btn");
    await page.locator(`.appearance-library-item[data-attachment="${images[0].id}"]`).click();
    await page.getByRole("button", { name: "Salvar foto" }).click();
    await page.waitForSelector("#appearance-overlay", { state: "hidden" });
    await goToList(page);
    await trackRevocations(page);
    await page.click("#menu-btn");
    await page.click("#sidebar-profile");
    await page.waitForSelector("#logout-btn");
    await page.click("#logout-btn");
    await page.locator("#action-sheet").getByRole("button", { name: "Sair", exact: true }).click();
    await page.waitForSelector("#google-signin");
    assert.ok(await page.evaluate(() => window.__blobState.revoked > 0));
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("seleção de arquivos em lote fixa, desafixa e exclui sem afetar notas", async () => {
    const { context, page, errors } = await openPage();
    await createChat(page, "Seleção em lote");
    await installMockTauri(page);

    await importAttachment(page, "Selecionar imagem");
    await page.waitForSelector('.attachment-bubble[data-attachment-kind="image"]');
    await importAttachment(page, "Selecionar documento PDF");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 2);
    await importAttachment(page, "Selecionar imagem");
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 3);
    await page.fill("#message-input", "**nota Markdown**");
    await page.click("#send-btn");
    await page.waitForSelector(".message-bubble .markdown-body");

    // A seleção de notas permanece inalterada.
    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Selecionar notas" }).click();
    await page.waitForSelector("#chat-selection-bar:not(.hidden)");
    assert.match(await page.locator("#selection-count").innerText(), /Selecione notas/);
    assert.equal(await page.locator("#selection-share-btn").isVisible(), true);
    assert.equal(await page.locator("#selection-forward-btn").isVisible(), true);
    assert.equal(await page.locator("#selection-delete-btn").isVisible(), false);
    await historyBack(page);
    await page.waitForSelector("#chat-selection-bar", { state: "hidden" });

    // Modo separado "Selecionar arquivos": todos, fixar e desafixar em lote.
    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Selecionar arquivos" }).click();
    await page.waitForSelector("#chat-selection-bar:not(.hidden)");
    assert.match(await page.locator("#selection-count").innerText(), /Selecione arquivos/);
    assert.equal(await page.locator("#selection-share-btn").isVisible(), false);
    assert.equal(await page.locator("#selection-forward-btn").isVisible(), false);
    await page.click("#selection-all-btn");
    assert.match(await page.locator("#selection-count").innerText(), /3 arquivos selecionados/);
    await page.click("#selection-pin-btn");
    await page.waitForFunction(() => document.querySelector(".pinned-bar-count")?.innerText.includes("3 fixadas"));
    assert.equal((await lastWrite(page, "/attachments/pinned_attachments.json")).length, 3);

    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Selecionar arquivos" }).click();
    await page.click("#selection-all-btn");
    await page.click("#selection-unpin-btn");
    await page.waitForSelector("#chat-pinned-bar", { state: "hidden" });
    assert.deepEqual(await lastWrite(page, "/attachments/pinned_attachments.json"), []);

    // Exclusão em lote com confirmação, preservando a nota Markdown.
    await page.click("#chat-share-btn");
    await page.getByRole("button", { name: "Selecionar arquivos" }).click();
    await page.click("#selection-all-btn");
    await page.click("#selection-delete-btn");
    await page.waitForSelector("#action-sheet-overlay:not(.hidden)");
    assert.match(await page.locator("#action-sheet").innerText(), /Excluir 3 arquivos\?/);
    await page.getByRole("button", { name: "Excluir arquivos" }).click();
    await page.waitForFunction(() => document.querySelectorAll(".attachment-bubble").length === 0);
    assert.deepEqual(await lastWrite(page, "/attachments/manifest.json"), []);
    assert.match(await page.locator(".message-bubble .markdown-body").innerText(), /nota Markdown/);
    assert.equal(await page.evaluate(() =>
      Array.from(window.__fsFiles.keys()).filter(path => path.includes("/attachments/att_")).length
    ), 0);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
