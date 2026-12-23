import { dataURL, format, imageBlob, newId, readLibrary } from "./library.mjs";

const stores = ["drafts", "portraits", "preferences"];

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("korprulu-cards", 1);
    let blocked = false;
    request.onupgradeneeded = () => {
      const db = request.result;
      db.createObjectStore("drafts");
      db.createObjectStore("portraits");
      const prefs = db.createObjectStore("preferences", { keyPath: "revision" });
      prefs.createIndex("workspace", "workspace", { unique: true });
      // Even the first write must match a revision. Otherwise a failed
      // initial save could leave a later incremental write with no base.
      prefs.add({ workspace: "editor", revision: "empty" });
    };
    request.onblocked = () => {
      blocked = true;
      reject(Error("Close other editor tabs and reload to enable local storage."));
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      if (blocked) db.close();
      else resolve(db);
    };
  });
}

function transaction(db, mode, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let failure;
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(failure || tx.error || Error("Local storage transaction failed."));
    try {
      run(...stores.map(name => tx.objectStore(name)));
      // Submit the whole transaction before the input event returns.
      if (mode === "readwrite") tx.commit?.();
    } catch (error) {
      failure = error;
      tx.abort();
    }
  });
}

export async function openStorage() {
  const db = await openDatabase();
  let records, images, metadata;
  await transaction(db, "readonly", (drafts, portraits, prefs) => {
    records = drafts.getAll();
    images = portraits.getAll();
    metadata = prefs.index("workspace").get("editor");
  });
  let initial, library = null;
  const info = metadata.result;
  if (!info) throw Error("Local library information is missing.");
  if (info.revision !== "empty") {
    const rows = new Map(records.result.map(row => [row.id, row]));
    const portraits = {};
    for (const {key, blob} of images.result) portraits[key] = await dataURL(blob);
    initial = {
      format, version: info.version, drafts: info.order.map(id => rows.get(id)),
      preferences: info.preferences, portraits,
    };
    library = readLibrary(initial);
  } else if (records.result.length || images.result.length) {
    throw Error("Local library information is missing.");
  }

  // IndexedDB executes overlapping readwrite transactions in creation order.
  // Enqueue each edit immediately, even if the previous write is unfinished.
  let committed = { file: initial, revision: info.revision };
  let latest = committed;
  function save(file) {
    const base = latest, previous = base.file;
    const old = new Map(previous?.drafts.map(row => [row.id, row]));
    const changed = file.drafts.filter(row => JSON.stringify(old.get(row.id)) !== JSON.stringify(row));
    const preferencesChanged = JSON.stringify(file.preferences) !== JSON.stringify(previous?.preferences);
    const order = file.drafts.map(row => row.id);
    const reordered = order.some((id, i) => previous?.drafts[i]?.id !== id);
    const removed = new Set(old.keys());
    for (const id of order) removed.delete(id);
    const before = previous?.portraits ?? {};
    const added = Object.keys(file.portraits).filter(key => before[key] !== file.portraits[key]);
    const dropped = Object.keys(before).filter(key => !Object.hasOwn(file.portraits, key));
    if (!changed.length && !removed.size && !added.length && !dropped.length && !preferencesChanged && !reordered)
      return base.done;
    const blobs = added.map(key => ({key, blob: imageBlob(file.portraits[key])}));
    const next = { file, revision: newId() };
    // A stale tab or a failed prior write leaves a different revision in
    // the unique workspace slot. The add then aborts the entire transaction.
    next.done = transaction(db, "readwrite", (drafts, portraits, prefs) => {
      prefs.delete(base.revision);
      prefs.add({ workspace: "editor", version: file.version, revision: next.revision, order, preferences: file.preferences });
      for (const id of removed) drafts.delete(id);
      for (const row of changed) drafts.put(row, row.id);
      for (const key of dropped) portraits.delete(key);
      for (const item of blobs) portraits.put(item, item.key);
    }).then(() => {
      committed = next;
    }, async error => {
      if (latest === next) latest = committed;
      await base.done; // Report the cause of a failed earlier write.
      if (error.name === "ConstraintError") throw Error("Another tab saved changes. Reload after backing up this tab.");
      throw error;
    });
    latest = next;
    return next.done;
  }
  return { library, save };
}

// Announce a save only after the latest edit has committed.
export function autosave(store, snapshot, status) {
  let generation = 0, saving;
  function schedule() {
    if (!store) return;
    status("saving");
    saving = commit(++generation);
  }
  async function commit(id) {
    try {
      await store.save(snapshot());
      if (id === generation) status("saved");
    } catch (error) {
      if (id === generation) status("failed", error);
    }
  }
  return { schedule, flush: () => saving };
}
