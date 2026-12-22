"""Recompose text in the supplied PDF's graphics, then rasterize a single face."""

import math

import pymupdf as pdf
from PIL import Image

from artwork import fit_art
from model import SIDES, flatten
from source import (
    CLIPS,
    FOLD,
    HEIGHT,
    LEFT,
    RIGHT,
    TOKEN,
    WIDTH,
    load,
    normalized,
    visible,
)


def original_runs(unit, runs, value):
    """Rebuild PDF strings from field input, retaining the typesetter's TJ spacing."""
    letters = iter("".join(value.split()))

    def encode_run(run):
        lengths = iter(run.lengths)
        chars = enumerate(run.text)

        def encode(_):
            data = b""
            for _ in range(next(lengths)):
                i, ch = next(chars)
                if not ch.isspace():
                    ch = next(letters)
                data += run.variants.get(i, unit.codes[run.font][ch][0])
            return b"<" + data.hex().encode() + b">"

        return TOKEN.sub(encode, run.match[0])

    for run in visible(runs):
        yield run.match.start(), encode_run(run)


def glyph(unit, font, char):
    family = unit.families.get(font)
    related = [n for n, f in unit.families.items() if f == family and n != font]
    if family == "NotoSans-CondensedBlack":
        related.extend(
            n for n, f in unit.families.items() if f == "NotoSans-CondensedExtraBold"
        )
    for ref in (font, *related):
        if ref in unit.fonts and char in unit.codes.get(ref, {}):
            code, advance = unit.codes[ref][char]
            return unit.fonts[ref], code, advance
    try:
        code = char.encode("cp1252")
    except UnicodeEncodeError:
        raise ValueError(
            f"Unsupported character {char!r}. Use Western European text."
        ) from None
    fallback = (
        "helv" if family in ("NotoSans-CondensedMedium", "Geogrotesque-Md") else "hebo"
    )
    return fallback, code, pdf.get_text_length(char, fontname=fallback, fontsize=1)


def styled_text(unit, field, runs, text, emphasis):
    if field.key.endswith(".text"):
        fonts = [unit.bold if b else unit.regular for b in emphasis.mask(text)]
    else:
        fonts = [runs[0].font] * len(text)
    return [glyph(unit, f, c) for f, c in zip(fonts, text)]


def lines_for(field, runs):
    """The first line can start after a badge. Later lines can use the full column."""
    lines = []
    for run in runs:
        if not lines or abs(run.y - lines[-1][0].y) > 2:
            lines.append([])
        lines[-1].append(run)
    for n, line in enumerate(lines):
        first = line[0]
        x = field.left if n and field.left else first.x
        end = field.right or max(r.x + r.width for r in line)
        if field.center:
            x = first.x + (sum(r.width for r in line) - field.center) / 2
            end = x + field.center
        elif field.key.endswith(".text") and not n and first.text.startswith(" "):
            x += 1.4
        yield x, first.y, end - x


def wrap(text, glyphs, lines, size):
    """Fit whole words without clipping or spilling into adjacent stat cells."""
    cursor = 0
    result = []
    for x, y, limit in lines:
        stop = cursor
        width = 0
        while stop < len(text):
            space = text.find(" ", stop + 1)
            if space < 0:
                space = len(text)
            next_width = width + size * sum(g[2] for g in glyphs[stop:space])
            if next_width > limit:
                break
            width, stop = next_width, space
        if stop > cursor:
            result.append((x, y, limit, width, glyphs[cursor:stop]))
            cursor = stop + 1
            if cursor >= len(text):
                return result
    return None


def typeset(page, unit, field, runs, text, emphasis):
    if not text:
        return "", False
    ink = visible(runs)
    first = ink[0]
    lines = list(lines_for(field, ink))
    glyphs = styled_text(unit, field, ink, text, emphasis)
    for percent in range(100, 0, -2):
        size = first.size * percent / 100
        rows = wrap(text, glyphs, lines, size)
        if rows:
            break
    else:
        raise ValueError(f"{field.key} is too long for its frame.")
    rgb = " ".join(f"{v:.4f}" for v in first.color)
    ops = [f"q {rgb} rg {rgb} RG 0.25 w BT 0 Tc 0 Tw 100 Tz 0 Ts"]
    ops.append("2 Tr" if runs[0].mode == 1 else "0 Tr")
    for x, y, limit, width, row in rows:
        if field.center:
            x += (limit - width) / 2
        slant = size * 0.1763 if field.key == "tags" else 0
        ops.append(f"{size:.4f} 0 {slant:.4f} {size:.4f} {x:.4f} {-y:.4f} Tm")
        font = None
        buf = b""
        for name, code, _ in row:
            if name != font:
                if buf:
                    ops.append(f"<{buf.hex()}> Tj")
                if name in ("helv", "hebo"):
                    page.insert_font(fontname=name)
                ops.append(f"/{name} 1 Tf")
                font, buf = name, b""
            buf += code
        ops.append(f"<{buf.hex()}> Tj")
    return " ".join(ops) + " ET Q\n", percent < 76


