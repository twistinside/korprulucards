import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import templates from "../test/print.json" with { type: "json" };

const files = readdirSync("dist", { recursive: true }).filter((f) => statSync("dist/" + f).isFile());
const page = readFileSync("dist/index.html", "utf8");
assert.match(page, /<script type="module" src="\/_astro\//);
const ids = new Set([...page.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));
const editor = ["web/app.js", "web/print-dialog.mjs", "web/library-dialog.mjs"].map((path) => readFileSync(path, "utf8")).join("\n");
for (const [, id] of editor.matchAll(/\$\("#([\w-]+)/g))
  assert.ok(ids.has(id), "Missing editor element #" + id);
for (const [, path] of page.matchAll(/(?:href|src)="\/([^"]+)"/g)) assert.ok(files.includes(path), path);
for (const file of files) {
  assert.match(file, /^(index\.html|_astro\/[\w.-]+\.(js|css|webp|jpe?g|png))$/i);
  assert.ok(statSync("dist/" + file).size < 40000000, "Oversize file " + file);
  if (file.endsWith(".js")) {
    const bundle = readFileSync("dist/" + file, "utf8");
    assert.doesNotMatch(bundle, /\/api\/(units|preview|png|import)/);
    assert.doesNotMatch(
      bundle,
      /\/print\/|portraitHash|\btemplateFor\b/,
      "Print references must stay out of the editor",
    );
  }
}
for (const [id, record] of Object.entries(templates)) {
  const portrait = files.find((f) => f.startsWith("_astro/" + id + ".") && f.endsWith(".jpg"));
  assert.ok(portrait, id);
  const digest = createHash("sha256")
    .update(readFileSync("dist/" + portrait))
    .digest("hex");
  assert.equal(digest, record.portraitHash, "The build altered the original portrait for " + id);
}
console.log("Static build checked. " + files.length + " files are ready to publish.");
