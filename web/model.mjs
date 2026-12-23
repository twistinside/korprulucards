import Ajv2020 from "ajv/dist/2020.js";
import schema from "../unit.schema.json" with { type: "json" };
import legacy from "../data/legacy.json" with { type: "json" };

const validate = new Ajv2020({ allowUnionTypes: true, ownProperties: true }).compile(schema);
// A draft can be mid-keystroke. Allow empty names and partially entered
// comma-separated lists here only. Imports and rendering keep the unit schema.
let draftValidator;
function validateEdit(input) {
  if (!draftValidator) {
    const draft = structuredClone(schema);
    delete draft.$defs.name.pattern;
    draft.$defs.list.maxItems = fieldLimit("tags");
    draft.$defs.list.items = { type: "string", maxLength: fieldLimit("tags") };
    draftValidator = new Ajv2020({ allowUnionTypes: true, ownProperties: true }).compile(draft);
  }
  return draftValidator(input);
}

const visibleName = new RegExp(schema.$defs.name.pattern, "u");
export const hasName = (text) => visibleName.test(text);
export const faces = ["unit", "upgrade"];
export const weaponStats = ["range", "target", "roa", "hit", "surgeType", "surgeDice", "damage"];
export const stats = Object.keys(schema.properties.stats.properties);

// Keep form limits in sync with imported projects. Lists are edited as
// comma-separated text, with individual items checked by the schema.
export function fieldLimit(path) {
  const leaf = path.split(".").at(-1);
  const defs = schema.$defs;
  if (leaf === "text") return defs.text.maxLength;
  if (["tags", "aliases", "keywords"].includes(leaf))
    return defs.list.maxItems * (defs.label.maxLength + 2) - 2;
  if (
    path.startsWith("stats.") ||
    path.startsWith("supply.") ||
    ["base", "cost", ...weaponStats].includes(leaf)
  )
    return defs.value.maxLength;
  return ["name", "phase", "faction"].includes(leaf) ? defs.name.maxLength : defs.label.maxLength;
}

// Both form-created entries and JSON imports start with these defaults.
export function normalizeEntry(kind, item, editing = false) {
  if (kind === "weapons") {
    for (const key of weaponStats) item[key] ??= "-";
    item.keywords ??= [];
    item.replaces ??= "";
    if (!editing) item.replaces = item.replaces.trim();
  } else {
    item.type ??= "PASSIVE";
    item.cost ??= "";
    item.orders ??= [];
  }
  return item;
}

export function validateProject(input) {
  if (!validate(input)) {
    const error = validate.errors[0];
    const path = error.instancePath.slice(1).replaceAll("/", ".") || "Unit JSON";
    const field = error.keyword === "maxLength" ? path.replace(/\.\d+$/, "") : path;
    const detail = error.params.additionalProperty || error.params.allowedValue || "";
    let message = [path, error.message, detail].filter(Boolean).join(" ");
    if (path === "combat") message = "Choose a combat indicator from 1 to 5 or leave it blank.";
    if (error.keyword === "pattern" && /(^|\.)(name|faction|phase)$/.test(path)) {
      const name =
        path === "name"
          ? "unit"
          : path.includes(".abilities.")
            ? "ability"
            : path.includes(".weapons.")
              ? "weapon"
              : path.split(".").at(-1);
      message = "Enter " + (name === "ability" ? "an " : "a ") + name + " name.";
    }
    if (error.keyword === "maxLength")
      message =
        "Use up to " +
        error.params.limit +
        " characters for " +
        (field === path ? path : "each item in " + field) +
        ".";
    if (error.keyword === "maxItems")
      message = "Use up to " + error.params.limit + " items for " + path + ".";
    throw Object.assign(Error(message), { field });
  }
}

function trimFields(item, keys) {
  for (const key of keys) if (typeof item[key] === "string") item[key] = item[key].trim();
}

export function parse(input) {
  validateProject(input);
  return normalize(input, false);
}

export function restoreDraft(input) {
  if (!validateEdit(input)) throw Error("Invalid saved draft.");
  return normalize(input, true);
}

