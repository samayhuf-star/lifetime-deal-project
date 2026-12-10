import net from "node:net";
import { BUSINESS } from "@/config/business";
import type { DomainReport } from "@/lib/ai-checks/types";

const DAY = 24 * 60 * 60 * 1000;
let bootstrap: Map<string, string> | null = null; // TLD -> RDAP server URL

/** Loads the official IANA list that says which RDAP server answers for which TLD. */
async function rdapServerFor(tld: string): Promise<string | null> {
  if (!bootstrap) {
    const res = await fetch("https://data.iana.org/rdap/dns.json", { signal: AbortSignal.timeout(BUSINESS.CHECK_TIMEOUT_MS) });
    if (!res.ok) throw new Error(`IANA bootstrap returned ${res.status}`);
    const json = (await res.json()) as { services: [string[], string[]][] };
    const map = new Map<string, string>();
    for (const [tlds, urls] of json.services) {
      const url = urls.find((u) => u.startsWith("https://")) ?? urls[0];
      for (const t of tlds) map.set(t.toLowerCase(), url);
    }
    bootstrap = map;
  }
  return bootstrap.get(tld.toLowerCase()) ?? null;
}

/** Candidate domain names to ask about: "app.shop.co.uk" -> app.shop.co.uk, shop.co.uk, co.uk. */
function candidates(host: string): string[] {
  const labels = host.split(".");
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) out.push(labels.slice(i).join("."));
  return out;
}

/**
 * Domain age check through RDAP (the modern WHOIS), using the registry's own server.
 * Pass = registered at least MIN_DOMAIN_AGE_DAYS ago. Fail = younger.
 * Unknown = could not find out (some TLDs have no RDAP): a human must check.
 */
export async function checkDomain(productUrl: string): Promise<DomainReport> {
  let host = "";
  try {
    host = new URL(productUrl).hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  } catch {
    return { host: productUrl, queried: null, registeredAt: null, ageDays: null, status: "unknown", note: "Invalid URL" };
  }
  const unknown = (note: string): DomainReport => ({ host, queried: null, registeredAt: null, ageDays: null, status: "unknown", note });
  if (net.isIP(host)) return unknown("Website uses an IP address, not a domain name");

  try {
    const server = await rdapServerFor(host.split(".").pop() ?? "");
    if (!server) return unknown("No RDAP server for this TLD");
    const base = server.endsWith("/") ? server : `${server}/`;

    for (const name of candidates(host)) {
      const res = await fetch(`${base}domain/${encodeURIComponent(name)}`, {
        headers: { Accept: "application/rdap+json" },
        signal: AbortSignal.timeout(BUSINESS.CHECK_TIMEOUT_MS),
      });
      if (res.status === 404) continue; // not a registered domain, try the parent
      if (!res.ok) return unknown(`RDAP answered ${res.status}`);
      const json = (await res.json()) as { events?: { eventAction: string; eventDate: string }[] };
      const registered = json.events?.find((e) => e.eventAction === "registration")?.eventDate;
      const time = registered ? Date.parse(registered) : NaN;
      if (Number.isNaN(time)) return unknown("No registration date in RDAP answer");

      const ageDays = Math.floor((Date.now() - time) / DAY);
      return {
        host, queried: name, registeredAt: new Date(time).toISOString(), ageDays,
        status: ageDays >= BUSINESS.MIN_DOMAIN_AGE_DAYS ? "pass" : "fail",
      };
    }
    return unknown("Domain not found in RDAP");
  } catch (err) {
    return unknown(`RDAP lookup failed: ${(err as Error).message}`);
  }
}
