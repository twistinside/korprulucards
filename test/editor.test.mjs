import test from "node:test";
import assert from "node:assert/strict";
import { newUnit, setFaction, addEntry, changePhase, entryPath, removeEntry } from "../web/editor.mjs";
import { arrange, choices, choose, setFront, setMode } from "../web/loadout.mjs";
import { readProject, faces } from "../web/model.mjs";
import { catalog, render, unit } from "./support.mjs";

test("an empty editor needs no library and supports a first entry on either side", async () => {
  const draft = readProject(newUnit(), []);
  assert.equal(draft.portrait, undefined);
  assert.deepEqual(draft.unit, []);
  assert.deepEqual(draft.upgrade, []);
  for (const side of faces) assert.deepEqual((await render(draft, side)).layout.plan, []);
  setFaction(draft, "PROTOSS");
  assert.equal(draft.stats.shield, "-");
  setFaction(draft, "ZERG");
  assert.equal(draft.stats.shield, undefined);
  setFaction(draft, "PROTOSS");
  draft.stats.shield = 3;
  setFaction(draft, "Custom");
  assert.equal(draft.stats.shield, 3);

  const rifle = addEntry(draft, "unit", "weapons");
  rifle.item.name = "Railgun";
  const leap = addEntry(draft, "unit", "abilities");
  leap.item.orders.push({ cost: "1 CP", text: "Jump." });
  const action = changePhase(draft, leap, "Movement");
  assert.deepEqual(
    draft.unit.map((p) => p.phase),
    ["Movement", "Assault"],
  );
  assert.equal(entryPath(draft, rifle), "unit.1.weapons.0");
  const cannon = addEntry(draft, "upgrade", "weapons");
  Object.assign(cannon.item, { name: "Cannon", replaces: "Railgun" });
  choose(draft, choices(draft)[0], true);
  setFront(draft, true);
  assert.equal(arrange(draft).card.unit[1].weapons[0].name, "Cannon");
  const front = await render(draft, "unit");
  assert.ok(front.boxes["unit.0.abilities.0.orders.0.text"]);
  assert.ok(front.boxes["upgrade.0.weapons.0.damage"]);
  assert.ok(front.boxes["stats.shield"]);
  const second = addEntry(draft, "upgrade", "abilities");
  assert.equal(draft.loadout.enabled, false);
  assert.equal(cannon.item.selected, true);
  setMode(draft, true);
  removeEntry(draft, second);
  removeEntry(draft, cannon);
  assert.equal(draft.loadout, undefined);
  removeEntry(draft, action);
  assert.equal(entryPath(draft, rifle), "unit.0.weapons.0");
  assert.deepEqual(readProject(JSON.parse(JSON.stringify(draft)), []), draft);
  assert.deepEqual(newUnit().unit, []);
});

test("the editor can construct every preset phase and entry from a blank draft", () => {
  for (const source of catalog) {
    const draft = newUnit(source.faction);
    for (const side of faces) {
      for (const [i, panel] of source[side].entries()) {
        for (const kind of ["weapons", "abilities"]) {
          for (const item of panel[kind]) {
            let entry = addEntry(draft, side, kind);
            // A string starts a separate panel. Passing the panel joins it,
            // including the two distinct Movement panels on the Vile Roach.
            if (entry.phase !== draft[side][i] || entry.phase.phase !== panel.phase) {
              const existing = draft[side].filter((p) => p.phase === panel.phase);
              const n = source[side].slice(0, i).filter((p) => p.phase === panel.phase).length;
              entry = changePhase(draft, entry, existing[n] || panel.phase);
            }
            Object.assign(entry.item, structuredClone(item));
          }
        }
      }
      assert.deepEqual(draft[side], source[side], source.name + " " + side);
    }
  }
});

test("opening a preset again has no dependency on the first draft or on a catalog lookup", () => {
  const source = unit("jim-raynor");
  const draft = readProject(source, []);
  draft.name = "Custom";
  draft.unit[0].abilities[0].orders.push({ cost: 0, text: "Test." });
  addEntry(draft, "unit", "weapons");
  const next = readProject(source, []);
  assert.deepEqual(next, unit("jim-raynor"));
  assert.notDeepEqual(next, draft);
});
