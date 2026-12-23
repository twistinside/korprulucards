import variants from "../data/portrait-variants.json" with { type: "json" };

// Alternate photographs share a profile. Each selection opens a regular unit
// document with the matching portrait and a link to its own printed page.
export function presetOptions(card) {
  const artwork = variants[card.portrait];
  if (!artwork) return [{ card }];
  return [
    { card, label: artwork.label },
    ...artwork.alternates.map(({ label, page, portrait }) => ({
      label,
      card: { ...card, portrait, sheet: { ...card.sheet, page } },
    })),
  ];
}
