"""Read text, font encodings, layout and portraits from the supplied PDF."""

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256

import pikepdf
import pymupdf as pdf

from emphasis import Emphasis
from model import DATA

# Resource numbers are local to a PDF. Each edition has its own font subset,
# glyph map and print registration. Custom units need none of these.
EDITIONS = {
    "TERRAN": (
        "print-layouts.json",
        "75b1d4ea5388cbcdd8935ebfd6b1e317ee2204366af291bcadeb14c97036d927",
    ),
    "ZERG": (
        "zerg-layouts.json",
        "8fa5233f7dd8eb514e73406e59e52fbca0e8bb0ad64e93c5bae49801cae24198",
    ),
    "PROTOSS": (
        "protoss-layouts.json",
        "85363bc5195707463eb4ec3f5c0d300ce96ed87247883e562ceb8fcd4ab4ce08",
    ),
}


@dataclass
class Field:
    key: str
    ids: list
    old: str | None = None
    left: float | None = None
    right: float | None = None
    center: float | None = None


FOLD = 420.945
LEFT, RIGHT = 68.031, 527.244
HEIGHT = 303.307
WIDTH = RIGHT - LEFT
CLIPS = {
    "unit": pdf.Rect(LEFT, FOLD - HEIGHT, RIGHT, FOLD),
    "upgrade": pdf.Rect(LEFT, FOLD, RIGHT, FOLD + HEIGHT),
}

# The digest above pins this scanner to one InDesign export. It uses literal
# and hex strings, TJ arrays with kerning, and one- and two-byte font codes.
STRING = rb"\((?:[^()\\]|\\.)*\)|<[0-9A-Fa-f\s]+>"
SHOW = re.compile(
    rb"(?:\[(?:(?:" + STRING + rb")|[\d.\s+-])*\]|" + STRING + rb")\s*T[jJ]", re.DOTALL
)
TOKEN = re.compile(STRING, re.DOTALL)


@dataclass
class Run:
    match: re.Match
    text: str
    face: str
    x: float
    y: float
    width: float
    font: int
    size: float
    color: tuple
    mode: int
    lengths: list
    variants: dict


def scan(page, stream, codes):
    # Exclude nested forms (sheet markings, etc.) from the tracing pass.
    # Their original graphics remain intact in the rendering pass.
    doc = page.parent
    ref = page.get_contents()[0]
    doc.update_stream(ref, re.sub(rb"/Fm\d+ Do", b"", stream))
    page.set_contents(ref)
    glyphs = iter((t, c) for t in page.get_texttrace() for c in t["chars"])
    fonts = {
        name: x
        for x, _, _, _, name, _, parent in page.get_fonts(full=True)
        if not parent
    }
    runs = []
    font = None
    stop = 0
    for match in SHOW.finditer(stream):
        for name in re.findall(rb"/(\w+) [\d.]+ Tf", stream[stop : match.start()]):
            font = name.decode()
        stop = match.end()
        xref = fonts[font]
        step = 2 if font.startswith("C") else 1
        tokens = [bytes(pikepdf.Object.parse(v)) for v in TOKEN.findall(match[0])]
        data = b"".join(tokens)
        chars = [next(glyphs) for _ in range(0, len(data), step)]
        trace, first = chars[0]
        x, y = first[2]
        face = "unit" if y < FOLD else "upgrade"
        x = RIGHT - x if face == "unit" else x - LEFT
        y = abs(y - FOLD)
        text = ""
        variants = {}
        width = 0
        for i, (t, c) in enumerate(chars):
            char = chr(c[0])
            text += char
            advance = c[3][2] - c[3][0]
            width += advance
            code = data[step * i : step * (i + 1)]
            default = codes.setdefault(xref, {}).setdefault(
                char, (code, advance / t["size"])
            )
            if default[0] != code:
                variants[i] = code
        runs.append(
            Run(
                match,
                text,
                face,
                x,
                y,
                width,
                xref,
                trace["size"],
                trace["color"],
                trace["type"],
                [len(t) // step for t in tokens],
                variants,
            )
        )
    if next(glyphs, None) is not None:
        raise ValueError("Unmapped PDF characters")
    return runs, {xref: name for name, xref in fonts.items()}


def normalized(text):
    return " ".join(text.split())


def visible(runs):
    return [r for r in runs if r.mode == 0]


class Template:
    def __init__(self, page, layout, codes, raw, faction):
        self.raw = raw
        self.codes = codes
        self.faction = faction
        self.families = {
            x: base.split("+")[-1]
            for x, _, _, base, _, _, parent in page.get_fonts(full=True)
            if not parent
        }
        self.regular = next(
            (n for n, f in self.families.items() if f == "NotoSans-CondensedMedium"),
            None,
        )
        self.bold = next(
            (n for n, f in self.families.items() if f == "NotoSans-CondensedBold"), None
        )
        self.layout = layout
        fields = [Field(path, **record) for path, record in layout["fields"].items()]
        self.index = page.number
        self.stream = page.read_contents()
        self.image = next(
            x[0] for x in page.get_images() if 300 <= x[2] <= 310 and 630 <= x[3] <= 660
        )
        self.art = page.parent.xref_stream_raw(self.image)
        self.runs, self.fonts = scan(page, self.stream, codes)
        self.bindings = {side: {} for side in CLIPS}
        self.boxes = {}
        self.values = {}
        for field in fields:
            boxes = {}
            for face, bindings in self.bindings.items():
                runs = [self.runs[i] for i in field.ids if self.runs[i].face == face]
                if not runs:
                    continue
                bindings[field.key] = (field, runs)
                ink = visible(runs)
                value = normalized(
                    re.sub(r"(?<=\.)(?=[A-Z])", " ", "".join(r.text for r in ink))
                )
                if not value or self.values.setdefault(field.key, value) != value:
                    raise ValueError(
                        f"Conflicting {field.key} in PDF page {self.index}"
                    )
                boxes[face] = [
                    round(min(r.x for r in ink), 2),
                    round(min(r.y - r.size * 0.85 for r in ink), 2),
                    round(max(r.x + r.width for r in ink), 2),
                    round(max(r.y + 1 for r in ink), 2),
                ]
            self.boxes[field.key] = boxes
        self.original_terms = Emphasis(self.values)


@lru_cache(maxsize=3)
def load(faction):
    if faction not in EDITIONS:
        return ()
    filename, digest = EDITIONS[faction]
    source = DATA / (faction.lower() + ".pdf")
    if not source.exists() or not (DATA / filename).exists():
        return ()
    raw = source.read_bytes()
    if sha256(raw).hexdigest() != digest:
        return ()
    codes = {}
    layouts = json.loads((DATA / filename).read_text())
    with pdf.open(stream=raw, filetype="pdf") as doc:
        pages = [Template(doc[l["page"]], l, codes, raw, faction) for l in layouts]
        for ref, table in codes.items():
            # WinAnsi subsets can include characters used only on other pages.
            if len(next(iter(table.values()))[0]) != 1:
                continue
            first = doc.xref_get_key(ref, "FirstChar")[1]
            widths = doc.xref_get_key(ref, "Widths")[1]
            if first.isdigit() and widths.startswith("["):
                for n, w in enumerate(widths.strip("[]").split(), int(first)):
                    if 32 <= n < 127 and float(w) > 0:
                        table.setdefault(chr(n), (bytes([n]), float(w) / 1000))
    return pages
