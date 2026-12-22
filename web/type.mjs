import outlines from "../data/glyphs.json" with { type: "json" };

// The sheets contain subsets. Use the nearest available weight before resorting to
// the system font. Advances and paths are in em units, so wrapping is deterministic.
const alternatives = {
  display: ["display", "regular", "bold"],
  heavy: ["heavy", "black", "bold", "regular"],
  black: ["black", "heavy", "bold", "regular"],
  bold: ["bold", "heavy", "regular"],
  regular: ["regular", "bold"],
};
function glyph(face, ch) {
  for (const family of alternatives[face]) {
    const entry = outlines[family][ch];
    if (entry) return entry;
  }
  return [0.56, null];
}

export function width(text, face = "regular") {
  let total = 0;
  for (const ch of String(text)) total += glyph(face, ch)[0];
  return total;
}

export function typography(Path) {
  const paths = new Map();
  function draw(ctx, text, x, y, size, face, color, italic = false) {
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(size, 0, italic ? size * 0.1763 : 0, -size, 0, 0);
    ctx.fillStyle = color;
    for (const ch of String(text)) {
      const [step, d] = glyph(face, ch);
      if (d) {
        if (!paths.has(d)) paths.set(d, new Path(d));
        ctx.fill(paths.get(d));
      } else if (d === null) {
        ctx.save();
        ctx.scale(0.01, -0.01);
        ctx.font = (face === "regular" ? "500" : "bold") + " 100px sans-serif";
        ctx.fillText(ch, 0, 0, step * 100);
        ctx.restore();
      }
      ctx.translate(step, 0);
    }
    ctx.restore();
  }
  function label(ctx, text, x, y, limit, size, face, color, center = false, italic = false) {
    const advance = width(text, face);
    const fit = Math.min(size, limit / (advance || 1));
    if (fit < Math.min(14, size))
      throw Error("Shorten “" + String(text).slice(0, 35) + "” to fit its label.");
    if (center) x += (limit - advance * fit) / 2;
    draw(ctx, text, x, y, fit, face, color, italic);
    return fit / size;
  }
  return { draw, label };
}

export function polygon(ctx, points, color, stroke, lineWidth = 4) {
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
  }
}

export function plate(ctx, x, y, r, b, color, cut = 10, outline) {
  polygon(
    ctx,
    [
      [x + Math.min(12, cut), y],
      [r, y],
      [r, b - cut],
      [r - cut, b],
      [x, b],
      [x, y + Math.min(12, cut)],
    ],
    color,
    outline,
  );
}
