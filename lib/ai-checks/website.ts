import { safeGet } from "@/lib/ai-checks/safeGet";
import type { DemoReport, WebsiteReport } from "@/lib/ai-checks/types";

const TEXT_LIMIT = 6000;

/** Strips scripts, styles and tags from HTML and returns plain text (shortened). */
export function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, TEXT_LIMIT);
}

/** Finds links on a page as {href, text} pairs. */
function findLinks(html: string): { href: string; text: string }[] {
  const links: { href: string; text: string }[] = [];
  const re = /<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  for (const m of html.matchAll(re)) links.push({ href: m[1], text: m[2].replace(/<[^>]+>/g, " ").trim() });
  return links;
}

/** True if the page links to something matching the pattern (by link address or link text). */
const hasLink = (links: { href: string; text: string }[], pattern: RegExp) =>
  links.some((l) => pattern.test(l.href) || pattern.test(l.text));

/** True if one of the common paths loads (status 200). */
async function anyPathLoads(origin: string, paths: string[]): Promise<boolean> {
  for (const p of paths) {
    try {
      if ((await safeGet(new URL(p, origin).toString())).status === 200) return true;
    } catch {
      /* try the next path */
    }
  }
  return false;
}

/**
 * Website check: is it up, HTTPS, and does it have pricing, privacy and terms pages?
 * Also returns the homepage text, which is passed to the Bedrock review.
 */
export async function checkWebsite(productUrl: string): Promise<{ report: WebsiteReport; text: string }> {
  const empty: WebsiteReport = {
    reachable: false, statusCode: null, finalUrl: null, https: false,
    pricingPage: false, privacyPage: false, termsPage: false,
  };
  try {
    const home = await safeGet(productUrl);
    const reachable = home.status >= 200 && home.status < 400;
    const links = findLinks(home.body);
    const origin = new URL(home.finalUrl).origin;

    const pricingRe = /pricing|\bplans?\b/i;
    const privacyRe = /privacy/i;
    const termsRe = /\bterms\b|conditions/i;

    // Use the link on the page; if none, try the usual paths.
    const pricingPage = hasLink(links, pricingRe) || (await anyPathLoads(origin, ["/pricing", "/plans"]));
    const privacyPage = hasLink(links, privacyRe) || (await anyPathLoads(origin, ["/privacy", "/privacy-policy"]));
    const termsPage = hasLink(links, termsRe) || (await anyPathLoads(origin, ["/terms", "/terms-of-service", "/terms-and-conditions"]));

    return {
      report: {
        reachable, statusCode: home.status, finalUrl: home.finalUrl,
        https: new URL(home.finalUrl).protocol === "https:", pricingPage, privacyPage, termsPage,
      },
      text: htmlToText(home.body),
    };
  } catch (err) {
    return { report: { ...empty, error: (err as Error).message }, text: "" };
  }
}

/** Demo login check: finds the first link in the vendor's text and checks that it loads. */
export async function checkDemoLogin(demoLogin: string | null): Promise<DemoReport> {
  if (!demoLogin) return { given: false, url: null, loads: false };
  const match = demoLogin.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return { given: true, url: null, loads: false, error: "No link found in the demo login text" };

  const url = match[0].replace(/[.,;:)\]]+$/, "");
  try {
    const res = await safeGet(url);
    return { given: true, url, loads: res.status >= 200 && res.status < 400 };
  } catch (err) {
    return { given: true, url, loads: false, error: (err as Error).message };
  }
}
