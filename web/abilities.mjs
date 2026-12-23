import { plate, polygon, width } from "./type.mjs";

const badgeColors = new Map([
  ["PASSIVE", "#cd1619"],
  ["ACTIVE", "#36a9e0"],
  ["REACTION", "#cd9600"],
]);

// Tokenize once. Measuring a narrower column or a smaller size must use exactly
// the same glyphs, emphasis and badge padding as drawing it.
function tokens(block, mask, order) {
  const words = [];
  function add(key, pieces, color) {
    const em = pieces.reduce((sum, p) => sum + width(p.text, p.font), 0);
    words.push({ key, pieces, em, color });
  }
  if (block.name) {
    for (const text of (block.name.trim().replace(/:+$/, "").toUpperCase() + ":").split(/\s+/))
      add("name", [{ text, font: "heavy" }]);
  }
  const kind = block.type?.toUpperCase();
  if (kind) add("type", [{ text: kind, font: "black" }], badgeColors.get(kind) || "#525c6a");
  const cost = String(block.cost ?? "");
  if (cost) add("cost", [{ text: cost, font: "black" }], "#3fa435");
  if (order && cost && block.text.trim()) add("text", [{ text: ":", font: "regular" }]);
  const flags = mask(block.text);
  let end = 0;
  for (const m of block.text.matchAll(/\S+/g)) {
    const pieces = [];
    let i = m.index;
    for (const ch of m[0]) {
      const font = flags[i] ? "bold" : "regular";
      if (pieces.at(-1)?.font === font) pieces.at(-1).text += ch;
      else pieces.push({ text: ch, font });
      i += ch.length;
    }
    add("text", pieces);
    if (end && /[\r\n]/.test(block.text.slice(end, m.index))) words.at(-1).breakBefore = true;
    end = i;
  }
  return words;
}

export function abilityGroups(abilities, mask, moved) {
  return abilities.map((ability, index) => ({
    index,
    upgraded: moved.has(ability),
    blocks: [ability, ...ability.orders].map((block, n) => tokens(block, mask, n > 0)),
  }));
}

function wrap(group, x, right, first, size, scale = 1, keepArticle = true) {
  const leading = size * 1.2;
  const items = [];
  let y = 0,
    arrow,
    articleMoved = false;
  for (const [n, words] of group.blocks.entries()) {
    if (!words.length) continue;
    if (n) y += 12;
    const inset = x + (n ? 32 : 0);
    let cursor = n ? inset : first;
    for (const [i, word] of words.entries()) {
      const pt = word.color ? (size * 6) / 7 : size;
      const w = (word.em * pt + (word.color ? size * 0.225 : 0)) * scale;
      const marked = group.upgraded && !i && !n;
      const advance = marked ? size : 0;
      const next = words[i + 1];
      // Keep a lone article with its noun, and leave a little breathing
      // room after a cost badge at the end of a line.
      const article =
        keepArticle && word.key === "text" && /^(a|an)$/.test(word.pieces[0].text) && next && !next.breakBefore;
      const extra = article ? (next.em + 0.205) * size * scale : word.key === "cost" ? size * 0.7 : 0;
      if (word.breakBefore || (cursor + advance + w + extra > right && (i || cursor > inset))) {
        if (article && cursor + w <= right) articleMoved = true;
        cursor = inset;
        // Even at the smallest size the second line must clear the phase ribbon.
        y += y === 0 && first > x ? Math.max(i ? 25 : 30, leading) : leading;
      }
      if (cursor + advance + w > right || y > 950) return;
      if (marked) arrow = { x: cursor, y };
      cursor += advance;
      items.push({ x: cursor, y, pt, w, word, block: n });
      const space = next?.color ? (word.color ? 0.46 : 0.265) : 0.205;
      cursor += w + size * space * scale;
    }
    y += leading;
  }
  if (articleMoved) {
    const loose = wrap(group, x, right, first, size, scale, false);
    if (loose && loose.height < y) return loose;
  }
  // A small amount of horizontal compression can rescue an orphaned last
  // word. Keep the original point size and apply only if a line is saved.
  if (
    scale === 1 &&
    !group.blocks.some((words, n) => n && words.length) &&
    y >= leading * 3 &&
    (y >= leading * 6 || items.at(-1).w < size || items.at(-1).w > size * 3) &&
    items.at(-1).y !== items.at(-2)?.y &&
    items.at(-1).w < (right - x) * 0.25
  ) {
    for (const factor of [0.99, 0.975, 0.96, 0.95]) {
      const tight = wrap(group, x, right, first, size, factor, keepArticle);
      if (tight && tight.height < y) return { ...tight, natural: { items, arrow, height: y, scale: 1 } };
    }
  }
  return { items, arrow, height: y, index: group.index, scale };
}