function normalize(input, editing) {
  const card = structuredClone(input);
  for (const key of ["subfaction", "trait", "base", "role", "slot"]) card[key] ??= "";
  if (!editing) trimFields(card, ["name", "faction", "subfaction", "trait", "base", "role", "slot"]);
  for (const key of stats) {
    if (key !== "shield" || card.faction.toUpperCase() === "PROTOSS") card.stats[key] ??= "-";
  }
  if (!editing) trimFields(card.stats, stats);
  card.combat ??= null;
  for (const key of ["supply", "tags", "upgrade"]) card[key] ??= [];
  const cleanList = (list) => editing ? list : list.map((entry) => entry.trim()).filter(hasName);
  card.tags = cleanList(card.tags);
  if (!editing) for (const tier of card.supply) trimFields(tier, ["supply", "models"]);
  for (const face of faces) {
    for (const phase of card[face]) {
      if (!editing) phase.phase = phase.phase.trim();
      phase.weapons ??= [];
      phase.abilities ??= [];
      for (const w of phase.weapons) {
        normalizeEntry("weapons", w, editing);
        if (!editing) trimFields(w, ["name", ...weaponStats]);
        w.keywords = cleanList(w.keywords);
        if (w.aliases) w.aliases = cleanList(w.aliases);
      }
      for (const a of phase.abilities) {
        normalizeEntry("abilities", a);
        if (!editing) trimFields(a, ["name", "type", "cost"]);
        if (!editing) for (const order of a.orders) trimFields(order, ["cost"]);
      }
      if ([...phase.weapons, ...phase.abilities].some((entry) => "selected" in entry)) {
        if (face === "unit") throw Error("Use selected only on upgrade entries.");
        card.loadout ??= {};
      }
    }
  }
  return card;
}

// Stable display strings are independent of object order, choice state and optional metadata.
export function flatten(card) {
  const fields = {};
  function walk(path, value) {
    if (/\.(aliases|selected|phase)$/.test(path)) return;
    if (path === "tags" || path.endsWith(".keywords")) {
      fields[path] = value.join(", ") || (path === "tags" ? "" : "-");
    } else if (value && typeof value === "object") {
      for (const [k, v] of Object.entries(value)) walk(path ? path + "." + k : k, v);
    } else {
      if (value === "" && (/\.(replaces|cost)$/.test(path) || ["subfaction", "trait", "slot"].includes(path)))
        return;
      let text = String(value);
      if (path.includes(".abilities.") && path.endsWith(".name")) text = text.replace(/:+$/, "") + ":";
      if (path.includes(".orders.") && path.endsWith(".text")) text = ": " + text;
      fields[path] = text.trim().replace(/\s+/g, " ");
    }
  }
  for (const [key, value] of Object.entries(card)) {
    if (!["version", "$schema", "sheet", "combat", "image", "portrait", "crop", "loadout"].includes(key))
      walk(key, value);
  }
  return fields;
}

export function readProject(input, catalog) {
  if (!Number.isInteger(input?.unit)) return parse(input);
  const record = legacy[input.unit];
  const source = record && catalog.find((c) => c.portrait === record.id);
  const { values } = input;
  if (!source || !values || Object.keys(values).length !== Object.keys(record.keys).length)
    throw Error("Invalid or incomplete legacy project.");
  const card = parse(source);
  for (const [path, key] of Object.entries(record.keys)) {
    let text = values[key];
    if (typeof text !== "string") throw Error("Missing legacy field " + key);
    const steps = path.split(".");
    const leaf = steps.pop();
    const parent = steps.reduce((o, k) => o[k], card);
    if (leaf === "tags" || leaf === "keywords")
      text = text === "-" ? [] : text.split(",").map((t) => t.trim());
    else if (leaf === "name" && path.includes(".abilities.")) text = text.replace(/:$/, "");
    else if (leaf === "text" && path.includes(".orders.")) text = text.replace(/^: /, "");
    parent[leaf] = text;
  }
  return parse({ ...card, image: input.image ?? null, crop: input.crop ?? [50, 50, 1] });
}
