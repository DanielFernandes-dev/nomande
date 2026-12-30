export const PNG_BYTES = [
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 2,
  0, 0, 0, 144, 119, 83, 222, 0, 0, 0, 12, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 0, 0,
  3, 1, 1, 0, 201, 254, 146, 239, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
];
export const PDF_BYTES = [37, 80, 68, 70, 45, 49, 46, 52, 10, 37, 37, 69, 79, 70, 10];

// Simula o host Tauri (FS privado, Photo Picker e abertura nativa de PDF).
export async function installMockTauri(page, { pickerNames = null, initialFiles = null } = {}) {
  await page.evaluate(initial => {
    const files = new Map(initial || []);
    window.__fsFiles = files;
    window.__mediaCalls = [];
    window.__nativePdfOpens = [];

    function filePath(path) {
      return path ? decodeURIComponent(String(path)) : "";
    }

    globalThis.__TAURI__ = {
      core: {
        async invoke(command, args, options) {
          window.__mediaCalls.push({ command, args, options });
          if (command === "plugin:dialog|open") {
            const pdf = args.options?.filters?.[0]?.extensions?.includes("application/pdf");
            return pdf
              ? "content://com.android.providers.downloads/documents/contrato.pdf"
              : "content://media/external/images/media/42/foto.png";
          }
          if (command === "plugin:fs|read_file") {
            const path = filePath(args.path);
            if (!files.has(path)) throw new Error("not found");
            return Uint8Array.from(files.get(path)).buffer;
          }
          if (command === "plugin:fs|mkdir") return null;
          if (command === "plugin:fs|write_file") {
            const path = filePath(options?.headers?.path || args?.path);
            files.set(path, Array.from(new Uint8Array(args)));
            return null;
          }
          if (command === "plugin:fs|remove") {
            files.delete(filePath(args.path));
            return null;
          }
          if (command === "plugin:nomande-files|open_pdf") {
            window.__nativePdfOpens.push(args);
            return null;
          }
          throw new Error(`comando inesperado: ${command}`);
        },
      },
      path: {
        async appLocalDataDir() {
          return "/data/user/0/com.nomande.app/files";
        },
      },
    };
  }, initialFiles);

  await page.evaluate(({ png, pdf, names }) => {
    window.__sourceBytes = {
      png: Uint8Array.from(png).buffer,
      pdf: Uint8Array.from(pdf).buffer,
    };
    window.__pickerNames = names;
    const originalInvoke = globalThis.__TAURI__.core.invoke;
    globalThis.__TAURI__.core.invoke = async (command, args, options) => {
      if (command === "plugin:dialog|open") {
        const picked = await originalInvoke(command, args, options);
        if (window.__pickerNames) {
          const pdf = args.options?.filters?.[0]?.extensions?.includes("application/pdf");
          return window.__pickerNames[pdf ? "pdf" : "image"] || picked;
        }
        return picked;
      }
      if (command === "plugin:fs|read_file") {
        const path = decodeURIComponent(String(args.path));
        if (path.includes("contrato.pdf") || (window.__pickerNames?.pdf && path.includes(window.__pickerNames.pdf))) {
          return window.__sourceBytes.pdf;
        }
        if (path.includes("content://") || path.includes("foto.png") || (window.__pickerNames?.image && path.includes(window.__pickerNames.image))) {
          return window.__sourceBytes.png;
        }
      }
      return originalInvoke(command, args, options);
    };
  }, { png: PNG_BYTES, pdf: PDF_BYTES, names: pickerNames });
}
