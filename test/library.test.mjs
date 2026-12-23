import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { unit, units } from "./support.mjs";
import { addLibrary, draftInfo, imageBlob, packLibrary, presetKey, readLibrary } from "../web/library.mjs";
import { autosave } from "../web/storage.mjs";
import { choose, choices, setFront } from "../web/loadout.mjs";
import { validateProject } from "../web/model.mjs";

const portrait = name => "data:image/jpeg;base64," + readFileSync("src/portraits/" + name + ".jpg", "base64");
function library(cards = [unit("marine")]) {
  const entries = cards.map(original => ({
    ...draftInfo(), original, card: structuredClone(original), blank: false,
  }));
  const preferences = {
    active: entries.at(-1).id, face: "upgrade", paper: "a4",
    selected: [[entries[0].id, 2], [presetKey(unit("reaver-red")), 1]],
  };
  return { entries, preferences };
}
const pack = ({entries, preferences}) => packLibrary(entries, preferences);
const roundTrip = data => readLibrary(JSON.parse(JSON.stringify(pack(data))));

test("all presets and alternate portraits can be saved together with independent drafts and print settings", () => {
  const state = library(units);
  state.preferences.selected = units.map(card => [presetKey(card), 1]);
  const backup = pack(state);
  assert.deepEqual(backup.portraits, {});
  assert.deepEqual(roundTrip(state), state);
  assert.equal(new Set(state.preferences.selected.map(([key]) => key)).size, units.length);
});

test("backup snapshots keep the original for Reset, the edited portrait, crop and selected loadout", async () => {
  const card = unit("marine");
  card.image = portrait("marine");
  const state = library([card]);
  const {original, card: edit} = state.entries[0];
  assert.equal(Object.keys(pack(state).portraits).length, 1);
  edit.name = "Selected squad";
  edit.image = portrait("firebat");
  edit.crop = [0, 95, 1.25];
  choose(edit, choices(edit)[2], true);
  setFront(edit, true);
  const file = pack(state);
  assert.equal(Object.keys(file.portraits).length, 2);
  assert.doesNotMatch(JSON.stringify(file.drafts), /base64/);
  assert.deepEqual(roundTrip(state), state);
  const blob = imageBlob(edit.image);
  assert.equal(blob.type, "image/jpeg");
  assert.deepEqual(Buffer.from(await blob.arrayBuffer()), readFileSync("src/portraits/firebat.jpg"));
  edit.name = "Further edits";
  edit.crop[1] = 5;
  const restored = readLibrary(file);
  assert.equal(restored.entries[0].card.name, "Selected squad");
  assert.equal(restored.entries[0].card.crop[1], 95);
  assert.deepEqual(restored.entries[0].original, original);
  assert.notStrictEqual(restored.entries[0].original, original);
});

test("unfinished drafts survive without relaxing normal export validation or persisting preview labels", () => {
  const state = library();
  const card = state.entries[0].card;
  card.name = "   ";
  card.unit[0].abilities[0].name = "";
  card.tags = ["x".repeat(103)];
  card.upgrade[1].weapons[0].replaces = "Unfinished ";
  assert.deepEqual(roundTrip(state), state);
  assert.throws(() => validateProject(card), /Enter a unit name/);
  card.name = "Marine";
  card.tags = [];
  assert.throws(() => validateProject(card), /Enter an ability name/);
});

test("adding the same backup preserves both sets of edits and remaps selected copies in order", () => {
  const state = library([unit("marine"), unit("marine")]);
  const copy = roundTrip(state);
  copy.entries[0].card.name = "Custom";
  const added = addLibrary(state, copy);
  assert.equal(new Set(added.entries.map(row => row.id)).size, 4);
  assert.equal(added.entries[2].card.name, "Custom");
  assert.equal(added.preferences.active, added.entries[3].id);
  assert.deepEqual(added.preferences.selected, [...state.preferences.selected, [added.entries[2].id, 2]]);
  assert.deepEqual(roundTrip(added), added);
  assert.equal(state.entries.length, 2);
  assert.equal(state.preferences.selected.length, 2);
});

test("reject malformed libraries before import, including corruption in a later draft", () => {
  const state = library([unit("marine"), unit("zagara")]);
  for (const corrupt of [
    file => file.version++,
    file => file.drafts.push(file.drafts[0]),
    file => file.drafts[1].card.image = "missing",
    file => file.drafts[1].original.unit = null,
    file => file.drafts[1].card.stats = null,
    file => file.preferences.active = "missing",
    file => file.preferences.selected[0][1] = -5,
    file => file.preferences.selected[0][0] = "missing",
    file => file.preferences.face = "other",
  ]) {
    const file = pack(state);
    corrupt(file);
    assert.throws(() => readLibrary(file));
  }
  assert.throws(() => imageBlob("data:text/plain;base64,SGk="));
  assert.throws(() => imageBlob("data:image/png;base64,??"));
});

test("rapid edits are queued immediately and only the last transaction signals saved", async () => {
  let text = "a";
  const writes = [], statuses = [], finish = [];
  const store = { save(value) {
    writes.push(value);
    return new Promise(resolve => finish.push(resolve));
  }};
  const queue = autosave(store, () => text, status => statuses.push(status));
  queue.schedule();
  assert.deepEqual(writes, ["a"]);
  text = "ab";
  queue.schedule();
  text = "abc";
  queue.schedule();
  const pending = queue.flush();
  assert.deepEqual(writes, ["a", "ab", "abc"]);
  finish[0]();
  finish[1]();
  await Promise.resolve();
  assert.ok(!statuses.includes("saved"));
  finish[2]();
  await pending;
  assert.equal(statuses.at(-1), "saved");
});

test("a failed write reports failure, then allows a subsequent save", async () => {
  const statuses = [];
  let fail = true;
  const store = { save() { if (fail) throw new Error("full"); } };
  const queue = autosave(store, () => ({}), (state, error) => statuses.push(error?.message || state));
  queue.schedule();
  await queue.flush();
  assert.deepEqual(statuses, ["saving", "full"]);
  fail = false;
  queue.schedule();
  await queue.flush();
  assert.equal(statuses.at(-1), "saved");
});
