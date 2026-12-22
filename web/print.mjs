import { emphasis } from "./emphasis.mjs";
import { faces, weaponStats } from "./model.mjs";
import { ribbon } from "./templates.mjs";
import { portrait } from "./frame.mjs";
import { width } from "./type.mjs";

function sameFields(input, prefix, original, sourcePrefix, mask, originalMask) {
  const keys = Object.keys(input).filter((k) => k.startsWith(prefix));
  if (keys.length !== Object.keys(original).filter((k) => k.startsWith(sourcePrefix)).length) return false;
  return keys.every((key) => {
    const text = input[key];
    if (text !== original[sourcePrefix + key.slice(prefix.length)]) return false;
    if (!key.endsWith(".text")) return true;
    const old = originalMask(text);
    return mask(text).every((weight, i) => weight === old[i]);
  });
}

export function stamp(ctx, bitmap, [x, y, w, h], dx = x, dy = y) {
  ctx.drawImage(bitmap, x, y, w, h, dx, dy, w, h);
}

function drawLabel(ctx, type, entry, key, text) {
  const { lines, center, font, color, size } = entry;
  const [x, y, limit] = lines[0];
  if (lines.length === 1 || width(text, font) * size <= limit)
    return type.label(
      ctx,
      text,
      x,
      lines.length > 1 ? 118 : y,
      limit,
      size,
      font,
      color,
      center,
      key === "tags",
    );
  const words = text.split(" ");
  let best = 1,
    length = Infinity;
  for (let n = 1; n < words.length; n++) {
    const w = Math.max(width(words.slice(0, n).join(" "), font), width(words.slice(n).join(" "), font));
    if (w < length) {
      best = n;
      length = w;
    }
  }
  const fit = Math.min(size, limit / length);
  if (fit < 14) throw Error("Shorten the unit name to fit.");
  type.draw(ctx, words.slice(0, best).join(" "), x, y, fit, font, color);
  type.draw(ctx, words.slice(best).join(" "), x, lines[1][1], fit, font, color);
  return fit / size;
}

// A print asset consists of a clean frame and a transparent sheet of individually
// addressable labels and panels. The portrait window is needed only for new artwork.
export async function printFrame(ctx, type, load, source, project, face, fields, art, small) {
  const [id, s] = source;
  const meta = s[face];
  const path = "/print/" + id + "-" + face;
  const [frame, ink, window] = await Promise.all([
    load(path + "-frame.webp"),
    load(path + "-ink.webp"),
    art && load("/print/" + meta.window + ".webp"),
  ]);
  ctx.drawImage(frame, 0, 0);
  if (art) {
    portrait(ctx, art, project.crop);
    ctx.drawImage(window, 0, 0);
  }
  for (const [key, entry] of Object.entries(meta.labels)) {
    if (fields[key] === s.values[key]) stamp(ctx, ink, entry.rect);
    else if (drawLabel(ctx, type, entry, key, fields[key]) < 0.76) small.push(key);
  }
  return ink;
}

export async function printParts(source, ink, load, card, face, fields, mask) {
  const [id, s] = source;
  const oldMask = emphasis(s.values);
  const parts = card[face].map((phase, i) => {
    const j = s.phases[face].findIndex(
      (name, n) =>
        name === phase.phase &&
        sameFields(fields, face + "." + i + ".", s.values, face + "." + n + ".", mask, oldMask),
    );
    const region = s[face].regions[j];
    return { region, index: j, ink };
  });
  if (parts.length === s.phases[face].length && parts.every((p, i) => p.index === i))
    return { exact: true, parts };

  // Match printed rows by all displayed cells. A promoted weapon loses only the
  // replacement note. Using the row from its source face avoids font substitutions.
  const bank = [];
  const sources = face === "unit" ? faces : [face];
  for (const side of sources) {
    for (const [path, rect] of Object.entries(s[side].rows)) {
      const details = Object.entries(s.values).filter(([k]) => k.startsWith(path + "."));
      const values = Object.fromEntries(details.map(([k, v]) => [k.slice(path.length + 1), v]));
      const removeNote = face === "unit" && !!values.replaces;
      if (removeNote) delete values.replaces;
      bank.push({ side, rect, values, removeNote, path });
    }
  }
  async function image(side) {
    return side === face ? ink : load("/print/" + id + "-" + side + "-ink.webp");
  }
  async function row(record, header = false) {
    if (!record) return;
    const [x, y, w, h, short] = record.rect;
    const height = header || (record.removeNote && short) ? 47 : h;
    return {
      image: await image(record.side),
      rect: [x, header ? y - 47 : y, w, height],
      height,
      erase: !header && record.removeNote && !short,
    };
  }
  await Promise.all(
    parts.map(async (p, i) => {
      const phase = card[face][i];
      const j = s.phases[face].indexOf(phase.phase);
      p.banner = s[face].regions[j];
      if (!p.banner || p.banner.end <= p.banner.left) {
        const fallback = ribbon(s.faction, face, phase.phase);
        p.banner = fallback?.region;
        if (fallback) p.bannerInk = await load("/print/" + fallback.id + "-" + face + "-ink.webp");
      }
      if (!phase.weapons.length) return;
      const head = bank.find((r) => r.path.endsWith(".0"));
      p.head = await row(head, true);
      p.rows = await Promise.all(
        phase.weapons.map(async (w, j) => {
          const prefix = face + "." + i + ".weapons." + j + ".";
          const exact = bank.find((r) => sameFields(fields, prefix, r.values, ""));
          if (exact) return row(exact);
          // Keep the other eight cells intact for a stat edit, even when the
          // edited profile came from the other face or has multi-line keywords.
          const match = bank.find(
            (r) =>
              r.values.name === fields[prefix + "name"] &&
              r.values.keywords === fields[prefix + "keywords"] &&
              r.values.replaces === fields[prefix + "replaces"] &&
              weaponStats.filter((k) => r.values[k] !== fields[prefix + k]).length === 1,
          );
          if (!match) return;
          const index = weaponStats.findIndex((k) => match.values[k] !== fields[prefix + k]);
          const text = fields[prefix + weaponStats[index]];
          return { ...(await row(match)), patch: { index: index + 1, text } };
        }),
      );
    }),
  );
  return { exact: false, parts };
}
