import assert from "node:assert/strict";
import test from "node:test";
import { catalog, hashRGB, render } from "./support.mjs";
import { addEntry, newUnit, previewDraft } from "../web/editor.mjs";
import { choices, choose, setFront } from "../web/loadout.mjs";
import { fieldLimit, parse, validateProject, weaponStats } from "../web/model.mjs";

test("blank names preview safely without entering the saved project", async () => {
  const draft = newUnit();
  draft.name = "  ";
  addEntry(draft, "unit", "weapons").item.name = "";
  addEntry(draft, "upgrade", "abilities").item.name = "\u200b";
  const original = structuredClone(draft);
  const { card, missing } = previewDraft(draft);
  assert.deepEqual([...missing.keys()], ["name", "unit.0.weapons.0.name", "upgrade.0.abilities.0.name"]);
  assert.equal(card.name, "Untitled unit");
  await render(card, "unit");
  await render(card, "upgrade");
  assert.deepEqual(draft, original);
  assert.throws(() => validateProject(draft), { field: "name" });
  draft.name = "THE LOST (MARINES)";
  assert.throws(() => validateProject(draft), { field: "unit.0.weapons.0.name" });
  draft.unit[0].weapons[0].name = "Cannon";
  assert.throws(() => validateProject(draft), { field: "upgrade.0.abilities.0.name" });
  draft.upgrade[0].abilities[0].name = "Rush";
  assert.equal(previewDraft(draft).missing.size, 0);
  assert.deepEqual(parse(JSON.parse(JSON.stringify(draft))), draft);
  assert.ok(!(await render(draft, "unit")).small.includes("name"));
});

test("empty orders take no space, optional costs keep zero and only separate non-empty text", async () => {
  const draft = newUnit();
  const ability = addEntry(draft, "unit", "abilities").item;
  ability.text = "Move.";
  const before = await render(draft, "unit");
  ability.orders.push({ cost: "  ", text: "\n" });
  const empty = await render(draft, "unit");
  assert.equal(hashRGB(before.canvas.data()), hashRGB(empty.canvas.data()));
  ability.orders.push({ cost: "", text: "Move." }, { cost: 0, text: "Hold." }, { cost: "1 CP", text: "" });
  const { layout, boxes } = await render(draft, "unit");
  const words = layout.plan[0].entries[0].items
    .filter((item) => item.block)
    .map((item) => item.word.pieces.map((p) => p.text).join(""));
  assert.deepEqual(words, ["Move.", "0", ":", "Hold.", "1 CP"]);
  assert.ok(boxes["unit.0.abilities.0.orders.1.text"]);
  assert.ok(!boxes["unit.0.abilities.0.orders.0.text"]);
});

test("limits and fit errors identify the editable field even for equipped weapons", async () => {
  const draft = newUnit();
  const entry = addEntry(draft, "upgrade", "weapons").item;
  choose(draft, choices(draft)[0], true);
  setFront(draft, true);
  const field = "upgrade.0.weapons.0.range";
  entry.range = "W".repeat(fieldLimit(field) + 1);
  assert.throws(() => validateProject(draft), { field });
  entry.range = "W".repeat(fieldLimit(field));
  validateProject(draft);
  await assert.rejects(render(draft, "unit"), { field });
  entry.range = "8";
  draft.tags = ["T".repeat(101)];
  assert.throws(() => validateProject(draft), { field: "tags" });
  draft.tags = [];
  draft.stats.speed = "W".repeat(30);
  await assert.rejects(render(draft, "unit"), { field: "stats.speed" });
  draft.stats.speed = 0;
  assert.ok((await render(draft, "unit")).boxes[field]);
});

