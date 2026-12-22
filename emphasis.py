"""Automatic emphasis for plain rules text, shared by both compositors."""

import re

# Printed terms are case-sensitive (notably 'Enemy' vs 'that enemy').
# Named items, however, appear in both all caps and title case.
TERMS = (
    "Stationary Status",
    "Burrowed Status",
    "Status",
    "Horizontal Coherency",
    "Coherency",
    "Shade",
    "Leading Model",
    "Creep Tumor",
    "Entry Edge",
    "Deployed",
    "Run",
    "Charging",
    "Charge Distance",
    "Move",
    "Directly Towards",
    "Engagement Range",
    "Weapons",
    "Armour Roll",
    "Hit Roll",
    "Evade roll",
    "Shield",
    "Psionic Energy",
    "Line of Sight",
    "Structure",
    "Force Field",
    "Zerg",
    "Protoss",
    "Terran",
    "Psionic",
    "Friendly Leading",
    "base-to-base",
    "End of the current Activation",
    "Wholly Within",
    "Within",
    "Close Combat Attack",
    "Close Combat Weapon",
    "Ranged Attack",
    "Ranged Weapon",
    "Special Ability",
    "Attack Pool",
    "Evade Roll",
    "Total Damage",
    "Damage",
    "Armour",
    "Evade",
    "Speed",
    "Hit Points",
    "Size",
    "Range",
    "Supply",
    "Supply Pool",
    "Supply Value",
    "Current Supply Value",
    "Zero Supply Exception",
    "Activation Marker",
    "Mission Marker",
    "Activation",
    "Activated",
    "Reserves",
    "Engaged",
    "Unengaged",
    "Friendly",
    "Enemy",
    "Charge",
    "Disengage",
    "Biological",
    "Mechanical",
    "Armoured",
    "Flying",
    "Ground",
    "Light",
    "End of the Round",
    "Start of the Round",
    "Within Range",
    "Surge Type",
    "S Dice",
)
VALUE = r'(?:D\d+(?:[+-]\d+)?|\d+|X)(?:[+"″”])?'
RULES = re.compile(
    r"(?<![\w-])(?:"
    + "|".join(
        [
            r"Once [Pp]er (?:Game|Round|Activation)",
            r"Size \d+",
            r"(?:Wholly )?Within " + VALUE,
            r"[+-]\d+ Modifier",
            r'\d+["″”](?: Move)?',
            r"\d*D\d+(?:[+-]\d+)?",
            r"(?<=at least )\d+|(?<=add )\d+|(?<=of )\d+(?= or less)|(?<=below )\d+",
            r"Move, Disengage",
            r"LONG RANGE\.(?=$)",
            r"(?!(?:CP|HP|ROA)\b)[A-Z][A-Z0-9-]+(?: (?:Speed|Range|Armour|Evade|Hit Points|Size|Supply|RoA|Hit Rolls?|Hit|Shield))?(?: \([^()]+\)(?: \d+\+)?)?",
            r"Within (?:Range|" + VALUE + ")",
            r"Range to " + VALUE,
            r"(?:(?<=CP cost )reduced by|by|as) " + VALUE,
            r"CP(?= cost\b)",
            r"X",
            r"D\d+(?:[+-]\d+)?",
            r"\d+(?= (?:additional|fewer|dice|for Contesting)\b)",
            r"Remove(?= the Activation Marker)",
            r"S Dice: " + VALUE,
            r"Surge Type: [A-Z][a-z]+(?:, [A-Z][a-z]+)*",
            *[re.escape(t) + r"s?" for t in sorted(TERMS, key=len, reverse=True)],
        ]
    )
    + r")(?![\w-])"
)


def names(fields):
    for key, value in fields.items():
        if key == "name" or key.endswith((".name", ".replaces")):
            yield value
        elif key.endswith(".keywords") and value != "-":
            for keyword in value.split(", "):
                yield re.sub(r"\s*\([^()]*\)$", "", keyword)


class Emphasis:
    def __init__(self, fields):
        terms = {term.strip().rstrip(":") for term in names(fields)}
        terms.discard("")
        self.references = (
            re.compile(
                r"(?<![\w-])(?:"
                + "|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True))
                + r")(?![\w-])(?: \([^()]+\))?",
                re.IGNORECASE,
            )
            if terms
            else None
        )

    def mask(self, text):
        """Return a flag per character without altering punctuation or whitespace."""
        result = [False] * len(text)
        for pattern in (RULES, self.references):
            if pattern:
                for m in pattern.finditer(text):
                    start, end = m.span()
                    if m.group() == "Supply" and text[end:].startswith(" cost"):
                        continue
                    if m.group() == "Damage" and text[:start].endswith("Unit suffers "):
                        continue
                    result[start:end] = [True] * (end - start)
        return result
