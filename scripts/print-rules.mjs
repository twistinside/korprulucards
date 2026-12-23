// Rebuild the Wave 2–4 test reference from the English sheets alone.
// Usage: node scripts/print-rules.mjs <PDF directory> [--text]
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { join } from "node:path";

const folder = process.argv[2];
assert.ok(folder, "Supply the directory containing the English Wave 2–4 PDFs.");
const plainText = process.argv.includes("--text");

// Raw order keeps the columns separate and reads the upside-down backs
// in order. The layout pass preserves spaces that raw loses on narrow lines.
function recoverSpaces(raw, layout) {
  const compact = (s) => s.replace(/\s/g, "");
  const rows = layout.split("\n").map((line) => {
    const text = line.trim().replace(/\s+/g, " ");
    return { text, joined: compact(text), indices: [...text.matchAll(/\S/g)].map((m) => m.index) };
  });
  return raw.split("\n").map((line) => {
    const joined = compact(line);
    if (!joined) return line;
    for (const row of rows) {
      const i = row.joined.indexOf(joined);
      if (i < 0) continue;
      const match = row.text.slice(row.indices[i], row.indices[i + joined.length - 1] + 1);
      if (match.length > line.length) return match;
    }
    return line;
  }).join("\n");
}

function rules(page, layout) {
  const result = { trait: /\bUNIQUE\b/.test(page) ? "UNIQUE" : "" };
  // The phase ribbon follows its panel in these sheets' print streams.
  const panels = /([\s\S]*?)(⬆ UPGRADE )?((?:ANY|MOVEMENT|ASSAULT|COMBAT) PHASE)$/gm;
  const heading = /^[A-Z][A-Z'!? -]*:\s*(?:PASSIVE|ACTIVE|REACTION)\b/gm;
  const printed = layout.replace(/\s+/g, " ");
  let count = 0;
  for (const [, block, upgrade, phase] of page.matchAll(panels)) {
    // Only join a wrapped heading when it starts beside the phase ribbon.
    // Other uppercase lines may be the unit name or the last weapon keyword.
    const text = block.replace(/^UNIQUE /gm, "").replace(
      /^([A-Z][A-Z'!? -]*)\n(?=[A-Z][A-Z'!? -]*:)/gm,
      (line, prefix) => printed.includes(phase + " " + prefix + " ") ? prefix + " " : line,
    );
    const headings = [...text.matchAll(heading)];
    if (!headings.length) continue;
    const key = (upgrade ? "upgrade" : "unit") + "/" + phase;
    assert.ok(!result[key], key);
    count += headings.length;
    result[key] = headings.map(({ index }, i) => {
      const line = text.slice(index, headings[i + 1]?.index)
        .trim().replace(/\s+/g, " ").replace(/^([^:]+) :/, "$1:");
      return plainText ? line : createHash("sha256").update(line).digest("hex");
    });
  }
  assert.equal(count, [...page.matchAll(/:\s*(?:PASSIVE|ACTIVE|REACTION)\b/g)].length);
  assert.ok(count > 0);
  return result;
}

const sheets = {};
for (const wave of [2, 3, 4]) {
  for (const faction of ["Terran", "Protoss", "Zerg"]) {
    const file = join(folder, `StarCraft-${faction}-P2P-W${wave}-Card-Sheets-A4_EN.pdf`);
    const pages = (mode) => execFileSync("pdftotext", [mode, file, "-"], { encoding: "utf8" }).split("\f");
    const layout = pages("-layout");
    for (const [i, raw] of pages("-raw").entries()) {
      if (!/UNIT\s*CARDS/.test(raw)) continue;
      const key = [wave, faction.toUpperCase(), i + 1].join("/");
      sheets[key] = rules(recoverSpaces(raw, layout[i]), layout[i]);
    }
  }
}
console.log(JSON.stringify(sheets, null, 2));
