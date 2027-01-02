/** PoB asks long questions; a switch needs only the thing itself. */
export const short = (label: string) => {
  const s = label
    .replace(/\^x[0-9a-f]{6}|\^\d/gi, "")
    .replace(/^(Do you (have|use)|Are you( on)?|Have you( been)?|Is the enemy|Currently)\s+/i, "")
    .replace(/[?:]\s*$/, "")
    .trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
};
/** What the kinds of enemy are called, by PoB's own value. */
export const ENEMIES: Record<string, { name: string; about: string }> = {
  None: { name: "Normal monsters", about: "What most of a map or an act is" },
  Boss: { name: "Boss", about: "Act and map bosses" },
  Pinnacle: { name: "Pinnacle boss", about: "The hardest endgame bosses, level 82 and up. They shrug off a lot, so a campaign character's damage looks tiny here." },
  Uber: { name: "Uber boss", about: "The toughest version of the endgame bosses" },
};
