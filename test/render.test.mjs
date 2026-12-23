import test from "node:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { original as pdfFace, comparePanels, printed } from "./reference.mjs";
import { PNG } from "pngjs";
import { catalog, read, unit, units, render, hashRGB } from "./support.mjs";
import { choices, choose, setFront, setMode } from "../web/loadout.mjs";
import { faces } from "../web/model.mjs";
import { printPNG } from "../web/png.mjs";
import { W, H } from "../web/render.mjs";

const reference = read("test/print-hashes.json");
const pixels = (canvas, x, y, w, h) => Buffer.from(canvas.getContext("2d").getImageData(x, y, w, h).data);
const image = async (card, face = "unit") => (await render(card, face)).canvas;
const hash = async (card, face) => hashRGB((await image(card, face)).data());
const art = (id) => "data:image/jpeg;base64," + readFileSync("src/portraits/" + id + ".jpg", "base64");

test("measure all 87 JSON panels against the 52 verified 300 dpi PDF faces", async () => {
  assert.equal(Object.keys(reference).length, 52);
  let count = 0,
    sameWrap = 0,
    descriptions = 0,
    pixels = 0,
    changed = 0;
  const heights = [];
  for (const key of Object.keys(reference)) {
    const [, id, face] = key.match(/^(.*)-(unit|upgrade)$/);
    const card = unit(id);
    const pdf = await pdfFace(id, face);
    const result = await render(card, face);
    const { canvas, layout, small } = result;
    assert.deepEqual([canvas.width, canvas.height, small], [1914, 1264, []]);
    assert.equal(layout.size, (7 * 300) / 72, key);
    for (const panel of comparePanels(card, face, pdf, result)) {
      const name = key + " panel " + panel.i;
      assert.equal(panel.actual, panel.columns, name);
      assert.ok(Math.abs(panel.heightDelta) <= 35, name);
      assert.ok(Math.abs(panel.shift) <= 35, name);
      heights.push(Math.abs(panel.heightDelta));
      for (const block of panel.blocks) {
        assert.ok(block.sameCount, name + " " + block.name);
        if (block.sameWrap) sameWrap++;
        descriptions++;
      }
      pixels += panel.pixels;
      changed += panel.changed;
      count++;
    }
    // All visible frame labels and weapon rows must come from the editable fields.
    assert.ok(result.boxes.name, key);
    const fields = face === "unit" ? Object.keys(card.stats).map((k) => "stats." + k) : ["role", "base"];
    for (const field of fields)
      if (face === "unit" || card[field]) assert.ok(result.boxes[field], key + field);
    for (const [i, phase] of card[face].entries()) {
      const rows = layout.plan[i].rows;
      assert.deepEqual(
        rows.slice(1).map((r) => r.cells[0].lines.join(" ")),
        phase.weapons.map((w) => w.name),
        key,
      );
    }
  }
  assert.equal(count, 87);
  assert.equal(descriptions, 135);
  assert.ok(sameWrap >= 106, "Only " + sameWrap + " matching line breaks");
  assert.ok(heights.sort((a, b) => a - b)[43] <= 2);
  assert.ok(changed / pixels < 0.19, "Too many pixels exceed the channel tolerance");
});