// Compare continuous splits in reading order. Orders stay attached to their
// ability. A final full-width row is useful when the top pair ends level.
export function layoutAbilities(groups, banner, belowTable, size, back, singleColumn = false) {
  const left = banner.left + 28;
  const second = left === 446 ? 1160.5 : 1198;
  const gap = back ? 23.5 : 11.8;
  const bounds = {
    L: [left, second - (left === 446 ? 24 : 35)],
    R: [second, 1844],
    F: [left, back ? 1842 : 1837],
  };
  const cache = new Map();
  function measure(group, col) {
    const key = group.index + col;
    if (cache.has(key)) return cache.get(key);
    const [x, right] = bounds[col];
    const header = !belowTable && group.index === 0;
    const first = header ? banner.end + 12 : x;
    let run = wrap(group, x, right, first, size);
    if (header && back && run) {
      // A wide upgrade ribbon leaves little room for the first line.
      // Give short upgrades a complete line under it. For longer text, keep
      // an inline start when that saves a line or removes a short trailing line.
      const below = wrap(group, x, right, x, size);
      const narrow = first + size * 5 > right;
      const longRibbon = first - x > 500;
      const last = run.items.at(-1);
      const fill = (last.x + last.w - x) / (right - x);
      const splitHeading = run.items[1]?.y > run.items[0].y && run.items[1].word.key === "name";
      const shorter = below && below.height < run.height;
      if (
        below &&
        (narrow ||
          (shorter && (fill > 0.12 || splitHeading || below.height <= size * 1.2)) ||
          (col === "F" && longRibbon && (fill > 0.45 || run.height <= size * 2.4)))
      ) {
        run = { ...below, offset: Math.max(30, size * 1.2) };
      }
    }
    if (run) run = { ...run, x, right, col, shaded: back || group.upgraded };
    cache.set(key, run);
    return run;
  }
  function stack(start, end, col, y = 0) {
    const entries = [];
    for (let n = start; n < end; n++) {
      const run = measure(groups[n], col);
      if (!run) return;
      if (n > start) y += run.shaded || entries.at(-1).shaded ? 23.5 : gap;
      y += run.offset || 0;
      entries.push({ ...run, y });
      y += run.height;
    }
    return { entries, height: y };
  }
  if (singleColumn || groups.length < 2 || (!belowTable && banner.end + 12 > second))
    return stack(0, groups.length, "F");
  let best;
  for (const span of groups.length % 2 ? [false, true] : [false]) {
    const count = groups.length - Number(span);
    for (let split = count - 1; split >= 1; split--) {
      const a = stack(0, split, "L"),
        b = stack(split, count, "R");
      if (!a || !b) continue;
      const height = Math.max(a.height, b.height);
      // A tall final ability is better kept together in the right column.
      if (span && measure(groups[count], "R")?.height > height * 1.25 + 0.01) continue;
      const tail = span ? stack(count, groups.length, "F", height + 20.5) : null;
      if (span && !tail) continue;
      // Keep natural widths whenever the opposite column already needs the space.
      for (const column of [a, b]) {
        const last = column.entries.at(-1);
        if (last.natural && last.y + last.natural.height <= height) {
          Object.assign(last, last.natural);
          column.height = last.y + last.height;
        }
      }
      // Align matching upgrade tiles below a ribbon that fills the left column.
      if (back && !belowTable && a.entries[0].offset && b.height + a.entries[0].offset <= height)
        for (const run of b.entries) run.y += a.entries[0].offset;
      const total = tail?.height ?? height;
      const score = total + 0.25 * Math.abs(a.height - b.height);
      if (!best || score < best.score)
        best = { score, height: total, entries: [...a.entries, ...b.entries, ...(tail?.entries || [])] };
    }
  }
  // Keep multiline lists wide when a narrow column would make the panel taller.
  if (best && groups.some((group) => group.blocks[0].some((word) => word.breakBefore))) {
    const full = stack(0, groups.length, "F");
    if (full && full.height < best.height) return full;
  }
  return best || stack(0, groups.length, "F");
}

function shade(ctx, run, y) {
  const l = run.x - 17.5,
    r = run.col === "L" ? run.right + (run.x === 446 ? -4 : 5) : 1844;
  const t = y + 12,
    b = y + run.height + 27;
  polygon(
    ctx,
    [
      [l + 24, t],
      [r, t],
      [r, b - 35],
      [r - 35, b],
      [l, b],
      [l, t + 24],
    ],
    run.arrow ? "#e4e5e5" : "#dadad9",
  );
}

export function drawAbilities(ctx, type, entries, top, size, accent) {
  for (const run of entries) {
    const y = top + run.y;
    if (run.shaded) shade(ctx, run, y);
    if (run.arrow) {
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
        arrow.map(([u, v]) => [run.arrow.x + u * size, y + run.arrow.y + 22 + v * size]),
        accent,
      );
    }
    for (const item of run.items) {
      const { word, pt, w } = item;
      let x = item.x;
      let baseline = y + item.y + 22 + size * 0.88;
      if (word.color) {
        plate(ctx, x, baseline - size * 0.94, x + w, baseline + size * 0.19, word.color, 6);
        x += size * 0.1125 * run.scale;
        baseline -= size * 0.065;
      }
      ctx.save();
      ctx.translate(x, baseline);
      ctx.scale(run.scale, 1);
      x = 0;
      for (const { text, font } of word.pieces) {
        type.draw(ctx, text, x, 0, pt, font, word.color ? "#fff" : "#000");
        x += width(text, font) * pt;
      }
      ctx.restore();
    }
  }
}
