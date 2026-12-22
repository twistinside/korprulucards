import test from "node:test";
import assert from "node:assert/strict";
import { catalog, read, unit } from "./support.mjs";
import { parse, flatten, readProject } from "../web/model.mjs";
import { templateFor } from "../web/templates.mjs";
import { emphasis } from "../web/emphasis.mjs";
import { arrange, choices, choose, setFront } from "../web/loadout.mjs";

test("the supplied print layouts match their JSON and the seven legacy projects import", () => {
  const legacy = read("data/legacy.json");
  assert.equal(legacy.length, 7);
  for (const entry of catalog) {
    const found = templateFor(entry);
    if (!found) continue; // additional user-defined units may have no print layout
    const [id, source] = found;
    assert.equal(entry.portrait, id);
    assert.deepEqual(flatten(entry), source.values);
    assert.equal("shield" in entry.stats, entry.faction === "PROTOSS");
    if (entry.faction !== "TERRAN") continue;
    const index = legacy.findIndex((r) => r.id === id);
    const values = Object.fromEntries(
      Object.entries(legacy[index].keys).map(([k, v]) => [v, source.values[k]]),
    );
    assert.deepEqual(flatten(readProject({ unit: index, values }, catalog)), source.values);
  }
  assert.throws(() => readProject({ unit: 0, values: {} }, catalog), /incomplete/);
});

test("schema rejects invalid imports before rendering and defaults are independent", () => {
  const input = read("examples/veil-scout.json");
  const card = parse(input);
  assert.equal(card.unit[0].abilities[1].type, "PASSIVE");
  assert.equal(card.unit[1].weapons[0].surgeType, "-");
  assert.equal(input.unit[0].abilities[1].type, undefined);
  for (const bad of [
    { version: 2 },
    { extra: 1 },
    { image: "https://example.com/file" },
    { crop: [0, 0, 5] },
    { loadout: { enabled: "yes" } },
    { portrait: "../test" },
  ])
    assert.throws(() => parse({ ...input, ...bad }));
  card.unit[0].abilities[0].selected = true;
  assert.throws(() => parse(card), /only on upgrade/);
});

test("inferred weights match 135 printed descriptions apart from four print quirks", () => {
  // Expected ranges were read directly from the supplied PDF glyph weights.
  const weights = read("test/print-weights.json");
  let count = 0;
  const differences = [];
  for (const [id, descriptions] of Object.entries(weights)) {
    const fields = flatten(unit(id));
    const mask = emphasis(fields);
    for (const [key, spans] of Object.entries(descriptions)) {
      const text = fields[key];
      const flags = mask(text),
        expected = new Uint8Array(text.length);
      for (const [start, end] of spans) expected.fill(1, start, end);
      let i = 0,
        delta = "";
      for (let n = 0; n < text.length; n++)
        if (text[n] !== " " && flags[n] !== expected[i++]) delta += text[n];
      if (delta) differences.push([id, delta]);
      count++;
    }
  }
  assert.equal(count, 135);
  assert.deepEqual(differences.sort(), [
    ["vile-roach", "effect"],
    ["vile-roach", "model"],
    ["zealot", "Unit"],
    ["zealot", "a"],
  ]);
});

test("new names, punctuation and rule quantities have precise emphasis boundaries", () => {
  const card = parse(read("examples/veil-scout.json"));
  card.unit[1].weapons[0].name = "Arc+ (Mk. 2)";
  const text = 'After Veil Step, arc+ (Mk. 2) gains BUFF Speed (8) Within 5". Veil Steps arc. Spend CP.';
  const flags = emphasis(flatten(card))(text);
  for (const phrase of ["Veil Step", "arc+ (Mk. 2)", "BUFF Speed (8)", 'Within 5"']) {
    const start = text.indexOf(phrase);
    assert.ok(flags.slice(start, start + phrase.length).every(Boolean), phrase);
  }
  assert.ok(!flags.slice(text.indexOf("Veil Steps")).some(Boolean));
});

const arms = (card) => card.unit.flatMap((p) => p.weapons.map((w) => w.name));
const abilities = (phases) => phases.flatMap((p) => p.abilities.map((a) => [p.phase, a])).sort();
test("every upgrade subset filters, equips and moves without mutating the draft", () => {
  let tested = 0,
    conflicts = 0;
  for (const source of catalog) {
    const total = choices(source).length;
    for (let flags = 0; flags < 2 ** total; flags++) {
      const draft = structuredClone(source);
      draft.loadout = {};
      const rows = choices(draft).filter((r, i) => flags & (1 << i));
      rows.forEach((r) => (r.item.selected = true));
      const targets = rows.filter((r) => r.target && !r.specialist).map((r) => r.target);
      if (new Set(targets).size !== targets.length) {
        assert.throws(() => arrange(draft), /Choose one replacement/);
        conflicts++;
        continue;
      }
      const before = structuredClone(draft);
      const result = arrange(draft).card;
      assert.deepEqual(before, draft);
      assert.deepEqual(
        choices(result).map((r) => r.item.name),
        rows.map((r) => r.item.name),
      );
      assert.ok(result.upgrade.every((p) => p.abilities.length || p.weapons.length));
      assert.equal(
        arms(result).length,
        arms(source).length + rows.filter((r) => r.weapon).length - targets.length,
      );
      assert.deepEqual(result.stats, source.stats);
      setFront(draft, true);
      const { card, moved } = arrange(draft);
      assert.deepEqual(arms(card), arms(result));
      assert.deepEqual(card.upgrade, []);
      assert.equal(moved.size, rows.filter((r) => !r.weapon).length);
      assert.deepEqual(abilities(card.unit), abilities([...result.unit, ...result.upgrade]));
      tested++;
    }
  }
  assert.ok(tested > 200);
  assert.ok(conflicts > 0);
});

test("custom phases, orders, aliases, conflicts and replacements are data driven", () => {
  const c = parse(read("examples/veil-scout.json"));
  c.upgrade.unshift({
    phase: "Any phase",
    weapons: [{ name: "Blink Darts" }],
    abilities: [{ name: "Vision", text: "Look.", orders: [{ cost: "2 PE", text: "Move." }] }],
  });
  c.upgrade[1].weapons[0].replaces = "  PRISM   BOW ";
  for (const row of choices(c)) choose(c, row, true);
  setFront(c, true);
  const { card } = arrange(parse(JSON.parse(JSON.stringify(c))));
  assert.deepEqual(arms(card), ["Blink Darts", "Echo Bow"]);
  assert.equal(card.unit[0].abilities[0].orders[0].cost, "2 PE");
  c.upgrade[1].weapons[0].replaces = "Missing";
  assert.throws(() => arrange(c), /No match for Missing/);
  c.unit[1].weapons[0].aliases = ["Missing"];
  assert.deepEqual(arms(arrange(c).card), ["Blink Darts", "Echo Bow"]);
  c.unit[1].weapons.push({ name: "Missing" });
  assert.throws(() => arrange(c), /Multiple matches/);
});
