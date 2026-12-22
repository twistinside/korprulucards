import { weaponStats } from "./model.mjs";
import { plate, polygon, width } from "./type.mjs";
import { stamp } from "./print.mjs";

const badgeColors = new Map([
  ["PASSIVE", "#ca291e"],
  ["ACTIVE", "#288dc4"],
  ["REACTION", "#db7e0e"],
]);
const columns = [271, 59, 118, 59, 59, 142, 83, 59, 473];
const headings = ["NAME", "RNG", "Target", "RoA", "Hit", "Surge type", "S Dice", "Dmg", "Keyword"];
const nominal = (7 * 300) / 72;

function tokens(block, mask) {
  const result = [];
  function add(text, font, color) {
    result.push({ pieces: [{ text, font }], em: width(text, font), color });
  }
  if (block.name) {
    for (const part of (block.name.trim().replace(/:+$/, "").toUpperCase() + ":").split(/\s+/))
      add(part, "heavy");
  }
  const kind = block.type?.toUpperCase();
  if (kind) add(kind, "black", badgeColors.get(kind) || "#525c6a");
  if (block.cost !== undefined && block.cost !== "") add(String(block.cost), "black", "#319736");
  const flags = mask(block.text);
  for (const m of block.text.matchAll(/\S+/g)) {
    const pieces = [];
    let i = m.index;
    for (const ch of m[0]) {
      const font = flags[i] ? "bold" : "regular";
      if (pieces.at(-1)?.font === font) pieces.at(-1).text += ch;
      else pieces.push({ text: ch, font });
      i += ch.length;
    }
    const em = pieces.reduce((total, p) => total + width(p.text, p.font), 0);
    result.push({ pieces, em });
  }
  return result;
}

function tableLine(weapon, size, back) {
  const data = [
    weapon.name,
    ...weaponStats.map((k) => String(weapon[k])),
    weapon.keywords.join(", ") || "-",
  ];
  const cells = [];
  for (const [i, text] of data.entries()) {
    const font = i === 0 ? "heavy" : i === 8 ? "bold" : "regular";
    const limit = (columns[i] - 12) / size;
    const lines = [];
    for (const word of text.split(/\s+/)) {
      if (width(word, font) > limit) return;
      if (lines.length && width(lines.at(-1) + " " + word, font) <= limit)
        lines[lines.length - 1] += " " + word;
      else lines.push(word);
    }
    if (!i && back && weapon.replaces) lines.push("↑ FOR " + weapon.replaces);
    cells.push({ lines, font });
  }
  return { cells, height: Math.max(...cells.map((c) => c.lines.length)) * (size + 5) + 13 };
}

function table(phase, part, size, back) {
  if (!phase.weapons.length) return [];
  const head = part.head || {
    heading: true,
    height: 47,
    cells: headings.map((h) => ({ lines: [h], font: "bold" })),
  };
  const rows = [head];
  for (const [i, w] of phase.weapons.entries()) {
    const native = part.rows?.[i];
    const fits = !native?.patch || width(native.patch.text) * size <= columns[native.patch.index] - 10;
    const row = native && fits ? native : tableLine(w, size, back);
    if (!row) return;
    rows.push(row);
  }
  return rows;
}

function planPanel(panel, size, keep, back) {
  const { region, banner, blocks, phase } = panel;
  if (keep && region) return { height: region.bottom - region.top, retained: true };
  const left = banner?.left ?? (phase.phase.toLowerCase() === "any phase" ? 418 : 493);
  let title = phase.phase.toUpperCase();
  if (!title.endsWith("PHASE")) title += " PHASE";
  const end =
    banner?.end ?? Math.min(1380, left + Math.ceil(width(title, "black") * 32) + 74 + (back ? 182 : 0));
  const rows = table(phase, panel, size, back);
  if (!rows) return;
  const leading = Math.round(size * 1.18);
  let y = rows.length ? rows.reduce((sum, row) => sum + row.height, 68) : 10;
  const paragraphs = [];
  for (const [i, block] of blocks.entries()) {
    const { words, order, upgraded } = block;
    const start = y;
    const inset = left + 27 + (order ? 34 : 0);
    const first = !i && !rows.length ? end + 13 : inset;
    let x = first + (upgraded && !order ? size : 0);
    const line = [];
    for (const [n, word] of words.entries()) {
      const pt = word.color ? (size * 6) / 7 : size;
      const w = word.em * pt + (word.color ? 10 : 0);
      let required = w;
      if (n === words.length - 4 && !words.slice(n).some((t) => t.color)) {
        const tail = words.slice(n).reduce((sum, t) => sum + t.em, 3 * 0.215) * size;
        if (tail < 400) required = tail;
      }
      if (x + required > 1826) {
        x = inset;
        y = Math.max(y + leading, 47);
      }
      if (x + w > 1826) return;
      line.push({ x, y, pt, w, word });
      x += w + size * (word.color ? 0.31 : 0.215);
    }
    y = Math.max(y + leading, 47);
    paragraphs.push({ start, end: y, first, upgraded, order, line });
    y += upgraded || back ? 11 : 7;
  }
  const height = Math.max(60, Math.ceil(y + (blocks.length ? 6 : 16)));
  return { height, left, end, title, rows, paragraphs };
}

// Prefer untouched panels and full-size type. Try tighter gaps and rewrapping
// before shrinking text. An overflow must never silently discard the last phase.
function measure(panels, back) {
  for (const size of [nominal, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18]) {
    for (const [keep, gap] of [
      [true, 24],
      [true, 12],
      [false, 12],
    ]) {
      let top = 184;
      const plan = [];
      for (const panel of panels) {
        const entry = planPanel(panel, size, keep, back);
        if (!entry || top + entry.height > 1134) break;
        plan.push({ ...entry, top, panel });
        top += entry.height + gap;
      }
      if (plan.length === panels.length) return { size, plan };
    }
  }
  throw Error(
    "This face is too dense. Shorten the text, deselect an upgrade or move a phase to the other face.",
  );
}

