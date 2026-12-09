import { Marked } from "../../vendor/marked.esm.js";
import { escapeHtml } from "../dom.js";
import { MARKDOWN_OPTIONS } from "./markdownConfig.js";

// Instância isolada: não altera o singleton global do marked e mantém as
// opções previsíveis mesmo se outra parte do app importar a biblioteca.
const parser = new Marked({ ...MARKDOWN_OPTIONS });

parser.use({
  renderer: {
    // HTML escrito pelo usuário nunca é interpretado: vira texto literal.
    // Isso preserva notas antigas que contenham "<...>" sem abrir XSS.
    html({ text }) {
      return escapeHtml(text ?? "");
    },
    // Imagens ficam fora da v1: mostramos a sintaxe original como texto.
    image({ raw }) {
      return escapeHtml(raw ?? "");
    },
  },
});

export function parseMarkdown(markdown) {
  const input = String(markdown ?? "");
  if (!input.trim()) return "";
  return parser.parse(input);
}
