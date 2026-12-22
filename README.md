# Unit Studio

Double-click **Unit Studio.command** on this Mac. It opens a local browser editor. Leave Terminal running while you work. Press Control-C in Terminal to stop the server.

## Making a card

1. Choose Terran, Zerg, Protoss or All factions above the unit library. Pick a unit and select **Unit** or **Upgrade**.
2. Change the fields in Details, Abilities or Weapons. For structural changes, choose **Edit JSON**. You can add, remove or reorder entire phases and rows. Use **Add as new unit** to keep your original draft.
3. **Change portrait** accepts JPEG, PNG or WebP images up to 16 MB and 32 megapixels. The image fills the portrait frame on both sides. Adjust position and zoom. Transparent pixels are backed by dark navy.
4. Click the card for a larger preview. **Export PNG** downloads the current face at 1914 × 1264 pixels, 300 dpi. Switch sides to export the other one.
5. **Project → Save unit JSON** stores the current unit, including both faces and any uploaded portrait. Drafts stay in the current page only. Save each changed unit before closing or refreshing.

## Adding data

Drag one unit JSON file into the editor, choose **Project → Import unit JSON**, or paste it in **Edit JSON**. Old numbered Terran projects import through the same menu. **Project → New unit** starts with the selected unit's faction. It sets an editable example cost in CP for Terran, BM for Zerg or PE for Protoss. Protoss starters include a Shield stat. To include a unit every time the editor loads, place its file in [data/units](data/units/) and reload. No registration in Python or JavaScript is needed.

[Marine](data/units/01-marine.json), [Hydralisk](data/units/zerg-01-hydralisk.json) and [Adept](data/units/protoss-01-adept.json) show full records. [Ash Brood](examples/ash-brood.json) and [Veil Scout](examples/veil-scout.json) are invented examples with no associated PDF page. The complete contract is in [unit.schema.json](unit.schema.json).

```json
{
  "version": 1,
  "name": "VEIL SCOUT",
  "faction": "PROTOSS",
  "stats": {"shield": 2, "speed": "6/9", "armour": "4+", "evade": "5+", "hp": 4, "size": 2},
  "supply": [{"models": "1-2", "supply": 1}],
  "tags": ["LIGHT", "GROUND"],
  "unit": [
    {"phase": "Movement", "abilities": [
      {"name": "Veil Step", "type": "ACTIVE", "cost": "1 PE", "text": "This Unit gains BUFF Speed (2)."}
    ]},
    {"phase": "Assault", "weapons": [
      {"name": "Prism Bow", "range": 14, "target": "All", "roa": 2, "hit": "4+", "damage": 1}
    ]}
  ],
  "upgrade": []
}
```

- **Faces** are ordered lists. Phase names may repeat. Each phase may hold weapons and abilities. Weapon rows can include a `replaces` name, surge values and a list of keywords. An ability can have an ordered list of `orders` with costs and text. Keep costs as printed, including zero and variable costs.
- **Stats** accept numbers and strings such as `"4/7"` and `"5+"`. Missing stats display a dash. Protoss includes Shield. The optional `combat` indicator runs from 1 (close) to 5 (ranged), or null. The base is a printed label such as `"32MM"` or `"40×100MM"`.
- **Pictures** use a filename stem in `portrait`, resolved under `data/portraits/`. Supported extensions are .jpg, .jpeg, .png and .webp. An embedded `image` data URL takes precedence. The JSON dialog hides this large string while preserving it on apply. Crop is [horizontal percent, vertical percent, zoom]. Absent artwork uses initials.
- **Rules** are plain text. [emphasis.py](emphasis.py) recognizes references to unit, weapon, ability and keyword names on either face, plus gameplay terms, distances, rolls and modifiers. Renaming a weapon changes the bolding of references on both faces. The actual wording stays as you typed it. There is no markup or emphasis field.

## Fidelity and limits

The included English A4 card sheets supply 7 Terran, 12 Zerg and 7 Protoss unit pairs. The launcher copies the matching PDFs from Downloads if they are missing in `data/`. Only unit pages are used. Private PDFs and extracted portraits stay local.

[flow.py](flow.py) measures and draws new structures from the JSON alone. It fits the body to one face, warns about small type and rejects oversized layouts. Custom cards use faction colors and a common frame. They do not require an existing unit or a PDF. Upgrades are editable on the back. Automatically applying selected upgrades to the front is outside this version.

[press.py](press.py) can also use the supplied PDFs for compatible panel arrangements. The separate layout files map semantic field paths to PDF text runs. They contain no unit rules or bold markup. Original text retains the precise spacing and typography of the printed sheet, including inconsistent styling in four descriptions. An edited description uses the shared inference rules. Different structures or edits too large for a printed slot use the flexible layout. For a pixel-exact portrait round trip, keep the original or upload **Project → Save original portrait** unchanged at the default crop.

## Development

Use Python 3.12. Run `.venv/bin/python server.py --open` after installation. To recreate the environment, run `python3.12 -m venv .venv` then `.venv/bin/python -m pip install -r requirements.txt`.

Run `.venv/bin/python -m unittest -v` with all three PDFs present. The tests compare 52 generated PNGs to direct crops from the same MuPDF rasterizer. They also check the JSON-only layout, edits, replacement art, automatic emphasis, schema validation and old project import. [output](output/) contains the reference PNGs for this workspace.
