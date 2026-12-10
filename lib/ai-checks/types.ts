// Shapes of the AI check report. Saved in Application.aiReport. INTERNAL ONLY: never show to vendors.

export type DomainReport = {
  host: string;
  queried: string | null; // the domain name the registry answered for
  registeredAt: string | null;
  ageDays: number | null;
  status: "pass" | "fail" | "unknown"; // unknown = lookup not possible, needs a human
  note?: string;
};

export type WebsiteReport = {
  reachable: boolean;
  statusCode: number | null;
  finalUrl: string | null;
  https: boolean;
  pricingPage: boolean;
  privacyPage: boolean;
  termsPage: boolean;
  error?: string;
};

export type DemoReport = { given: boolean; url: string | null; loads: boolean; error?: string };

export type AiReview = {
  isRealSoftware: boolean;
  descriptionHonest: boolean;
  scam: boolean;
  copiedProduct: boolean;
  adultOrIllegal: boolean;
  redFlags: string[];
  isAiTool: boolean;
  statesIncludedCredits: boolean; // does the text state a real number of included credits
  summary: string;
};
export type AiReviewResult = ({ ok: true } & AiReview) | { ok: false; error: string };

export type Outcome = "MANUAL_REVIEW" | "ON_HOLD";

export type ScoreInput = {
  domain: DomainReport;
  website: WebsiteReport;
  demo: DemoReport;
  ai: AiReviewResult;
  previousLaunches: number;
};

export type ScoreResult = {
  score: number; // 0-100
  breakdown: Record<string, number>; // points per check
  hardFails: string[]; // any entry forces ON_HOLD, whatever the score
  manualFlags: string[]; // things a human admin should look at
  outcome: Outcome;
};
