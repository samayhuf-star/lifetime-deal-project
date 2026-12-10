// Safe web fetching for vendor-supplied URLs.
// Vendors control these URLs, so a plain fetch() could be tricked into reading our own
// server's private addresses (for example the AWS metadata service at 169.254.169.254).
// This module only allows public addresses, checks every redirect, and checks the
// address at connection time (so DNS tricks do not work either).
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { BUSINESS } from "@/config/business";

const MAX_REDIRECTS = 5;
const MAX_BYTES = 1_000_000;

export type SafeResponse = { status: number; finalUrl: string; body: string };

/** True for any address that is not a normal public internet address. */
export function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127)
    );
  }
  if (net.isIPv6(ip)) {
    const l = ip.toLowerCase();
    if (l === "::1" || l === "::") return true;
    if (l.startsWith("::ffff:")) {
      const v4 = l.slice(7);
      return net.isIPv4(v4) ? isPrivateIp(v4) : true; // unusual mapped form: block
    }
    return /^f[cd]/.test(l) || /^fe[89ab]/.test(l);
  }
  return true; // not an IP at all: block
}

/** DNS lookup that refuses private addresses. Used by the HTTP client at connect time. */
function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  callback: (err: Error | null, address: any, family?: number) => void
) {
  dns.lookup(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as dns.LookupAddress[];
    if (list.length === 0 || list.some((a) => isPrivateIp(a.address))) {
      return callback(new Error("Blocked: address is not public"), "", 0);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

/** Throws if a URL is not allowed at all (wrong protocol, custom port, private IP literal). */
function assertAllowed(url: URL) {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error("Only http and https are allowed");
  if (url.port !== "") throw new Error("Custom ports are not allowed");
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && isPrivateIp(host)) throw new Error("Blocked: address is not public");
}

/** One request, no redirect following. Reads at most MAX_BYTES of text. */
function requestOnce(url: URL): Promise<{ status: number; location: string | null; body: string }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const timeoutMs = BUSINESS.CHECK_TIMEOUT_MS;
    const req = client.request(
      url,
      {
        method: "GET",
        lookup: safeLookup as net.LookupFunction,
        headers: { "User-Agent": "LifetimeDealsBot/1.0 (application review)", Accept: "text/html,*/*;q=0.5" },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const location = typeof res.headers.location === "string" ? res.headers.location : null;
        const isText = String(res.headers["content-type"] ?? "").startsWith("text/");
        if (!isText) {
          res.destroy();
          return resolve({ status, location, body: "" });
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          chunks.push(c);
          if (size > MAX_BYTES) res.destroy(); // enough, stop reading
        });
        const finish = () => resolve({ status, location, body: Buffer.concat(chunks).toString("utf8").slice(0, MAX_BYTES) });
        res.on("end", finish);
        res.on("close", finish);
        res.on("error", finish);
      }
    );
    req.setTimeout(timeoutMs, () => req.destroy(new Error("Timed out")));
    const overall = setTimeout(() => req.destroy(new Error("Timed out")), timeoutMs * 2);
    req.on("close", () => clearTimeout(overall));
    req.on("error", reject);
    req.end();
  });
}

/** GET a public URL, following up to 5 redirects (each one is checked again). */
export async function safeGet(startUrl: string): Promise<SafeResponse> {
  let url = new URL(startUrl);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    assertAllowed(url);
    const res = await requestOnce(url);
    if ([301, 302, 303, 307, 308].includes(res.status) && res.location) {
      url = new URL(res.location, url);
      continue;
    }
    return { status: res.status, finalUrl: url.toString(), body: res.body };
  }
  throw new Error("Too many redirects");
}
