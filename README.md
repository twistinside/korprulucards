# Unit Studio

A static Astro site for the StarCraft TMG unit card editor. The browser validates JSON, applies loadouts, renders both faces and exports individual PNGs. Imported projects and portraits stay in the browser. The hosted site needs only a static file server.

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

For a manual upload, place the **contents** of `dist/` at the root of the site with `index.html` at the top level. The site assumes a root deployment. Keep the original PDF sheets, local drafts and working directories out of the hosting folder. Anyone visiting the public site can retrieve the bundled unit text, portraits, print layers and glyph outlines. Check that you have permission to publish them before going live.

## Making a card

1. Choose Terran, Zerg, Protoss or All factions above the unit library. Pick a unit and select **Unit** or **Upgrade**.
2. Change the fields in Details, Abilities or Weapons. For structural changes, choose **Edit JSON**. You can add, remove or reorder entire phases and rows. Use **Add as new unit** to keep your original draft.
3. **Change portrait** accepts JPEG, PNG or WebP images up to 16 MB and 32 megapixels. The image fills the portrait frame on both sides. Adjust position and zoom. Transparent pixels are backed by dark navy.
4. Click the card for a larger preview. **Export PNG** downloads the current face at 1914 × 1264 pixels, 300 dpi. Switch sides to export the other one.
5. **Project → Save unit JSON** stores the current unit, including both faces and any uploaded portrait. Drafts stay in the current page only. Save each changed unit before closing or refreshing.

## Choosing upgrades

Open **Loadout** in the inspector on either face. The 17 units with printed upgrades have 52 choices between them.

- Check an upgrade to switch to **Selected**. By default the upgrade face shows only checked entries. Empty phases disappear. **Clear** removes the selections.
- Check **Move selected upgrades to front** to print the entire loadout on the **Unit** face. Selected abilities follow the base abilities in their phases, including costs and orders. Shaded rows mark the upgrades. Selected weapons join or replace the appropriate profiles. The back retains the portrait and classification. Turning this option off restores the previous weapon setting and puts the selected upgrades back on the upgrade face.
- **Apply selected weapons to unit face** starts on. A replacement takes the base weapon's place in the same phase. A weapon without a replacement target gets its own row. Selecting Haywire Missiles on a Goliath deselects Scatter Missiles because both replace Hellfire Missiles.
- **SPECIALIST** applies to one model. The squad keeps its base weapon row alongside each selected specialist weapon. Marines can show the C-14 Rifle, AGG-12 and Rocket Launcher together. The upgrade face keeps the printed replacement note.
- Turn off **Apply selected weapons to unit face** to keep the original weapons on the unit face and filter only the upgrade face. The editor leaves conditional effects, stat bonuses, points and army legality to the player.
- Switch to **Original** to see the entire card again. Switch back to **Selected** to restore your choices. Moved entries can be edited on the unit face under **Abilities** and **Weapons**. The upgrade face still lets you edit the complete list. Export each face separately. **Save unit JSON** preserves the editable unit and all choices.

For a custom project, add `"selected": true` to any weapon or ability in an upgrade phase. Set `"loadout": {"enabled": true, "moveToFront": true}` to put every selection on the front. With `moveToFront` off (the default), `applyWeapons` controls whether selected weapons appear on the front. An enabled loadout with no checks means no upgrades. A project without either field opens in its original view. Weapon targets use `replaces` and match the name or an entry in the base weapon's optional `aliases` list. Matching ignores case and repeated spaces. The Marine has an alias for the printed “C-14 RIFFLE” spelling.

## Adding data

Drag one unit JSON file into the editor, choose **Project → Import unit JSON**, or paste it in **Edit JSON**. Old numbered Terran projects import through the same menu. **Project → New unit** starts with the selected unit's faction. It sets an editable example cost in CP for Terran, BM for Zerg or PE for Protoss. Protoss starters include a Shield stat. To include a unit every time the editor loads, add its file to [data/units](data/units/) and rebuild the site. Use a new filename and a unique portrait ID so the supplied reference units stay intact.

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
- **Pictures** use a filename stem in `portrait`, resolved under [src/portraits](src/portraits/). Supported extensions are .jpg, .jpeg, .png and .webp. An embedded `image` data URL takes precedence. The JSON dialog hides this large string while preserving it on apply. Crop is [horizontal percent, vertical percent, zoom]. Absent artwork uses initials.
- **Rules** are plain text. [emphasis.mjs](web/emphasis.mjs) recognizes references to unit, weapon, ability and keyword names on either face, plus gameplay terms, distances, rolls and modifiers. Renaming a weapon changes the bolding of references on both faces. The actual wording stays as you typed it. There is no markup or emphasis field.

## Rendering and fidelity

The supplied English A4 sheets cover seven Terran, twelve Zerg and seven Protoss units. All 26 JSON records use the same [schema](unit.schema.json) and [renderer](web/render.mjs). The source PDFs are unnecessary for development, testing and hosting.

- [Loadout](web/loadout.mjs) computes the printable faces from the complete draft. Filtering, replacement and front placement leave the original choices intact.
- [Print layout](web/print.mjs) assembles the supplied designs from clean frames, labels, panel artwork and weapon rows in [public/print](public/print/). [Print metadata](data/print.json) records the original text, dimensions and portrait digests. A field's original wording and emphasis determine whether its printed artwork can be reused. At default crop, an unchanged original portrait also reproduces the original pixels when imported as an embedded image.
- [Panels](web/panels.mjs) wraps edited text and lays out equipped profiles using measured glyphs. It tries narrower spacing before reducing type, warns on small text and rejects overflow. New layouts use a [custom frame](web/frame.mjs) when the printed header cannot represent their fields. Glyphs missing from the supplied subsets use a nearby weight or the browser's fallback font.
- [Browser integration](web/browser.mjs) loads card assets as needed. The [PNG exporter](web/png.mjs) writes a 300 dpi physical size without changing the pixels.

## Tests

Run `npm test` to use the same JavaScript renderer with an offline Canvas implementation. [Reference hashes](test/print-hashes.json) were recorded from the 52 direct PDF crops at 1914 × 1264. Each hash covers the decoded RGB bytes in row order. The tests make two passes, first with the catalog portrait IDs and then with embedded original images and no portrait IDs. These are pixel comparisons in the test runtime. Browser rasterization of edited text and resampled portraits can vary.

The suite also checks all loadout subsets, every individual upgrade, the 17 fully equipped fronts, full-width Marine table strips, an isolated damage edit, custom units, portrait crops, PNG resolution, validation and legacy projects. It compares the automatic emphasis of 135 descriptions against [printed glyph weights](test/print-weights.json). Four inconsistent descriptions on Vile and Zealot keep the printed styling when unchanged.
