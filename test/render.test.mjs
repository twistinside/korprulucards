import test from "node:test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { PNG } from "pngjs";
import { catalog, read, unit, render, hashRGB } from "./support.mjs";
import { choices, choose, setFront, setMode } from "../web/loadout.mjs";
import { faces } from "../web/model.mjs";
import { printPNG } from "../web/png.mjs";
import { W, H } from "../web/render.mjs";

const reference = read("test/print-hashes.json");
const pixels = (canvas, x, y, w, h) => Buffer.from(canvas.getContext("2d").getImageData(x, y, w, h).data);
const image = async (card, face = "unit") => (await render(card, face)).canvas;
const hash = async (card, face) => hashRGB((await image(card, face)).data());
const art = (id) => "data:image/jpeg;base64," + readFileSync("src/portraits/" + id + ".jpg", "base64");

test("all 52 assembled faces exactly match the 300 dpi RGB crops from the supplied PDFs", async () => {
  assert.equal(Object.keys(reference).length, 52);
  for (const [key, expected] of Object.entries(reference)) {
    const [, id, face] = key.match(/^(.*)-(unit|upgrade)$/);
    const { canvas, small } = await render(unit(id), face);
    assert.deepEqual([canvas.width, canvas.height, small], [1914, 1264, []]);
    assert.equal(hashRGB(canvas.data()), expected, key);
  }
});

test("text and an uploaded original image also reproduce every face without a portrait ID", async () => {
  for (const [key, expected] of Object.entries(reference)) {
    const [, id, face] = key.match(/^(.*)-(unit|upgrade)$/);
    const draft = unit(id);
    delete draft.portrait;
    draft.image = art(id);
    assert.equal(await hash(draft, face), expected, key);
  }
});

test("PNG export preserves pixels and sets 300 dpi exactly once", async () => {
  const canvas = await image(unit("marine"));
  const original = new Blob([canvas.toBuffer("image/png")]);
  const blob = await printPNG(await printPNG(original));
  const bytes = Buffer.from(await blob.arrayBuffer());
  const png = PNG.sync.read(bytes, { checkCRC: true });
  assert.equal(blob.type, "image/png");
  assert.equal(bytes.indexOf("pHYs"), bytes.lastIndexOf("pHYs"));
  assert.equal(bytes.readUInt32BE(41), 11811);
  assert.equal(bytes.readUInt32BE(45), 11811);
  assert.equal(bytes[49], 1);
  assert.equal(hashRGB(png.data), reference["marine-unit"]);
});

test("Marine specialists keep the original full-width type and an edited damage cell stays isolated", async () => {
  const marine = unit("marine");
  const front = await image(marine),
    back = await image(marine, "upgrade");
  const band = (c, t, b) => pixels(c, 522, t, 1322, b - t);
  const [, agg, rocket] = choices(marine);
  choose(marine, rocket, true);
  for (const both of [false, true]) {
    choose(marine, agg, both);
    const printed = await image(marine);
    const table = band(printed, 340, 680);
    const strips = [band(front, 385, 424), band(front, 432, 472)];
    if (both) strips.push(band(back, 468, 506));
    strips.push(band(back, 552, 626));
    let end = 0;
    for (const strip of strips) {
      const start = table.indexOf(strip, end);
      assert.ok(start >= end, "Missing or rescaled table row");
      end = start + strip.length;
    }
    rocket.item.damage = "7";
    const changed = await image(marine);
    assert.notEqual(hashRGB(printed.data()), hashRGB(changed.data()));
    for (const canvas of [printed, changed]) canvas.getContext("2d").clearRect(1311, 460, 64, 170);
    assert.equal(hashRGB(printed.data()), hashRGB(changed.data()));
    rocket.item.damage = "1";
  }
});

test("individual upgrades and fully equipped fronts fit inside the original frame", async () => {
  let count = 0,
    full = 0;
  for (const base of catalog) {
    if (!choices(base).length) continue;
    for (let i = 0; i < choices(base).length; i++) {
      const draft = structuredClone(base);
      const row = choices(draft)[i];
      choose(draft, row, true);
      for (const face of row.weapon ? faces : ["upgrade"])
        assert.equal((await image(draft, face)).width, W);
      count++;
    }
    const draft = structuredClone(base);
    for (const row of choices(draft)) choose(draft, row, true);
    setFront(draft, true);
    const front = await image(draft);
    const original = await image(base);
    assert.notEqual(hashRGB(front.data()), hashRGB(original.data()));
    for (const c of [front, original]) c.getContext("2d").clearRect(400, 170, 1475, 966);
    assert.equal(hashRGB(front.data()), hashRGB(original.data()), draft.name);
    const empty = await hash(draft, "upgrade");
    setFront(draft, false);
    assert.notEqual(await hash(draft, "upgrade"), empty);
    full++;
  }
  assert.equal(count, 52);
  assert.equal(full, 17);
});

test("filter-only mode, changed references and hidden choices stay in sync", async () => {
  const card = unit("marine");
  choose(card, choices(card)[0], true);
  card.loadout.applyWeapons = false;
  assert.equal(await hash(card, "unit"), reference["marine-unit"]);
  const back = await hash(card, "upgrade");
  card.upgrade[1].abilities[0].text = "Hidden.";
  assert.equal(await hash(card, "upgrade"), back);
  card.upgrade[0].abilities[0].text = "Visible.";
  assert.notEqual(await hash(card, "upgrade"), back);
  setMode(card, false);
  assert.equal(await hash(card, "unit"), reference["marine-unit"]);
  const adept = unit("adept");
  adept.unit[2].weapons[0].name = "Photon Blaster";
  assert.notEqual(await hash(adept, "upgrade"), reference["adept-upgrade"]);
});

test("changing a single stat redraws just that label, and restoring it restores the reference", async () => {
  const card = unit("marine"),
    original = await image(card);
  card.stats.hp = 7;
  const changed = await image(card);
  assert.notEqual(hashRGB(changed.data()), reference["marine-unit"]);
  for (const canvas of [original, changed]) canvas.getContext("2d").clearRect(1045, 45, 100, 70);
  assert.equal(hashRGB(original.data()), hashRGB(changed.data()));
  card.stats.hp = 2;
  assert.equal(await hash(card, "unit"), reference["marine-unit"]);
});

test("a portrait round trip is exact and new artwork affects only the portrait window on both faces", async () => {
  for (const face of faces) {
    const card = unit("marine");
    const original = await image(card, face);
    card.image = art("marine");
    card.crop = [50, 50, 1];
    assert.equal(await hash(card, face), reference["marine-" + face]);
    card.image = art("queen");
    const changed = await image(card, face);
    assert.ok(!pixels(original, 20, 300, 300, 600).equals(pixels(changed, 20, 300, 300, 600)));
    assert.ok(pixels(original, 620, 0, W - 620, H).equals(pixels(changed, 620, 0, W - 620, H)));
    card.crop = [80, 30, 1.7];
    assert.notEqual(await hash(card, face), hashRGB(changed.data()));
  }
});

test("custom projects render on each side, with and without art, and reject overflow", async () => {
  for (const id of ["ash-brood", "veil-scout"]) {
    const card = read("examples/" + id + ".json");
    for (const face of faces) {
      const before = await hash(card, face);
      assert.notEqual(before, await hash({ ...card, image: art("adept") }, face));
    }
    card.unit[0].abilities[0].text = "Unbreakable".repeat(125);
    await assert.rejects(image(card), /too dense/);
  }
});
