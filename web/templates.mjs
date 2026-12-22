import templates from "../data/print.json" with { type: "json" };
import { faces, flatten } from "./model.mjs";

const sources = Object.entries(templates);
const headerKeys = (fields) =>
  Object.keys(fields)
    .filter((k) => !/^(unit|upgrade)\./.test(k))
    .sort()
    .join("|");
const printedKeys = new Map(sources.map(([, s]) => [s, headerKeys(s.values)]));

// An acquired ability can introduce a phase missing from the base card.
export function ribbon(faction, face, phase) {
  for (const [id, s] of sources) {
    if (s.faction !== faction) continue;
    const region = s[face].regions[s.phases[face].indexOf(phase)];
    if (region && region.end > region.left) return { id, region };
  }
}

export function templateFor(project, fields = flatten(project)) {
  if (!project.image && !project.portrait) return;
  const keys = headerKeys(fields);
  const matches = sources.filter(
    ([, s]) =>
      s.faction === project.faction.toUpperCase() &&
      s.combat === project.combat &&
      keys === printedKeys.get(s),
  );
  const identified = matches.find(([id]) => id === project.portrait);
  if (identified) return identified;
  // An imported project can provide only an embedded image. Different units
  // sometimes share the same header and phase names, so also compare the text.
  const candidates = matches.filter(([, s]) =>
    faces.every((face) => {
      const phases = project[face];
      return (
        phases.length === s.phases[face].length && phases.every((p, i) => p.phase === s.phases[face][i])
      );
    }),
  );
  const score = ([, s]) => Object.keys(fields).filter((k) => fields[k] === s.values[k]).length;
  return candidates.sort((a, b) => score(b) - score(a))[0];
}