def compose(page, unit, face, values, emphasis):
    replacements = {}
    overlay = []
    small = []
    for key, (field, runs) in unit.bindings[face].items():
        value = normalized(values[key])
        same = value == unit.values[key]
        # A rename on either face can change the weight of a reference even
        # when the sentence itself hasn't changed. Preserve print quirks only
        # while the inferred formatting stays the same.
        if same and key.endswith(".text"):
            same = emphasis.mask(value) == unit.original_terms.mask(value)
        if same:
            replacements.update(original_runs(unit, runs, value))
        else:
            # Invisible text still advances the PDF text matrix for following runs.
            for run in runs:
                replacements[run.match.start()] = (
                    b" 3 Tr " + run.match[0] + f" {run.mode} Tr ".encode()
                )
            ops, shrunk = typeset(page, unit, field, runs, value, emphasis)
            overlay.append(ops)
            if shrunk:
                small.append(key)
    stream = bytearray()
    pos = 0
    for run in unit.runs:
        m = run.match
        stream.extend(unit.stream[pos : m.start()])
        stream.extend(replacements.get(m.start(), m[0]))
        pos = m.end()
    stream.extend(unit.stream[pos:])
    if overlay:
        transform = (
            f"-1 0 0 -1 {RIGHT} {FOLD}" if face == "unit" else f"1 0 0 1 {LEFT} {FOLD}"
        )
        stream.extend((f"\nq {transform} cm\n" + "".join(overlay) + "Q").encode())
    ref = page.get_contents()[0]
    page.parent.update_stream(ref, bytes(stream))
    page.set_contents(ref)
    return small


def install_art(doc, unit, art, crop):
    ref = unit.image
    if art == unit.art and crop == (50, 50, 1):
        # Keep the original compressed pixels, ICC profile and rendering intent.
        doc.update_stream(ref, art, compress=False)
        doc.xref_set_key(ref, "Filter", "/DCTDecode")
        return
    ratio = int(doc.xref_get_key(ref, "Width")[1]) / int(
        doc.xref_get_key(ref, "Height")[1]
    )
    out = fit_art(art, crop, (round(1350 * ratio), 1350))
    doc.update_stream(ref, out.tobytes())
    for key, val in (
        ("ColorSpace", "/DeviceRGB"),
        ("Width", str(out.width)),
        ("Height", str(out.height)),
    ):
        doc.xref_set_key(ref, key, val)


def raster(page, face, dpi):
    pix = page.get_pixmap(dpi=dpi, clip=CLIPS[face])
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    if face == "unit":
        img = img.transpose(Image.Transpose.ROTATE_180)
    # Trim the extra subpixel row where the fold straddles two pixels.
    return img.crop((0, 0, math.ceil(WIDTH * dpi / 72), math.ceil(HEIGHT * dpi / 72)))


def matching_layout(card):
    """Find compatible typesetting, without assuming that a unit has a PDF page."""
    fields = flatten(card)
    phases = {side: [p["phase"] for p in card[side]] for side in SIDES}
    for unit in load(card["faction"].upper()):
        layout = unit.layout
        if (
            layout["combat"] == card["combat"]
            and layout["phases"] == phases
            and fields.keys() == unit.values.keys()
            and all(
                fields[k] == v for k, v in unit.values.items() if k.endswith(".type")
            )
        ):
            return unit
    return None


def draw(layout, card, face, art, emphasis, dpi):
    with pdf.open(stream=layout.raw, filetype="pdf") as doc:
        page = doc[layout.index]
        small = compose(page, layout, face, flatten(card), emphasis)
        install_art(doc, layout, art, tuple(card.get("crop", [50, 50, 1])))
        return raster(page, face, dpi), small
