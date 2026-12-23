// The measurement windows are in PDF crop pixels, independent of the drawing code.
// Keep each component in place. Registration, scaling or moving a crop to match
// the new pixels would hide the sizing and alignment errors this test looks for.
import { hashRGB, original, printed } from "./pdf.mjs";

const positions = { shield: 650, speed: 764, armour: 874, evade: 986, hp: 1097, size: 1208 };

function regions(record) {
  const { faction, values, unit } = record;
  const fields = [];
  for (const [name, center] of Object.entries(positions)) {
    const value = values["stats." + name];
    if (value === undefined) continue;
    fields.push({
      group: "Stat",
      faction,
      key: [faction, name, value].join(" "),
      column: [faction, name, unit.labels["stats." + name].lines[0][0]].join(" "),
      rect: [center - 52, 43, 104, 105],
      ink: [0, 10, 104, 73],
    });
  }
  fields.push({ group: "Emblem", key: faction, rect: [1733, 24, 134, 146] });
  // The title and all tags, including tags on the caption line.
  fields.push({ group: "Tags", key: values.tags, rect: [46, 1162, 528, 70] });
  if (values.trait)
    fields.push({ group: "Trait", key: faction + " " + values.trait, rect: [2, 184, 171, 55] });
  const compact = faction === "ZERG" && !!values.subfaction;
  const end = faction === "PROTOSS" ? 240 : faction === "TERRAN" ? 205 : compact ? 151 : 181;
  fields.push({
    group: "Faction",
    key: faction + (compact ? " compact" : ""),
    rect: [63, 1073, end - 63, 46],
    ink: [0, 6, end - 63, 40],
  });
  if (values.subfaction) {
    const [l, r] = { TERRAN: [250, 552], ZERG: [197, 506], PROTOSS: [290, 436] }[faction];
    fields.push({
      group: "Subfaction",
      key: values.subfaction,
      rect: [l, 1073, r - l, 46],
      ink: [0, 6, r - l, 40],
    });
  }
  const n = Object.keys(unit.labels).filter((key) => key.endsWith(".models")).length;
  for (let i = 0; i < n; i++) {
    const prefix = "supply." + i + ".";
    const cx = n === 1 ? 1390 : 1367 + 144 * i;
    fields.push({
      group: "Supply",
      key: [faction, n, i, values[prefix + "models"], values[prefix + "supply"]].join(" "),
      rect: [cx - 72, 26, 144, 110],
      ink: [0, 13, 144, 72],
    });
  }
  return fields;
}

export function crop(canvas, rect) {
  return canvas.getContext("2d").getImageData(...rect);
}

// Each field is voted on separately. Pick the most frequent byte-for-byte
// crop. For a tied stat, prefer the more common placement of that column
// across the faction, independently of its value. Break remaining ties in
// stable PDF sheet order. Neither criterion uses the generated pixels.
export async function commonComponents() {
  const buckets = new Map();
  const placements = new Map();
  for (const [id, source] of Object.entries(printed)) {
    const canvas = await original(id, "unit");
    for (const field of regions(source)) {
      if (field.column) placements.set(field.column, (placements.get(field.column) || 0) + 1);
      const key = field.group + " " + field.key;
      if (!buckets.has(key)) buckets.set(key, new Map());
      const samples = buckets.get(key);
      const pdf = crop(canvas, field.rect);
      const hash = hashRGB(pdf.data);
      if (!samples.has(hash)) samples.set(hash, { ...field, id, pdf, count: 0 });
      samples.get(hash).count++;
    }
  }
  const frequency = (sample) => placements.get(sample.column) || 0;
  return [...buckets.values()].map((samples) => {
    const variants = [...samples.values()];
    variants.sort((a, b) => b.count - a.count || frequency(b) - frequency(a));
    return {
      ...variants[0],
      samples: variants.reduce((sum, v) => sum + v.count, 0),
      variants: variants.length,
    };
  });
}

