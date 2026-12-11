// Store da outbox: operações pendentes da conta ativa.

import { normalizeOutbox } from "./model.js";
import { deserializeOutbox, serializeOutbox } from "./serializer.js";
import { writeVerified } from "./verified.js";

export function createOutboxStore(ctx) {
  return {
    getOutbox() {
      return deserializeOutbox(localStorage.getItem(ctx.outboxKey()));
    },

    saveOutbox(outbox) {
      const normalized = normalizeOutbox(outbox);
      writeVerified(
        ctx.outboxKey(),
        serializeOutbox(normalized),
        deserializeOutbox,
        normalized,
        "Falha ao confirmar a gravação da outbox."
      );
    },
  };
}
