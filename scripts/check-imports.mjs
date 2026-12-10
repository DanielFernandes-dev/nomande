#!/usr/bin/env node
// Guardrail de arquitetura: valida as regras de dependência documentadas no
// README/ARCHITECTURE sem depender de bundler ou transpilador.
//
// Regras:
//   core/    -> core/ e vendor/
//   actions/ -> core/ e actions/
//   ui/      -> core/ e ui/
//   screens/ -> core/, ui/, actions/ e screens/
//   flows/   -> nada
//   raiz     -> qualquer camada local (main.js é a composição)
//
// Também falha para imports externos, caminhos que não existem e arquivos que
// tentem sair de src-tauri/dist/js.

import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve("src-tauri/dist/js");
const ALLOWED = {
  core: new Set(["core", "vendor"]),
  actions: new Set(["core", "actions"]),
  ui: new Set(["core", "ui"]),
  screens: new Set(["core", "ui", "actions", "screens"]),
  flows: new Set(),
  root: new Set(["core", "actions", "ui", "screens", "flows", "root"]),
};

function layerOf(file) {
  const relative = path.relative(ROOT, file).split(path.sep).join("/");
  if (relative.startsWith("core/")) return "core";
  if (relative.startsWith("actions/")) return "actions";
  if (relative.startsWith("ui/")) return "ui";
  if (relative.startsWith("screens/")) return "screens";
  if (relative.startsWith("flows/")) return "flows";
  if (relative.startsWith("vendor/")) return "vendor";
  return "root";
}

function listModules(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return listModules(full);
    return entry.isFile() && entry.name.endsWith(".js") ? [full] : [];
  });
}

const IMPORT_PATTERN =
  /(?:^|\n)\s*(?:import|export)\s+(?:[^"'`]*?\s+from\s+)?["']([^"']+)["']/g;

const errors = [];
let checked = 0;

for (const file of listModules(ROOT).sort()) {
  const fromLayer = layerOf(file);
  if (fromLayer === "vendor") continue;
  checked += 1;

  const source = fs.readFileSync(file, "utf8");
  for (const match of source.matchAll(IMPORT_PATTERN)) {
    const specifier = match[1];
    const display = path.relative(ROOT, file).split(path.sep).join("/");

    if (!specifier.startsWith(".")) {
      errors.push(`${display}: import externo "${specifier}" (use vendor/ local)`);
      continue;
    }

    const target = path.resolve(path.dirname(file), specifier);
    if (!target.startsWith(`${ROOT}${path.sep}`)) {
      errors.push(`${display}: import fora de src-tauri/dist/js: "${specifier}"`);
      continue;
    }
    if (!fs.existsSync(target)) {
      errors.push(`${display}: import não encontrado: "${specifier}"`);
      continue;
    }

    const toLayer = layerOf(target);
    if (!ALLOWED[fromLayer].has(toLayer)) {
      errors.push(
        `${display}: ${fromLayer} não pode importar ${toLayer} ("${specifier}")`
      );
    }
  }
}

if (errors.length > 0) {
  console.error(`check:imports: ${errors.length} violação(ões) em ${checked} arquivos`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`check:imports: ${checked} arquivos, 0 violações`);
