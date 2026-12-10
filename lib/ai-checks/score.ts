import { BUSINESS } from "../../config/business";
import type { ScoreInput, ScoreResult } from "./types";

/**
 * Turns the check results into a 0-100 score and an outcome. Pure function, easy to test.
 * Points per check come from BUSINESS.AI_SCORE_WEIGHTS.
 * Hard fails force ON_HOLD whatever the score: domain too young, or the AI review says
 * scam / adult / illegal. Everything else is decided by BUSINESS.AI_PASS_SCORE.
 * (There are no rejections: ON_HOLD just means "a human looks at it".)
 */
export function scoreApplication(input: ScoreInput): ScoreResult {
  const W = BUSINESS.AI_SCORE_WEIGHTS;
  const { domain, website, demo, ai } = input;
  const b: Record<string, number> = {};
  const hardFails: string[] = [];
  const manualFlags: string[] = [
    // Check 5: there is no vendor answer field yet, so a human always verifies this.
    "Check whether this product is already sold on AppSumo, Dealify or similar sites.",
  ];

  // 1. Domain age
  b.domainAge = domain.status === "pass" ? W.DOMAIN_AGE : 0;
  if (domain.status === "fail") hardFails.push(`Domain is younger than ${BUSINESS.MIN_DOMAIN_AGE_DAYS} days.`);
  if (domain.status === "unknown") manualFlags.push("Domain age could not be checked automatically.");

  // 2. Website basics
  b.siteUp = website.reachable ? W.SITE_UP : 0;
  b.https = website.https ? W.HTTPS : 0;
  b.pricingPage = website.pricingPage ? W.PRICING_PAGE : 0;
  b.privacyPage = website.privacyPage ? W.PRIVACY_PAGE : 0;
  b.termsPage = website.termsPage ? W.TERMS_PAGE : 0;
  if (!website.reachable) manualFlags.push("Website could not be reached.");

  // 3 + 7. Bedrock review (and AI credits)
  if (ai.ok) {
    b.realSoftware = ai.isRealSoftware ? W.REAL_SOFTWARE : 0;
    b.honestDescription = ai.descriptionHonest ? W.HONEST_DESCRIPTION : 0;
    const anyFlag = ai.scam || ai.copiedProduct || ai.adultOrIllegal;
    b.noRedFlags = anyFlag ? 0 : W.NO_RED_FLAGS;
    if (ai.scam) hardFails.push("AI review suspects a scam.");
    if (ai.adultOrIllegal) hardFails.push("AI review found adult or illegal content.");
    if (ai.copiedProduct) manualFlags.push("AI review suspects a copied product.");
    for (const flag of ai.redFlags) manualFlags.push(`AI red flag: ${flag}`);

    if (!ai.isAiTool) b.aiCredits = W.AI_CREDITS; // not applicable: full points
    else {
      b.aiCredits = ai.statesIncludedCredits ? W.AI_CREDITS : 0;
      if (!ai.statesIncludedCredits) manualFlags.push("AI tool does not clearly state real included credits.");
    }
  } else {
    b.realSoftware = 0;
    b.honestDescription = 0;
    b.noRedFlags = 0;
    b.aiCredits = 0;
    manualFlags.push(`AI review was not available (${ai.error}).`);
  }

  // 4. Demo login
  b.demoLogin = demo.given && demo.loads ? W.DEMO_LOGIN : 0;
  if (demo.given && !demo.loads) manualFlags.push("Demo login page did not load.");

  // 6. Previous launches
  b.previousLaunches = input.previousLaunches >= 1 ? W.PREVIOUS_LAUNCHES : 0;

  const score = Math.max(0, Math.min(100, Math.round(Object.values(b).reduce((a, n) => a + n, 0))));
  const outcome = hardFails.length > 0 || score < BUSINESS.AI_PASS_SCORE ? "ON_HOLD" : "MANUAL_REVIEW";
  return { score, breakdown: b, hardFails, manualFlags, outcome };
}
