import test from "node:test";
import assert from "node:assert/strict";
import { createCanvas } from "@napi-rs/canvas";
import { newUnit } from "../web/editor.mjs";
import { unit, render } from "./support.mjs";
import { commonComponents, crop, compareComponent } from "./components.mjs";

test("custom fields reproduce the printed box edges and text bounds of the most common examples", async () => {
  const examples = await commonComponents();
  const groups = {};
  for (const field of examples) {
    const { group, key, id, rect } = field;
    const label = group + " " + key;
    const source = unit(id);
    // Construct an unrelated unit with only the field under test in common.
    // Neither the source portrait nor a source name, phase or loadout is passed.
    const custom = newUnit(source.faction);
    custom.name = "Calibration";
    if (group === "Stat") {
      const stat = key.split(" ")[1];
      custom.stats[stat] = source.stats[stat];
    } else if (group === "Supply") {
      custom.supply = source.supply;
    } else if (group === "Trait") custom.trait = source.trait;
    else if (group === "Tags") custom.tags = source.tags;
    else custom.subfaction = source.subfaction;
    const result = await render(custom, "unit");
    const comparison = compareComponent(field, crop(result.canvas, rect));
    const [l, t, r, b] = comparison.referenceBounds;
    const [x0, y0, x1, y1] = field.ink || [0, 0, rect[2], rect[3]];
    assert.ok(
      l > x0 && t > y0 && r < x1 - 1 && b < y1 - 1 && r > l && b > t,
      label + " reference must contain unclipped ink",
    );
    assert.deepEqual(comparison.bounds, [0, 0, 0, 0], label + " ink bounds");
    if (group === "Stat" || group === "Supply") {
      assert.deepEqual(comparison.edges, [0, 0, 0, 0], label + " box edges");
      assert.deepEqual(comparison.caption, [0, 0, 0, 0], label + " caption or supply tab number");
    }
    if (group === "Stat" && source.faction === "PROTOSS") {
      assert.ok(comparison.shadowError.number < 10, label + " numeral background brightness");
      assert.ok(comparison.shadowError.caption < 10, label + " caption background brightness");
    }
    // Bound the area of the glyphs and full-color differences independently.
    // Matching a bounding rectangle alone cannot detect a change of weight.
    assert.ok(Math.abs(comparison.inkChange) < 0.1, label + " ink area");
    assert.ok(comparison.mae < 15, label + " mean absolute RGB difference");
    assert.ok(comparison.changed / comparison.area < 0.2, label + " pixels over 32 levels");
    groups[group] = (groups[group] || 0) + 1;
  }
  assert.deepEqual(groups, { Stat: 59, Supply: 36, Emblem: 3, Trait: 3, Faction: 4, Subfaction: 3, Tags: 9 });
});

test("one-pixel numeral shifts are visible even when the cut corners stay fixed", () => {
  const canvas = createCanvas(104, 105);
  const ctx = canvas.getContext("2d");
  const draw = (offset) => {
    ctx.fillStyle = "#003660";
    ctx.fillRect(0, 0, 104, 105);
    ctx.strokeStyle = ctx.fillStyle = "#fff";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(17, 5);
    for (const [x, y] of [
      [87, 5],
      [99, 17],
      [99, 87],
      [87, 99],
      [17, 99],
      [5, 87],
      [5, 17],
    ])
      ctx.lineTo(x, y);
    ctx.closePath();
    ctx.stroke();
    ctx.fillRect(45 + offset, 21 + offset, 13, 43);
    return crop(canvas, [0, 0, 104, 105]);
  };
  const result = compareComponent({ group: "Stat", pdf: draw(0), ink: [0, 10, 104, 73] }, draw(1));
  assert.deepEqual(result.referenceBounds, [45, 21, 57, 63]);
  assert.deepEqual(result.bounds, [1, 1, 1, 1]);
  assert.deepEqual(result.edges, [0, 0, 0, 0]);
});

test("unpublished numbers and tags draw independently without changing the rest of the frame", async () => {
  const draft = newUnit("PROTOSS");
  draft.name = "FIELD ARTIFICER";
  draft.trait = "UNIQUE";
  draft.stats = { shield: 7, speed: "3/6", armour: "2+", evade: "3+", hp: 11, size: 6 };
  draft.supply = Array.from({ length: 6 }, (_, i) => ({ models: i + 1, supply: i }));
  draft.tags = ["MECHANICAL", "PSIONIC", "SUPPORT", "FLYING"];
  const old = await render(draft, "unit");
  const pixels = (output, rect) => Buffer.from(crop(output.canvas, rect).data);
  assert.ok(old.boxes["supply.5.supply"]);
  draft.tags[2] = "COMMAND";
  draft.stats.speed = "8/9";
  const changed = await render(draft, "unit");
  for (const rect of [
    [710, 42, 105, 109],
    [50, 1160, 520, 74],
  ])
    assert.ok(!pixels(old, rect).equals(pixels(changed, rect)));
  for (const rect of [
    [820, 42, 1040, 126],
    [0, 183, 170, 54],
    [72, 1074, 160, 44],
  ])
    assert.ok(pixels(old, rect).equals(pixels(changed, rect)));
});
