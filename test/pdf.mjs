import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { strict as assert } from "node:assert";

export const read = (path) => JSON.parse(readFileSync(path));
export function hashRGB(rgba) {
  const rgb = Buffer.allocUnsafe((rgba.length * 3) / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4) {
    rgb[j++] = rgba[i];
    rgb[j++] = rgba[i + 1];
    rgb[j++] = rgba[i + 2];
  }
  return createHash("sha256").update(rgb).digest("hex");
}

const hashes = read("test/print-hashes.json");
export const printed = read("test/print.json");

// Only the reference side of a comparison can copy entire panels. Check the
// assembled pixels against hashes from the source PDF, not renderer snapshots.
export async function original(id, face) {
  const key = id + "-" + face;
  const { labels, regions } = printed[id][face];
  const [frame, ink] = await Promise.all(
    ["frame", "ink"].map((layer) => loadImage("test/print/" + key + "-" + layer + ".webp")),
  );
  const canvas = createCanvas(frame.width, frame.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(frame, 0, 0);
  for (const { rect } of [...Object.values(labels), ...regions]) ctx.drawImage(ink, ...rect, ...rect);
  assert.equal(hashRGB(canvas.data()), hashes[key], "PDF reference " + key);
  return canvas;
}
