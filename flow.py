"""A page-independent compositor. Measure the body, then place the phase panels."""

import re
from functools import lru_cache
from itertools import groupby
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

from artwork import fit_art
from model import STATS, WEAPON_STATS

W, H = 1914, 1264
INK = "#14191e"
WHITE = "#ffffff"
PALETTES = {
    "TERRAN": ("#005ca4", "#092333", "#40a3db"),
    "ZERG": ("#762c79", "#291632", "#ce72b0"),
    "PROTOSS": ("#c58e00", "#142e42", "#41bfc7"),
}
DEFAULT = ("#206878", "#102935", "#4bbbb1")
BADGES = {"PASSIVE": "#ca291e", "ACTIVE": "#288dc4", "REACTION": "#db7e0e"}
FONT_DIR = Path("/System/Library/Fonts/Supplemental")


@lru_cache(maxsize=160)
def font(size, bold=False):
    name = "Arial Narrow" + (" Bold" if bold else "") + ".ttf"
    if (FONT_DIR / name).exists():
        return ImageFont.truetype(
            str(FONT_DIR / name), size, layout_engine=ImageFont.Layout.BASIC
        )
    try:
        return ImageFont.truetype(
            "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf", size
        )
    except OSError:
        return ImageFont.load_default(size)


def label(draw, box, text, size, color=INK, bold=True, align="left"):
    x, y, r, b = box
    text = str(text)
    if not text:
        return
    f = font(size, bold)
    width = max(f.getlength(text), 1)
    reduced = min(size, int((r - x) * size / width))
    if reduced < min(14, size):
        raise ValueError(f"Shorten “{text[:35]}” to fit its label.")
    f = font(reduced, bold)
    l, t, right, bottom = f.getbbox(text)
    if align == "center":
        x += (r - x - right + l) / 2
    draw.text((round(x - l), round((y + b - t - bottom) / 2)), text, font=f, fill=color)


def plate(draw, box, color, cut=10, outline=None):
    x, y, r, b = box
    points = [(x + cut, y), (r, y), (r, b - cut), (r - cut, b), (x, b), (x, y + cut)]
    draw.polygon(points, fill=color)
    if outline:
        draw.line([*points, points[0]], fill=outline, width=4, joint="curve")


def words(text, size, mask):
    for m in re.finditer(r"\S+", text):
        pieces = []
        for bold, group in groupby(range(m.start(), m.end()), key=mask.__getitem__):
            part = "".join(text[i] for i in group)
            pieces.append((part, bold, font(size, bold).getlength(part), None))
        yield pieces


def paragraph(block, emphasis, size, limit):
    """Keep names, badges and plain prose in one stream, with atomic word wraps."""
    tokens = []
    if block.get("name"):
        name = block["name"].rstrip(":").upper() + ":"
        tokens.extend(words(name, size, [True] * len(name)))
    kind = block.get("type", "").upper()
    for text, color in (
        (kind, BADGES.get(kind, "#525c6a")),
        (str(block.get("cost", "")), "#319736"),
    ):
        if text:
            tokens.append(
                [(text, True, font(size - 3, True).getlength(text) + 12, color)]
            )
    body = block["text"]
    tokens.extend(words(body, size, emphasis.mask(body)))
    x = y = 0
    output = []
    for token in tokens:
        width = sum(piece[2] for piece in token)
        if width > limit:
            return None
        if x + width > limit:
            y += size + 6
            x = 0
        for text, bold, length, color in token:
            output.append((round(x), y, text, bold, round(length), color))
            x += length
        x += font(size).getlength(" ")
    return output, y + size + 6


COLUMNS = [264, 65, 127, 64, 61, 150, 73, 68, 444]
HEADERS = (
    "NAME",
    "RNG",
    "Target",
    "RoA",
    "Hit",
    "Surge type",
    "S Dice",
    "Dmg",
    "Keyword",
)


def table_row(item, size):
    cells = [
        item["name"],
        *(str(item[k]) for k in WEAPON_STATS),
        ", ".join(item["keywords"]) or "-",
    ]
    result = []
    for i, (cell, width) in enumerate(zip(cells, COLUMNS, strict=True)):
        f = font(size, i in (0, 8))
        lines = []
        for word in cell.split():
            if f.getlength(word) > width - 10:
                return None
            if lines and f.getlength(lines[-1] + " " + word) <= width - 10:
                lines[-1] += " " + word
            else:
                lines.append(word)
        if i == 0 and item["replaces"]:
            lines.append("↑ FOR " + item["replaces"])
        result.append(lines)
    return result, max(1, max(map(len, result))) * (size + 4) + 10


