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
  return async function render(input, face, { bleed = 0 } = {}) {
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
    const boxes = drawFrame(
      ctx, type, card, face, art, palette, emblems.get(faction), small, layout.plan, bleed ? 0 : undefined,
    );
    drawBody(ctx, type, card[face], layout, back, paths);
    if (layout.size < 23) small.push("body");
    Object.assign(boxes, panelBoxes(layout, card[face], paths));
    return { canvas: bleed ? extendEdges(createCanvas, canvas, bleed) : canvas, small, layout, boxes };
  };
}

// Extend only the outermost pixels. Keep all type and artwork at the original
// scale inside the trim. The second pair of strips also fills the four corners.
function extendEdges(createCanvas, source, b) {
  const canvas = createCanvas(W + 2 * b, H + 2 * b);
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, b, b);
  ctx.drawImage(source, 0, 0, 1, H, 0, b, b, H);
  ctx.drawImage(source, W - 1, 0, 1, H, b + W, b, b, H);
  ctx.drawImage(canvas, 0, b, canvas.width, 1, 0, 0, canvas.width, b);
  ctx.drawImage(canvas, 0, b + H - 1, canvas.width, 1, 0, b + H, canvas.width, b);
  return canvas;
}
