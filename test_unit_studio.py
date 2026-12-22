"""Regression tests for the unit interpreter and source PDF."""

import json
import unittest
from base64 import b64encode
from copy import deepcopy
from io import BytesIO
from unittest.mock import patch

import pymupdf as pdf
from PIL import Image, ImageChops

from emphasis import Emphasis
from model import DATA, ROOT, SIDES, flatten, migrate, parse, portrait, read_unit
from renderer import calibrated, render
from server import parse_request
from source import EDITIONS, load

UNITS = [u for faction in EDITIONS for u in load(faction)]
CARDS = [read_unit(p) for p in (DATA / "units").glob("*.json")]


def original(layout):
    stem = layout.layout["portrait"]
    return deepcopy(
        next(
            c
            for c in CARDS
            if c.get("portrait") == stem and c["faction"] == layout.faction
        )
    )


def round_trip(card, face):
    data = dict(
        card, image="data:image/jpeg;base64," + b64encode(portrait(card)).decode()
    )
    return render(*parse_request(json.loads(json.dumps({"card": data, "face": face}))))


def reference(page, face):
    # Render the original document without any extraction or re-encoding.
    front = face == "unit"
    clip = (
        (68.031, 117.638, 527.244, 420.945)
        if front
        else (68.031, 420.945, 527.244, 724.252)
    )
    pix = page.get_pixmap(dpi=300, clip=pdf.Rect(clip))
    img = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    if front:
        img = img.transpose(Image.Transpose.ROTATE_180)
    return img.crop((0, 0, 1914, 1264))


