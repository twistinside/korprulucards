// Printed terms are case sensitive. References to the names in the project are not.
const terms = [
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
];
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const longest = (a, b) => b.length - a.length;
const raw = String.raw;
const value = raw`(?:D\d+(?:[+-]\d+)?|\d+|X)(?:[+"″”])?`;
const bounded = (parts) => raw`(?<![\w-])(?:${parts.join("|")})(?![\w-])`;
const rules = new RegExp(
  bounded([
    raw`Once [Pp]er (?:Game|Round|Activation)`,
    raw`Size \d+`,
    raw`(?:Wholly )?Within ${value}`,
    raw`[+-]\d+ Modifier`,
    raw`\d+["″”](?: Move)?`,
    raw`\d*D\d+(?:[+-]\d+)?`,
    raw`(?<=at least )\d+|(?<=add )\d+|(?<=of )\d+(?= or less)|(?<=below )\d+`,
    raw`Move, Disengage`,
    raw`LONG RANGE\.(?=$)`,
    raw`(?!(?:CP|HP|ROA)\b)[A-Z][A-Z0-9-]+(?: (?:Speed|Range|Armour|Evade|Hit Points|Size|Supply|RoA|Hit Rolls?|Hit|Shield))?(?: \([^()]+\)(?: \d+\+)?)?`,
    raw`Within (?:Range|${value})`,
    raw`Range to ${value}`,
    raw`(?:(?<=CP cost )reduced by|by|as) ${value}`,
    raw`CP(?= cost\b)`,
    "X",
    raw`\d+(?= (?:additional|fewer|dice|for Contesting)\b)`,
    raw`Remove(?= the Activation Marker)`,
    raw`S Dice: ${value}`,
    raw`Surge Type: [A-Z][a-z]+(?:, [A-Z][a-z]+)*`,
    ...terms.sort(longest).map((t) => escape(t) + "s?"),
  ]),
  "g",
);

export function emphasis(fields) {
  const names = new Set();
  for (const [key, text] of Object.entries(fields)) {
    if (key === "name" || /\.(name|replaces)$/.test(key)) names.add(text.trim().replace(/:+$/, ""));
    if (key.endsWith(".keywords") && text !== "-") {
      for (const keyword of text.split(", ")) names.add(keyword.replace(/\s*\([^()]*\)$/, "").trim());
    }
  }
  names.delete("");
  const patterns = [rules];
  if (names.size)
    patterns.push(new RegExp(bounded([...names].sort(longest).map(escape)) + raw`(?: \([^()]+\))?`, "gi"));
  return (text) => {
    const bold = new Uint8Array(text.length);
    for (const pattern of patterns) {
      for (const m of text.matchAll(pattern)) {
        const end = m.index + m[0].length;
        if (m[0] === "Supply" && text.startsWith(" cost", end)) continue;
        if (m[0] === "Damage" && text.slice(0, m.index).endsWith("Unit suffers ")) continue;
        bold.fill(1, m.index, end);
      }
    }
    return bold;
  };
}
