import { readProject } from "./model.mjs";
import { templateFor } from "./templates.mjs";
import { printPNG } from "./png.mjs";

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

export function describe(input) {
  const card = readProject(input, catalog);
  const source = templateFor(card);
  return { card, boxes: source?.[1].boxes || {}, thumb: portraits.get(card.portrait) };
}

export function library() {
  const cards = [],
    errors = [];
  for (const [i, unit] of catalog.entries()) {
    try {
      cards.push(describe(unit));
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

export async function render({ card, face }, mode = "preview") {
  const paint = await painter;
  const { canvas, small } = await paint(card, face);
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error("PNG encoding failed."))), "image/png");
  });
  return { blob: mode === "png" ? await printPNG(blob) : blob, small };
}
