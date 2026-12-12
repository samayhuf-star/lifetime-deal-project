export type DailyStep = "payouts" | "affiliate" | "monitor";
export const ALL_DAILY_STEPS: DailyStep[] = ["payouts", "affiliate", "monitor"];

/** Reads "steps=payouts,monitor" style text into a list of valid steps (all steps if empty or unknown). */
export function parseSteps(text: string | null | undefined): DailyStep[] {
  const wanted = (text ?? "").split(",").map((s) => s.trim());
  const steps = ALL_DAILY_STEPS.filter((s) => wanted.includes(s));
  return steps.length > 0 ? steps : ALL_DAILY_STEPS;
}
