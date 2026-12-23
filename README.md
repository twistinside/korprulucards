# Korprulu Cards

A static Astro site for the StarCraft TMG unit card editor. The browser validates JSON, applies loadouts, renders both faces and exports individual PNGs or double-sided PDF sheets. Imported projects and portraits stay in the browser. The hosted site needs only a static file server.

## Run locally

Use Node.js 24 LTS with npm. On macOS, double-click **Unit Studio.command** to install the locked dependencies on first use and open the local editor. Leave Terminal running and press Control-C to stop it.

In Nova, select **korprulucards.app** in the task menu. **Build** installs dependencies and creates the static site in `dist/`. **Run** installs dependencies and starts the Astro development server. **Clean** removes `node_modules/`, `.astro/` and `dist/`. It keeps the lockfile and your exports.

From a terminal in this directory, run `npm ci` once, then `npm run dev`. Use the local address printed by Astro. Run `npm run check` to run the tests, build the site and verify the deployment files. Use `npm run preview` to serve that build locally.

## Deploy to korprulucards.app

[Deploy Site](.github/workflows/deploy.yml) runs on pushes to `main` and manual runs on `main`. It installs dependencies, tests the editor, builds the site and checks the output. The [FTP action](https://github.com/SamKirkland/FTP-Deploy-Action) then syncs the contents of `dist/` to the hosting account's root using explicit FTPS with certificate verification. The workflow does not clear the server directory before uploading. [Pull requests](.github/workflows/pr.yml) run the checks without deploying.

1. Open [Porkbun Static Hosting](https://kb.porkbun.com/article/238-how-to-connect-to-porkbuns-static-hosting-with-an-ftp-client-like-filezilla) for **korprulucards.app** and find **Publishing → FTP Credentials**.
2. Add these [repository secrets](https://github.com/twistinside/korprulucards/settings/secrets/actions).

   | Secret | Porkbun value |
   | --- | --- |
   | `FTP_URL` | Hostname only, without a protocol or path |
   | `FTP_USERNAME` | FTP username for this site |
   | `FTP_PASSWORD` | FTP password for this site |

3. Choose [Actions → Deploy Site → Run workflow](https://github.com/twistinside/korprulucards/actions/workflows/deploy.yml) on `main`. If any secret is missing, the checks still run and the summary explains why the upload was skipped. Adding secrets alone does not start a deployment.

For a manual upload, place the **contents** of `dist/` at the root of the site with `index.html` at the top level. The site assumes a root deployment. Keep the original PDF sheets, local drafts and working directories out of the hosting folder. Anyone visiting the public site can retrieve the bundled unit text, portraits, faction symbols and glyph outlines. Check that you have permission to publish them before going live.

## Making a card

1. Start with the blank unit or choose **Use preset** to search by name or filter by faction and wave. Every selection opens an independent copy. **My drafts** lets you switch between cards. **Project → Delete draft…** asks for confirmation before removing the current copy.
2. Name the unit, choose a faction and fill in **Details**. Protoss includes a shield. Add or remove supply tiers on the unit face. Switch to **Upgrade** to set the combat role, army slot, base and combat indicator.
3. **Add portrait** accepts JPEG, PNG or WebP files up to 16 MB and 32 megapixels. The image fills the portrait frame on both sides. Adjust position and zoom. Transparent pixels are backed by dark navy.
4. Use **Abilities** and **Weapons** on either face to add entries. Each entry has a phase selector. Pick an existing phase to group entries, or choose **New phase** to create a separate panel. Use the arrows to reorder entries within a panel. Add orders under their ability. The **Loadout** tab appears once there is an upgrade.
5. Click the preview for a larger view. **Export PNGs** downloads both faces as separate 1914 × 1264 pixel files at 300 dpi. If your browser blocks a download, use **Unit PNG** or **Upgrade PNG** below the preview to save that file again. The add buttons on empty faces are editor controls and stay out of the PNG.
6. **Project → Save unit JSON** downloads one editable card with both faces, the loadout and any uploaded portrait. **Edit JSON** also supports reordering whole panels or making a copy with **Add as new unit**.

The draft strip keeps each name on one line. Hover over a draft to see its full name. While you edit, blank unit, weapon and ability names use temporary labels in the preview. Fill these names in before saving JSON or exporting PNGs or a print sheet. If the text cannot fit, the editor flags the problem and keeps the last valid preview for that draft and face when available.

## Local drafts and library backups

The editor saves your changes automatically in IndexedDB. Wait for **Saved locally** before closing the tab. Reopen the same site in the same browser profile to resume your last draft and card face. Drafts stay on this device. Clearing site data or ending a private browsing session can erase them.

- **Project → Export library…** downloads a single JSON backup of all drafts, including unfinished edits, originals for Reset, uploaded portraits, loadouts and print settings. Built-in portraits are referenced by ID.
- **Project → Import library…** checks the file and portraits before making changes. An empty editor restores the backup. **Add copies** keeps existing drafts and paper size, adds the incoming drafts and merges the print selections. To restore the backup in place of your current library, check **Replace all drafts and print selections** and confirm.
- If the header says **Not saved**, export the library before reloading. If another tab saved changes first, the editor blocks the older tab from overwriting them. Export that tab's library, reload, then import the backup as copies to keep both versions.

## Printing cards

1. Open **Print sheets**. Start with the current draft or choose from **Presets**. **My drafts** uses your edits, loadouts and uploaded artwork. Search by unit, faction or wave. **Select all** adds the matching rows.
2. Check the cards you want and use **+** or **−** to change the number of copies (up to 999 per entry). **Selected** shows the print order and lets you remove cards. Each card's copies stay together. Paper size, selections and quantities are saved with the library.
3. Choose **US Letter** or **A4**. Preview **Front** and **Back** with the sheet arrows. **Download PDF** creates one file in your browser. Large decks can take a few seconds and use several megabytes per unique card. Close the dialog to cancel.
4. Test the first two pages on one sheet. Print in portrait at **100% / Actual size**, **double-sided, flip on the long edge**. Turn off Fit to page and print one PDF page per side. Each sheet fits two 162 × 107 mm cards. A single remaining card occupies the top row on both sides.
5. Measure the 50 mm line and check alignment by holding the paper up to a light. Cut along the front crop marks, trimming off the 3 mm of extra artwork around each card. Round the corners after cutting if desired.

The PDF keeps the 300 dpi artwork lossless. The sheet renderer fills the corners and extends edge pixels into the bleed. The standalone PNGs keep their rounded transparent corners.

## Unit presets

The 61 presets include 26 original units, 5 from Wave 2, 14 from Wave 3 and 16 from Wave 4. Nova’s Stealth and Assault modes have separate presets. Both modes, summoned units and units with no upgrades still have two printable faces.

The presets use the miniature photographs, profiles and rules text from [Archon Studio’s English print-and-play sheets](https://starcraft-tmg.com/downloads). For Waves 2–4 the link under **Details** opens the unit’s page in its source sheet. The site bundles its portraits and unit data, so rendering and export never need to fetch a PDF.

| Release | Terran | Protoss | Zerg |
| --- | --- | --- | --- |
| Wave 2 | [Terran](https://starcraft-tmg.com/files/downloads/StarCraft-Terran-P2P-W2-Card-Sheets-A4_EN.pdf) | [Protoss](https://starcraft-tmg.com/files/downloads/StarCraft-Protoss-P2P-W2-Card-Sheets-A4_EN.pdf) | [Zerg](https://starcraft-tmg.com/files/downloads/StarCraft-Zerg-P2P-W2-Card-Sheets-A4_EN.pdf) |
| Wave 3 | [Terran](https://starcraft-tmg.com/files/downloads/StarCraft-Terran-P2P-W3-Card-Sheets-A4_EN.pdf) | [Protoss](https://starcraft-tmg.com/files/downloads/StarCraft-Protoss-P2P-W3-Card-Sheets-A4_EN.pdf) | [Zerg](https://starcraft-tmg.com/files/downloads/StarCraft-Zerg-P2P-W3-Card-Sheets-A4_EN.pdf) |
| Wave 4 | [Terran](https://starcraft-tmg.com/files/downloads/StarCraft-Terran-P2P-W4-Card-Sheets-A4_EN.pdf) | [Protoss](https://starcraft-tmg.com/files/downloads/StarCraft-Protoss-P2P-W4-Card-Sheets-A4_EN.pdf) | [Zerg](https://starcraft-tmg.com/files/downloads/StarCraft-Zerg-P2P-W4-Card-Sheets-A4_EN.pdf) |

Wave 4 covers Firebat, Alarak, Tal’Darim Pylon, Slayer, Reaver, Scarab, Solarite Scarab, Phasing Scarab, Stukov, Infested Missile Turret, Infested Trooper and Infested Marine. The Reaver and each Scarab have two printed color schemes. [Portrait variants](data/portrait-variants.json) give each one a separate picker entry, portrait and PDF page. Both colors share a unit profile and open as independent, editable drafts. The color label stays off the printed card.

## Choosing upgrades

Open **Loadout** in the inspector on either face. Across the 29 presets with upgrades there are 89 choices, counting the Reaver in both colors.

- Check an upgrade to switch to **Selected**. By default the upgrade face shows only checked entries. Empty phases disappear. **Clear** removes the selections.
- Check **Move selected upgrades to front** to print the entire loadout on the **Unit** face. Selected abilities follow the base abilities in their phases, including costs and orders. Shaded rows mark the upgrades. Selected weapons join or replace the appropriate profiles. The back retains the portrait and classification. Turning this option off restores the previous weapon setting and puts the selected upgrades back on the upgrade face.
- **Apply selected weapons to unit face** starts on. A replacement first looks for a match in its own phase. If the only match is in another phase, the base weapon is removed and the new profile appears in the upgrade’s phase. For example, Wild Mutation on an Infested Marine removes the rifle from Assault and adds a Combat weapon alongside Strike. A weapon without a replacement target gets its own row. Selecting Haywire Missiles on a Goliath deselects Scatter Missiles because both replace Hellfire Missiles.
- **SPECIALIST** applies to one model. The squad keeps its base weapon row alongside each selected specialist weapon. Marines can show the C-14 Rifle, AGG-12 and Rocket Launcher together. The upgrade face keeps the printed replacement note.
- Turn off **Apply selected weapons to unit face** to keep the original weapons on the unit face and filter only the upgrade face. The editor leaves conditional effects, stat bonuses, points and army legality to the player.
- Switch to **All** to see the entire card again. Switch back to **Selected** to restore your choices. Moved entries can be edited on the unit face under **Abilities** and **Weapons**. The upgrade face still lets you edit the complete list. **Save unit JSON** preserves the editable unit and all choices.

For a custom project, add `"selected": true` to any weapon or ability in an upgrade phase. Set `"loadout": {"enabled": true, "moveToFront": true}` to put every selection on the front. With `moveToFront` off (the default), `applyWeapons` controls whether selected weapons appear on the front. An enabled loadout with no checks means no upgrades. A project without either field opens in its original view. Weapon targets use `replaces` and match the name or an entry in the base weapon's optional `aliases` list. Matching ignores case and repeated spaces. The Marine has an alias for the printed “C-14 RIFFLE” spelling.

## Adding data

Drag one unit JSON file into the editor, choose **Project → Import unit JSON**, or paste it in **Edit JSON**. Old numbered Terran projects import through the same menu. **Project → New unit** starts with the selected unit's faction. The new unit has no abilities, weapons, portrait or upgrades. The cost field suggests a faction currency. To include a unit every time the editor loads, add its file to [data/units](data/units/) and rebuild the site. Use a new filename and a unique portrait ID so the supplied reference units stay intact.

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
- **Stats** accept numbers and strings such as `"4/7"` and `"5+"`. Missing stats display a dash. Protoss includes Shield. The optional `combat` indicator runs from 1 (close) to 5 (ranged), or null. The base is a printed label such as `"32MM"`, `"40×100MM"` or `"FLIGHT STAND"`.
- **Sheet** is optional source metadata. For example, `"sheet": {"wave": 3, "page": 6, "faction": "TERRAN"}` identifies the sixth page in the Terran Wave 3 PDF. The link stays with the original sheet even if you edit the draft’s faction. Presets without a sheet are grouped with Wave 1. Source metadata does not affect the printed card.
- **Pictures** use a filename stem in `portrait`, resolved under [src/portraits](src/portraits/). Supported extensions are .jpg, .jpeg, .png and .webp. An embedded `image` data URL takes precedence. The JSON dialog hides this large string while preserving it on apply. Crop is [horizontal percent, vertical percent, zoom]. Absent artwork uses initials.
- **Rules** are plain text. Use line breaks to separate list items or paragraphs. [emphasis.mjs](web/emphasis.mjs) recognizes references to unit, weapon, ability and keyword names on either face, plus gameplay terms, distances, rolls and modifiers. Renaming a weapon changes the bolding of references on both faces. The actual wording stays as you typed it. There is no markup or emphasis field.

## Rendering and fidelity

The library covers 16 Terran, 21 Zerg and 20 Protoss unit profiles. All 57 JSON records use the same [schema](unit.schema.json) and [renderer](web/render.mjs). The source PDFs are unnecessary for development, testing and hosting.

- [Loadout](web/loadout.mjs) computes the printable faces from the complete draft. Filtering, replacement and front placement leave the original choices intact.
- [Frame](web/frame.mjs) draws the portrait window, name, stats, supply tiers, tags and classification directly from the draft. Each faction shares a palette and [vector symbol](data/factions.json). A portrait ID resolves only the artwork. The renderer has no lookup table of unit layouts.
- [Abilities](web/abilities.mjs) measures text from the JSON with inferred emphasis, costs and badges. Each ability stays with its orders. The renderer tries two columns in reading order and, for odd counts, a final full-width row. It scores the height and column balance. A short last line can be pulled up with up to 5% horizontal compression. The same logic handles edited, stock and custom units.
- [Panels](web/panels.mjs) draws the borders, [phase banners](web/banner.mjs), tables and measured abilities. Highlight boxes follow the rendered fields. Crowded faces try tighter spacing and full-width wrapping before smaller type. Small text produces a warning and overflow stops export.
- [Browser integration](web/browser.mjs) loads card assets as needed. The [PNG exporter](web/png.mjs) writes a 300 dpi physical size without changing the pixels.

## Tests and visual comparison

Run `npm test` to exercise the browser renderer with an offline Canvas implementation. Run `npm run compare` to create [the local comparison report](output/ability-comparison/index.html), measurements and 300 dpi PNGs. Open the HTML file locally to browse the panels, compare overlays or inspect full faces. The report stays outside the static site.

The tests include a repeatable sample of 80 generated drafts with blank, oversized and unusual values. Run `FUZZ_CASES=1000 node --test test/fuzz.test.mjs` for a longer run. It checks both faces, field validation, layout bounds and whether rendering leaves the draft unchanged.

The [reference images](test/pdf.mjs) are assembled independently and verified against [RGB hashes of the 52 Wave 1 PDF crops](test/print-hashes.json) at 1914 × 1264 pixels. Print layers live under [test/print](test/print/) and stay out of the static build. A separate test replaces each preset’s portrait ID with an embedded image and verifies that both faces remain pixel-identical to the preset. The editor tests rebuild all 61 sets of phase panels from empty drafts and verify the page mapping for the 35 later presets. The generated cards can differ from the PDF in typography, frame details, spacing and line wrapping.

For Waves 2–4, the [render tests](test/render.test.mjs) check all 189 printed ability entries across both faces against [text hashes](test/print-rules.json) extracted from the nine English PDFs. Each check covers the name, badge, cost, description and any orders in the correct phase. Whitespace and spacing before the ability name’s colon are normalized. These waves have text references only.

To audit the references, put the nine PDFs listed above in one directory with their original filenames. With Poppler’s `pdftotext` installed, run `node scripts/print-rules.mjs /path/to/sheets --text` to read the extracted rules or `node scripts/print-rules.mjs /path/to/sheets | diff -u test/print-rules.json -` to compare hashes. The [extractor](scripts/print-rules.mjs) reads only the PDFs. Regular tests run offline without Poppler.

The [component comparison](output/ability-comparison/components.html) shows the original crop, the shared renderer’s output and an RGB difference image. The [tests](test/components.test.mjs) use new drafts without preset IDs to check 117 stat, supply, tag, trait, faction, subfaction and emblem examples. For each field and value, the most frequent identical source crop wins. Tied stats favor the most common column position for that faction. Remaining ties follow PDF sheet order. Only the tests and report read these reference crops.

The tests compare the outer bounds of the text or emblem at the original coordinates. They check all four straight edges and the smaller caption or tab number separately for 95 stat and supply boxes. A one-pixel shift fails these measurements. The report also measures exact RGB matches and color differences across each crop. Matching bounds still allows variations in antialiasing, shading and letter shapes.

The panel comparison covers 87 panels containing 132 abilities and three orders. [Line lengths](test/print-lines.json) count non-space characters on each original PDF line from word coordinates. Tests check text order, column choices, line counts and wrap agreement. For pixel comparison, each ability area starts at the panel top or just below the weapon table. The shorter area is padded in white without rescaling. The report includes absolute position and height differences. Browser rasterization may vary.

The suite also covers loadout combinations, individual upgrades, equipped fronts, full-width Marine table strips, isolated stat edits, custom units, portrait crops, PNG resolution, validation and legacy projects. Automatic emphasis is compared with [135 printed descriptions](test/print-weights.json). Four descriptions where Vile and Zealot use inconsistent printed styling follow the shared emphasis rules.
