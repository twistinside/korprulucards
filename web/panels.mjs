import { weaponStats } from "./model.mjs";
import { plate, polygon, width } from "./type.mjs";

import { abilityGroups, layoutAbilities, drawAbilities } from "./abilities.mjs";
import { bannerFor, drawBanner } from "./banner.mjs";

const columns = [271, 59, 118, 59, 59, 142, 83, 59, 473];
const weaponKeys = ["name", ...weaponStats, "keywords"];
const headings = ["NAME", "RNG", "Target", "RoA", "Hit", "Surge type", "S Dice", "Dmg", "Keyword"];
const nominal = (7 * 300) / 72;

const insetFor = (i, back) => (!i && back ? 12 : 6);
const lineBaseline = (n, size) => 9 + size * 0.85 + n * (size + 5);

function cellLines(text, font, limit) {
  const lines = [];
  for (const word of text.split(/\s+/)) {
    // Single tokens such as a range or dice value fit locally in their cell.
    if (lines.length && width(lines.at(-1) + " " + word, font) <= limit)
      lines[lines.length - 1] += " " + word;
    else lines.push(word);
  }
  return lines;
}

function tableLine(weapon, size, back) {
  const data = [weapon.name, ...weaponStats.map((k) => String(weapon[k])), weapon.keywords.join(", ") || "-"];
  const cells = [];
  const replaces = back && weapon.replaces;
  for (const [i, text] of data.entries()) {
    const font = i === 0 ? "heavy" : i === 8 ? "bold" : "regular";
    const limit = (columns[i] - 2 * insetFor(i, back)) / size;
    cells.push({ lines: cellLines(text, font, limit), font });
  }
  const nameLines = cells[0].lines.length;
  let note = null;
  if (replaces) {
    // Allow modest compression on short replacements, then wrap at a word
    // boundary. Leave room for the arrow and the FOR prefix.
    const em = (size * 6) / 7;
    const available = (columns[0] - 2 * insetFor(0, back) - 1) / em - 2.7;
    note = {
      target: replaces,
      lines: cellLines(replaces, "bold", available / 0.86),
      baseline: Math.round(lineBaseline(nameLines, size)),
      leading: em,
    };
  }
  const extra = note ? size + 5 + (note.lines.length - 1) * note.leading : 0;
  const content = Math.max(...cells.map((cell, i) => cell.lines.length * (size + 5) + (i ? 0 : extra)));
  return { cells, note, height: Math.round(content + 13) };
}

function table(phase, size, back) {
  if (!phase.weapons.length) return [];
  const head = {
    heading: true,
    height: Math.round(size + 18),
    cells: headings.map((h) => ({ lines: [h], font: "bold" })),
  };
  const rows = [head];
  for (const w of phase.weapons) rows.push(tableLine(w, size, back));
  return rows;
}

// The printed 6 pt marker is a solid square arrow with a half-width stem.
// Reserve its space independently so long weapon names never squash the icon.
function drawReplacement(ctx, type, note, x, top, limit, field) {
  const { lines, leading: em } = note;
  const baseline = top + note.baseline;
  const ink = "#000";
  const center = x + 0.445 * em;
  const half = 0.36 * em;
  const mid = baseline - half;
  polygon(
    ctx,
    [
      [center, mid - half],
      [center + half, mid],
      [center + half / 2, mid],
      [center + half / 2, baseline],
      [center - half / 2, baseline],
      [center - half / 2, mid],
      [center - half, mid],
    ],
    ink,
  );
  const prefix = x + 1.09 * em;
  const tight = prefix + (1.61 + width(lines[0], "bold")) * em > x + limit;
  const start = prefix + (tight ? 1.45 : 1.61) * em;
  type.label(ctx, "FOR", prefix, baseline, (tight ? 1.33 : 1.41) * em, em, "regular", ink, false, true, {
    minScaleX: 0.8,
  });
  for (const [i, line] of lines.entries()) {
    const left = i ? prefix : start;
    type.label(ctx, line, left, baseline + i * em, x + limit - left, em, "bold", ink, false, false, {
      field,
      tracking: !i && tight ? -0.04 : 0,
      minScaleX: 0.6,
    });
  }
}

function drawTable(ctx, type, rows, y, size, back, weapons, paths) {
  for (const [index, row] of rows.entries()) {
    const path = paths.get(weapons[index - 1]);
    let x = 522;
    const color = row.heading ? "#706f6f" : back || index % 2 === 0 ? "#dadad9" : "#ececec";
    row.cells.forEach(({ lines, font }, i) => {
      const w = columns[i];
      ctx.fillStyle = color;
      ctx.fillRect(x, y, w - 2, row.height - 1);
      const note = !i && row.note;
      const inset = insetFor(i, back);
      const limit = w - 2 * inset - 1;
      lines.forEach((line, n) => {
        type.label(
          ctx,
          line,
          x + inset,
          y + lineBaseline(n, size),
          limit,
          size,
          font,
          row.heading ? "#fff" : "#070707",
          i > 0 && i < 8,
          false,
          { field: path && path + "." + weaponKeys[i] },
        );
      });
      if (note) drawReplacement(ctx, type, note, x + inset, y, limit, path + ".replaces");
      x += w;
    });
    y += row.height;
  }
}

