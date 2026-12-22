import { plate, polygon } from "./type.mjs";
import { stats } from "./model.mjs";

export const palettes = new Map([
  ["TERRAN", ["#005ba4", "#092333", "#40a3db"]],
  ["ZERG", ["#762c79", "#291632", "#ce72b0"]],
  ["PROTOSS", ["#c58e00", "#142e42", "#41bfc7"]],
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
  ctx.drawImage(
    image,
    ((w - width) * x) / 100,
    ((h - height) * y) / 100,
    width,
    height,
    -40,
    -41,
    636,
    1345,
  );
}

export function customFrame(ctx, type, card, face, art, [accent, dark, light]) {
  const back = face === "upgrade";
  const label = (text, x, y, w, pt, color = "#fff", font = "black") =>
    type.label(ctx, text, x, y, w, pt, font, color, true);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, 1914, 1264, 44);
  ctx.clip();
  ctx.fillStyle = "#e4e6e8";
  ctx.fillRect(0, 0, 1914, 1264);
  ctx.beginPath();
  for (let y = 0; y < 1264; y += 24) {
    for (let x = 480 + ((y / 24) % 2) * 14; x < 1914; x += 28) {
      ctx.moveTo(x - 14, y - 8);
      ctx.lineTo(x, y - 16);
      ctx.lineTo(x + 14, y - 8);
      ctx.lineTo(x + 14, y + 8);
    }
  }
  ctx.strokeStyle = "#ebedee";
  ctx.stroke();
  ctx.save();
  polygon(
    ctx,
    [
      [0, 0],
      [453, 0],
      [453, 500],
      [520, 562],
      [520, 1105],
      [590, 1170],
      [590, 1264],
      [0, 1264],
    ],
    dark,
    accent,
    7,
  );
  ctx.clip();
  if (art) portrait(ctx, art, card.crop);
  else {
    for (let radius = 630; radius > 0; radius -= 70) {
      const points = Array.from({ length: 6 }, (_, n) => [
        235 + radius * Math.sin((n * Math.PI) / 3),
        600 + radius * Math.cos((n * Math.PI) / 3),
      ]);
      polygon(ctx, points, radius <= 140 ? accent : dark, radius === 140 ? light : accent, 3);
    }
    const initials = card.name
      .trim()
      .split(/\s+/)
      .slice(0, 3)
      .map((t) => t[0])
      .join("");
    label(initials.toUpperCase(), 128, 638, 215, 110);
  }
  ctx.restore();
  plate(ctx, 44, 25, 1284, 157, dark, 29);
  const keys = stats.filter((k) => Object.hasOwn(card.stats, k));
  const nameEnd = keys.length > 5 && !back ? 585 : 665;
  type.label(ctx, card.name.toUpperCase(), 84, 118, nameEnd - 100, 59, "display", "#fff");
  if (card.trait) {
    plate(ctx, 40, 179, 405, 236, accent);
    label(card.trait, 56, 220, 332, 32);
  }
  if (!back) {
    keys.forEach((key, i) => {
      const x = 1268 - (keys.length - i) * 113;
      plate(ctx, x, 38, x + 102, 144, accent, 13, "#fff");
      label(card.stats[key], x + 6, 106, 90, 58, "#fff", "display");
      label(key === "hp" ? "HIT POINTS" : key.toUpperCase(), x + 3, 132, 96, 19, "#fff", "display");
    });
    if (card.supply.length) {
      const w = Math.min(144, Math.floor(530 / card.supply.length));
      card.supply.forEach((item, i) => {
        const x = 1303 + i * w;
        plate(ctx, x, 33, x + w - 9, 122, "#f4f5f6", 10, "#797f84");
        label(item.models, x + 6, 90, w - 21, 54, "#515457", "display");
        plate(ctx, x + w / 4, 99, x + (3 * w) / 4, 133, "#50565e", 4);
        label(item.supply, x + w / 4, 126, w / 2, 28, "#fff", "display");
      });
      label("MODELS / SUPPLY", 1303, 156, w * card.supply.length, 20, "#343638", "display");
    }
    for (const [name, x, r] of [
      [card.faction, 45, 236],
      [card.subfaction, 246, 515],
    ]) {
      if (!name) continue;
      plate(ctx, x, 1055, r, 1122, accent);
      label(name.toUpperCase(), x + 9, 1102, r - x - 18, 34);
    }
    plate(ctx, -40, 1143, 640, 1280, dark, 26);
    type.draw(ctx, "COMBAT TAGS:", 56, 1185, 27, "display", "#fff");
    type.label(ctx, card.tags.join(", "), 56, 1225, 560, 30, "display", "#fff", false, true);
  } else {
    for (let i = 0; i < 5; i++) {
      const x = 810 + i * 81;
      polygon(
        ctx,
        [
          [x, 104],
          [x + 58, 49],
          [x + 130, 49],
          [x + 72, 104],
        ],
        card.combat === i + 1 ? "#fff" : dark,
        card.combat ? "#fff" : "#536571",
      );
    }
    label("CLOSE COMBAT", 813, 134, 155, 21, "#fff", "display");
    label("RANGED COMBAT", 1090, 134, 155, 21, "#fff", "display");
    for (const [text, title, x, w] of [
      [card.role, "COMBAT ROLE", 1320, 300],
      [card.slot, "ARMY SLOT", 1640, 205],
    ]) {
      if (!text) continue;
      label(title, x, 72, w, 22, "#222", "display");
      plate(ctx, x, 83, x + w, 136, "#41444a");
      label(text.toUpperCase(), x + 10, 122, w - 20, 34);
    }
    if (card.base !== "") {
      plate(ctx, 47, 1060, 260, 1126, dark);
      label((String(card.base).includes("×") ? "" : "Ø ") + card.base, 60, 1105, 186, 36);
    }
    plate(ctx, -40, 1150, 1565, 1280, dark, 48);
    type.draw(ctx, "↑   U P G R A D E", 60, 1232, 64, "display", light);
    label(card.faction.toUpperCase(), 1600, 1224, 270, 34, accent);
  }
  ctx.restore();
}
