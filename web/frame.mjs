import { plate, polygon, width } from "./type.mjs";
import { stats } from "./model.mjs";

export const palettes = new Map([
  ["TERRAN", ["#005ba4", "#002e49", "#40a3db"]],
  ["ZERG", ["#823287", "#441c48", "#ce72b0"]],
  ["PROTOSS", ["#cd9600", "#9e6f00", "#ffdc39"]],
]);

export function portrait(ctx, image, crop = [50, 50, 1]) {
  const [x, y, zoom] = crop;
  const w = image.naturalWidth || image.width,
    h = image.naturalHeight || image.height;
  if (w * h > 32000000) throw Error("Please use a portrait under 32 megapixels.");
  const width = Math.min(w, (h * 636) / 1345) / zoom,
    height = (width * 1345) / 636;
  ctx.fillStyle = "#0b2436";
  ctx.fillRect(0, 0, 596, 1264);
  ctx.drawImage(image, ((w - width) * x) / 100, ((h - height) * y) / 100, width, height, -40, -41, 636, 1345);
}

function honeycomb(ctx, x0, y0, right, bottom, stroke) {
  ctx.beginPath();
  for (let y = y0; y < bottom; y += 24) {
    for (let x = x0 + ((y - y0) % 48 ? 14 : 0); x < right; x += 28) {
      ctx.moveTo(x - 14, y - 8);
      ctx.lineTo(x, y - 16);
      ctx.lineTo(x + 14, y - 8);
      ctx.lineTo(x + 14, y + 8);
    }
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function gradient(ctx, x, y, right, bottom, colors) {
  const fill = ctx.createLinearGradient(x, y, right, bottom);
  colors.forEach((color, i) => fill.addColorStop(i / (colors.length - 1), color));
  return fill;
}

function badge(ctx, x, y, w, h, color, stroke) {
  const cut = 12.08;
  polygon(
    ctx,
    [
      [x + cut, y],
      [x + w - cut, y],
      [x + w, y + cut],
      [x + w, y + h - cut],
      [x + w - cut, y + h],
      [x + cut, y + h],
      [x, y + h - cut],
      [x, y + cut],
    ],
    color,
    stroke,
    0.5 * point,
  );
}

// Common dimensions measured in the 300 dpi sheets. The shield expands the
// row to the left, leaving the same five stat positions on all factions.
const point = 300 / 72;
const statCenters = { shield: 650.4, speed: 763.8, armour: 873.8, evade: 986.55, hp: 1097.4, size: 1208.1 };

// The text in each column has its own optical center, slightly offset
// from the center of the outline. Values are in 300 dpi pixels.
const typeCenters = { shield: 651, speed: 763.65, armour: 874.5, evade: 987.8, hp: 1095.45, size: 1208.85 };

const captionCenters = {
  shield: 650.65,
  speed: 763.8,
  armour: 874.3,
  evade: 986.4,
  hp: 1097.55,
  size: 1208.1,
};

function numberKerning(key, swarm) {
  // Character-pair adjustments in em units for the printed stat columns.
  if (key === "speed") return { "5/": 0.009 };
  if (key === "armour")
    return { "4+": -0.03, "3+": -0.03, "5+": swarm ? -0.034 : -0.014, "6+": swarm ? -0.019 : 0 };
  if (key === "evade" && !swarm) return { "5+": -0.03, "6+": -0.015 };
}

function drawStats(ctx, label, values, keys, faction) {
  const gold = faction === "PROTOSS";
  const swarm = faction === "ZERG";
  for (const key of keys) {
    const cx = statCenters[key];
    const x = cx - 47.25;
    const tint = gradient(
      ctx,
      x,
      48,
      x,
      143,
      gold ? ["#ffcf001e", "#ffda9354"] : swarm ? ["#bd5aba12", "#bd5aba4a"] : ["#c77aef08", "#c77aef3f"],
    );
    const top = swarm && ["speed", "armour", "evade"].includes(key) ? 48.25 : 48.45;
    const inset = key === "evade" && !swarm ? 0.2 : 0;
    badge(ctx, x + inset, top, 94.5 - inset, 142.8 - top, tint, "#fff");
    const speed = key === "speed";
    const hp = key === "hp";
    const stat = "stats." + key;
    ctx.save();
    if (gold) {
      ctx.shadowColor = "#281600cc";
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 0.5;
    }
    const origin = typeCenters[key] + (speed && swarm ? 1.05 : 0);
    label(
      stat,
      values[key],
      origin - 43,
      speed ? 107.28 : key === "evade" ? 107.14 : 108.07,
      86,
      15 * point,
      "#fff",
      "display",
      true,
      false,
      {
        scaleX: speed && !(swarm && String(values[key]).length === 1) ? 0.9 : 1,
        minScaleX: 0.7,
        snapX: !speed && key !== "armour" && key !== "evade",
        stroke: (gold ? 0.49 : 0.415) * point,
        slashRise: 0.065,
        kern: numberKerning(key, swarm),
      },
    );
    ctx.restore();
    const w = 89;
    const caption = hp
      ? { scaleX: 0.9475, tracking: -0.05 }
      : key === "evade"
        ? { kern: { EV: -0.004, VA: -0.03 } }
        : {};
    const text = hp ? "HIT POINTS" : key.toUpperCase();
    const left = captionCenters[key] - w / 2;
    const drawCaption = (x, style) =>
      label(null, text, x, 133, w, 5 * point, "#fff", "display", true, false, style);
    if (gold) {
      // The printed caption casts a wider shadow than its fine strokes can
      // produce alone. Cast it from a thicker copy outside the canvas so
      // only the soft shadow lands under the original white lettering.
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.47)";
      ctx.shadowBlur = 12.5;
      ctx.shadowOffsetY = 0.5;
      ctx.shadowOffsetX = ctx.canvas.width;
      drawCaption(left - ctx.canvas.width, { ...caption, stroke: 4.5 });
      ctx.restore();
    }
    drawCaption(left, caption);
  }
}

function drawSupply(ctx, label, supply, emblem, faction) {
  const count = supply.length;
  if (!count) return;
  // One tier is centered above the caption. With more tiers the left edge
  // is fixed. Extra custom tiers share the space before the faction emblem.
  const swarm = faction === "ZERG";
  const wide = supply.some((item) => String(item.models).length > 3);
  const stride = Math.min(144.1, (emblem ? 434 : 548) / count);
  const w = Math.min(123.8, stride - 10);
  const inset = swarm && count <= 3 ? (count === 2 && !wide ? 3.8 : -3.1) : 0;
  const start = count === 1 ? 1390.63 : 1304.9 + w / 2 + inset;
  const tab = Math.min(58.34, w - 6);
  const inks = ["#706f6f", "#575756", "#3c3c3b"];
  const numbers = { stroke: 0.4 * point, minScaleX: 0.68 };
  // Model ranges are optically centered separately from the small tabs.
  const firstOffset = swarm && wide ? 0.55 : 0.45;
  const nextOffset = swarm ? (count === 3 ? 0.12 : 0.4) : 0.45;
  for (const [i, item] of supply.entries()) {
    const len = String(item.models).length;
    const extra = count <= 3 && i === count - 1 && len >= 5 ? 14 : 0;
    const cx = start + stride * i + extra / 2 - (i === 2 && swarm ? 1.2 : 0);
    const cellWidth = w + extra + (i === 2 && swarm ? 1 : 0);
    const ink = count === 1 ? inks[1] : inks[Math.min(i, 2)];
    const path = "supply." + i + ".";
    badge(ctx, cx - cellWidth / 2, 32.4, cellWidth, 88.6, "#ffffff5c", ink);
    const margin = len >= 5 ? 1.5 : 5;
    const condensed = (swarm && i > 0 && count === 3) || len > 3;
    label(
      path + "models",
      item.models,
      cx - cellWidth / 2 + margin + (len > 3 ? 0.3 : i === 0 ? firstOffset : nextOffset),
      89.96,
      cellWidth - margin * 2,
      15 * point,
      ink,
      "display",
      true,
      false,
      {
        ...numbers,
        scaleX: condensed ? 0.9 : 1,
        tracking: len >= 5 ? -0.025 : condensed ? 0 : -0.012,
        kern: {
          "1-": -0.04,
          "-1": len > 3 ? -0.055 : -0.02,
          "2-": -0.021,
          "7-": condensed ? -0.038 : -0.045,
          "3-": condensed ? (len >= 5 ? 0 : -0.025) : 0.022,
          "-4": condensed ? -0.025 : 0,
          "-6": 0.012,
          "-3": -0.006,
          "4-": 0.014,
        },
      },
    );
    const tabOffset = count === 1 || (i === 2 && !wide) ? 0 : wide ? 0.25 : 0.35;
    ctx.fillStyle = ink;
    ctx.fillRect(cx - tab / 2, 103, tab, 30);
    label(
      path + "supply",
      item.supply,
      cx - tab / 2 + 2 + tabOffset + (String(item.supply) === "1" ? 0.1 : 0),
      129,
      tab - 4,
      7.332 * point,
      "#fff",
      "display",
      true,
      false,
      {
        stroke: 0.196 * point,
        snapX: true,

        minScaleX: 0.8,
      },
    );
  }
  const center = start + ((count - 1) * stride) / 2;
  label(null, "MODELS / SUPPLY", center - 80, 159.47, 160, 5 * point, "#3c3c3b", "display");
}

function nameLines(name, max) {
  const text = name.trim().toUpperCase();
  const em = 14 * point;
  if (width(text, "display") * em <= 0.9 * max) return [text];
  const suffix = text.lastIndexOf(" (");
  if (suffix > 0) {
    const pair = [text.slice(0, suffix), text.slice(suffix + 1)];
    if (pair.every((t) => width(t, "display") * em <= max * 1.1)) return pair;
  }
  return balancedLines(text, "display");
}

function balancedLines(text, font) {
  const words = text.split(/\s+/);
  let lines = [text],
    best = Infinity;
  for (let i = 1; i < words.length; i++) {
    const split = [words.slice(0, i).join(" "), words.slice(i).join(" ")];
    const score = Math.max(...split.map((t) => width(t, font)));
    if (score < best) {
      lines = split;
      best = score;
    }
  }
  return lines;
}

// Character spacing measured from the display font in the printed footers.
const captionStyle = {
  tracking: -0.04,
  kern: { BA: -0.014, AT: -0.053, "T ": -0.014, " T": -0.014, TA: -0.053, AG: -0.013 },
};
const tagStyle = {
  field: "tags",
  tracking: -0.04,
  kern: { LO: -0.01, CA: -0.004, "T,": -0.051, "D,": -0.004, LY: -0.08 },
};
const factionStyle = { tracking: 0.01, kern: { OT: -0.015, TO: -0.014, AY: -0.029, WA: -0.015 } };

function drawTags(ctx, type, box, tags, small) {
  const size = 7 * point;
  const face = "display";
  const x = 58.51,
    y = 1190.71;
  const caption = "COMBAT TAGS:";
  type.draw(ctx, caption, x, y, size, face, "#fff", false, captionStyle);
  // Keep short lists together on the second line. Longer lists can use
  // the remaining space on the caption line without scaling the label.
  const start = x + width(caption, face, captionStyle) * size + 5.6;
  const lineWidth = (t) => width(t, face, tagStyle) * size;
  let split = 0;
  let best = Infinity;
  if (tags.length > 3 || lineWidth(tags.join(", ")) > 516) {
    for (let i = 0; i < tags.length; i++) {
      const head = i ? tags.slice(0, i).join(", ") + "," : "";
      const tail = tags.slice(i).join(", ");
      const score = Math.max(lineWidth(head) / (575 - start), lineWidth(tail) / 516);
      if (score < best) {
        best = score;
        split = i;
      }
      if (i && score <= 1) break;
    }
  }
  const text = (s, left, base) => {
    const ratio = type.label(ctx, s, left, base, 575 - left, size, face, "#fff", false, true, tagStyle);
    if (ratio < 0.72 && !small.includes("tags")) small.push("tags");
  };
  if (split) text(tags.slice(0, split).join(", ") + ",", start, y);
  text(tags.slice(split).join(", "), x, y + size);
  box("tags", x, split ? 1168 : 1197, 516, split ? 59 : 30);
}

function drawTrait(ctx, label, text, gold) {
  const right = gold ? 209.6 : 213.8;
  const bg = gradient(ctx, 0, 0, right, 0, ["#34485a", "#09202d"]);
  polygon(
    ctx,
    [
      [0, 183.3],
      [right, 183.3],
      [right, 211.4],
      [right - 35.45, 239.6],
      [0, 239.6],
    ],
    bg,
  );
  const x = gold ? 108.9 : 113.05;
  label("trait", text, x - 78, 223.12, 156, 8.16 * point, "#fff", "bold", true, false, { scaleX: 1 / 1.02 });
}

function drawAffiliation(ctx, label, card, accent, dark, panels) {
  // Leave room for the bottom panel, including a second line on a long badge.
  let right = 571;
  for (const { top, height, banner } of panels) {
    if (top < 1120 && top + height > 1072) right = Math.min(right, banner.left - 14);
  }
  const faction = card.faction.toUpperCase();
  const gold = faction === "PROTOSS";
  const swarm = faction === "ZERG";
  const compact = swarm && !!card.subfaction;
  const pt = 8 * point;
  const primary = gold ? 193.9 : swarm ? (compact ? 106.7 : 134.65) : faction === "TERRAN" ? 158.9 : 0;
  const padding = gold ? 27.8 : swarm ? 14.2 : 20.3;
  let x = 58.51;
  for (const key of ["faction", "subfaction"]) {
    const text = card[key].toUpperCase();
    if (!text) continue;
    const measure = (line) => width(line, "black", factionStyle) * pt;
    const gap = gold ? 24.8 : 20.3;
    const maxWidth = key === "faction" && card.subfaction ? 215 : right - x;
    const lines =
      key === "subfaction" && measure(text) + padding + 6 > maxWidth ? balancedLines(text, "black") : [text];
    const measured = Math.max(...lines.map(measure));
    const w = Math.min(
      maxWidth,
      key === "faction" && primary ? primary : measured + padding * 2 + (swarm ? 4 : 0),
    );
    const fill = gradient(ctx, x, 0, x + w, 0, gold ? ["#ffcf00", "#cd9600"] : [accent, dark]);
    plate(ctx, x, 1072.44 - (lines.length - 1) * pt, x + w, 1119.4, fill, 11.8);
    ctx.save();
    if (gold) {
      ctx.shadowColor = "#523600cc";
      ctx.shadowBlur = 10;
    }
    const inset =
      key === "faction" && primary
        ? swarm
          ? compact
            ? 10.62
            : 31.96
          : padding
        : Math.min(padding, w * 0.18);

    for (const [i, line] of lines.entries())
      label(
        key,
        line,
        x + inset,
        (gold ? 1107.65 : 1108.07) - (lines.length - 1 - i) * pt,
        w - inset - 6,
        pt,
        "#fff",
        "black",
        false,
        false,
        factionStyle,
      );
    ctx.restore();
    x += w + gap;
  }
}

export function drawFrame(ctx, type, card, face, art, [accent, dark, light], emblem, small, panels, radius = 44) {
  const boxes = {};
  const back = face === "upgrade";
  const faction = card.faction.toUpperCase();
  const gold = faction === "PROTOSS";
  const box = (key, x, y, w, h) => {
    const bounds = [x, y, x + w, y + h].map((v) => (v * 72) / 300);
    if (boxes[key]) bounds[1] = Math.min(boxes[key][1], bounds[1]);
    boxes[key] = bounds;
  };
  function label(
    key,
    text,
    x,
    y,
    w,
    pt,
    color = "#fff",
    font = "black",
    center = true,
    italic = false,
    style,
  ) {
    const ratio = type.label(ctx, text, x, y, w, pt, font, color, center, italic, { ...style, field: key });
    if (!key) return;
    if (ratio < 0.72 && !small.includes(key)) small.push(key);
    box(key, x, y - pt * 0.82, w, pt);
  }
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 1914, 1264, radius);
  ctx.clip();
  ctx.fillStyle = "#e5e5e5";
  ctx.fillRect(0, 0, 1914, 1264);
  ctx.save();
  ctx.scale(0.64, 0.64);
  honeycomb(ctx, 650, 0, 3030, 2010, "#ffffff80");
  ctx.restore();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#a0a4a8";
  ctx.beginPath();
  for (const line of [
    [
      [1700, 0],
      [1720, 20],
      [1914, 20],
    ],
    [
      [1914, 296],
      [1884, 326],
      [1884, 704],
      [1914, 734],
    ],
    [
      [1914, 1180],
      [1884, 1180],
      [1816, 1248],
      [1338, 1248],
      [1322, 1264],
    ],
  ]) {
    ctx.moveTo(...line[0]);
    for (const point of line.slice(1)) ctx.lineTo(...point);
  }
  ctx.stroke();

  if (back) {
    ctx.fillStyle = gradient(ctx, 430, 0, 1020, 0, [light + "ab", light + "00"]);
    ctx.fillRect(430, 0, 620, 1264);
    if (emblem) {
      ctx.save();
      ctx.translate(1220, 675);
      ctx.scale(8, 8);
      ctx.fillStyle = "#ffffff60";
      ctx.fill(emblem);
      ctx.restore();
    }
  }
  ctx.save();
  polygon(
    ctx,
    [
      [0, 0],
      [485, 0],
      [453, 35],
      [453, 340],
      [520, 399],
      [520, 1090],
      [592, 1162],
      [592, 1264],
      [0, 1264],
    ],
    dark,
    dark,
    7,
  );
  ctx.clip();
  if (art) portrait(ctx, art, card.crop);
  else {
    ctx.fillStyle = gradient(ctx, 0, 0, 440, 920, [dark, accent, dark]);
    ctx.fillRect(0, 0, 600, 1264);
    honeycomb(ctx, -15, 0, 620, 1280, "#ffffff14");
    for (let radius = 630; radius > 0; radius -= 70) {
      const points = Array.from({ length: 6 }, (_, n) => [
        235 + radius * Math.sin((n * Math.PI) / 3),
        600 + radius * Math.cos((n * Math.PI) / 3),
      ]);
      polygon(ctx, points, radius <= 140 ? dark : "#00000000", radius === 140 ? light : "#ffffff21", 3);
    }
    const initials = card.name
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .map((t) => Array.from(t)[0])
      .join("");
    label(null, initials.toUpperCase(), 128, 638, 215, 110);
  }
  ctx.restore();

  // One header for every unit. The available name width follows the stat count.
  // Concentric bands share a center near the bottom of the name ribbon.
  const ribbon = ctx.createRadialGradient(604.5, 129, 0, 604.5, 129, 551);
  const bands = gold
    ? [
        [0, "#cd9600"],
        [136, "#f7ca00"],
        [284, "#cd9600"],
        [411, "#f7ca00"],
        [551, "#cd9600"],
      ]
    : faction === "ZERG"
      ? [
          [28, "#4e2254"],
          [152, accent],
          [263, "#4d2152"],
          [376, "#762f7c"],
          [524, dark],
        ]
      : [
          [30, dark],
          [152, accent],
          [263, dark],
          [376, accent],
          [524, dark],
        ];
  for (const [r, color] of bands) ribbon.addColorStop(r / 551, color);
  const trim = gold ? accent : dark;
  ctx.save();
  polygon(
    ctx,
    [
      [51.9, 30.35],
      [51.9, 123.1],
      [87.3, 158.5],
      [1261.4, 158.5],
      [1279.1, 140.8],
      [1279.1, 30.35],
    ],
    ribbon,
    trim,
    point,
  );
  ctx.clip();
  ctx.translate(0.4, 3.6);
  ctx.scale(17.78 / 28, 29.65 / 48);
  honeycomb(ctx, 50, 0, 2050, 280, "#ffffff14");
  ctx.restore();
  polygon(
    ctx,
    [
      [446, 40.5],
      [461, 40.5],
      [472.7, 28.7],
      [460.4, 16],
      [237.8, 16],
      [217.4, 36.6],
      [442.2, 36.6],
    ],
    trim,
  );
  polygon(
    ctx,
    [
      [284.2, 154.2],
      [225, 154.3],
      [243.8, 173.2],
      [410.4, 173.2],
      [410.4, 150.3],
      [288.1, 150.3],
    ],
    trim,
  );
  polygon(
    ctx,
    [
      [98, 159],
      [54.4, 115.4],
      [54.4, 107],
      [42.5, 95],
      [42.5, 120.4],
      [93, 170.8],
      [134.6, 170.8],
      [122.7, 159],
    ],
    trim,
  );
  const keys = stats.filter((k) => Object.hasOwn(card.stats, k));
  const maxName = keys.includes("shield") ? 498.3 : 581.63;
  const lines = nameLines(card.name, maxName);
  const fontSize = Math.min(14 * point, maxName / Math.max(...lines.map((t) => width(t, "display"))));
  if (fontSize < 33) small.push("name");
  ctx.save();
  ctx.shadowColor = card.faction.toUpperCase() === "PROTOSS" ? "#493600bf" : "#0000";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;
  lines.forEach((line, i) =>
    type.label(
      ctx,
      line,
      85.04,
      lines.length === 1 ? 117.54 : 92.54 + i * (line.startsWith("(") ? 46.2 : 50),
      maxName,
      Math.max(fontSize, 14),
      "display",
      "#fff",
      false,
      false,
      { field: "name" },
    ),
  );
  ctx.restore();
  box(
    "name",
    85.04,
    lines.length === 1 ? 71 : 46,
    Math.max(...lines.map((t) => width(t, "display"))) * fontSize,
    lines.length === 1 ? 54 : 106,
  );
  if (!back) {
    if (card.trait) drawTrait(ctx, label, card.trait, gold);
    drawStats(ctx, label, card.stats, keys, faction);
    drawSupply(ctx, label, card.supply, emblem, faction);
    if (emblem) {
      ctx.save();
      ctx.translate(gold ? 1800.2 : 1800.1, gold ? 94.9 : 87.3);
      ctx.fillStyle = accent;
      ctx.fill(emblem);
      ctx.restore();
    }
    drawAffiliation(ctx, label, card, accent, dark, panels);
    polygon(
      ctx,
      [
        [0, 1141],
        [565, 1141],
        [594, 1170],
        [594, 1264],
        [0, 1264],
      ],
      "#09202d",
    );
    drawTags(ctx, type, box, card.tags, small);
  } else {
    for (let i = 0; i < 5; i++) {
      const x = 819 + i * 76;
      polygon(
        ctx,
        [
          [x, 110],
          [x + 60, 49],
          [x + 123, 49],
          [x + 63, 110],
        ],
        card.combat === i + 1 ? "#fff" : "#00000020",
        card.combat ? "#fff" : "#aabbcc",
      );
    }
    box("combat", 818, 45, 430, 68);
    label(null, "CLOSE COMBAT", 813, 141, 155, 21, "#fff", "display");
    label(null, "RANGED COMBAT", 1082, 141, 155, 21, "#fff", "display");
    for (const [key, title, x, w] of [
      ["role", "COMBAT ROLE", 1320, 300],
      ["slot", "ARMY SLOT", 1640, 205],
    ]) {
      if (!card[key]) continue;
      label(null, title, x, 75, w, 22, "#222", "display", false);
      const end = Math.min(x + w, x + width(card[key].toUpperCase(), "black") * 34 + 44);
      plate(ctx, x, 87, end, 135, "#363639");
      label(key, card[key].toUpperCase(), x + 10, 123, end - x - 20, 34);
    }
    if (card.base !== "") {
      const text = (/^\d+(?:[.,]\d+)?(?:\s*mm)?$/i.test(card.base) ? "Ø " : "") + card.base;
      const end = Math.min(392, 104 + width(text, "black") * 34);
      plate(ctx, 59, 1071, end, 1120, "#112b3d");
      label("base", text, 68, 1107, end - 77, 34);
    }
    const navy = "#0a202d";
    polygon(
      ctx,
      [
        [0, 1140],
        [1210, 1140],
        [1235, 1165],
        [1565, 1165],
        [1490, 1264],
        [0, 1264],
      ],
      navy,
    );
    plate(ctx, 60, 1172, 135, 1234, accent);
    polygon(
      ctx,
      [
        [72, 1201],
        [98, 1174],
        [124, 1201],
        [110, 1201],
        [110, 1234],
        [86, 1234],
        [86, 1201],
      ],
      navy,
    );
    type.draw(ctx, "U P G R A D E", 164, 1229, 76, "display", light);
    label("faction", card.faction.toUpperCase(), 1580, 1224, 250, 34, accent);
  }
  ctx.restore();
  return boxes;
}
