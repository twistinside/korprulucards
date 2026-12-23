import { faces } from "./model.mjs";

const paperSizes = { letter: [215.9, 279.4], a4: [210, 297] };
const trimWidth = 162, trimHeight = 107, gap = 18;
const bleed = 3;
const bleedPixels = Math.ceil(bleed * 300 / 25.4);

// Millimetres from the top left, shared by the live preview and PDF. Each
// landscape card is centred on the flip axis of a portrait sheet, so the
// matching back stays in the same row and the artwork stays upright.
export function sheetLayout(paper, cards, sheet, face) {
  const [width, height] = paperSizes[paper];
  const total = Math.ceil(cards.length / 2);
  const x = (width - trimWidth) / 2;
  const top = (height - 2 * trimHeight - gap) / 2;
  const slots = [], lines = [];
  for (const [i, card] of cards.slice(sheet * 2, sheet * 2 + 2).entries()) {
    const y = top + i * (trimHeight + gap);
    slots.push({ card, x: x - bleed, y: y - bleed, w: trimWidth + 2 * bleed, h: trimHeight + 2 * bleed });
    for (const dx of [-1, 1]) {
      for (const dy of [-1, 1]) {
        const cx = dx < 0 ? x : x + trimWidth;
        const cy = dy < 0 ? y : y + trimHeight;
        lines.push([cx + dx * 4, cy, cx + dx * 8, cy], [cx, cy + dy * 4, cx, cy + dy * 8]);
      }
    }
  }
  const side = face === "unit" ? "FRONT" : "BACK";
  const labels = [
    [x, 12, "KORPRULU CARDS"],
    [x + trimWidth - 38, 12, `SHEET ${sheet + 1} OF ${total}    /    ${side}`],
    [x, height - 10, "Print at 100%    /    Double-sided    /    Flip on long edge"],
    [x + trimWidth - 62, height - 10, "50 mm"],
  ];
  const base = height - 11;
  lines.push([x + trimWidth - 50, base, x + trimWidth, base]);
  for (let mm = 0; mm <= 50; mm += 5) {
    const at = x + trimWidth - 50 + mm;
    const tick = mm % 10 ? 0.7 : 1.4;
    lines.push([at, base - tick, at, base + tick]);
  }
  return { width, height, slots, labels, lines };
}

export async function printFace(paint, card, face) {
  try {
    return (await paint(card, face, { bleed: bleedPixels })).canvas;
  } catch (error) {
    const name = card.name.trim() || "Untitled unit";
    throw new Error(`${name} (${face}) — ${error.message}`, { cause: error });
  }
}

export async function sheetPDF(paper, selection, paint, { signal, progress } = {}) {
  if (!selection.length) throw Error("Select at least one card.");
  const cards = structuredClone(selection);
  const { createPDF } = await import("./sheet-pdf.mjs");
  const pdf = createPDF();
  const images = new Map();
  const sheets = Math.ceil(cards.length / 2);
  for (let i = 0; i < sheets; i++) {
    for (const face of faces) {
      signal?.throwIfAborted();
      progress?.(i + 1, sheets, face);
      const page = sheetLayout(paper, cards, i, face);
      for (const slot of page.slots) {
        signal?.throwIfAborted();
        // Copies share image objects even across pages.
        if (!images.has(slot.card)) images.set(slot.card, {});
        const pair = images.get(slot.card);
        pair[face] ??= await pdf.image(await printFace(paint, slot.card, face));
        slot.image = pair[face];
      }
      pdf.page(page);
    }
  }
  signal?.throwIfAborted();
  return pdf.finish();
}
