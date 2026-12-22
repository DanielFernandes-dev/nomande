// Ponte única para leitura/escrita binária do plugin FS.
// O invoke cru do Tauri 2 devolve ArrayBuffer nas leituras e exige path/options
// nos headers da escrita; a API oficial __TAURI__.fs já faz essa conversão.

function invoke() {
  return globalThis.__TAURI__?.core?.invoke;
}

export function toBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (Array.isArray(value)) return Uint8Array.from(value);
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  return new Uint8Array(0);
}

export function createLocalFs() {
  async function readBytes(path) {
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.readFile === "function") {
      return toBytes(await fs.readFile(String(path)));
    }
    const run = invoke();
    if (typeof run !== "function") return new Uint8Array(0);
    return toBytes(await run("plugin:fs|read_file", { path: String(path) }));
  }

  async function writeBytes(path, bytes) {
    const data = toBytes(bytes);
    const fs = globalThis.__TAURI__?.fs;
    if (typeof fs?.writeFile === "function") {
      return fs.writeFile(String(path), data);
    }
    const run = invoke();
    if (typeof run !== "function") return;
    return run("plugin:fs|write_file", data, {
      headers: { path: encodeURIComponent(String(path)) },
    });
  }

  return { readBytes, writeBytes };
}