function planPanel(panel, size, back, singleColumn) {
  const { phase, banner, groups } = panel;
  const rows = table(phase, size, back);
  const tableEnd = rows.length ? rows.reduce((y, row) => y + row.height, 65) : 0;
  const flow = layoutAbilities(groups, banner, !!tableEnd, size, back, singleColumn);
  if (!flow) return;
  // Printed tables have their own bottom whitespace. Give a single shaded
  // row a little more clearance, especially after a replacement note.
  const single = flow.height <= size * 1.2;
  // As type shrinks on crowded fronts, reclaim the extra table and panel
  // padding too. Keep shaded upgrades and table rows clear of the cut corner.
  const trim = Math.round(nominal - size);
  const spacing = back ? (single ? 7 : 2) : rows.at(-1)?.height > 50 ? -4 : 6 - trim;
  const bodyTop = tableEnd ? tableEnd + spacing : 0;
  const height = groups.length
    ? bodyTop + flow.height + (back ? (single ? 48 : 43) : 41 - Math.min(trim, 6))
    : tableEnd + (back ? 36 : 34 - Math.min(trim, 4));
  // A line ending close to the right edge needs room for the 36 px corner cut.
  let bottom = Math.max(60, Math.round(height));
  for (const run of flow.entries) {
    const last = run.items.at(-1);
    if (!last) continue;
    const rightGap = 1853 - last.x - last.w;
    const textBottom = bodyTop + run.y + last.y + 22 + size;
    bottom = Math.max(bottom, Math.ceil(textBottom + 36 - rightGap));
  }
  return { height: bottom, banner, rows, bodyTop, entries: flow.entries };
}

// Try full-size columns first. Tighten the gaps and allow full-width wrapping
// for unusually long words or unbalanced columns before shrinking the type.
function measure(panels, back, limit) {
  for (const size of [nominal, 28, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18]) {
    const plan = panels.map((p) => planPanel(p, size, back, false));
    for (const compact of [false, true]) {
      if (compact) {
        for (const [i, panel] of panels.entries()) {
          if (panel.groups.length < 2) continue;
          const full = planPanel(panel, size, back, true);
          if (full && (!plan[i] || full.height < plan[i].height)) plan[i] = full;
        }
      }
      if (plan.some((p) => !p)) break;
      for (const gap of [24, 12]) {
        let top = 183;
        for (const entry of plan) {
          entry.top = top;
          top += entry.height + gap;
        }
        if (top - gap <= limit) return { size, plan };
      }
    }
  }
  throw Error(
    "This face is too dense. Shorten the text, deselect an upgrade or move a phase to the other face.",
  );
}

export function layoutBody(phases, mask, moved, back, faction, color) {
  const panels = phases.map((phase) => ({
    phase,
    banner: bannerFor(phase.phase, back, faction, color),
    groups: abilityGroups(phase.abilities, mask, moved),
  }));
  const limit = back ? 1134 : 1166;
  return measure(panels, back, limit);
}

export function drawBody(ctx, type, phases, { size, plan }, back, paths) {
  for (const [i, { top, height, banner, rows, bodyTop, entries }] of plan.entries()) {
    plate(ctx, banner.left + 2, top + 2, 1853, top + height - 2, "#fff", 36, banner.accent);
    drawTable(ctx, type, rows, top + 65, size, back, phases[i].weapons, paths);
    drawAbilities(ctx, type, entries, top + bodyTop, size, banner.accent);
    drawBanner(ctx, type, banner, top);
  }
}

// Preview hit boxes follow the measured text even when a loadout changes its
// face, column or row. Convert pixels to the editor's PDF point coordinates.
export function panelBoxes(layout, phases, paths) {
  const boxes = {};
  function include(key, x, y, w, h) {
    const [l, t, r, b] = boxes[key] || [Infinity, Infinity, -Infinity, -Infinity];
    boxes[key] = [Math.min(l, x), Math.min(t, y), Math.max(r, x + w), Math.max(b, y + h)];
  }
  for (const [i, panel] of layout.plan.entries()) {
    const { top, bodyTop, entries, rows } = panel;
    for (const run of entries) {
      const path = paths.get(phases[i].abilities[run.index]);
      for (const { x, y, w, block, word } of run.items) {
        const prefix = block ? path + ".orders." + (block - 1) : path;
        include(prefix + "." + word.key, x, top + bodyTop + run.y + y + 21, w, layout.size * 1.1);
      }
    }
    let y = top + 65;
    for (const [j, row] of rows.entries()) {
      if (j) {
        const path = paths.get(phases[i].weapons[j - 1]);
        let x = 522;
        for (const [k, name] of weaponKeys.entries()) {
          include(path + "." + name, x + 4, y + 4, columns[k] - 8, row.height - 8);
          x += columns[k];
        }
        if (row.note)
          include(
            path + ".replaces",
            526,
            y + row.note.baseline - layout.size,
            columns[0] - 8,
            layout.size + 5 + (row.note.lines.length - 1) * row.note.leading,
          );
      }
      y += row.height;
    }
  }
  for (const key in boxes) boxes[key] = boxes[key].map((x) => (x * 72) / 300);
  return boxes;
}
