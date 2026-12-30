/** Sign-up area labels in the style "IKORODU (Ijede)" (inspired by Jumia's address book), and the search. */
export type AreaLike = { state: string; lga: string; lcda: string };

/** An LGA's own council area is stored as "<LGA> Local Government". */
export const isCouncilArea = (area: AreaLike) => area.lcda.trim().toLowerCase() === `${area.lga} Local Government`.toLowerCase();

/** The part in brackets: "Ijede" for Ijede LCDA, "Local Government" for the LGA's own council area. */
export function areaShortName(area: AreaLike): string {
  if (isCouncilArea(area)) return "Local Government";
  return area.lcda.replace(/\s+LCDA$/i, "").trim() || area.lcda;
}

/** "IKORODU (Ijede)". */
export const areaTitle = (area: AreaLike) => `${area.lga.toUpperCase()} (${areaShortName(area)})`;

/** Matches every word typed against the LGA, LCDA and state, ignoring case, spaces, dashes and slashes. */
export function areaMatches(area: AreaLike, query: string): boolean {
  const flatten = (value: string) => value.toLowerCase().replace(/[\s\-/]+/g, " ").trim();
  const haystack = flatten(`${area.lga} ${area.lcda} ${area.state}`);
  const squashed = haystack.replace(/ /g, "");
  return flatten(query).split(" ").filter(Boolean).every((word) => haystack.includes(word) || squashed.includes(word));
}
