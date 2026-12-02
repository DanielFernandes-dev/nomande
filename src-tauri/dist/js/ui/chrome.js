import { $ } from "../core/dom.js";

export function applyChrome(chrome = {}) {
  const header = $("#app-header");
  const menuBtn = $("#menu-btn");
  const headerBack = $("#header-back");
  const searchContainer = $("#search-container");
  const fab = $("#new-chat-fab");

  if (chrome.hidden) {
    header.classList.add("hidden");
    fab.classList.add("hidden");
    return;
  }

  header.classList.remove("hidden");
  menuBtn.classList.toggle("hidden", !chrome.menu);
  headerBack.classList.toggle("hidden", !chrome.back);
  searchContainer.classList.toggle("hidden", !chrome.search);
  fab.classList.toggle("hidden", !chrome.fab);
}
