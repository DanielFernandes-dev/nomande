import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

test("Markdown e segurança", async t => {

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
});
