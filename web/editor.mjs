import { parse, normalizeEntry } from "./model.mjs";
import { active, destination, insertPhase, setMode } from "./loadout.mjs";

export function newUnit(faction = "TERRAN") {
  return parse({
    version: 1,
    name: "NEW UNIT",
    faction,
    stats: {},
    supply: [{ models: "1", supply: "1" }],
    unit: [],
  });
}

export function setFaction(card, faction) {
  if (card.faction.toUpperCase() === "PROTOSS" && card.stats.shield === "-") delete card.stats.shield;
  card.faction = faction;
  if (faction.toUpperCase() === "PROTOSS") card.stats.shield ??= "-";
}

export function addEntry(card, side, kind, name = kind === "abilities" ? "Any phase" : "Assault") {
  const item = normalizeEntry(
    kind,
    kind === "abilities" ? { name: "New ability", text: "" } : { name: "New weapon" },
  );
  const phase = destination(card[side], name, kind);
  if (phase[kind].length >= 16) throw Error("This phase already has 16 entries of that type.");
  if (card[side].length > 12) {
    card[side].splice(card[side].indexOf(phase), 1);
    throw Error("This face already has 12 phases.");
  }
  phase[kind].push(item);
  // Edit the complete upgrade face without losing previous selections.
  if (side === "upgrade" && active(card)) setMode(card, false);
  return { side, phase, kind, item };
}

export const entryPath = (card, { side, phase, kind, item }) =>
  [side, card[side].indexOf(phase), kind, phase[kind].indexOf(item)].join(".");

export function removeEntry(card, { side, phase, kind, item }) {
  const list = phase[kind];
  list.splice(list.indexOf(item), 1);
  if (!phase.abilities.length && !phase.weapons.length) card[side].splice(card[side].indexOf(phase), 1);
  if (side === "upgrade" && !card.upgrade.length) delete card.loadout;
}

export function changePhase(card, entry, target) {
  const { side, phase, kind, item } = entry;
  if (phase === target) return entry;
  // Existing phases are passed by identity because two panels can have the same title.
  if (typeof target === "string") {
    if (card[side].length >= 12 && phase.abilities.length + phase.weapons.length > 1)
      throw Error("This face already has 12 phases.");
    target = insertPhase(card[side], target);
  }
  if (target[kind].length >= 16) throw Error("This phase already has 16 entries of that type.");
  target[kind].push(item);
  removeEntry(card, entry);
  return { ...entry, phase: target };
}
