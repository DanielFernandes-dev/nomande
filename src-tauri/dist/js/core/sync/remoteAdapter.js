// Adaptador Supabase do motor de sync: push, tombstone e pull paginado.
// Mantém o contrato `push/tombstone/pull` consumido por `createSync`.

import { quoted } from "./cursor.js";

export const PAGE_SIZE = 1000;

export function createSupabaseRemote(client) {
  return {
    async push(table, rows) {
      const { error } = await client.from(table).upsert(rows, { onConflict: "id" });
      if (error) throw error;
    },

    async tombstone(table, ids, now) {
      const { error } = await client
        .from(table)
        .update({ deleted_at: now, updated_at: now })
        .in("id", ids);
      if (error) throw error;
    },

    async pull(table, cursor) {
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

      const { data, error } = await query
        .order("updated_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(PAGE_SIZE);
      if (error) throw error;
      return data || [];
    },
  };
}
