import assert from "node:assert/strict";
import { catalog } from "./support.mjs";
import test from "node:test";
import {
  active,
  applying,
  choices,
  choose,
  clearChoices,
  moveToFront,
  previewFace,
  setFront,
  setMode,
} from "../web/loadout.mjs";

const card = (name) => structuredClone(catalog.find((c) => c.name === name));
const chosen = (unit) =>
  choices(unit)
    .filter((row) => row.item.selected)
    .map((row) => row.item.name);

test("the catalog resolves all replacements within the proper phase", () => {
  const rows = catalog.flatMap(choices);
  assert.equal(rows.length, 52);
  assert.equal(catalog.filter((unit) => choices(unit).length > 0).length, 17);
  for (const row of rows) {
    if (row.item.replaces) assert.ok(row.target, row.item.name);
  }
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
