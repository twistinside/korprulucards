import { readProject } from "./model.mjs";
import { printPNG } from "./png.mjs";
import { presetOptions } from "./presets.mjs";

const sources = import.meta.glob("../data/units/*.json", { eager: true, import: "default" });
const catalog = Object.keys(sources)
  .sort()
  .map((path) => sources[path]);
const paths = import.meta.glob("../src/portraits/*.{jpg,jpeg,png,webp}", {
  query: "?url",
  eager: true,
  import: "default",
});
const portraits = new Map(
  Object.entries(paths).map(([path, url]) => [
    path
      .split("/")
      .pop()
      .replace(/\.[^.]+$/, ""),
    url,
  ]),
);

export const thumbnail = card => portraits.get(card.portrait);

export function describe(input) {
  const card = readProject(input, catalog);
  return { card, thumb: thumbnail(card) };
}

export function library() {
  const cards = [],
    errors = [];
  for (const [i, unit] of catalog.entries()) {
    try {
      for (const { card, label } of presetOptions(unit)) cards.push({ ...describe(card), label });
    } catch (e) {
      errors.push("Unit " + (i + 1) + " — " + e.message);
    }
  }
  return { cards, errors };
}

function createCanvas(w, h) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas;
}

const painter = import("./render.mjs").then(({ renderer }) =>
  renderer({
    portraits,
    Path2D,
    createCanvas,
    async loadImage(url) {
      const image = new Image();
      image.src = url;
      await image.decode();
      return image;
    },
  }),
);

export async function paintCard(card, face, options) {
  return (await painter)(card, face, options);
}

export async function render({ card, face }, mode = "preview") {
  const { canvas, small, boxes, layout } = await paintCard(card, face);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error("PNG encoding failed."))), "image/png");
  });
  return { blob: mode === "png" ? await printPNG(blob) : blob, small, boxes, empty: !layout.plan.length };
}