function measure(image, field) {
  const { width: w, height: h, data } = image;
  const [x0, y0, x1, y1] = field.ink || [0, 0, w, h];
  const ink = (x, y) => {
    const i = 4 * (x + y * w);
    if (field.group === "Emblem") return Math.min(data[i], data[i + 1], data[i + 2]) < 151;
    return field.group === "Supply" ? data[i + 1] < 165 : Math.min(data[i], data[i + 1], data[i + 2]) > 166;
  };
  const edges = [];
  const supply = field.group === "Supply";
  if (field.group === "Stat" || field.group === "Supply") {
    // Scan the straight sides before any lettering. Scan the bottom of a
    // supply box off center so the small tab cannot hide its border.
    for (let x = 0; x < w; x++)
      if (ink(x, Math.floor(h / 2))) {
        edges.push(x);
        break;
      }
    for (let x = w - 1; x >= 0; x--)
      if (ink(x, Math.floor(h / 2))) {
        edges.push(x);
        break;
      }
    for (let y = 0; y < h; y++)
      if (ink(Math.floor(w / 2), y)) {
        edges.push(y);
        break;
      }
    const bottomX = supply ? 32 : Math.floor(w / 2);
    for (let y = h - 1; y >= 0; y--)
      if (ink(bottomX, y)) {
        edges.push(y);
        break;
      }
  }
  const main = scan(x0, y0, x1, y1, (x, y) => {
    if (!ink(x, y)) return false;
    if (!edges.length) return true;
    // Numerals and frames share a color. Exclude the straight sides and
    // the 12px diagonals at both top corners.
    const side = Math.min(x - edges[0], edges[1] - x);
    return side >= 3 && side + y - edges[2] >= 17;
  });
  let caption = [];
  if (supply) {
    // White supply digit on a gray tab beneath the model range.
    caption = scan(50, 79, 95, 104, (x, y) => data[4 * (y * w + x) + 1] > 166).bounds;
  } else if (field.group === "Stat") {
    // Skip the two lower cut corners when reading the stat caption.
    caption = scan(9, 74, 95, 94, (x, y) => Math.min(x, w - 1 - x) + 99 - y > 20 && ink(x, y)).bounds;
  }
  return { ...main, edges, caption };
}

function scan(x0, y0, x1, y1, visible) {
  let left = x1,
    top = y1,
    right = -1,
    bottom = -1,
    count = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++)
      if (visible(x, y)) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
        count++;
      }
  return { bounds: [left, top, right, bottom], count };
}

// Compare the exposed gold behind each line separately. The gold gradient
// has very little blue, so the blue channel separates it from the white
// glyphs, their antialiased edges and the frame.
function protossShadowError(reference, drawn, top, bottom) {
  const a = reference.data,
    b = drawn.data;
  let error = 0,
    pixels = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = 13; x < reference.width - 13; x++) {
      const i = (y * reference.width + x) * 4;
      if (a[i + 2] > 88 || b[i + 2] > 88) continue;
      const lumaDelta =
        0.2126 * (a[i] - b[i]) + 0.7152 * (a[i + 1] - b[i + 1]) + 0.0722 * (a[i + 2] - b[i + 2]);
      error += Math.abs(lumaDelta);
      pixels++;
    }
  }
  return pixels ? error / pixels : 255;
}

export function compareComponent(field, drawn) {
  const a = measure(field.pdf, field),
    b = measure(drawn, field);
  const delta = (expected, actual) => expected.map((v, i) => actual[i] - v);
  const area = drawn.width * drawn.height;
  let exact = 0,
    sum = 0,
    changed = 0;
  for (let i = 0; i < area * 4; i += 4) {
    const diff = [0, 1, 2].map((j) => Math.abs(field.pdf.data[i + j] - drawn.data[i + j]));
    if (Math.max(...diff) === 0) exact++;
    if (Math.max(...diff) > 32) changed++;
    sum += diff[0] + diff[1] + diff[2];
  }
  return {
    group: field.group,
    key: field.key,
    source: field.id,
    shadowError:
      field.group === "Stat" && field.faction === "PROTOSS"
        ? {
            number: protossShadowError(field.pdf, drawn, 13, 69),
            caption: protossShadowError(field.pdf, drawn, 70, 94),
          }
        : undefined,
    referenceBounds: a.bounds,
    bounds: delta(a.bounds, b.bounds),
    edges: delta(a.edges, b.edges),
    caption: delta(a.caption, b.caption),
    inkChange: b.count / a.count - 1,
    area,
    exact,
    changed,
    mae: sum / area / 3,
  };
}
