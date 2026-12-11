import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

test("autenticação e sessão", async t => {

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

  await t.test("offline com sessão expirada abre pelo retrato local sem tocar na rede", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });

      const expired = {
        user: { id: "u-offline", email: "offline@example.com" },
        access_token: "old",
        refresh_token: "refresh-old",
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };

      let getCalls = 0;
      let refreshCalls = 0;
      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => {
              getCalls += 1;
              return { data: { session: null }, error: null };
            },
            refreshSession: async () => {
              refreshCalls += 1;
              return new Promise(() => {});
            },
            signOut: async () => ({ error: null }),
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async key => (key === "nomande.session" ? JSON.stringify(expired) : null),
        setItem: async () => {},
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

      const started = Date.now();
      const session = await auth.restore();
      const elapsed = Date.now() - started;
      delete window.supabase;

      return { userId: session?.user?.id, elapsed, getCalls, refreshCalls };
    });

    assert.equal(result.userId, "u-offline");
    assert.ok(result.elapsed < 1000, `restore demorou ${result.elapsed}ms`);
    assert.equal(result.getCalls, 0);
    assert.equal(result.refreshCalls, 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("refresh pendurado não bloqueia o restore online", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const expired = {
        user: { id: "u-timeout", email: "timeout@example.com" },
        access_token: "old",
        refresh_token: "refresh-old",
        expires_at: Math.floor(Date.now() / 1000) - 60,
      };

      window.supabase = {
        createClient: () => ({
          auth: {
            getSession: async () => ({ data: { session: null }, error: null }),
            refreshSession: async () => new Promise(() => {}),
            signOut: async () => ({ error: null }),
          },
        }),
      };

      const { createAuth } = await import("/js/core/auth.js");
      const store = {
        getItem: async key => (key === "nomande.session" ? JSON.stringify(expired) : null),
        setItem: async () => {},
        removeItem: async () => {},
      };

      const auth = createAuth({
        config: {
          supabaseUrl: "https://example.supabase.co",
          supabaseAnonKey: "anon-key",
          redirectTo: "com.nomande.app://auth/callback",
        },
        store,
        networkTimeoutMs: 50,
      });

      const started = Date.now();
      const session = await auth.restore();
      const elapsed = Date.now() - started;
      delete window.supabase;

      return { userId: session?.user?.id, elapsed };
    });

    assert.equal(result.userId, "u-timeout");
    assert.ok(result.elapsed < 1500, `restore demorou ${result.elapsed}ms`);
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
});
