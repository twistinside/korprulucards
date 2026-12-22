import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { loadImage, createCanvas, Path2D } from "@napi-rs/canvas";
import { parse } from "../web/model.mjs";
import { renderer } from "../web/render.mjs";

export const read = (path) => JSON.parse(readFileSync(path));
const units = readdirSync("data/units")
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => parse(read("data/units/" + f)));
// Parse every added file, but compare published counts only for the print set.
export const catalog = Object.keys(read("data/print.json")).map((id) =>
  units.find((c) => c.portrait === id),
);
export const unit = (id) => structuredClone(catalog.find((c) => c.portrait === id));
const portraits = new Map(readdirSync("src/portraits").map((f) => [f.split(".")[0], "src/portraits/" + f]));
export const render = renderer({
  createCanvas,
  Path2D,
  portraits,
  loadImage: (url) => loadImage(url.startsWith("/") ? "public" + url : url),
});

export function hashRGB(rgba) {
  const rgb = Buffer.allocUnsafe((rgba.length * 3) / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i];
    rgb[j++] = rgba[i + 1];
    rgb[j++] = rgba[i + 2];
  }
  return createHash("sha256").update(rgb).digest("hex");
}
