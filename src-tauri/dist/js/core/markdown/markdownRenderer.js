import { parseMarkdown } from "./markdownParser.js";
import { sanitizeHtml } from "./markdownSanitizer.js";

// Única porta de entrada da UI: recebe Markdown cru e devolve HTML seguro.
// Nunca insira content do usuário em innerHTML sem passar por aqui.
export function render(markdown) {
  return sanitizeHtml(parseMarkdown(markdown));
}