test("Wave 2–4 abilities match the printed rules on the correct face and phase", async () => {
  // These hashes come from the English PDFs, independently of the preset JSON.
  const references = read("test/print-rules.json");
  const seen = new Set();
  let count = 0;
  for (const card of units.filter((card) => card.sheet?.wave >= 2)) {
    const { wave, faction, page } = card.sheet;
    const key = [wave, faction, page].join("/");
    const expected = references[key];
    assert.ok(expected && !seen.has(key), card.portrait);
    seen.add(key);
    const actual = { trait: card.trait };
    for (const face of faces) {
      const { layout, small, boxes } = await render(card, face);
      assert.deepEqual(small, [], card.portrait + " " + face);
      if (face === "unit") assert.equal(!!boxes.trait, !!expected.trait, card.portrait);
      for (const [i, panel] of layout.plan.entries()) {
        const abilities = card[face][i].abilities;
        assert.equal(panel.entries.length, abilities.length);
        if (!abilities.length) continue;
        const section = face + "/" + panel.banner.title;
        actual[section] = panel.entries.map((run, j) => {
          const a = abilities[j];
          const orders = a.orders.map((o) => (o.cost ? o.cost + " : " : "") + o.text);
          const source = [a.name + ":", a.type, a.cost, a.text, ...orders].filter(Boolean).join(" ");
          const drawn = run.items.map(({ word }) => word.pieces.map((p) => p.text).join("")).join(" ");
          const label = [card.portrait, section, a.name].join(" ");
          assert.equal(drawn, source.replace(/\s+/g, " "), label);
          const hash = createHash("sha256").update(drawn).digest("hex");
          assert.equal(hash, expected[section]?.[j], label);
          count++;
          return hash;
        });
      }
    }
    assert.deepEqual(actual, expected, card.portrait);
  }
  assert.equal(seen.size, Object.keys(references).length);
  assert.equal(count, 189);
});

test("line breaks keep phase effects and the following paragraph on separate lines", async () => {
  const card = unit("high-templar");
  delete card.portrait;
  const spell = card.upgrade[0].abilities[0];
  const { layout } = await render(card, "upgrade");
  const [entry] = layout.plan[0].entries;
  assert.equal(entry.col, "F");
  const lines = new Map();
  for (const { word, y } of entry.items) {
    if (!lines.has(y)) lines.set(y, []);
    lines.get(y).push(word.pieces.map((piece) => piece.text).join(""));
  }
  const text = [...lines.values()].map((words) => words.join(" "));
  const [intro, movement, assault, followup] = spell.text.split("\n");
  const start = text.indexOf(movement);
  assert.ok(start > 0 && text.slice(0, start).join(" ").endsWith(intro));
  assert.equal(text[start + 1], assault);
  assert.equal(text.slice(start + 2).join(" "), followup);
});

