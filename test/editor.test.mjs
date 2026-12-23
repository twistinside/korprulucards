import test from "node:test";
import assert from "node:assert/strict";
import {
  cardPNGs,
  newUnit,
  setFaction,
  addEntry,
  changePhase,
  entryPath,
  removeEntry,
} from "../web/editor.mjs";
import { arrange, choices, choose, setFront, setMode } from "../web/loadout.mjs";
import { readProject, faces } from "../web/model.mjs";
import { units, render, unit } from "./support.mjs";
import { presetOptions } from "../web/presets.mjs";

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
  for (const source of units) {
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

test("paired PNGs use one snapshot, including an empty upgrade face", async () => {
  const draft = newUnit();
  draft.name = "FIRST";
  const files = await cardPNGs(draft, async ({ card, face }, mode) => {
    assert.equal(mode, "png");
    assert.equal(card.name, "FIRST");
    draft.name = "NEXT";
    return { blob: new Blob([face], { type: "image/png" }) };
  });
  assert.deepEqual(
    files.map((file) => file.face),
    ["unit", "upgrade"],
  );
  for (const { face, blob } of files) assert.equal(await blob.text(), face);
});

test("a broken upgrade face rejects the pair and identifies the problem side", async () => {
  const draft = newUnit();
  draft.role = "W".repeat(80);
  await assert.rejects(
    cardPNGs(draft, async ({ card, face }) => {
      const { canvas } = await render(card, face);
      return { blob: new Blob([canvas.toBuffer("image/png")]) };
    }),
    /upgrade face.*Shorten/,
  );
});

test("Wave 2–4 presets map to the unit pages of each English sheet", () => {
  const sheets = [
    [2, "TERRAN", ["siege-tank"]],
    [2, "PROTOSS", ["immortal", "zeratul", "nerazim-watchers-adept"]],
    [2, "ZERG", ["ravager"]],
    [
      3,
      "TERRAN",
      [
        "nova-stealth-mode",
        "nova-assault-mode",
        "holo-decoy",
        "sabotage-drone",
        "spec-ops-marauder-marauder",
        "raven",
        "auto-turret",
      ],
    ],
    [3, "PROTOSS", ["tassadar", "twilight-templar-high-templar", "high-templar"]],
    [3, "ZERG", ["zagara", "defiler", "vileling-zergling", "bile-launcher"]],
    [4, "TERRAN", ["firebat"]],
    [
      4,
      "PROTOSS",
      [
        "alarak",
        "taldarim-pylon",
        "slayer-stalker",
        "reaver-red",
        "scarab-red",
        "solarite-scarab-red",
        "phasing-scarab-red",
        "reaver",
        "scarab",
        "solarite-scarab",
        "phasing-scarab",
      ],
    ],
    [4, "ZERG", ["stukov", "infested-missile-turret", "infested-trooper-infested-marine", "infested-marine"]],
  ];
  for (const [wave, faction, pages] of sheets) {
    const entries = units.filter((c) => c.sheet?.wave === wave && c.faction === faction);
    assert.equal(entries.length, pages.length);
    for (const [i, id] of pages.entries()) {
      const card = entries.find((c) => c.sheet.page === i + 1);
      assert.equal(card?.portrait, id);
      assert.equal(card.sheet.faction, faction);
      assert.deepEqual(readProject(JSON.parse(JSON.stringify(card)), []), card);
    }
  }
});

test("alternate portraits have distinct picker labels and open as independent projects", () => {
  for (const id of ["reaver", "scarab", "solarite-scarab", "phasing-scarab"]) {
    const base = unit(id);
    const [original, red] = presetOptions(base);
    assert.equal(original.label, id === "reaver" ? "Gold" : "Blue");
    assert.equal(red.label, "Red");
    const draft = readProject(red.card, []);
    assert.equal(draft.portrait, id + "-red");
    assert.deepEqual({ ...draft, portrait: base.portrait, sheet: base.sheet }, base);
    draft.unit[0].abilities[0].text = "Edited";
    assert.deepEqual(base, unit(id));
  }
});
