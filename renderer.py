"""Render a unit dictionary at preview or export resolution."""

from io import BytesIO

import flow
from emphasis import Emphasis
from model import SIDES, flatten, parse, portrait


def calibrated(card):
    # The supplied source is optional. A compatible arrangement of panels,
    # badges and cells may use its typesetting regardless of the unit's name.
    if not (card.get("portrait") or card.get("image")):
        return None
    import press

    return press.matching_layout(card)


def render(data, face="unit", dpi=300, *, auto_layout=False):
    if face not in SIDES:
        raise ValueError("Expected unit or upgrade.")
    card = parse(data)
    emphasis = Emphasis(flatten(card))
    art = portrait(card)
    layout = None if auto_layout else calibrated(card)
    if layout and art:
        import press

        image, small = press.draw(layout, card, face, art, emphasis, dpi)
    # Spare space elsewhere on the face is preferable to unreadable microprint.
    if not layout or not art or small:
        image, small = flow.draw(card, face, art, emphasis, dpi)
    output = BytesIO()
    image.save(output, "PNG", dpi=(dpi, dpi), compress_level=2)
    return output.getvalue(), small
