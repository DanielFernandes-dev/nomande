#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const file = path.join(root, "src-tauri/gen/android/app/src/main/res/xml/file_paths.xml");
const gradle = path.join(root, "src-tauri/gen/android/app/build.gradle.kts");

if (!fs.existsSync(file)) {
  console.log(`ensure-android-file-provider: skipped (missing ${path.relative(root, file)})`);
  process.exit(0);
}

let appId = "com.nomande.app";
if (fs.existsSync(gradle)) {
  const m = fs.readFileSync(gradle, "utf8").match(/applicationId\s*=\s*"([^"]+)"/);
  if (m) appId = m[1];
}

const wantedPath = `data/user/0/${appId}/nomande/`;
const entry = `  <root-path name="nomande_data" path="${wantedPath}" />`;
const xml = fs.readFileSync(file, "utf8");

if (xml.includes('name="nomande_data"')) {
  console.log(`ensure-android-file-provider: ok (${path.relative(root, file)} already has nomande_data)`);
  process.exit(0);
}

if (!xml.includes("</paths>")) {
  console.error(`ensure-android-file-provider: unexpected format in ${path.relative(root, file)}`);
  process.exit(1);
}

const next = xml.replace(/\n<\/paths>\s*$/, `\n${entry}\n</paths>\n`);
if (next === xml) {
  console.error(`ensure-android-file-provider: could not patch ${path.relative(root, file)}`);
  process.exit(1);
}

fs.writeFileSync(file, next);
console.log(`ensure-android-file-provider: patched ${path.relative(root, file)} (path=${wantedPath})`);
