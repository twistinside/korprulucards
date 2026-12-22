"""Unit Studio's data boundary. No PDF coordinates or typesetting here."""

import json
from base64 import b64decode
from copy import deepcopy
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
SCHEMA = json.loads((ROOT / "unit.schema.json").read_text())
VALIDATOR = Draft202012Validator(SCHEMA)
SIDES = ("unit", "upgrade")
STATS = tuple(SCHEMA["properties"]["stats"]["properties"])
WEAPON_STATS = ("range", "target", "roa", "hit", "surgeType", "surgeDice", "damage")


def parse(card):
    error = next(VALIDATOR.iter_errors(card), None)
    if error:
        path = ".".join(map(str, error.absolute_path)) or "unit JSON"
        raise ValueError(f"{path} — {error.message[:200]}")
    card = deepcopy(card)
    for key in STATS:
        if key != "shield" or card["faction"].upper() == "PROTOSS":
            card["stats"].setdefault(key, "-")
    for key in ("subfaction", "trait", "base", "role", "slot"):
        card.setdefault(key, "")
    card.setdefault("combat", None)
    for key in ("supply", "tags", "upgrade"):
        card.setdefault(key, [])
    for side in SIDES:
        for phase in card[side]:
            for w in phase.setdefault("weapons", []):
                for key in WEAPON_STATS:
                    w.setdefault(key, "-")
                w.setdefault("keywords", [])
                w.setdefault("replaces", "")
            for a in phase.setdefault("abilities", []):
                a.setdefault("type", "PASSIVE")
                a.setdefault("cost", "")
                a.setdefault("orders", [])
    return card


def read_unit(path):
    try:
        return parse(json.loads(path.read_text()))
    except ValueError as e:
        raise ValueError(f"{path.name} — {e}") from e


def catalog():
    return [read_unit(p) for p in sorted((DATA / "units").glob("*.json"))]


def portrait(card):
    if card.get("image"):
        return b64decode(card["image"].split(",", 1)[1], validate=True)
    if card.get("portrait"):
        for ext in (".jpg", ".jpeg", ".png", ".webp"):
            path = DATA / "portraits" / (card["portrait"] + ext)
            if path.is_file():
                return path.read_bytes()
        from source import load

        return next(
            (
                u.art
                for u in load(card.get("faction", "").upper())
                if u.layout["portrait"] == card["portrait"]
            ),
            None,
        )
    return None


def flatten(card):
    """Canonical display strings keyed by semantic paths. Skip absent optional slots."""
    fields = {}

    def walk(path, value):
        if isinstance(value, dict):
            for k, v in value.items():
                walk(f"{path}.{k}" if path else k, v)
        elif path == "tags" or path.endswith(".keywords"):
            fields[path] = ", ".join(value) or ("-" if path != "tags" else "")
        elif isinstance(value, list):
            for i, v in enumerate(value):
                walk(f"{path}.{i}", v)
        elif (
            path.endswith(".phase")
            or path in ("combat", "version", "image", "portrait", "$schema")
            or value == ""
            and (
                path in ("subfaction", "trait", "slot")
                or path.endswith((".replaces", ".cost"))
            )
        ):
            return
        else:
            text = str(value)
            if ".abilities." in path and path.endswith(".name"):
                text = text.rstrip(":") + ":"
            if ".orders." in path and path.endswith(".text"):
                text = ": " + text
            fields[path] = text

    walk("", {k: v for k, v in card.items() if k != "crop"})
    return fields


def migrate(old):
    """Read a v1 project previously saved by the numbered-field editor."""
    if not isinstance(old, dict) or type(old.get("unit")) is not int:
        return old
    layouts = json.loads((DATA / "print-layouts.json").read_text())
    index = old["unit"]
    values = old.get("values")
    if not 0 <= index < len(layouts) or not isinstance(values, dict):
        raise ValueError("Invalid legacy project.")
    layout = layouts[index]
    if set(values) != {r["old"] for r in layout["fields"].values()}:
        raise ValueError("Missing fields in legacy project.")
    card = next((c for c in catalog() if c.get("portrait") == layout["portrait"]), None)
    if not card:
        raise ValueError("Original unit file missing for legacy import.")
    for path, record in layout["fields"].items():
        text = values[record["old"]]
        if type(text) is not str:
            raise ValueError("Invalid legacy text.")
        parent = card
        *steps, key = path.split(".")
        for step in steps:
            parent = parent[int(step) if step.isdigit() else step]
        if key in ("tags", "keywords"):
            text = [] if text == "-" else [s.strip() for s in text.split(",")]
        elif key == "name" and ".abilities." in path:
            text = text.removesuffix(":")
        elif ".orders." in path and key == "text":
            text = text.removeprefix(": ")
        parent[key] = text
    return dict(card, image=old.get("image"), crop=old.get("crop", [50, 50, 1]))
