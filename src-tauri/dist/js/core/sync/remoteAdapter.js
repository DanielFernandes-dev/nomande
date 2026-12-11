// Adaptador Supabase do motor de sync: push condicional por revisão,
// tombstone, pull paginado e abortamento quando o transporte suportar.
//
// Contrato consumido por `createSync`:
//   pushOperation(op, signal) -> { status: "applied", row }
//                             | { status: "conflict", row, reason }
//   pull(table, cursor, signal) -> rows
//
// `push`/`tombstone` continuam disponíveis para compatibilidade.

import { quoted } from "./cursor.js";

export const PAGE_SIZE = 1000;

function abortable(query, signal) {
  if (signal && typeof query.abortSignal === "function") {
    return query.abortSignal(signal);
  }
  return query;
}

export function createSupabaseRemote(client) {
  async function fetchRow(table, id, signal) {
    const query = client
      .from(table)
      .select("*")
      .eq("id", id)
      .limit(1);
    const { data, error } = await abortable(query, signal);
    if (error) throw error;
    return data?.[0] || null;
  }

  async function pushOperation(op, signal) {
    const { table, recordId, type, baseRevision, row } = op;

    if (type === "delete") {
      const now = new Date().toISOString();
      let query = client
        .from(table)
        .update({ deleted_at: now, updated_at: now })
        .eq("id", recordId);
      if (baseRevision !== null && baseRevision !== undefined) {
        query = query.eq("revision", baseRevision);
      }

      const { data, error } = await abortable(query.select("*"), signal);
      if (error) throw error;

      if (data && data.length > 0) {
        return { status: "applied", row: data[0] };
      }

      const current = await fetchRow(table, recordId, signal);
      // Já não existe ou já está excluído: a intenção foi cumprida.
      if (!current || current.deleted_at) {
        return { status: "applied", row: current };
      }
      return { status: "conflict", row: current, reason: "revision" };
    }

    if (type === "restore") {
      let query = client
        .from(table)
        .update({ ...row, deleted_at: null })
        .eq("id", recordId);
      if (baseRevision !== null && baseRevision !== undefined) {
        query = query.eq("revision", baseRevision);
      }

      const { data, error } = await abortable(query.select("*"), signal);
      if (error) throw error;
      if (data && data.length > 0) {
        return { status: "applied", row: data[0] };
      }
      return {
        status: "conflict",
        row: await fetchRow(table, recordId, signal),
        reason: "revision",
      };
    }

    if (type === "create") {
      const { data, error } = await abortable(
        client.from(table).insert(row).select("*"),
        signal
      );

      if (!error) {
        return { status: "applied", row: data?.[0] || null };
      }

      if (error.code === "23505") {
        const current = await fetchRow(table, recordId, signal);
        return {
          status: "conflict",
          row: current,
          reason: current?.deleted_at ? "deleted" : "exists",
        };
      }

      throw error;
    }

    if (type === "upsert") {
      // Compatibilidade com operações sem `baseRevision`: omite deleted_at
      // para não ressuscitar um tombstone, mas não detecta conflito.
      const { data, error } = await abortable(
        client.from(table).upsert([row], { onConflict: "id" }).select("*"),
        signal
      );
      if (error) {
        // O id é PK global. Se ele já pertence a outra conta (ou a um registro
        // que a RLS não deixa atualizar), registra conflito em vez de entrar
        // em retry infinito.
        if (error.code === "23505") {
          const current = await fetchRow(table, recordId, signal);
          return {
            status: "conflict",
            row: current,
            reason: current?.deleted_at ? "deleted" : "exists",
          };
        }
        throw error;
      }
      return { status: "applied", row: data?.[0] || null };
    }

    // update
    let query = client.from(table).update(row).eq("id", recordId);
    if (baseRevision === null || baseRevision === undefined) {
      // Sem base conhecida, mantém o comportamento antigo (LWW do servidor).
      const { data, error } = await abortable(
        client
          .from(table)
          .upsert([row], { onConflict: "id" })
          .select("*"),
        signal
      );
      if (error) throw error;
      return { status: "applied", row: data?.[0] || null };
    }

    query = query.eq("revision", baseRevision);
    const { data, error } = await abortable(query.select("*"), signal);
    if (error) throw error;

    if (data && data.length > 0) {
      return { status: "applied", row: data[0] };
    }

    const current = await fetchRow(table, recordId, signal);
    return {
      status: "conflict",
      row: current,
      reason: current ? "revision" : "missing",
    };
  }

  return {
    pushOperation,

    async push(table, rows, signal) {
      const { error } = await abortable(
        client.from(table).upsert(rows, { onConflict: "id" }),
        signal
      );
      if (error) throw error;
    },

    async tombstone(table, ids, now, signal) {
      const { error } = await abortable(
        client
          .from(table)
          .update({ deleted_at: now, updated_at: now })
          .in("id", ids),
        signal
      );
      if (error) throw error;
    },

    async pull(table, cursor, signal) {
      let query = client.from(table).select("*");

      if (cursor?.id && cursor?.updated_at) {
        // Cursor composto: a próxima página começa depois de (updated_at, id).
        // Isso evita pular linhas que compartilham o mesmo timestamp.
        const at = quoted(cursor.updated_at);
        const id = quoted(cursor.id);
        query = query.or(
          `updated_at.gt.${at},and(updated_at.eq.${at},id.gt.${id})`
        );
      } else if (cursor?.updated_at) {
        query = query.gt("updated_at", cursor.updated_at);
      }

      query = query
        .order("updated_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);

      const { data, error } = await abortable(query, signal);
      if (error) throw error;
      return data || [];
    },
  };
}
