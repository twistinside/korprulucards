import { parse, flatten, faces } from "./model.mjs";
import { arrange } from "./loadout.mjs";
import { emphasis } from "./emphasis.mjs";
import { typography } from "./type.mjs";
import { customFrame, palettes } from "./frame.mjs";
import { templateFor } from "./templates.mjs";
import { printFrame, printParts } from "./print.mjs";
import { body } from "./panels.mjs";

export const W = 1914,
  H = 1264;

async function originalImage(url, expected) {
  if (!globalThis.crypto?.subtle || url.length > 2000000) return false;
  const bytes = Uint8Array.from(atob(url.split(",")[1]), (ch) => ch.charCodeAt(0));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("") === expected;
}

// Browser and test hosts supply only Canvas primitives and an asset loader.
export function renderer({ createCanvas, loadImage, Path2D, portraits }) {
  const type = typography(Path2D);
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
    const { card, moved } = arrange(project);
    const fields = flatten(project);
    const mask = emphasis(fields);
    const palette = palettes.get(card.faction.toUpperCase()) || ["#206878", "#102935", "#4bbbb1"];
    const canvas = createCanvas(W, H);
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    const small = [];
    const url = project.image || portraits.get(project.portrait);
    const source = url && templateFor(project, fields);
    const centered = !project.crop || project.crop.every((v, i) => v === [50, 50, 1][i]);
    const nativeArt =
      source &&
      centered &&
      (project.image
        ? await originalImage(project.image, source[1].portraitHash)
        : source[0] === project.portrait);
    const art = url && !nativeArt ? await load(url) : null;
    let stock;
    if (source) {
      const ink = await printFrame(ctx, type, load, source, project, face, fields, art, small);
      stock = await printParts(source, ink, load, card, face, flatten(card), mask);
    } else {
      customFrame(ctx, type, card, face, art, palette);
    }
    const size = body(ctx, type, card[face], stock, mask, moved, face === "upgrade", palette[0]);
    if (size < 23) small.push("body");
    return { canvas, small };
  };
}
