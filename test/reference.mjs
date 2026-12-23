import { createCanvas } from "@napi-rs/canvas";
import { read, printed } from "./pdf.mjs";
export { original, printed } from "./pdf.mjs";
import { strict as assert } from "node:assert";

// Non-space character counts for each line, extracted from the original PDF
// word coordinates. Each ability and each order has its own sequence.
const lineCounts = read("test/print-lines.json");

export function comparePanels(card, face, reference, result) {
  const id = card.portrait,
    metadata = printed[id];
  const expected = metadata[face];
  const { canvas, layout } = result;
  assert.equal(layout.plan.length, card[face].length);
  const comparisons = [];
  for (const [i, phase] of card[face].entries()) {
    if (!phase.abilities.length) continue;
    const panel = layout.plan[i];
    const region = expected.regions[i];
    const key = face + "." + i;
    const blocks = [];
    let columns = "";
    assert.equal(panel.entries.length, phase.abilities.length);
    for (const [j, ability] of phase.abilities.entries()) {
      const path = key + ".abilities." + j;
      const run = panel.entries[j];
      assert.equal(run.index, j);
      const [x] = metadata.boxes[path + ".name"][face];
      const [l, , r] = metadata.boxes[path + ".text"][face];
      // The source coordinate system is in points. The gutters separate
      // the left and right text extents on both narrow and wide panels.
      columns += Math.min(x, l) > 275 ? "R" : r > 283 ? "F" : "L";
      for (const [n, block] of [ability, ...ability.orders].entries()) {
        const idPath = n ? path + ".orders." + (n - 1) : path;
        const lines = new Map();
        for (const item of run.items) {
          if (item.block !== n) continue;
          const token = item.word.pieces.map((p) => p.text).join("");
          lines.set(item.y, (lines.get(item.y) || "") + token);
        }
        const clean = (s) => s.normalize("NFKC").replace(/\s+/g, "");
        const actual = [...lines.values()].map(clean);
        const text = ["name", "type", "cost", "text"].map((k) => metadata.values[idPath + "." + k]).join("");
        assert.equal(actual.join(""), clean(text), id + " " + idPath + " missing or reordered text");
        const lengths = lineCounts[id][idPath];
        blocks.push({
          name: n ? "Order " + n : block.name,
          sameCount: actual.length === lengths.length,
          sameWrap: actual.map((t) => t.length).join() === lengths.join(),
        });
      }
    }
    // Anchor to each panel, without rescaling. Skip weapon tables so the
    // comparison measures only the ability areas. Pad shorter areas with white.
    const rects = Object.entries(expected.rows).filter(([k]) => k.startsWith(key + ".weapons."));
    const originalY = Math.max(region.top, ...rects.map(([, r]) => r[1] + r[3]));
    const renderedY = panel.rows.length
      ? panel.rows.reduce((y, row) => y + row.height, panel.top + 65)
      : panel.top;
    const height = Math.max(region.bottom - originalY, panel.top + panel.height - renderedY);
    const x = Math.min(region.left, panel.banner.left);
    const w = 1855 - x;
    function area(img, top, bottom) {
      const band = createCanvas(w, height);
      const ctx = band.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, w, height);
      ctx.drawImage(img, x, top, w, bottom - top, 0, 0, w, bottom - top);
      return band;
    }
    const pdf = area(reference, originalY, region.bottom);
    const drawn = area(canvas, renderedY, panel.top + panel.height);
    const a = pdf.data(),
      b = drawn.data();
    let exact = 0,
      changed = 0,
      total = 0;
    for (let k = 0; k < a.length; k += 4) {
      const r = Math.abs(a[k] - b[k]),
        g = Math.abs(a[k + 1] - b[k + 1]),
        blue = Math.abs(a[k + 2] - b[k + 2]);
      if (!(r + g + blue)) exact++;
      if (Math.max(r, g, blue) > 32) changed++;
      total += r + g + blue;
    }
    const pixels = w * height;
    comparisons.push({
      i,
      columns,
      actual: panel.entries.map((e) => e.col).join(""),
      blocks,
      shift: panel.top - region.top,
      heightDelta: panel.height - (region.bottom - region.top),
      pixels,
      exact,
      changed,
      total,
      pdf,
      drawn,
    });
  }
  return comparisons;
}
