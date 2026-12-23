import assert from "node:assert/strict";
import { units } from "./support.mjs";
import test from "node:test";
import {
  active,
  arrange,
  applying,
  choices,
  choose,
  clearChoices,
  moveToFront,
  previewFace,
  setFront,
  setMode,
} from "../web/loadout.mjs";

const card = (name) => structuredClone(units.find((c) => c.name === name));
const chosen = (unit) =>
  choices(unit)
    .filter((row) => row.item.selected)
    .map((row) => row.item.name);

test("every printed replacement resolves to one base weapon", () => {
  const rows = units.flatMap(choices);
  assert.equal(rows.length, 89);
  assert.equal(units.filter((unit) => choices(unit).length > 0).length, 29);
  for (const row of rows) {
    if (row.item.replaces) assert.ok(row.target && !row.ambiguous, row.item.name);
  }
});

test("Wild Mutation trades the rifle for a Combat weapon and keeps specialist launchers in Assault", () => {
  const marine = card("INFESTED MARINE");
  const rows = choices(marine);
  const mutation = rows.find((row) => row.item.name === "WILD MUTATION");
  const specialist = rows.find((row) => row.specialist);
  const weapons = (phase) =>
    arrange(marine).card.unit.find((p) => p.phase === phase).weapons.map((w) => w.name);
  choose(marine, specialist, true);
  assert.deepEqual(weapons("Assault"), ["Infested C-14 Rifle", specialist.item.name]);
  choose(marine, mutation, true);
  for (const front of [false, true]) {
    setFront(marine, front);
    assert.deepEqual(weapons("Assault"), [specialist.item.name]);
    assert.deepEqual(weapons("Combat"), ["STRIKE", "WILD MUTATION"]);
  }
  choose(marine, mutation, false);
  assert.deepEqual(weapons("Assault"), ["Infested C-14 Rifle", specialist.item.name]);
  assert.deepEqual(weapons("Combat"), ["STRIKE"]);
});

test("cross-phase swaps require a unique match, prefer the local weapon and clear emptied panels", () => {
  const draft = card("INFESTED MARINE");
  delete draft.portrait;
  const assault = draft.unit.find((p) => p.phase === "Assault");
  const combat = draft.unit.find((p) => p.phase === "Combat");
  const mutation = choices(draft).find((row) => row.crossPhase);
  assault.abilities = [];
  mutation.item.replaces = "Test";
  assault.weapons[0].aliases = ["TEST"];
  choose(draft, mutation, true);
  assert.ok(!arrange(draft).card.unit.some((p) => p.phase === "Assault"));
  draft.unit.unshift({ phase: "Movement", weapons: [{ name: "Test" }], abilities: [] });
  assert.throws(() => arrange(draft), /Multiple matches/);
  combat.weapons[0].name = "Test";
  const result = arrange(draft).card;
  assert.equal(result.unit.find((p) => p.phase === "Combat").weapons[0].name, mutation.item.name);
  assert.deepEqual(result.unit.find((p) => p.phase === "Assault"), assault);
});

test("Marine selections survive toggling the original view and JSON round trips", () => {
  const marine = card("MARINE");
  assert.equal(active(marine), false);
  assert.equal(applying(marine), true);
  const rows = choices(marine);
  const rifle = rows.find((row) => row.item.name === "AGG-12");
  assert.equal(rifle.target.name, "C-14 RIFLE");
  assert.ok(rifle.specialist);
  assert.ok(rows.find((row) => row.item.name === "ROCKET LAUNCHER").specialist);
  choose(marine, rifle, true);
  choose(
    marine,
    rows.find((row) => row.item.name === "ROCKET LAUNCHER"),
    true,
  );
  choose(
    marine,
    rows.find((row) => row.item.name === "COMBAT SHIELD"),
    true,
  );
  assert.ok(active(marine));
  setMode(marine, false);
  const saved = JSON.parse(JSON.stringify(marine));
  assert.equal(active(saved), false);
  setMode(saved, true);
  saved.loadout.applyWeapons = false;
  assert.equal(applying(saved), false);
  assert.deepEqual(chosen(saved), ["COMBAT SHIELD", "AGG-12", "ROCKET LAUNCHER"]);
  clearChoices(saved);
  assert.deepEqual(chosen(saved), []);
  assert.ok(active(saved));
  assert.equal(choices(saved).length, 6);
});

test("specialist profiles do not compete for a unit-wide replacement slot", () => {
  const goliath = card("GOLIATH");
  const [first, second] = goliath.upgrade[1].weapons;
  first.keywords.push("  Specialist ");
  for (const order of [
    [first, second],
    [second, first],
  ]) {
    clearChoices(goliath);
    for (const item of order) {
      choose(
        goliath,
        choices(goliath).find((row) => row.item === item),
        true,
      );
    }
    assert.deepEqual(chosen(goliath), [first.name, second.name]);
  }
});

test("picking a competing replacement changes only the matching slot", () => {
  const goliath = card("GOLIATH");
  const [ares, scatter, haywire] = choices(goliath);
  choose(goliath, ares, true);
  choose(goliath, scatter, true);
  choose(goliath, haywire, true);
  assert.deepEqual(chosen(goliath), [ares.item.name, haywire.item.name]);
  choose(goliath, haywire, false);
  assert.deepEqual(chosen(goliath), [ares.item.name]);
});

test("front placement previews all choices on the unit and restores the prior setting", () => {
  const marine = card("MARINE");
  marine.loadout = { enabled: false, applyWeapons: false };
  const rows = choices(marine);
  assert.equal(moveToFront(marine), false);
  assert.equal(previewFace(marine, rows[0]), "upgrade");
  setFront(marine, true);
  assert.ok(active(marine));
  assert.ok(applying(marine));
  for (const row of rows) {
    choose(marine, row, true);
    assert.equal(previewFace(marine, row), "unit");
  }
  const saved = JSON.parse(JSON.stringify(marine));
  setMode(saved, false);
  setMode(saved, true);
  assert.ok(moveToFront(saved));
  assert.equal(chosen(saved).length, 6);
  setFront(saved, false);
  assert.equal(applying(saved), false);
  assert.equal(chosen(saved).length, 6);
  assert.equal(previewFace(saved, rows[1]), "upgrade");
});
