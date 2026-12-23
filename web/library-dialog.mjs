import { addLibrary, imageBlob, packLibrary, readLibrary } from "./library.mjs";

const $ = selector => document.querySelector(selector);

// Check every uploaded portrait (including originals) before offering to
// replace anything. The regular editor has the same 32 megapixel limit.
async function checkPortraits(portraits) {
  for (const value of Object.values(portraits)) {
    const url = URL.createObjectURL(imageBlob(value));
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (image.naturalWidth * image.naturalHeight > 32000000)
        throw Error("Portrait exceeds 32 megapixels.");
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

export function initLibraryTools({ workspace, downloadBlob, apply, error }) {
  const dialog = $("#libraryDialog"), picker = $("#libraryFile");
  const notice = $("#importNotice"), replace = $("#replaceLibrary");
  const confirmImport = $("#applyLibrary"), cancel = $("#cancelLibrary");
  let incoming, empty, busy = false;

  $("#exportLibrary").onclick = () => {
    try {
      const { entries, preferences } = workspace();
      const backup = packLibrary(entries, preferences);
      const json = new Blob([JSON.stringify(backup)], { type: "application/json" });
      downloadBlob(json, "korprulu-library-" + new Date().toISOString().slice(0, 10) + ".json");
    } catch (e) {
      error("Could not export the library. " + e.message);
    }
  };

  function buttons() {
    replace.disabled = cancel.disabled = busy;
    confirmImport.disabled = busy || !incoming;
    confirmImport.textContent = busy ? "Importing…" : empty ? "Import library" :
      replace.checked ? "Replace library" : "Add copies";
    confirmImport.classList.toggle("danger", replace.checked);
  }
  function showMessage(text) {
    notice.hidden = !text;
    notice.textContent = text;
  }
  replace.onchange = () => {
    showMessage(replace.checked ? "Replacing your library permanently removes your current drafts." : "");
    buttons();
  };
  cancel.onclick = () => dialog.close();
  dialog.oncancel = e => { if (busy) e.preventDefault(); };
  dialog.onclose = () => { incoming = null; };
  confirmImport.onclick = async () => {
    if (!incoming || busy) return;
    if (replace.checked && !confirm("Permanently replace this browser’s drafts and print selections with the backup?")) return;
    busy = true;
    buttons();
    try {
      await apply(empty || replace.checked ? incoming : addLibrary(workspace(), incoming));
      dialog.close();
    } catch (e) {
      showMessage("Import failed. Your current drafts are unchanged. " + e.message);
    } finally {
      busy = false;
      buttons();
    }
  };

  $("#importLibrary").onclick = () => picker.click();
  picker.onchange = async () => {
    const file = picker.files[0];
    picker.value = "";
    if (!file) return;
    try {
      await inspect(JSON.parse(await file.text()));
    } catch (e) {
      error("Could not import library. " + (e instanceof SyntaxError ? "Invalid JSON file." : e.message));
    }
  };
  async function inspect(file) {
    if (dialog.open) return;
    const data = readLibrary(file);
    await checkPortraits(file.portraits);
    const { entries, preferences } = workspace();
    empty = entries.length === 1 && entries[0].blank && !preferences.selected.length &&
      JSON.stringify(entries[0].card) === JSON.stringify(entries[0].original);
    incoming = data;
    const n = data.entries.length;
    const count = n + (n === 1 ? " draft" : " drafts");
    $("#librarySummary").textContent = empty
      ? "Restore " + count + " and the saved print settings from this backup?"
      : "This backup contains " + count + ". Choose Add copies to keep your existing drafts.";
    $("#replaceOption").hidden = empty;
    replace.checked = false;
    showMessage("");
    buttons();
    dialog.showModal();
  }
  return inspect;
}