function drawTable(ctx, type, rows, y, size, back) {
  for (const [index, row] of rows.entries()) {
    let x = 522;
    if (row.image) {
      stamp(ctx, row.image, row.rect, x, y);
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      if (row.erase) {
        // Cover just the second line in the name cell. Other columns can wrap.
        const [l, t] = row.rect;
        ctx.drawImage(row.image, l + 4, t + 4, 1, 1, x + 2, y + 47, 268, row.height - 48);
      }
      if (row.patch) {
        const { index, text } = row.patch;
        const offset = columns.slice(0, index).reduce((a, b) => a + b);
        const w = columns[index];
        const [l, t] = row.rect;
        ctx.drawImage(row.image, l + offset + 5, t + 4, 1, 1, x + offset + 2, y + 2, w - 4, row.height - 4);
        type.label(ctx, text, x + offset + 3, y + 33, w - 6, nominal, "regular", "#000", true);
      }
      ctx.restore();
    } else {
      const color = row.heading ? "#706f6f" : back || index % 2 === 0 ? "#dadad9" : "#ececec";
      row.cells.forEach(({ lines, font }, i) => {
        const w = columns[i];
        ctx.fillStyle = color;
        ctx.fillRect(x, y, w - 2, row.height - 1);
        lines.forEach((line, n) => {
          const pt = n && !i && line.startsWith("↑") ? size * 0.8 : size;
          type.label(
            ctx,
            line,
            x + 6,
            y + 9 + size * 0.85 + n * (size + 5),
            w - 13,
            pt,
            font,
            row.heading ? "#fff" : "#070707",
            i > 0 && i < 8,
          );
        });
        x += w;
      });
    }
    y += row.height;
  }
}

function drawParagraph(ctx, type, paragraph, top, left, size, accent, back) {
  const { upgraded, order, start, end, first, line } = paragraph;
  if (upgraded || back) {
    plate(ctx, left + 11, top + start - 3, 1839, top + end + 3, back ? "#dadad9" : "#e4e5e5", 12);
    if (upgraded && !order) {
      const arrow = [
        [0, 0.34],
        [0.36, 0],
        [0.72, 0.34],
        [0.55, 0.34],
        [0.55, 0.8],
        [0.17, 0.8],
        [0.17, 0.34],
      ];
      polygon(
        ctx,
        arrow.map(([u, v]) => [first + u * size, top + start + size * (v + 0.15)]),
        accent,
      );
    }
  }
  for (const item of line) {
    const { word, pt, w } = item;
    let x = item.x,
      y = top + item.y + size * 0.86;
    if (word.color) {
      plate(ctx, x, top + item.y + 1, x + w, y + 5, word.color, 5);
      x += 5;
      y--;
    }
    for (const { text, font } of word.pieces) {
      type.draw(ctx, text, x, y, pt, font, word.color ? "#fff" : "#060606");
      x += width(text, font) * pt;
    }
  }
}

function drawPanel(ctx, type, entry, size, color, back) {
  const { top, height, panel, left, end, title, rows, paragraphs } = entry;
  const { region, banner, ink } = panel;
  if (entry.retained) {
    const [x, y, w] = region.rect;
    const from = Math.max(y, region.top - 1);
    stamp(ctx, ink, [x, from, w, region.bottom - from + 1], x, top + from - region.top);
    return;
  }
  const accent = banner?.accent || color;
  plate(ctx, left + 2, top + 2, 1853, top + height - 2, "#fff", 33, accent);
  drawTable(ctx, type, rows, top + 58, size, back);
  for (const p of paragraphs) drawParagraph(ctx, type, p, top, left, size, accent, back);
  if (banner) {
    ctx.save();
    const w = end - left;
    ctx.beginPath();
    ctx.moveTo(left, top + 12);
    ctx.lineTo(left + 12, top);
    ctx.lineTo(end, top);
    ctx.lineTo(end, top + 35);
    ctx.lineTo(end - 12, top + 47);
    ctx.lineTo(left, top + 47);
    ctx.closePath();
    ctx.clip();
    stamp(ctx, panel.bannerInk || ink, [left, banner.top, w, 47], left, top);
    ctx.restore();
  } else {
    const r = back ? end - 182 : end;
    plate(ctx, left, top, r, top + 47, accent, 12);
    polygon(
      ctx,
      [
        [left + 16, top + 24],
        [left + 30, top + 10],
        [left + 44, top + 24],
        [left + 30, top + 38],
      ],
      "#fff",
    );
    type.label(ctx, title, left + 54, top + 35, r - left - 64, 32, "black", "#fff");
    if (back) {
      plate(ctx, r, top, end, top + 47, "#34373b", 12);
      type.label(ctx, "↑ UPGRADE", r + 6, top + 35, 166, 31, "black", "#fff", true);
    }
  }
}

export function body(ctx, type, phases, stock, mask, moved, back, accent) {
  if (stock?.exact) {
    for (const { ink, region } of stock.parts) stamp(ctx, ink, region.rect);
    return nominal;
  }
  const panels = phases.map((phase, i) => {
    const blocks = [];
    for (const ability of phase.abilities) {
      for (const block of [ability, ...ability.orders])
        blocks.push({ words: tokens(block, mask), order: block !== ability, upgraded: moved.has(ability) });
    }
    return { phase, blocks, ...stock?.parts[i] };
  });
  const { size, plan } = measure(panels, back);
  for (const entry of plan) drawPanel(ctx, type, entry, size, accent, back);
  return size;
}