def measure(phases, emphasis, size):
    panels = []
    for phase in phases:
        height = 55
        blocks = []
        if phase["weapons"]:
            blocks.append(("head", HEADERS, size + 11))
            height += size + 11
            for weapon in phase["weapons"]:
                row = table_row(weapon, size)
                if row is None:
                    return None
                blocks.append(("row", *row))
                height += row[1]
        for a in phase["abilities"]:
            for block in [a, *a["orders"]]:
                indent = 0 if block is a else 34
                content = paragraph(block, emphasis, size, 1302 - indent)
                if content is None:
                    return None
                parts, h = content
                blocks.append(("prose", (indent, parts), h + 9))
                height += h + 9
        panels.append((phase["phase"], height + 14, blocks))
    if sum(h + 18 for _, h, _ in panels) > 962:
        return None
    return panels


def body(draw, phases, emphasis, accent, upgrade):
    for size in range(29, 17, -1):
        panels = measure(phases, emphasis, size)
        if panels is not None:
            break
    else:
        raise ValueError(
            "This face is too dense. Shorten its text or move a phase to the other side."
        )
    top = 184
    for phase, height, blocks in panels:
        plate(draw, (492, top, 1850, top + height), WHITE, 24, accent)
        title = phase.upper()
        if not title.endswith("PHASE"):
            title += " PHASE"
        end = min(1410, round(566 + font(32, True).getlength(title)))
        plate(draw, (492, top, end, top + 45), accent, 16)
        draw.polygon(
            [(511, top + 22), (523, top + 10), (535, top + 22), (523, top + 34)],
            fill=WHITE,
        )
        label(draw, (545, top, end - 13, top + 44), title, 32, WHITE)
        if upgrade:
            plate(draw, (end + 9, top, end + 209, top + 45), "#34373b")
            label(
                draw,
                (end + 20, top, end + 197, top + 44),
                "↑  UPGRADE",
                31,
                WHITE,
                align="center",
            )
        y = top + 55
        odd = False
        for kind, data, h in blocks:
            if kind == "prose":
                indent, parts = data
                if upgrade:
                    plate(draw, (508, y, 1833, y + h - 3), "#e5e5e4", 12)
                for dx, dy, text, bold, width, color in parts:
                    x = 520 + indent + dx
                    baseline = y + dy + size + 1
                    if color:
                        plate(
                            draw,
                            (x, baseline - size + 2, x + width, baseline + 5),
                            color,
                            5,
                        )
                        draw.text(
                            (x + 6, baseline - 1),
                            text,
                            font=font(size - 3, True),
                            fill=WHITE,
                            anchor="ls",
                        )
                    else:
                        draw.text(
                            (x, baseline),
                            text,
                            font=font(size, bold),
                            fill=INK,
                            anchor="ls",
                        )
            else:
                head = kind == "head"
                color = "#696d71" if head else ("#dcdedf" if odd else "#eceeef")
                x = 508
                for i, (w, cell) in enumerate(zip(COLUMNS, data, strict=True)):
                    draw.rectangle((x, y, x + w - 3, y + h - 3), fill=color)
                    lines = [cell] if head else cell
                    for line, t in enumerate(lines):
                        line_y = y + line * (size + 4) + 3
                        label(
                            draw,
                            (x + 5, line_y, x + w - 5, line_y + size + 4),
                            t,
                            size,
                            WHITE if head else INK,
                            head or i in (0, 8),
                            "left" if i in (0, 8) else "center",
                        )
                    x += w
                if not head:
                    odd = not odd
            y += h
        top += height + 18
    return size


