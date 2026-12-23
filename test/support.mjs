import { readdirSync } from "node:fs";
import { read } from "./pdf.mjs";
export { read, hashRGB } from "./pdf.mjs";
import { loadImage, createCanvas, Path2D } from "@napi-rs/canvas";
import { parse } from "../web/model.mjs";
import { renderer } from "../web/render.mjs";

export const units = readdirSync("data/units")
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => parse(read("data/units/" + f)));
// The original print comparisons only have reference crops for Wave 1.
export const catalog = Object.keys(read("test/print.json")).map((id) => units.find((c) => c.portrait === id));
export const unit = (id) => structuredClone(units.find((c) => c.portrait === id));
const portraits = new Map(readdirSync("src/portraits").map((f) => [f.split(".")[0], "src/portraits/" + f]));
export const render = renderer({
  createCanvas,
  Path2D,
  portraits,
  loadImage,
});
