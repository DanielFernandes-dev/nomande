import DOMPurify from "../../vendor/purify.esm.js";
import {
  ALLOWED_ATTR,
  ALLOWED_TAGS,
  ALLOWED_URI_REGEXP,
  LINK_REL,
} from "./markdownConfig.js";

let hooksInstalled = false;

function installHooks() {
  if (hooksInstalled) return;

  DOMPurify.addHook("afterSanitizeAttributes", node => {
    if (node.tagName !== "A" || !node.hasAttribute("href")) return;
    node.setAttribute("target", "_blank");
    node.setAttribute("rel", LINK_REL);
  });

  hooksInstalled = true;
}

export function sanitizeHtml(html) {
  installHooks();

  return DOMPurify.sanitize(String(html ?? ""), {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
  });
}
