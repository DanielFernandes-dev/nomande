import { test } from "node:test";
import assert from "node:assert/strict";
import { useHarness, TEST_UID, DATA_KEY } from "./helpers/harness.mjs";

const { openPage, createChat, goToList, longPress, historyBack } = useHarness();

test("sincronização e outbox", async t => {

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

  await t.test("fixações entram depois das notas e saem antes do chat", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      const at = "2026-02-01T00:00:00.000Z";
      storage.replaceAll({
        chats: [{ id: "c1", name: "Conversa", created_at: at, updated_at: at }],
        messages: {
          c1: [
            {
              id: "m1",
              content: "nota",
              is_own: true,
              created_at: at,
              updated_at: at,
            },
          ],
        },
        tags: {},
        pinned_messages: {
          c1: [
            {
              id: "pin-m1",
              message_id: "m1",
              created_at: at,
              updated_at: at,
            },
          ],
        },
      });

      const order = [];
      const remote = {
        async pushOperation(operation) {
          order.push(`${operation.table}:${operation.type}:${operation.recordId}`);
          return {
            status: "applied",
            row: operation.row ? { ...operation.row, revision: 1 } : null,
          };
        },
        async pull() {
          return [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      sync.record("chats", "upsert", "c1", at);
      sync.record("messages", "upsert", "m1", at);
      sync.record("pinned_messages", "upsert", "pin-m1", at);
      await sync.flush();
      const upsertOrder = [...order];

      order.length = 0;
      sync.record("pinned_messages", "delete", "pin-m1", at);
      sync.record("chats", "delete", "c1", at);
      await sync.flush();

      return {
        upsertOrder,
        deleteOrder: [...order],
        pending: sync.getStatus().pending,
      };
    });

    assert.deepEqual(result.upsertOrder, [
      "chats:upsert:c1",
      "messages:upsert:m1",
      "pinned_messages:upsert:pin-m1",
    ]);
    assert.deepEqual(result.deleteOrder, [
      "pinned_messages:delete:pin-m1",
      "chats:delete:c1",
    ]);
    assert.equal(result.pending, 0);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test("pull aplica fixações e tombstone de conversa limpa os filhos", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      const at = "2026-03-01T00:00:00.000Z";
      storage.replaceAll({
        chats: [{ id: "c1", name: "Conversa", created_at: at, updated_at: at }],
        messages: {
          c1: [
            {
              id: "m1",
              content: "nota",
              is_own: true,
              created_at: at,
              updated_at: at,
            },
          ],
        },
        tags: {
          c1: [{ id: "t1", name: "tag", created_at: at, updated_at: at }],
        },
        pinned_messages: {},
      });

      const pins = [
        {
          id: "p1",
          chat_id: "c1",
          message_id: "m1",
          created_at: at,
          updated_at: at,
          deleted_at: null,
          revision: 1,
        },
      ];
      const chats = [];
      const remote = {
        async pull(table) {
          if (table === "pinned_messages") return pins;
          if (table === "chats") return chats;
          return [];
        },
      };

      const sync = createSync({ remote, storage, getUserId: () => "u1" });
      await sync.pullNow();
      const afterPin = storage.getPinned("c1").map(pin => pin.id);

      // Tombstone remoto da fixação.
      pins[0] = {
        ...pins[0],
        updated_at: "2026-03-02T00:00:00.000Z",
        deleted_at: "2026-03-02T00:00:00.000Z",
        revision: 2,
      };
      await sync.pullNow();
      const afterPinDelete = storage.getPinned("c1").length;

      // Tombstone remoto da conversa: some com mensagens, tags e fixações.
      pins[0] = {
        id: "p2",
        chat_id: "c1",
        message_id: "m1",
        created_at: at,
        updated_at: "2026-03-03T00:00:00.000Z",
        deleted_at: null,
        revision: 3,
      };
      chats.push({
        id: "c1",
        name: "Conversa",
        created_at: at,
        updated_at: "2026-03-04T00:00:00.000Z",
        deleted_at: "2026-03-04T00:00:00.000Z",
        revision: 4,
      });
      await sync.pullNow();

      const data = storage.getAll();
      return {
        afterPin,
        afterPinDelete,
        chats: data.chats.length,
        messages: data.messages.c1 || [],
        tags: data.tags.c1 || [],
        pins: data.pinned_messages.c1 || [],
      };
    });

    assert.deepEqual(result.afterPin, ["p1"]);
    assert.equal(result.afterPinDelete, 0);
    assert.equal(result.chats, 0);
    assert.deepEqual(result.messages, []);
    assert.deepEqual(result.tags, []);
    assert.deepEqual(result.pins, []);
    assert.deepEqual(errors, []);
    await context.close();
  });

  await t.test(
    "duplicatas da mesma nota são tombstonadas, enviadas e não reaparecem no pull",
    async () => {
      const { context, page, errors } = await openPage({ blank: true });
      const result = await page.evaluate(async () => {
        const { createStorage } = await import("/js/core/storage.js");
        const { createSync } = await import("/js/core/sync.js");
        const { createPinActions } = await import("/js/actions/pins.js");

        const storage = createStorage();
        storage.setNamespace("u1");
        const at = "2026-07-01T00:00:00.000Z";
        const rows = [
          { id: "pin-a", message_id: "m1" },
          { id: "pin-b", message_id: "m1" },
        ].map(pin => ({
          ...pin,
          user_id: "u1",
          chat_id: "c1",
          created_at: at,
          updated_at: at,
          deleted_at: null,
          revision: 1,
        }));

        storage.replaceAll({
          chats: [{ id: "c1", name: "Duplicatas", created_at: at, updated_at: at }],
          messages: {
            c1: [{ id: "m1", content: "nota", is_own: true, created_at: at, updated_at: at }],
          },
          tags: {},
          pinned_messages: {
            c1: rows.map(({ id, message_id, created_at, updated_at }) => ({
              id,
              message_id,
              created_at,
              updated_at,
            })),
          },
        });

        const remote = {
          async pushOperation(operation) {
            const row = rows.find(item => item.id === operation.recordId);
            if (row) {
              const deletedAt = "2026-07-02T00:00:00.000Z";
              row.deleted_at = deletedAt;
              row.updated_at = deletedAt;
              row.revision = 2;
            }
            return { status: "applied", row: null };
          },
          async pull(table) {
            return table === "pinned_messages" ? rows : [];
          },
        };

        const sync = createSync({ remote, storage, getUserId: () => "u1" });
        const pins = createPinActions(storage, sync);
        const listed = pins.list("c1").map(pin => pin.message_id);
        const removed = pins.unpin("c1", "m1");
        const queued = Object.values(storage.getOutbox().operations)
          .filter(op => op.table === "pinned_messages")
          .map(op => `${op.type}:${op.recordId}`)
          .sort();
        await sync.flush();

        return {
          listed,
          removed,
          queued,
          pending: Object.keys(storage.getOutbox().operations).length,
          stored: storage.getPinned("c1").map(pin => pin.id),
          remoteDeleted: rows.every(row => Boolean(row.deleted_at)),
        };
      });

      assert.deepEqual(result.listed, ["m1"]);
      assert.equal(result.removed, true);
      assert.deepEqual(result.queued, ["delete:pin-a", "delete:pin-b"]);
      assert.equal(result.pending, 0);
      assert.deepEqual(result.stored, []);
      assert.equal(result.remoteDeleted, true);
      assert.deepEqual(errors, []);
      await context.close();
    }
  );

  await t.test("pull notifica a interface sem criar operações na outbox", async () => {
    const { context, page, errors } = await openPage({ blank: true });
    const result = await page.evaluate(async () => {
      const { createStorage } = await import("/js/core/storage.js");
      const { createSync } = await import("/js/core/sync.js");

      const storage = createStorage();
      storage.setNamespace("u1");
      const at = "2026-04-01T00:00:00.000Z";
      storage.replaceAll({
        chats: [{ id: "c1", name: "Conversa", created_at: at, updated_at: at }],
        messages: {
          c1: [{ id: "m1", content: "nota", is_own: true, created_at: at, updated_at: at }],
        },
        tags: {},
        pinned_messages: {},
      });

      let applied = 0;
      const remote = {
        async pull(table) {
          if (table !== "pinned_messages") return [];
          return [
            {
              id: "pin-m1",
              chat_id: "c1",
              message_id: "m1",
              created_at: at,
              updated_at: at,
              deleted_at: null,
              revision: 1,
            },
          ];
        },
      };

      const sync = createSync({
        remote,
        storage,
        getUserId: () => "u1",
        onApplied: () => {
          applied += 1;
        },
      });
      await sync.pullNow();

      return {
        applied,
        pins: storage.getPinned("c1").map(pin => pin.id),
        outbox: Object.keys(storage.getOutbox().operations).length,
      };
    });

    assert.ok(result.applied > 0);
    assert.deepEqual(result.pins, ["pin-m1"]);
    assert.equal(result.outbox, 0);
    assert.deepEqual(errors, []);
    await context.close();
  });
});