def header(draw, c, upgrade, dark, accent):
    plate(draw, (44, 25, 1284, 157), dark, 29)
    keys = [key for key in STATS if key in c["stats"]]
    name_end = 585 if len(keys) > 5 and not upgrade else 618
    plate(draw, (57, 31, name_end, 149), accent, 23)
    label(draw, (83, 40, name_end - 26, 140), c["name"].upper(), 59, WHITE)
    if not upgrade:
        for n, k in enumerate(keys):
            title = "Hit Points" if k == "hp" else k
            x = 1268 - len(keys) * 113 + n * 113
            plate(draw, (x, 38, x + 102, 144), accent, 13, WHITE)
            label(
                draw, (x + 6, 39, x + 95, 108), c["stats"][k], 58, WHITE, align="center"
            )
            label(
                draw,
                (x + 2, 108, x + 100, 138),
                title.upper(),
                19,
                WHITE,
                align="center",
            )
        if c["supply"]:
            width = min(144, 530 // len(c["supply"]))
            for n, band in enumerate(c["supply"]):
                x = 1303 + n * width
                plate(draw, (x, 33, x + width - 9, 122), "#f4f5f6", 10, "#797f84")
                label(
                    draw,
                    (x + 6, 36, x + width - 15, 99),
                    band["models"],
                    54,
                    "#515457",
                    align="center",
                )
                plate(draw, (x + width // 4, 99, x + 3 * width // 4, 133), "#50565e", 4)
                label(
                    draw,
                    (x + width // 4, 99, x + 3 * width // 4, 133),
                    band["supply"],
                    28,
                    WHITE,
                    align="center",
                )
            label(
                draw,
                (1304, 135, 1303 + len(c["supply"]) * width, 162),
                "MODELS / SUPPLY",
                19,
                align="center",
            )
    else:
        for i in range(5):
            x = 815 + i * 81
            draw.polygon(
                [(x, 104), (x + 58, 49), (x + 130, 49), (x + 72, 104)],
                fill=WHITE if i + 1 == c["combat"] else dark,
                outline=WHITE if c["combat"] else "#536571",
                width=4,
            )
        for x, t in ((813, "CLOSE COMBAT"), (1090, "RANGED COMBAT")):
            label(draw, (x, 112, x + 155, 142), t, 21, WHITE)
        for x, k, title, w in (
            (1320, "role", "COMBAT ROLE", 300),
            (1640, "slot", "ARMY SLOT", 205),
        ):
            if c[k]:
                label(draw, (x, 47, x + w, 80), title, 22)
                plate(draw, (x, 83, x + w, 136), "#41444a")
                label(draw, (x + 10, 83, x + w - 10, 136), c[k].upper(), 34, WHITE)


def draw(card, face, art, emphasis, dpi):
    upgrade = face == "upgrade"
    accent, dark, light = PALETTES.get(card["faction"].upper(), DEFAULT)
    canvas = Image.new("RGB", (W, H), "#e4e6e8")
    pen = ImageDraw.Draw(canvas)
    for y in range(0, H, 24):
        for x in range(500 + (y // 24 % 2) * 14, W, 28):
            pen.regular_polygon((x, y, 15), 6, rotation=30, outline="#e9ebec")
    if art:
        canvas.paste(
            fit_art(art, card.get("crop", (50, 50, 1)), (640, 1350)), (-42, -42)
        )
    else:
        placeholder = Image.new("RGB", (598, H), dark)
        pen = ImageDraw.Draw(placeholder)
        for r in range(70, 900, 70):
            pen.regular_polygon((240, 603, r), 6, rotation=30, outline=accent, width=3)
        pen.regular_polygon(
            (240, 603, 173), 6, rotation=30, fill=accent, outline=light, width=6
        )
        initials = "".join(w[0] for w in card["name"].split())[:3]
        label(pen, (99, 497, 380, 709), initials.upper(), 125, WHITE, align="center")
        canvas.paste(placeholder)
        pen = ImageDraw.Draw(canvas)
    pen.polygon(
        [
            (453, 127),
            (453, 500),
            (520, 562),
            (520, 1105),
            (585, 1170),
            (620, 1170),
            (620, 120),
        ],
        fill="#e4e6e8",
    )
    pen.line(
        [(453, 127), (453, 500), (520, 562), (520, 1105), (585, 1170)],
        fill=accent,
        width=5,
    )
    header(pen, card, upgrade, dark, accent)
    if card["trait"]:
        plate(pen, (40, 179, 405, 236), accent)
        label(pen, (56, 179, 388, 236), card["trait"], 32, WHITE)
    if upgrade:
        if card["base"]:
            plate(pen, (47, 1060, 260, 1126), dark)
            label(
                pen,
                (60, 1060, 246, 1126),
                ("" if "×" in str(card["base"]) else "Ø ") + str(card["base"]),
                36,
                WHITE,
                align="center",
            )
        plate(pen, (0, 1150, 1565, H), dark, 48)
        label(pen, (60, 1150, 940, H), "↑   U P G R A D E", 64, light)
        label(
            pen,
            (1600, 1150, 1870, H),
            card["faction"].upper(),
            34,
            accent,
            align="center",
        )
    else:
        for x, r, k in ((45, 236, "faction"), (246, 515, "subfaction")):
            if card[k]:
                plate(pen, (x, 1055, r, 1122), accent)
                label(
                    pen,
                    (x + 9, 1055, r - 9, 1122),
                    card[k].upper(),
                    34,
                    WHITE,
                    align="center",
                )
        plate(pen, (-40, 1143, 640, H + 15), dark, 26)
        label(pen, (56, 1156, 604, 1193), "COMBAT TAGS", 27, WHITE)
        label(pen, (56, 1195, 616, 1238), ", ".join(card["tags"]), 30, WHITE, False)
    size = body(pen, card[face], emphasis, accent, upgrade)
    mask = Image.new("L", (W, H))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, W - 1, H - 1), radius=44, fill=255)
    canvas.putalpha(mask)
    if dpi != 300:
        canvas = canvas.resize(
            (round(W * dpi / 300), round(H * dpi / 300)), Image.Resampling.LANCZOS
        )
    return canvas, ["body"] if size < 23 else []
