import { faces, parse, restoreDraft } from "./model.mjs";

export const format = "korprulu-cards-library";
export const presetKey = card => "preset:" + card.portrait;
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
  byte => byte.toString(16).padStart(2, "0")).join("");

export function draftInfo() {
  const now = Date.now();
  return { id: newId(), createdAt: now, updatedAt: now };
}

// Both the portable file and IndexedDB use the same representation. Keep
// uploaded image bytes outside the two editable documents, including the
// original portrait required by Reset. Built-in artwork stays a preset ID.
export function packLibrary(entries, preferences) {
  const portraits = {};
  const drafts = entries.map(({id, original, card, blank, createdAt, updatedAt}) => {
    const copy = (data, key) => {
      if (!data.image) return data;
      portraits[key] = data.image;
      return { ...data, image: key };
    };
    const base = id + ":original";
    return {
      id, createdAt, updatedAt, blank: !!blank,
      original: copy(original, base),
      card: copy(card, card.image === original.image ? base : id + ":current"),
    };
  });
  return { format, version: 1, ...structuredClone({ drafts, preferences }), portraits };
}

export function readLibrary(file) {
  if (file?.format !== format) throw Error("Choose a Korprulu Cards library backup.");
  if (file.version !== 1) throw Error("Unsupported library version. Check for a newer editor.");
  const { drafts, portraits, preferences } = file;
  if (!Array.isArray(drafts) || !drafts.length || !portraits || typeof portraits !== "object" ||
      Array.isArray(portraits) || !preferences) throw Error("Incomplete library backup.");
  const ids = new Set(), images = new Set();
  const entries = drafts.map((row, index) => {
    try {
      const {id, createdAt, updatedAt, blank} = row;
      if (typeof id !== "string" || !/^[a-f0-9]{32}$/.test(id) || ids.has(id) ||
          !Number.isSafeInteger(createdAt) || !Number.isSafeInteger(updatedAt) || typeof blank !== "boolean")
        throw Error("Invalid draft information.");
      ids.add(id);
      function restore(data) {
        if (data?.image == null) return data;
        const key = data.image;
        if ((key !== id + ":original" && key !== id + ":current") ||
            !Object.hasOwn(portraits, key) || typeof portraits[key] !== "string")
          throw Error("Missing portrait.");
        images.add(key);
        return { ...data, image: portraits[key] };
      }
      return { id, createdAt, updatedAt, blank,
        original: parse(restore(row.original)), card: restoreDraft(restore(row.card)) };
    } catch (error) {
      throw new Error("Draft " + (index + 1) + " — " + error.message, { cause: error });
    }
  });
  if (images.size !== Object.keys(portraits).length) throw Error("Unexpected portrait in library.");
  const {active, face, paper, selected} = preferences;
  if (!ids.has(active) || !faces.includes(face) || !["letter","a4"].includes(paper) ||
      !Array.isArray(selected)) throw Error("Invalid library preferences.");
  const keys = new Set();
  for (const pair of selected) {
    if (!Array.isArray(pair) || pair.length !== 2) throw Error("Invalid print selection.");
    const [key, n] = pair;
    if (typeof key !== "string" || (!ids.has(key) && !/^preset:[\w-]{1,80}$/.test(key)) ||
        keys.has(key) || !Number.isSafeInteger(n) || n < 1 || n > 999)
      throw Error("Invalid print selection.");
    keys.add(key);
  }
  return { entries, preferences: {active, face, paper, selected} };
}

// Adding a backup must never alias existing drafts, even for a backup of this
// same library. Keep the existing sheet order and remap the incoming copies.
export function addLibrary(existing, incoming) {
  const ids = new Map(incoming.entries.map(row => [row.id, newId()]));
  const entries = incoming.entries.map(row => ({ ...row, id: ids.get(row.id) }));
  const selected = new Map(existing.preferences.selected);
  for (const [key, count] of incoming.preferences.selected) {
    const copy = ids.get(key) ?? key;
    if (!selected.has(copy)) selected.set(copy, count);
  }
  return {
    entries: [...existing.entries, ...entries],
    preferences: { ...existing.preferences, active: ids.get(incoming.preferences.active),
      face: incoming.preferences.face, selected: [...selected] },
  };
}

export function imageBlob(url) {
  const [, mime, base64] = /^data:(image\/(?:jpeg|png|webp));base64,([\s\S]+)$/.exec(url) ?? [];
  if (!mime) throw Error("Invalid portrait.");
  const bytes = atob(base64);
  if (bytes.length > 16 * 1024 * 1024) throw Error("Use a portrait under 16 MB.");
  const buffer = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) buffer[i] = bytes.charCodeAt(i);
  return new Blob([buffer], { type: mime });
}

export const dataURL = file => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(reader.result);
  reader.onerror = () => reject(Error("Could not read the file."));
  reader.readAsDataURL(file);
});
