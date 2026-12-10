// يشغّل اختبارات التعبئة الخلفية P15: يبني ملف الاختبار بـ esbuild ثم ينفّذه بـ node.
// نفس نمط tests/quiet-hours وtests/inbox: حزمة ESM تُكتب داخل مجلد الاختبارات نفسه.
import { build } from "esbuild";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "out");
fs.rmSync(OUT, { recursive: true, force: true });
fs.rmSync(path.join(HERE, "test.bundle.mjs"), { force: true });

await build({
  entryPoints: [path.join(HERE, "test.ts")],
  outfile: path.join(HERE, "test.bundle.mjs"),
  bundle: true,
  format: "esm",
  platform: "node",
  logLevel: "error",
});
await import(pathToFileURL(path.join(HERE, "test.bundle.mjs")).href);
