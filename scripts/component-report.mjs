import { readFileSync, writeFileSync } from "node:fs";
import { createCanvas } from "@napi-rs/canvas";
import { compareComponent, crop } from "../test/components.mjs";

export function componentRow(field, canvas) {
  const generated = crop(canvas, field.rect);
  const { width, height } = generated;
  const c = createCanvas(width, height);
  const ctx = c.getContext("2d");
  function png(image) {
    ctx.putImageData(image, 0, 0);
    return c.toDataURL("image/png");
  }
  const diff = ctx.createImageData(width, height);
  const a = field.pdf.data,
    b = generated.data;
  for (let i = 0; i < a.length; i += 4) {
    for (let j = 0; j < 3; j++) diff.data[i + j] = Math.abs(a[i + j] - b[i + j]);
    diff.data[i + 3] = 255;
  }
  return {
    ...compareComponent(field, generated),
    count: field.count,
    samples: field.samples,
    variants: field.variants,
    images: [png(field.pdf), png(generated), png(diff)],
  };
}

export function writeComponentReport(out, rows) {
  const metrics = rows.map(({ images, ...row }) => row);
  const sizes = rows.filter((row) => row.bounds.every((x) => x === 0)).length;
  const boxes = rows.filter((row) => row.edges.length);
  const aligned = boxes.filter((row) => row.edges.every((x) => x === 0)).length;
  const captions = boxes.filter((row) => row.caption.every((x) => x === 0)).length;
  console.log(
    sizes +
      "/" +
      rows.length +
      " ink bounds and " +
      aligned +
      "/" +
      boxes.length +
      " box boundaries match, " +
      captions +
      "/" +
      boxes.length +
      " captions and tab numbers match",
  );
  writeFileSync(out + "components.json", JSON.stringify(metrics, null, 2) + "\n");
  const html = readFileSync(new URL("./components.html", import.meta.url), "utf8");
  writeFileSync(
    out + "components.html",
    html.replace("FIELD_DATA", () => JSON.stringify(rows).replaceAll("<", "\\u003c")),
  );
}