// Keep a short, reproducible sample in CI. FUZZ_CASES extends the same sequence.
const count = Number(process.env.FUZZ_CASES ?? 80);
test("fuzz " + count + " editor drafts without mutation or content outside the card", async (t) => {
  assert.ok(Number.isSafeInteger(count) && count > 0);
  let seed = 0x71ffed;
  function random(n) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  }
  const pick = (list) => list[random(list.length)];
  const value = () =>
    pick([
      "",
      "  ",
      "\t",
      "\u200b",
      0,
      "0",
      "-",
      "50+",
      "3-10",
      "Ω",
      "中文",
      "🧑🏻‍🚀",
      "[ ] (.) +?",
      "THE LOST (MARINES)",
      "W".repeat(45),
      "V ".repeat(51),
    ]);
  const list = () => Array.from({ length: random(8) }, () => String(value()));
  let rendered = 0;
  for (let i = 0; i < count; i++) {
    const card = random(2)
      ? newUnit(pick(["TERRAN", "PROTOSS", "ZERG", "CUSTOM"]))
      : structuredClone(pick(catalog));
    const face = pick(["unit", "upgrade"]);
    if (!card[face].length || !random(4)) addEntry(card, face, pick(["weapons", "abilities"]));
    const edits = 1 + random(5);
    for (let edit = 0; edit < edits; edit++) {
      const phase = pick(card[face]);
      const weapon = pick(phase.weapons),
        ability = pick(phase.abilities);
      const changes = [
        () =>
          (card[pick(["name", "subfaction", "faction", "role", "trait", "slot", "base"])] = String(value())),
        () => (card.stats[pick(Object.keys(card.stats))] = value()),
        () => (card.tags = list()),
        () => (card.supply = Array.from({ length: random(7) }, () => ({ models: value(), supply: value() }))),
        () => (phase.phase = String(value())),
      ];
      if (weapon)
        changes.push(
          () => (weapon[pick(["name", "replaces", ...weaponStats])] = String(value())),
          () => (weapon.keywords = list()),
        );
      if (ability)
        changes.push(
          () => (ability[pick(["name", "type", "cost"])] = String(value())),
          () =>
            (ability.text = pick([
              String(value()),
              "x".repeat(1500),
              "this Unit ".repeat(150),
              "Move.\n\nHold.",
            ])),
          () =>
            (ability.orders = Array.from({ length: random(5) }, () => ({
              text: String(value()),
              cost: pick(["", " ", 0, "1 CP"]),
            }))),
        );
      const upgrades = choices(card);
      if (upgrades.length)
        changes.push(() => {
          choose(card, pick(upgrades), true);
          setFront(card, !!random(2));
        });
      pick(changes)();
    }
    const before = structuredClone(card);
    const context = "case " + i + " (" + face + ", " + card.name + ")";
    try {
      const { card: preview } = previewDraft(card);
      let output;
      try {
        validateProject(preview);
      } catch (error) {
        assert.match(error.message, /^Use up to |^Enter /, context);
        continue;
      }
      try {
        output = await render(preview, face);
      } catch (error) {
        assert.match(
          error.message,
          /^Shorten |^This face is too dense|Check the Replaces field|^Choose one replacement/,
          context,
        );
        continue;
      }
      rendered++;
      for (const box of Object.values(output.boxes)) {
        const [left, top, right, bottom] = box;
        assert.ok(
          box.every(Number.isFinite) &&
            0 <= left &&
            left <= right &&
            right <= 460 &&
            0 <= top &&
            top <= bottom &&
            bottom <= 304,
          context,
        );
      }
      for (const panel of output.layout.plan) {
        assert.ok(panel.top + panel.height <= (face === "unit" ? 1166 : 1134), context);
        for (const run of panel.entries)
          for (const item of run.items) {
            assert.ok(item.x >= run.x && item.x + item.w <= run.right + 0.1 && item.y >= 0, context);
          }
      }
    } finally {
      assert.deepEqual(card, before, context);
    }
  }
  if (count >= 80) assert.ok(rendered > count / 3, "Too many rejected inputs");
  t.diagnostic(rendered + " rendered, " + (count - rendered) + " rejected by validation or layout checks");
});