class UnitTests(unittest.TestCase):
    def test_all_originals(self):
        self.assertEqual(
            [len(load(f)) for f in ("TERRAN", "ZERG", "PROTOSS")], [7, 12, 7]
        )
        for unit in UNITS:
            with pdf.open(stream=unit.raw, filetype="pdf") as source:
                for face in ("unit", "upgrade"):
                    with self.subTest(name=unit.layout["portrait"], face=face):
                        data, small = round_trip(original(unit), face)
                        self.assertFalse(small)
                        got = Image.open(BytesIO(data))
                        self.assertEqual(got.format, "PNG")
                        self.assertEqual(got.size, (1914, 1264))
                        self.assertAlmostEqual(got.info["dpi"][0], 300, places=1)
                        expected = reference(source[unit.index], face)
                        self.assertIsNone(
                            ImageChops.difference(expected, got).getbbox()
                        )

    def test_inferred_emphasis_on_every_original_description(self):
        count = 0
        exceptions = []
        for layout in UNITS:
            card = original(layout)
            self.assertEqual(flatten(card), layout.values)
            for bindings in layout.bindings.values():
                for key, (_, runs) in bindings.items():
                    if not key.endswith(".text"):
                        continue
                    text = "".join(r.text for r in runs)
                    mask = Emphasis(flatten(card)).mask(text)
                    expected = [r.font != layout.regular for r in runs for _ in r.text]
                    delta = "".join(
                        c
                        for i, c in enumerate(text)
                        if not c.isspace() and mask[i] != expected[i]
                    )
                    if delta:
                        exceptions.append((card["name"], delta))
                    count += 1
        self.assertEqual(count, 135)
        # The same wording is printed with different weights on different units.
        self.assertCountEqual(
            exceptions,
            [
                ("VILE (ROACH)", "effect"),
                ("VILE (ROACH)", "model"),
                ("ZEALOT", "a"),
                ("ZEALOT", "Unit"),
            ],
        )

    def test_new_names_and_boundaries(self):
        c = read_unit(ROOT / "examples/veil-scout.json")
        c["unit"][1]["weapons"][0]["name"] = "Arc+ (Mk. 2)"
        msg = 'After Veil Step, arc+ (Mk. 2) gains BUFF Speed (8) Within 5". Veil Steps arc. Spend CP.'
        flags = Emphasis(flatten(c)).mask(msg)
        for phrase in ("Veil Step", "arc+ (Mk. 2)", "BUFF Speed (8)", 'Within 5"'):
            pos = msg.index(phrase)
            self.assertTrue(all(flags[pos : pos + len(phrase)]))
        self.assertFalse(any(flags[msg.index("Veil Steps") :]))

    def test_renames_update_references_on_the_other_face(self):
        card = original(load("PROTOSS")[0])
        before = render(card, "upgrade", dpi=144)[0]
        card["unit"][2]["weapons"][0]["name"] = "PHOTON BLASTER"
        # The upgrade still says "Glaive Cannon", now ordinary text.
        self.assertIsNotNone(calibrated(card))
        self.assertNotEqual(before, render(card, "upgrade", dpi=144)[0])
        card["unit"][2]["weapons"][0]["keywords"] = ["Prism Burst (1)"]
        text = "Use Prism Burst (2)."
        self.assertTrue(all(Emphasis(flatten(card)).mask(text)[4:-1]))

    def test_legacy_projects(self):
        for layout in load("TERRAN"):
            values = {
                item["old"]: layout.values[path]
                for path, item in layout.layout["fields"].items()
            }
            data = migrate({"unit": layout.index, "values": values})
            self.assertEqual(flatten(parse(data)), layout.values)

    def test_pdf_free(self):
        cards = [original(l) for l in UNITS] + [
            read_unit(p) for p in (ROOT / "examples").glob("*.json")
        ]
        with patch("renderer.calibrated", return_value=None):
            for c in cards:
                for face in SIDES:
                    with self.subTest(name=c["name"], face=face):
                        data, _ = render(c, face, dpi=120)
                        self.assertEqual(Image.open(BytesIO(data)).size, (766, 506))

    def test_race_fields_and_custom_rules(self):
        for layout in UNITS:
            card = original(layout)
            self.assertEqual("shield" in card["stats"], card["faction"] == "PROTOSS")
            self.assertIs(calibrated(card), layout)
            for side in SIDES:
                with self.subTest(unit=card["name"], face=side):
                    changes = deepcopy(card)
                    changes["name"] = "SCOUT"
                    changes["stats"]["hp"] = "12"
                    if "shield" in changes["stats"]:
                        changes["stats"]["shield"] = "8"
                    for phase in changes[side]:
                        for ability in phase["abilities"]:
                            ability["text"] = 'Move Within 3".'
                    png, _ = render(changes, side, dpi=96)
                    self.assertGreater(len(png), 10000)

    def test_rebinding_has_no_unit_id(self):
        card = original(UNITS[0])
        card["image"] = "data:image/jpeg;base64," + b64encode(portrait(card)).decode()
        del card["portrait"]
        self.assertEqual(render(card), render(original(UNITS[0])))
        card["name"] = "NEW UNIT"
        self.assertIsNotNone(calibrated(card))
        self.assertNotEqual(render(card), render(original(UNITS[0])))

    def test_structure_changes(self):
        c = original(UNITS[0])
        self.assertIsNotNone(calibrated(c))
        c["unit"].append(
            {
                "phase": "Reinforcements",
                "abilities": [{"name": "Echo", "text": "Use Echo."}],
            }
        )
        self.assertIsNone(calibrated(c))
        before = render(c)[0]
        c["unit"][-1]["abilities"].append(
            {"name": "Return", "text": "Return to Reserves."}
        )
        self.assertNotEqual(before, render(c)[0])
        c["unit"][-1]["abilities"] = [
            {"name": "Repeat", "text": "Sentence. " * 140}
        ] * 6
        with self.assertRaisesRegex(ValueError, "dense"):
            render(c)

    def test_edits_change_the_right_locations(self):
        card = original(UNITS[0])
        for side, key, value, box in [
            ("unit", "name", "VETERAN MARINE", (10, 7, 165, 40)),
            ("upgrade", "name", "VETERAN MARINE", (10, 7, 165, 40)),
            ("unit", "stats.hp", "10", (250, 10, 276, 30)),
            ("unit", "unit.1.weapons.0.damage", "3", (315, 102, 330, 115)),
            (
                "unit",
                "unit.0.abilities.0.text",
                "This Unit gains BUFF Speed (4).",
                (120, 46, 446, 69),
            ),
            ("upgrade", "upgrade.0.abilities.0.cost", "2 CP", (336, 47, 354, 59)),
        ]:
            with self.subTest(side=side, key=key):

                def image(data, side=side):
                    return Image.open(BytesIO(render(data, side, dpi=144)[0]))

                changed = deepcopy(card)
                obj = changed
                *path, leaf = key.split(".")
                for step in path:
                    obj = obj[int(step) if step.isdigit() else step]
                obj[leaf] = value
                diff = ImageChops.difference(image(card), image(changed))
                self.assertIsNotNone(diff.getbbox())
                diff.paste("black", tuple(x * 2 for x in box))
                self.assertIsNone(diff.getbbox())

    def test_artwork(self):
        art = BytesIO()
        Image.new("RGB", (300, 300), "#ff00ff").save(art, "PNG")
        for card in (original(UNITS[0]), read_unit(ROOT / "examples/ash-brood.json")):
            card["image"] = (
                "data:image/png;base64," + b64encode(art.getvalue()).decode()
            )
            for face in SIDES:
                got = Image.open(BytesIO(render(card, face, dpi=144)[0])).convert("RGB")
                self.assertEqual(got.getpixel((120, 300)), (255, 0, 255))
                self.assertNotEqual(got.getpixel((600, 300)), (255, 0, 255))

    def test_invalid(self):
        for changes in (
            {"values": {}},
            {"crop": [50, 50, 0]},
            {"unit": 7},
            {"portrait": "../secret"},
            {"stats": {"unknown": 1}},
            {"unit": [{"phase": "Any", "abilities": [{"name": "Foo", "bold": True}]}]},
        ):
            with self.assertRaises(ValueError):
                parse({**original(UNITS[0]), **changes})
