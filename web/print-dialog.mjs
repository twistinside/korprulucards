import { paintCard } from "./browser.mjs";
import { printFace, sheetLayout, sheetPDF } from "./sheets.mjs";

const $ = (selector) => document.querySelector(selector);
const plural = (n, word) => n + " " + word + (n === 1 ? "" : "s");

async function preview(canvas, layout, face, stale) {
  // Paint offscreen so a slow portrait decode cannot replace a newer sheet.
  const page = document.createElement("canvas");
  page.width = Math.round(layout.width * 5);
  page.height = Math.round(layout.height * 5);
  const ctx = page.getContext("2d");
  ctx.scale(5, 5);
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.imageSmoothingQuality = "high";
  for (const { card, x, y, w, h } of layout.slots) {
    const image = await printFace(paintCard, card, face);
    if (stale()) return;
    ctx.drawImage(image, x, y, w, h);
  }
  ctx.fillStyle = "#444";
  ctx.font = "2.82px Helvetica, Arial, sans-serif";
  for (const [x, y, text] of layout.labels) ctx.fillText(text, x, y);
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  for (const [x, y, x2, y2] of layout.lines) {
    ctx.moveTo(x, y);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
  canvas.width = page.width;
  canvas.height = page.height;
  canvas.getContext("2d").drawImage(page, 0, 0);
  canvas.setAttribute("aria-label", layout.labels[1][2] + " · " + layout.slots.map(s => s.card.name).join(", "));
  canvas.hidden = false;
}

export function initPrintSheets({ sources, portrait, downloadBlob }) {
  const dialog = $("#printDialog"), list = $("#printList"), paper = $("#printPaper");
  const search = $("#printSearch"), bulk = $("#printBulk"), save = $("#saveSheets");
  const canvas = $("#sheetPreview"), message = $("#sheetMessage"), error = $("#sheetError");
  // Key by object identity. Two drafts of the same unit can have different
  // loadouts, different portraits and even the same name.
  const selected = new Map();
  let groups, entries, source, cards, job, revision = 0, sheet = 0, face = "unit";

  const summary = () => plural(cards.length, "card") + " · " + plural(Math.ceil(cards.length / 2), "sheet");

  async function showSheet() {
    const id = ++revision;
    const count = Math.ceil(cards.length / 2);
    sheet = Math.max(0, Math.min(count - 1, sheet));
    $("#sheetIndex").textContent = count ? `Sheet ${sheet + 1} / ${count}` : "No sheets";
    $("#prevSheet").disabled = !sheet;
    $("#nextSheet").disabled = sheet + 1 >= count;
    for (const button of dialog.querySelectorAll("[data-proof]")) {
      button.setAttribute("aria-pressed", button.dataset.proof === face);
      button.disabled = !count;
    }
    message.hidden = !!count;
    message.textContent = "Select a card to preview your sheet.";
    if (!count) {
      canvas.hidden = true;
      return;
    }
    try {
      const layout = sheetLayout(paper.value, cards, sheet, face);
      await preview(canvas, layout, face, () => id !== revision);
    } catch (e) {
      if (id !== revision) return;
      canvas.hidden = true;
      message.hidden = false;
      message.textContent = e.message;
    }
  }

  function update(focus) {
    cards = Array.from(selected, ([key, quantity]) => Array(quantity).fill(entries.get(key).card)).flat();
    if (focus) sheet = Math.floor(cards.lastIndexOf(entries.get(focus).card) / 2);
    $("#printSelectedCount").textContent = selected.size;
    $("#printCount").textContent = summary();
    save.disabled = !cards.length;
    error.hidden = true;
    showSheet();
  }

  function showList() {
    const query = search.value.trim().toLowerCase();
    const items = source === "selected" ? Array.from(selected.keys(), key => entries.get(key)) : groups[source];
    const visible = items.filter(({name, detail}) => (name + " " + detail).toLowerCase().includes(query));
    list.replaceChildren();
    bulk.disabled = !visible.length;
    const clear = source === "selected";
    bulk.textContent = clear ? "Clear" : "Select all";
    bulk.onclick = () => {
      for (const {key} of visible) {
        if (clear) selected.delete(key);
        else if (!selected.has(key)) selected.set(key, 1);
      }
      sheet = 0;
      showList();
      update();
    };
    if (!visible.length) list.textContent = query ? "No matching cards." : "No cards selected.";
    for (const {key, thumb, name, detail} of visible) {
      const row = $("#printRow").content.firstElementChild.cloneNode(true);
      const box = row.querySelector("input"), copies = row.querySelector(".copies");
      const less = row.querySelector(".less"), more = row.querySelector(".more");
      const image = portrait(name, thumb);
      if (thumb) image.loading = "lazy";
      box.after(image);
      row.querySelector("strong").textContent = name;
      row.querySelector("strong").title = name;
      row.querySelector("small").textContent = detail;
      less.setAttribute("aria-label", "Fewer copies of " + name);
      more.setAttribute("aria-label", "More copies of " + name);
      function sync() {
        const n = selected.get(key) || 0;
        box.checked = !!n;
        copies.hidden = !n;
        less.disabled = n <= 1;
        copies.querySelector("span").textContent = n;
      }
      function change(n) {
        if (n) selected.set(key, n);
        else selected.delete(key);
        if (clear && !n) showList();
        else sync();
        update(n ? key : null);
      }
      box.onchange = () => change(box.checked ? 1 : 0);
      less.onclick = () => change(selected.get(key) - 1);
      more.onclick = () => change(selected.get(key) + 1);
      sync();
      list.append(row);
    }
  }

  function switchSource(name) {
    source = name;
    for (const button of dialog.querySelectorAll("[data-source]"))
      button.setAttribute("aria-pressed", button.dataset.source === source);
    search.value = "";
    showList();
    list.scrollTop = 0;
  }

  $("#printSheets").onclick = () => {
    groups = sources();
    entries = new Map([...groups.drafts, ...groups.presets].map(entry => [entry.key, entry]));
    for (const key of selected.keys()) if (!entries.has(key)) selected.delete(key);
    const resume = selected.size > 0;
    if (!selected.size && groups.current) selected.set(groups.current, 1);
    sheet = 0;
    face = "unit";
    switchSource(resume ? "selected" : groups.current ? "drafts" : "presets");
    update();
    dialog.showModal();
  };
  for (const button of dialog.querySelectorAll("[data-source]"))
    button.onclick = () => switchSource(button.dataset.source);
  for (const button of dialog.querySelectorAll("[data-proof]"))
    button.onclick = () => { face = button.dataset.proof; showSheet(); };
  search.oninput = () => { showList(); list.scrollTop = 0; };
  paper.onchange = showSheet;
  $("#prevSheet").onclick = () => { sheet--; showSheet(); };
  $("#nextSheet").onclick = () => { sheet++; showSheet(); };
  $("#closePrint").onclick = () => dialog.close();
  dialog.onclose = () => {
    revision++;
    job?.abort();
    list.replaceChildren();
    bulk.onclick = null;
    entries = groups = cards = null;
    canvas.hidden = true;
  };

  save.onclick = async () => {
    if (job) return;
    job = new AbortController();
    const { signal } = job;
    const count = $("#printCount");
    error.hidden = true;
    save.disabled = paper.disabled = $(".printBody").inert = true;
    save.textContent = "Preparing…";
    try {
      const pdf = await sheetPDF(paper.value, cards, paintCard, {
        signal,
        progress(i, total, side) {
          count.textContent = `Sheet ${i} of ${total} · ${side === "unit" ? "Front" : "Back"}`;
        },
      });
      if (!signal.aborted) downloadBlob(pdf, "korprulu-cards-" + paper.value + ".pdf");
    } catch (e) {
      if (!signal.aborted) {
        error.hidden = false;
        error.textContent = e.message;
      }
    } finally {
      job = null;
      save.disabled = paper.disabled = $(".printBody").inert = false;
      save.textContent = "Download PDF";
      if (dialog.open) {
        count.textContent = summary();
        save.disabled = !cards.length;
      }
    }
  };
}
