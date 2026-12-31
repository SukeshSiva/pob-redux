/** Support sockets a skill gem can ever have. */
export const MOST = 5;

/** Sockets a skill gem comes with when it is cut at this level, before any orb. */
export const cutWith = (gemLevel: number) => (gemLevel >= 20 ? 5 : gemLevel >= 15 ? 4 : gemLevel >= 10 ? 3 : 2);

const ORBS: Record<number, string> = { 3: "Lesser", 4: "Greater", 5: "Perfect" };
/** What opens the nth socket of a gem. */
export const opener = (nth: number) => (ORBS[nth] ? `${ORBS[nth]} Jeweller's Orb` : null);

export type Socket<T> = { nth: number; gem: T | null; locked: boolean };
/** The row of sockets under a skill: its supports in order, then the open ones, then those still to unlock. */
export function row<T>(gems: T[], open: number): Socket<T>[] {
  return Array.from({ length: Math.max(MOST, gems.length) }, (_, i) => ({ nth: i + 1, gem: gems[i] ?? null, locked: i >= open }));
}

/** "Weapon 1" and "Weapon 2" take the same things. */
export const family = (slot: string) => slot.replace(/ \d+$/, "");
