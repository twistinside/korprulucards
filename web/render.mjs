import { parse, flatten, faces } from "./model.mjs";
import { arrange } from "./loadout.mjs";
import { emphasis } from "./emphasis.mjs";
import { typography } from "./type.mjs";
import icons from "../data/factions.json" with { type: "json" };
import { drawFrame, palettes } from "./frame.mjs";
import { layoutBody, drawBody, panelBoxes } from "./panels.mjs";

export const W = 1914,
  H = 1264;

// Browser and test hosts supply only Canvas primitives and an asset loader.
export function renderer({ createCanvas, loadImage, Path2D, portraits }) {
  const type = typography(Path2D);
  const emblems = new Map(Object.entries(icons).map(([key, d]) => [key, new Path2D(d)]));
  const cache = new Map();
  function load(url) {
    if (!cache.has(url)) {
      if (cache.size >= 6) cache.delete(cache.keys().next().value);
      cache.set(
        url,
        loadImage(url).catch(() => {
          cache.delete(url);
          throw Error(
            url.startsWith("data:") ? "Could not decode that portrait." : "Missing card asset " + url,
          );
        }),
      );
    }
    return cache.get(url);
  }
  return async function render(input, face) {
    if (!faces.includes(face)) throw Error("Expected a unit or upgrade face.");
    const project = parse(input);
    const { card, moved, paths } = arrange(project);
    const fields = flatten(project);
    const mask = emphasis(fields);
    const faction = card.faction.toUpperCase();
    const palette = palettes.get(faction) || ["#206878", "#102935", "#4bbbb1"];
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const small = [];
    const url = project.image || portraits.get(project.portrait);
    const art = url ? await load(url) : null;
    const back = face === "upgrade";
    const layout = layoutBody(card[face], mask, moved, back, card.faction, palette[0]);
    const boxes = drawFrame(ctx, type, card, face, art, palette, emblems.get(faction), small, layout.plan);
    drawBody(ctx, type, card[face], layout, back, paths);
    if (layout.size < 23) small.push("body");
    Object.assign(boxes, panelBoxes(layout, card[face], paths));
    return { canvas, small, layout, boxes };
  };
}
