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

// Tracking and kerning are in em units. Measuring and painting must agree,
// including when only the horizontal axis of a label is condensed.
function adjustment(previous, ch, style) {
  if (!previous || !style) return 0;
  return (style.tracking || 0) + (style.kern?.[previous + ch] || 0);
}
export function width(text, face = "regular", style) {
  let total = 0,
    previous;
  for (const ch of String(text)) {
    total += adjustment(previous, ch, style) + glyph(face, ch)[0];
    previous = ch;
  }
  return total;
}

export function typography(Path) {
  const paths = new Map();
  function draw(ctx, text, x, y, size, face, color, italic = false, style) {
    const { stroke, slashRise } = style || {};
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(size, 0, italic ? size * 0.1763 : 0, -size, 0, 0);
    ctx.fillStyle = color;
    if (stroke) {
      ctx.lineJoin = "round";
      ctx.lineWidth = stroke / size;
      ctx.strokeStyle = color;
    }
    let previous;
    for (const ch of String(text)) {
      const offset = adjustment(previous, ch, style);
      if (offset) ctx.translate(offset, 0);
      previous = ch;
      const [step, d] = glyph(face, ch);
      if (d) {
        if (!paths.has(d)) paths.set(d, new Path(d));
        const path = paths.get(d);
        if (slashRise && ch === "/") ctx.translate(0, slashRise);
        if (stroke) ctx.stroke(path);
        ctx.fill(path);
        if (slashRise && ch === "/") ctx.translate(0, -slashRise);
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
  // Many narrow columns in the sheets use a condensed text matrix. Preserve
  // the baseline and cap height until horizontal compression reaches its limit.
  function label(ctx, text, x, y, limit, size, face, color, center = false, italic = false, style = {}) {
    const { scaleX = 1, minScaleX = scaleX } = style;
    const advance = width(text, face, style);
    const squeeze = Math.min(scaleX, Math.max(minScaleX, limit / ((advance || 1) * size)));
    const fit = Math.min(size, limit / ((advance || 1) * squeeze));
    if (fit < Math.min(14, size))
      throw Object.assign(
        Error("Shorten “" + Array.from(String(text)).slice(0, 35).join("") + "” to fit its label."),
        { field: style.field },
      );
    if (center) x += (limit - advance * fit * squeeze) / 2;
    if (style.snapX) x = Math.round(x);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(squeeze, 1);
    draw(ctx, text, 0, 0, fit, face, color, italic, style);
    ctx.restore();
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
