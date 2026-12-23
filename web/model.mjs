import Ajv2020 from "ajv/dist/2020.js";
import schema from "../unit.schema.json" with { type: "json" };
import legacy from "../data/legacy.json" with { type: "json" };

const validate = new Ajv2020({ allowUnionTypes: true, ownProperties: true }).compile(schema);
export const faces = ["unit", "upgrade"];
export const weaponStats = ["range", "target", "roa", "hit", "surgeType", "surgeDice", "damage"];
export const stats = Object.keys(schema.properties.stats.properties);

// Both form-created entries and JSON imports start with these defaults.
export function normalizeEntry(kind, item) {
  if (kind === "weapons") {
    for (const key of weaponStats) item[key] ??= "-";
    item.keywords ??= [];
    item.replaces ??= "";
  } else {
    item.type ??= "PASSIVE";
    item.cost ??= "";
    item.orders ??= [];
  }
  return item;
}

export function parse(input) {
  if (!validate(input)) {
    const error = validate.errors[0];
    const path = error.instancePath.slice(1).replaceAll("/", ".") || "Unit JSON";
    const detail = error.params.additionalProperty || error.params.allowedValue || "";
    throw Error([path, error.message, detail].filter(Boolean).join(" "));
  }
  const card = structuredClone(input);
  for (const key of stats) {
    if (key !== "shield" || card.faction.toUpperCase() === "PROTOSS") card.stats[key] ??= "-";
  }
  for (const key of ["subfaction", "trait", "base", "role", "slot"]) card[key] ??= "";
  card.combat ??= null;
  for (const key of ["supply", "tags", "upgrade"]) card[key] ??= [];
  for (const face of faces) {
    for (const phase of card[face]) {
      phase.weapons ??= [];
      phase.abilities ??= [];
      for (const w of phase.weapons) normalizeEntry("weapons", w);
      for (const a of phase.abilities) normalizeEntry("abilities", a);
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
    if (!["version", "$schema", "combat", "image", "portrait", "crop", "loadout"].includes(key))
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
