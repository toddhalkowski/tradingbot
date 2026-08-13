import { createHash } from "node:crypto";

const shortenerDomains = new Set([
  "t.co", "bit.ly", "tinyurl.com", "tiny.one", "ow.ly", "buff.ly", "is.gd",
  "cutt.ly", "rebrand.ly", "shorturl.at", "lnkd.in", "goo.gl"
]);

function unique(values: string[]) {
  return Array.from(new Set(values));
}

function normalizedUrl(raw: string) {
  const value = raw.replace(/[),.;!?]+$/g, "");
  try {
    const url = new URL(value);
    url.hash = "";
    for (const key of Array.from(url.searchParams.keys())) {
      if (/^(utm_|ref$|source$|campaign$)/i.test(key)) url.searchParams.delete(key);
    }
    url.hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    return url.toString();
  } catch {
    return null;
  }
}

export function analyzePostLinks(text: string) {
  // Intentionally parse only the post text. This function never opens a URL,
  // follows a redirect, downloads content, executes code, or touches a wallet.
  const urls = Array.from(text.matchAll(/https?:\/\/[^\s<>"']+/gi))
    .map((match) => normalizedUrl(match[0]))
    .filter((url): url is string => Boolean(url));
  const domains = unique(urls.map((value) => new URL(value).hostname.replace(/^www\./, "")));
  const shorteners = domains.filter((domain) => shortenerDomains.has(domain));
  return {
    linkDomains: domains,
    linkFingerprints: unique(urls.map((value) => createHash("sha256").update(value).digest("hex"))),
    linkSafetyFlags: shorteners.map((domain) => `url_shortener:${domain}`)
  };
}

