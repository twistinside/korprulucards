// Selection belongs to each entry so renaming or reordering it keeps the choice.
const key = (text) => text.trim().toLowerCase().replace(/\s+/g, " ");

export const active = (card) => !!card.loadout && card.loadout.enabled !== false;
export const moveToFront = (card) => card.loadout?.moveToFront === true;
export const applying = (card) => moveToFront(card) || card.loadout?.applyWeapons !== false;

export function setFront(card, enabled) {
  // Keep the separate weapon preference for when the user switches back.
  card.loadout = { ...card.loadout, enabled: true, moveToFront: enabled };
}

export function previewFace(card, row) {
  return moveToFront(card) || (row?.weapon && applying(card)) ? "unit" : "upgrade";
}

export function choices(card) {
  const rows = [];
  const weapons = card.unit.flatMap((p) =>
    (p.weapons || []).map((weapon) => ({ weapon, phase: key(p.phase) })),
  );
  for (const phase of card.upgrade) {
    for (const item of phase.weapons || []) {
      // Prefer a matching weapon in this phase. An upgrade can also trade
      // a ranged weapon for a melee profile (or vice versa).
      const candidates = item.replaces
        ? weapons.filter(({ weapon }) =>
            [weapon.name, ...(weapon.aliases || [])].some((name) => key(name) === key(item.replaces)),
          )
        : [];
      const local = candidates.filter((w) => w.phase === key(phase.phase));
      const matches = local.length ? local : candidates;
      const specialist = item.keywords?.some((term) => key(term) === "specialist") ?? false;
      rows.push({
        phase,
        item,
        weapon: true,
        target: matches[0]?.weapon,
        crossPhase: !local.length && candidates.length > 0,
        ambiguous: matches.length > 1,
        specialist,
      });
    }
    for (const item of phase.abilities || []) {
      rows.push({ phase, item, weapon: false });
    }
  }
  return rows;
}

export function setMode(card, enabled) {
  card.loadout = { ...card.loadout, enabled };
}

export function choose(card, row, checked) {
  setMode(card, true);
  if (checked && row.target && !row.specialist) {
    for (const other of choices(card)) {
      if (!other.specialist && other.target === row.target) delete other.item.selected;
    }
  }
  if (checked) row.item.selected = true;
  else delete row.item.selected;
}

export function clearChoices(card) {
  for (const { item } of choices(card)) delete item.selected;
  setMode(card, true);
}

export const phases = ["Any phase", "Movement", "Assault", "Combat"];
const phaseOrder = phases.map(key);
function rank(name) {
  const i = phaseOrder.indexOf(key(name));
  return i < 0 ? phaseOrder.length : i;
}

export function destination(phases, name, kind) {
  const matches = phases.filter((p) => key(p.phase) === key(name));
  if (matches.length) return matches.find((p) => p[kind].length) || matches[0];
  return insertPhase(phases, name);
}

export function insertPhase(phases, name) {
  const panel = { phase: name, weapons: [], abilities: [] };
  const index = phases.findIndex((p) => rank(p.phase) > rank(name));
  phases.splice(index < 0 ? phases.length : index, 0, panel);
  return panel;
}

// Apply substitutions to original slots before adding panels. Using the original targets
// prevents a replacement from accidentally targeting another equipped weapon.
export function arrange(project) {
  const moved = new Set();
  const card = active(project) ? structuredClone(project) : project;
  // Preserve editor field paths when filtering, moving or replacing entries.
  const paths = new Map();
  for (const face of ["unit", "upgrade"]) {
    for (const [i, phase] of card[face].entries()) {
      for (const kind of ["weapons", "abilities"]) {
        phase[kind].forEach((entry, j) => paths.set(entry, [face, i, kind, j].join(".")));
      }
    }
  }
  if (!active(project)) return { card, moved, paths };
  const front = moveToFront(card);
  const occupied = new Map();
  const removed = new Set();
  const additions = [];
  for (const { phase, item, weapon, specialist, target, crossPhase, ambiguous } of choices(card)) {
    if (!weapon || !item.selected || !applying(card)) continue;
    const equipped = { ...item, replaces: "" };
    paths.set(equipped, paths.get(item));
    delete equipped.selected;
    if (!item.replaces || specialist) {
      additions.push([phase.phase, equipped]);
      continue;
    }
    if (!target || ambiguous) {
      const reason = ambiguous ? "Multiple matches for " : "No match for ";
      throw Error(item.name + " — " + reason + item.replaces + ". Check the Replaces field.");
    }
    if (occupied.has(target))
      throw Error(
        "Choose one replacement for " +
          item.replaces +
          " — " +
          occupied.get(target).name +
          " or " +
          item.name +
          ".",
      );
    occupied.set(target, equipped);
    if (crossPhase) {
      removed.add(target);
      additions.push([phase.phase, equipped]);
    }
  }
  delete card.loadout;
  for (const panel of card.unit)
    panel.weapons = panel.weapons.filter((w) => !removed.has(w)).map((w) => occupied.get(w) || w);
  for (const [name, item] of additions) destination(card.unit, name, "weapons").weapons.push(item);
  for (const phase of card.upgrade) {
    for (const kind of ["weapons", "abilities"]) {
      phase[kind] = phase[kind].filter((item) => item.selected);
      for (const item of phase[kind]) delete item.selected;
    }
    if (front && phase.abilities.length) {
      const panel = destination(card.unit, phase.phase, "abilities");
      for (const item of phase.abilities) {
        panel.abilities.push(item);
        moved.add(item);
      }
    }
  }
  card.upgrade = front ? [] : card.upgrade.filter((p) => p.weapons.length || p.abilities.length);
  if (removed.size) card.unit = card.unit.filter((p) => p.weapons.length || p.abilities.length);
  return { card, moved, paths };
}
