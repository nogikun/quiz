// Bundles src/main.ts into skills/diagnostic-quiz/assets/quiz.js (one IIFE, no imports at runtime).
//   node build.mjs          write quiz.js
//   node build.mjs --check  exit 1 if quiz.js differs from what src/*.ts would produce
import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = fileURLToPath(new URL("../../skills/diagnostic-quiz/assets/quiz.js", import.meta.url));
const banner = [
  "// GENERATED FILE - DO NOT EDIT. 生成物のため直接編集しないこと。",
  "// 正本: dev/quiz-ui/src/*.ts  再生成: task build:ui  (build_quiz.py が template.html に埋め込む)"
].join("\n");

const result = await build({
  absWorkingDir: here,
  entryPoints: ["src/main.ts"],
  bundle: true,
  format: "iife",
  target: "es2022",
  charset: "utf8",
  legalComments: "none",
  banner: { js: banner },
  write: false,
  logLevel: "warning"
});
const code = result.outputFiles[0].text;

if (process.argv.includes("--check")) {
  const current = (await readFile(out, "utf8").catch(() => "")).replace(/\r\n/g, "\n");
  if (current !== code) {
    console.error("quiz.js が dev/quiz-ui/src/*.ts と一致しません。`task build:ui` で再生成してください。");
    process.exit(1);
  }
  console.log("quiz.js is in sync with src/*.ts");
} else {
  await writeFile(out, code);
  console.log(`wrote ${out} (${code.length.toLocaleString()} chars)`);
}
