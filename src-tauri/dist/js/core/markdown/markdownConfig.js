// Configuração única da renderização de Markdown das notas.
// O HTML resultante é sempre tratado como não confiável e passa pelo sanitizador.

export const MARKDOWN_OPTIONS = {
  async: false,
  breaks: true,
  gfm: true,
};

// Allowlist: qualquer tag fora desta lista é removida, não escapada.
export const ALLOWED_TAGS = [
  "p",
  "br",
  "strong",
  "em",
  "del",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "code",
  "pre",
  "a",
  "hr",
];

export const ALLOWED_ATTR = ["href", "title"];

// Somente http e https. Vale para href/title e qualquer atributo de URI.
export const ALLOWED_URI_REGEXP = /^(?:https?:)/i;

export const LINK_REL = "noopener noreferrer";
