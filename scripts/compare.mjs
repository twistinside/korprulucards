import { commonComponents } from "../test/components.mjs";
import { componentRow, writeComponentReport } from "./component-report.mjs";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { catalog, render } from "../test/support.mjs";
import { original, comparePanels } from "../test/reference.mjs";
import { faces } from "../web/model.mjs";
import { printPNG } from "../web/png.mjs";

const out = "output/ability-comparison/";
mkdirSync(out + "panels", { recursive: true });
mkdirSync(out + "faces", { recursive: true });
const fields = await commonComponents();
const components = [];
const rows = [];
const cards = [];

for (const card of catalog) {
  for (const face of faces) {
    const key = card.portrait + "-" + face;
    const reference = await original(card.portrait, face);
    const result = await render(card, face);
    if (face === "unit")
      for (const field of fields) {
        if (field.id === card.portrait) components.push(componentRow(field, result.canvas));
      }
    const name = card.name + " · " + face;
    cards.push({ key, name });
    for (const [label, image] of [
      ["pdf", reference],
      ["json", result.canvas],
    ]) {
      const png = await printPNG(new Blob([await image.encode("png")]));
      writeFileSync(out + "faces/" + key + "-" + label + ".png", new Uint8Array(await png.arrayBuffer()));
    }
    for (const { pdf, drawn, ...stats } of comparePanels(card, face, reference, result)) {
      const id = key + "-" + stats.i;
      const phase = card[face][stats.i].phase;
      for (const [label, image] of [
        ["pdf", pdf],
        ["json", drawn],
      ]) {
        writeFileSync(out + "panels/" + id + "-" + label + ".png", await image.encode("png"));
      }
      rows.push({ ...stats, key, id, name, faction: card.faction, phase });
    }
  }
}
const sum = (k) => rows.reduce((acc, row) => acc + row[k], 0);
const heights = rows.map((r) => Math.abs(r.heightDelta)).sort((a, b) => a - b);
const blocks = rows.flatMap((r) => r.blocks);
const matches = blocks.filter((b) => b.sameWrap).length;
const summary = {
  faces: cards.length,
  panels: rows.length,
  matchingLayouts: rows.filter((r) => r.columns === r.actual).length,
  blocks: blocks.length,
  matchingLineCounts: blocks.filter((b) => b.sameCount).length,
  matchingBreaks: matches,
  matchingPanels: rows.filter((r) => r.blocks.every((b) => b.sameWrap)).length,
  medianHeightError: heights[Math.floor(heights.length / 2)],
  exactRGB: sum("exact") / sum("pixels"),
  over32: sum("changed") / sum("pixels"),
  meanAbsoluteChannelError: sum("total") / sum("pixels") / 3,
};
const report = { summary, rows, cards };
writeFileSync(out + "results.json", JSON.stringify(report, null, 2) + "\n");
const template = readFileSync(new URL("./compare.html", import.meta.url), "utf8");
writeFileSync(
  out + "index.html",
  template.replace("REPORT_DATA", () => JSON.stringify(report).replaceAll("<", "\\u003c")),
);
writeComponentReport(out, components);
console.log(summary);
console.log(out + "index.html");
