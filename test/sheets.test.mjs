import test from "node:test";
import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";
import { createCanvas } from "@napi-rs/canvas";
import { faces } from "../web/model.mjs";
import { sheetLayout, printFace, sheetPDF } from "../web/sheets.mjs";
import { unit, render } from "./support.mjs";
import { choose, choices, setFront } from "../web/loadout.mjs";

test("duplex sheets centre both faces on the long-edge flip axis with full-size cut marks", () => {
  const cards = ["A", "B", "C"];
  for (const [paper, width, height] of [["letter", 215.9, 279.4], ["a4", 210, 297]]) {
    for (const i of [0, 1]) {
      const [front, back] = faces.map(face => sheetLayout(paper, cards, i, face));
      assert.deepEqual([front.width, front.height], [width, height]);
      assert.deepEqual(front.slots.map(slot => slot.card), i ? ["C"] : ["A", "B"]);
      assert.deepEqual(front.slots, back.slots);
      assert.deepEqual(front.lines, back.lines);
      assert.equal(front.slots[0].y, sheetLayout(paper, cards, 0, "unit").slots[0].y);
      for (const { x, y, w, h } of front.slots) {
        assert.equal(2 * x + w, width);
        assert.deepEqual([w - 6, h - 6], [162, 107]);
        for (const cx of [x + 3, x + 165]) {
          for (const cy of [y + 3, y + 110]) {
            const near = (a, b) => Math.abs(a - b) < 0.00001;
            assert.ok(front.lines.some(([a, b, c, d]) =>
              near(a, cx) && near(c, cx) && near(Math.abs(b - cy), 4) && near(Math.abs(d - cy), 8)));
            assert.ok(front.lines.some(([a, b, c, d]) =>
              near(b, cy) && near(d, cy) && near(Math.abs(a - cx), 4) && near(Math.abs(c - cx), 8)));
          }
        }
      }
      assert.ok(front.lines.some(([x, y, x2, y2]) => x2 - x === 50 && y === y2));
    }
  }
});

test("print faces add opaque edge bleed and preserve the edited loadout inside the trim", async () => {
  const marine = unit("marine");
  marine.name = "THE LOST (MARINES)";
  choose(marine, choices(marine)[0], true);
  setFront(marine, true);
  for (const face of faces) {
    const plain = (await render(marine, face)).canvas;
    const sheet = await printFace(render, marine, face);
    assert.deepEqual([plain.width, plain.height], [1914, 1264]);
    assert.deepEqual([sheet.width, sheet.height], [1986, 1336]);
    const normal = plain.getContext("2d"), print = sheet.getContext("2d");
    assert.equal(normal.getImageData(0, 0, 1, 1).data[3], 0);
    const pixel = (x, y) => print.getImageData(x, y, 1, 1).data;
    for (const x of [0, 1985]) for (const y of [0, 1335]) {
      assert.equal(pixel(x, y)[3], 255);
      assert.deepEqual(pixel(x, y), pixel(x ? 1949 : 36, y ? 1299 : 36));
    }
    assert.deepEqual(pixel(0, 520), pixel(36, 520));
    assert.deepEqual(pixel(660, 1335), pixel(660, 1299));
    // Skia's antialiasing varies slightly between a round and a square clip.
    const a = normal.getImageData(44, 44, 1826, 1176).data;
    const b = print.getImageData(80, 80, 1826, 1176).data;
    let changed = 0;
    for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 8) changed++;
    assert.ok(changed < 100, changed + " channels outside tolerance");
  }
});

test("PDF pairs each side, reuses duplicate images, and snapshots before the first render", async () => {
  const a = { name: "First" }, b = { name: "Second" };
  const calls = [];
  const paint = (card, face) => {
    calls.push(card.name + "/" + face);
    const canvas = createCanvas(1, 1);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = ["red", "green", "blue", "white"][calls.length - 1];
    ctx.fillRect(0, 0, 1, 1);
    return { canvas };
  };
  const file = sheetPDF("letter", [a,b,a], paint);
  a.name = "Later edits";
  const blob = await file;
  assert.equal(blob.type, "application/pdf");
  assert.deepEqual(calls, ["First/unit", "Second/unit", "First/upgrade", "Second/upgrade"]);
  const bytes = Buffer.from(await blob.arrayBuffer());
  const pdf = bytes.toString("latin1");
  const start = Number(pdf.match(/startxref\n(\d+)\n%%EOF/)[1]);
  assert.equal(pdf.slice(start, start + 4), "xref");
  const offsets = [...pdf.slice(start).matchAll(/(\d{10}) 00000 n /g)];
  for (const [i, [, position]] of offsets.entries()) assert.ok(pdf.startsWith((i + 1) + " 0 obj", +position));
  assert.match(pdf, /\/Duplex \/DuplexFlipLongEdge/);
  assert.equal(pdf.match(/\/MediaBox \[0 0 612 792\]/g).length, 4);
  const pages = [...pdf.matchAll(/\/XObject << (.*?) >>/g)].map(m => m[1]);
  assert.equal(pages.length, 4);
  assert.equal(pages[0].split(" /Im1")[0], pages[2]);
  assert.equal(pages[1].split(" /Im1")[0], pages[3]);
  const colors = [...pdf.matchAll(/\/Filter \/FlateDecode \/Length (\d+) >>\nstream\n/g)].map(m => {
    const pos = m.index + m[0].length;
    return [...inflateSync(bytes.subarray(pos, pos + Number(m[1])))];
  });
  assert.deepEqual(colors, [[255,0,0], [0,128,0], [0,0,255], [255,255,255]]);
});

test("empty, cancelled or invalid selections never yield a partial download", async () => {
  await assert.rejects(sheetPDF("letter", [], render), /Select at least one/);
  await assert.rejects(sheetPDF("letter", [unit("marine")], render, {signal: AbortSignal.abort()}), {name: "AbortError"});
  const paint = async (card, face) => {
    if (face === "upgrade") throw Error("Invalid ability");
    return {canvas: createCanvas(1, 1)};
  };
  await assert.rejects(sheetPDF("a4", [unit("marine")], paint), /MARINE \(upgrade\).*Invalid ability/i);
});
