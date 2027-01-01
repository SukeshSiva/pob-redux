export type SkillUse = { name: string; links: string[] };
export type GearUse = { slot: string; name: string; base: string; rarity: string; text?: string };
export type StatValue = { stat: string; value: number };
/** One part of a guide, such as "Act 2" or "Endgame". */
export type Stage = { name: string; level: number; nodes: number[]; skills: SkillUse[]; items?: GearUse[] };

export type Reference = {
  id: number;
  label: string;
  source: string;
  /** Ticked: its picks count and show. */
  on: boolean;
  /** Your rating, 1 to 5: a favourite counts that many times on the heatmap. */
  rank: number;
  className: string | null;
  ascendancy: string | null;
  level: number;
  mainSkill: string | null;
  treeVersion: string;
  nodes: number[];
  file: string | null;
  modified: number;
  skills: SkillUse[];
  items: GearUse[];
  stats: StatValue[];
  stages: Stage[];
};

export type Mine = { className: string | null; ascendancy: string | null; level: number; treeVersion: string; nodes: number[] };
export type Character = Mine & { /** What its damage was measured on. */ mainSkill?: string | null; name: string; account: string | null; syncedAt: number; /** Support sockets each skill gem has in the game, by the gem's name. */ sockets?: Record<string, number>; stats: StatValue[]; skills: SkillUse[]; items: GearUse[] };
export type CharacterRow = { name: string; account: string | null; level: number; className: string | null; ascendancy: string | null; syncedAt: number };
export type Plan = { name: string; path: string; modified: number; owner: string | null; project: string | null };
/** What taking a whole path adds, as a share of what the build has now; null when there is nothing to compare with. */
export type Gain = { id: number; damage: number | null; defence: number | null };
export type HubState = { refs: Reference[]; mine: Mine; points: { main: number; ascendancy: number }; character: Character | null; characters: CharacterRow[]; problems?: string[] };
