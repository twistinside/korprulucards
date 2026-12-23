import { plate, polygon, width } from "./type.mjs";

// Shared phase geometry in 300 dpi pixels. No card ID or printed panel is needed.
const styles = new Map([
  ["ANY PHASE", [205, 240, 21, 166]],
  ["MOVEMENT PHASE", [353, 236, 59, 275]],
  ["ASSAULT PHASE", [318, 238, 62, 232]],
  ["COMBAT PHASE", [305, 238, 62, 228]],
]);

export function bannerFor(phase, back, faction, color) {
  let title = phase.trim().replace(/\s+/g, " ").toUpperCase();
  if (!title.endsWith("PHASE")) title += " PHASE";
  const any = title === "ANY PHASE";
  const left = any ? 418 : 493;
  const style = styles.get(title);
  const [span, extension, indent, label] = style || [Math.min(860, width(title, "black") * 33 + 42), 238, 21];
  const accent =
    {
      TERRAN: any ? "#002e49" : "#005ba4",
      ZERG: any ? "#441c48" : "#823287",
      PROTOSS: any ? "#c69100" : "#dfb600",
    }[faction.toUpperCase()] || color;
  const edge = left + span;
  return { title, left, indent, label, edge, end: edge + (back ? extension : 0), accent };
}

function symbol(ctx, title, x, y, color) {
  const white = "#fff";
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 3;
  ctx.strokeStyle = ctx.fillStyle = white;
  if (title === "MOVEMENT PHASE") {
    ctx.beginPath();
    ctx.arc(0, 0, 15.3, 0, 2 * Math.PI);
    ctx.stroke();
    polygon(
      ctx,
      [
        [-11, -3],
        [0, -3],
        [0, -11],
        [11, 0],
        [0, 11],
        [0, 3],
        [-11, 3],
      ],
      white,
    );
  } else if (title === "ASSAULT PHASE") {
    ctx.fillRect(-4, -4, 8, 8);
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(-2, -17, 4, 11);
      polygon(
        ctx,
        [
          [-13, -13],
          [-3, -13],
          [-10, -10],
          [-13, -3],
        ],
        white,
      );
      ctx.rotate(Math.PI / 2);
    }
  } else if (title === "COMBAT PHASE") {
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, 16, -0.57, 0.57);
      ctx.stroke();
      ctx.rotate(Math.PI / 2);
    }
    ctx.beginPath();
    ctx.arc(0, -2, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(-5, 4, 10, 6);
    for (const cx of [-4, 4]) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, 0, 2.7, 0, 2 * Math.PI);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawBanner(ctx, type, banner, y) {
  const { title, left, end, edge, indent, label, accent } = banner;
  if (end > edge) {
    plate(ctx, edge - 30, y, end, y + 47, "#3c3c3b", 12);
    const x = edge + 20;
    plate(ctx, x, y + 7, x + 40, y + 40, "#fff", 6);
    polygon(
      ctx,
      [
        [x + 9, y + 21],
        [x + 20, y + 8],
        [x + 31, y + 21],
        [x + 26, y + 21],
        [x + 26, y + 38],
        [x + 15, y + 38],
        [x + 15, y + 21],
      ],
      "#3c3c3b",
    );
    type.draw(ctx, "UPGRADE", x + 52, y + 36, 100 / 3, "black", "#fff");
  }
  plate(ctx, left, y, edge, y + 47, accent, 12);
  if (indent > 30) symbol(ctx, title, left + (indent === 59 ? 35 : 38), y + 23.5, accent);
  ctx.save();
  ctx.translate(left + indent, y + 35.7);
  if (label) ctx.scale(label / ((width(title, "black") * 100) / 3), 1);
  type.label(ctx, title, 0, 0, edge - left - indent - 12, 100 / 3, "black", "#fff");
  ctx.restore();
}
