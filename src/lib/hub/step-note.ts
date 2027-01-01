import type { Verdict } from "./levels";

/** What the main window tells the small one, through the storage they share. */
export const STEP_KEY = "pob-redux:hub-step";
export type StepNote = {
  plan: string | null;
  level: number | null;
  left: number;
  steps: { text: string; level: number }[];
  check: { name: string; says: string; verdict: Verdict; text: string; fit: string } | null;
};