test("rebuilding each preset from JSON and an uploaded portrait produces identical pixels on both faces", async () => {
  for (const { portrait: id } of units)
    for (const face of faces) {
      const key = id + "-" + face;
      const draft = unit(id);
      const expected = await hash(draft, face);
      delete draft.portrait;
      draft.image = art(id);
      const { canvas } = await render(draft, face);
      assert.equal(hashRGB(canvas.data()), expected, key);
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
  // Compare decoded RGBA before and after metadata. Raw Canvas bytes are premultiplied at the corners.
  assert.deepEqual(png.data, PNG.sync.read(Buffer.from(await original.arrayBuffer())).data);
});

test("weapon replacements use the most common printed arrow across all factions", async () => {
  // Compare the silhouette within the name cell. Panel tops vary with text flow.
  const arrow = (canvas, x, y) => {
    const data = pixels(canvas, x + 10, y + 44, 26, 29);
    return data
      .filter((v, i) => i % 4 === 0)
      .map((v) => (v < 125 ? 1 : 0))
      .toString("hex");
  };
  const votes = new Map();
  const drawn = [];
  for (const card of catalog) {
    if (!card.upgrade.some((p) => p.weapons.some((w) => w.replaces))) continue;
    const pdf = await pdfFace(card.portrait, "upgrade");
    const { canvas, layout } = await render(card, "upgrade");
    for (const [i, panel] of layout.plan.entries()) {
      let top = panel.top + 65;
      for (const [j, row] of panel.rows.entries()) {
        if (!row.heading) {
          const target = card.upgrade[i].weapons[j - 1].replaces;
          assert.equal(row.note?.target || "", target);
          if (target) {
            const key = "upgrade." + i + ".weapons." + (j - 1);
            const [x, y] = printed[card.portrait].upgrade.rows[key];
            const shape = arrow(pdf, x, y);
            votes.set(shape, (votes.get(shape) || 0) + 1);
            drawn.push([card.portrait + " " + target, arrow(canvas, 522, top)]);
          }
        }
        top += row.height;
      }
    }
  }
  assert.equal(drawn.length, 8);
  const [common] = [...votes].sort((a, b) => b[1] - a[1])[0];
  for (const [label, shape] of drawn) assert.equal(shape, common, label);
});

test("a wrapped weapon name and long replacement keep the same upgrade icon", async () => {
  const draft = unit("adept");
  const weapon = draft.upgrade[1].weapons[0];
  delete draft.portrait;
  const marker = async (expectedLines) => {
    const { canvas, layout, boxes } = await render(draft, "upgrade");
    const panel = layout.plan[1];
    const row = panel.rows[1];
    assert.equal(row.cells[0].lines.length, expectedLines);
    const baseline = panel.top + 65 + panel.rows[0].height + row.note.baseline;
    const [, top, , bottom] = boxes["upgrade.1.weapons.0.replaces"].map((n) => (n * 300) / 72);
    assert.ok(top <= baseline - 18 && bottom >= baseline);
    return hashRGB(pixels(canvas, 532, baseline - 20, 26, 23));
  };
  const single = await marker(1);
  weapon.name = "EMP GRENADE LAUNCHER";
  weapon.replaces = "LONG RANGE ARC CANNON";
  assert.equal(await marker(2), single);
});

test("Marine specialists keep the original full-width type and an edited damage cell stays isolated", async () => {
  const marine = unit("marine");
  const getTable = async () => {
    const result = await render(marine, "unit");
    assert.equal(result.layout.size, (7 * 300) / 72);
    const { rows, top } = result.layout.plan.find((p) => p.banner.title === "ASSAULT PHASE");
    return { canvas: result.canvas, rows, y: top + 65, boxes: result.boxes };
  };
  const original = await getTable();
  const rifle = ({ canvas, y }) => pixels(canvas, 522, y + 47, 1322, 47);
  const [, agg, rocket] = choices(marine);
  choose(marine, rocket, true);
  for (const both of [false, true]) {
    choose(marine, agg, both);
    const printed = await getTable();
    assert.deepEqual(rifle(printed), rifle(original));
    const names = printed.rows.slice(1).map((r) => r.cells[0].lines.join(" "));
    assert.deepEqual(names, ["C-14 RIFLE", ...(both ? ["AGG-12"] : []), "ROCKET LAUNCHER"]);
    const key = "upgrade.1.weapons.1.damage";
    const [l, t, r, b] = printed.boxes[key].map((v) => Math.round((v * 300) / 72));
    rocket.item.damage = "7";
    const changed = await getTable();
    assert.notEqual(hashRGB(printed.canvas.data()), hashRGB(changed.canvas.data()));
    for (const { canvas } of [printed, changed]) canvas.getContext("2d").clearRect(l, t, r - l, b - t);
    assert.equal(hashRGB(printed.canvas.data()), hashRGB(changed.canvas.data()));
    rocket.item.damage = "1";
  }
});

test("individual upgrades and fully equipped fronts fit inside the shared frame", async () => {
  let count = 0,
    full = 0;
  for (const base of units) {
    if (!choices(base).length) continue;
    for (let i = 0; i < choices(base).length; i++) {
      const draft = structuredClone(base);
      const row = choices(draft)[i];
      choose(draft, row, true);
      for (const face of row.weapon ? faces : ["upgrade"]) assert.equal((await image(draft, face)).width, W);
      count++;
    }
    const draft = structuredClone(base);
    for (const row of choices(draft)) choose(draft, row, true);
    setFront(draft, true);
    const front = await image(draft);
    const original = await image(base);
    assert.notEqual(hashRGB(front.data()), hashRGB(original.data()));
    for (const c of [front, original]) c.getContext("2d").clearRect(400, 177, 1475, 990);
    assert.equal(hashRGB(front.data()), hashRGB(original.data()), draft.name);
    const empty = await hash(draft, "upgrade");
    setFront(draft, false);
    assert.notEqual(await hash(draft, "upgrade"), empty);
    full++;
  }
  assert.equal(count, 89);
  assert.equal(full, 29);
});

test("filter-only mode, changed references and hidden choices stay in sync", async () => {
  const card = unit("marine");
  const base = await hash(card, "unit");
  choose(card, choices(card)[0], true);
  card.loadout.applyWeapons = false;
  assert.equal(await hash(card, "unit"), base);
  const back = await hash(card, "upgrade");
  card.upgrade[1].abilities[0].text = "Hidden.";
  assert.equal(await hash(card, "upgrade"), back);
  card.upgrade[0].abilities[0].text = "Visible.";
  assert.notEqual(await hash(card, "upgrade"), back);
  setMode(card, false);
  assert.equal(await hash(card, "unit"), base);
  const adept = unit("adept");
  const before = await hash(adept, "upgrade");
  adept.unit[2].weapons[0].name = "Photon Blaster";
  assert.notEqual(await hash(adept, "upgrade"), before);
});

test("changing a single stat redraws just that label, and restoring it restores the reference", async () => {
  const card = unit("marine"),
    original = await image(card);
  const base = hashRGB(original.data());
  card.stats.hp = 7;
  const changed = await image(card);
  assert.notEqual(hashRGB(changed.data()), base);
  for (const canvas of [original, changed]) canvas.getContext("2d").clearRect(1045, 45, 100, 70);
  assert.equal(hashRGB(original.data()), hashRGB(changed.data()));
  card.stats.hp = 2;
  assert.equal(await hash(card, "unit"), base);
});

test("a portrait round trip is exact and new artwork affects only the portrait window on both faces", async () => {
  for (const face of faces) {
    const card = unit("marine");
    const original = await image(card, face);
    card.image = art("marine");
    card.crop = [50, 50, 1];
    assert.equal(await hash(card, face), hashRGB(original.data()));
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

test("a changed Raynor and a new unit use the same measured two-column layout", async () => {
  const draft = unit("jim-raynor");
  const left = "unit.0.abilities.0";
  const right = "unit.0.abilities.1";
  const first = await render(draft, "unit");
  draft.unit[0].abilities[0].text = draft.unit[0].abilities[0].text.replace("by 1", "by 2");
  const edited = await render(draft, "unit");
  const custom = await render(
    { version: 1, faction: "ZERG", name: "Test", stats: {}, unit: [draft.unit[0]] },
    "unit",
  );
  for (const snapshot of [first, edited, custom]) {
    const { entries } = snapshot.layout.plan[0];
    assert.deepEqual(
      entries.map((r) => r.col),
      ["L", "R"],
    );
    assert.ok(snapshot.boxes[left + ".text"][2] < snapshot.boxes[right + ".text"][0]);
    assert.equal(snapshot.boxes[left + ".name"][1], snapshot.boxes[right + ".name"][1]);
  }
  assert.notDeepEqual(pixels(first.canvas, 446, 200, 690, 150), pixels(edited.canvas, 446, 200, 690, 150));
  assert.deepEqual(pixels(first.canvas, 1160, 200, 675, 150), pixels(edited.canvas, 1160, 200, 675, 150));
  const orders = edited.layout.plan[1].entries;
  assert.equal(orders.length, 1);
  assert.deepEqual([...new Set(orders[0].items.map((t) => t.block))], [0, 1, 2, 3]);
});

test("filtered and promoted abilities keep their own focus boxes, costs and orders", async () => {
  const draft = unit("marine");
  const choice = choices(draft).find((row) => row.item.name === "GRENADES - FRAG");
  choice.item.orders.push({ cost: "0 CP", text: "Resolve this order." });
  choose(draft, choice, true);
  const path = "upgrade.1.abilities.1.";
  const back = await render(draft, "upgrade");
  assert.ok(back.boxes[path + "name"]);
  assert.equal(back.boxes["upgrade.1.abilities.0.name"], undefined);
  setFront(draft, true);
  const front = await render(draft, "unit");
  const panel = front.layout.plan.find((p) => p.banner.title === "ASSAULT PHASE");
  assert.ok(panel.entries[0].arrow);
  assert.ok(panel.bodyTop > 0);
  assert.ok(front.boxes[path + "orders.0.cost"][1] > front.boxes[path + "name"][1]);
  assert.equal((await render(draft, "upgrade")).boxes[path + "name"], undefined);
});

test("all front selections fit their measured columns and clear banners, table rows and corners", async () => {
  for (const base of units) {
    const count = choices(base).length;
    if (!count) continue;
    for (let flags = 0; flags < 2 ** count; flags++) {
      const draft = structuredClone(base);
      for (const [i, row] of choices(draft).entries()) if (flags & (1 << i)) choose(draft, row, true);
      setFront(draft, true);
      const {
        layout: { plan, size },
      } = await render(draft, "unit");
      const tag = draft.name + " " + flags;
      assert.ok(size >= 20, tag + " text shrank below the smallest verified loadout");
      for (const panel of plan) {
        const { entries, bodyTop, height, banner, rows } = panel;
        if (rows.length) {
          const tableEnd = rows.reduce((y, row) => y + row.height, 65);
          assert.ok(height - tableEnd >= 30, tag + " table overlaps the cut corner");
        }
        for (const [index, run] of entries.entries()) {
          assert.ok(run.items.length > 0, tag);
          for (const prior of entries.slice(0, index)) {
            if (prior.col === run.col || run.col === "F") assert.ok(prior.y + prior.height <= run.y, tag);
          }
          for (const item of run.items) {
            const y = bodyTop + run.y + item.y + 22;
            assert.ok(y >= 47 || item.x >= banner.end, tag);
            assert.ok(item.x >= run.x && item.x + item.w <= run.right + 0.01, tag);
            assert.ok(y + size <= height, tag);
            assert.ok(1853 - item.x - item.w + height - y - size >= 36, tag);
          }
        }
      }
    }
  }
});

test("long subfactions wrap clear of the final panel even on a custom card", async () => {
  const draft = unit("twilight-templar-high-templar");
  delete draft.portrait;
  draft.name = "CUSTOM";
  draft.subfaction = "TEMPLAR ORDER";
  const { boxes, layout } = await render(draft, "unit");
  const [, top, right, bottom] = boxes.subfaction.map((v) => (v * 300) / 72);
  assert.ok(bottom - top > 60);
  const panel = layout.plan.at(-1);
  assert.ok(panel.top < bottom && panel.top + panel.height > top);
  assert.ok(right < panel.banner.left);
});

test("equipping one Immortal arm leaves the other photon weapon in place", async () => {
  const draft = unit("immortal");
  const back = await render(draft, "upgrade");
  const arms = back.layout.plan.find((panel) => panel.rows.length).rows.slice(1);
  assert.equal(arms.length, 2);
  for (const { note } of arms) {
    assert.equal(note.lines.length, 2);
    assert.equal(note.lines.join(" "), note.target);
  }
  choose(
    draft,
    choices(draft).find((row) => row.item.name === "LEFT PHASE DISRUPTOR"),
    true,
  );
  const equipped = await render(draft, "unit");
  const table = equipped.layout.plan.find((panel) => panel.banner.title === "ASSAULT PHASE");
  assert.deepEqual(
    table.rows.slice(1).map((row) => row.cells[0].lines.join(" ")),
    ["LEFT PHASE DISRUPTOR", "RIGHT PHOTON DISRUPTOR"],
  );
});
