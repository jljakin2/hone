import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

import packageJson from "../../../package.json";

// Reading what a link in a note points at: the page's own title and site name,
// nothing more. It runs on the server, against addresses a writer typed, so it
// is guarded: web addresses only, public hosts only (checked when the socket
// connects, so a name cannot resolve to a public address and then a private
// one), a few redirects, a short time and a small read.

/**
 * How Hone names itself to the sites it reads, as sites such as Wikipedia ask
 * of automated clients: product, version, and where to find out more.
 */
export const userAgent = `Hone/${packageJson.version} (+https://github.com/jljakin2/hone; link previews)`;

export const previewLimits = {
  urlLength: 2000,
  redirects: 3,
  timeoutMs: 4000,
  bytes: 256 * 1024,
  title: 300,
  siteName: 100,
  perNote: 5,
};

export type Preview = { title: string | null; siteName: string };

const privateNames = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/i;

/** A web address Hone may read, or null. */
export function checkUrl(raw: string): URL | null {
  if (raw.length > previewLimits.urlLength) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.username || url.password) return null;
  // The default port for the scheme is dropped by URL, so any port is another.
  if (url.port) return null;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host.includes(".") && !isIP(host)) return null;
  if (privateNames.test(host)) return null;
  if (isIP(host) && !isPublicAddress(host)) return null;
  return url;
}

const blocked = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4],
] as const) {
  blocked.addSubnet(network, prefix, "ipv4");
}
for (const [network, prefix] of [
  ["::", 128],
  ["::1", 128],
  // IPv4 inside IPv6: translated (NAT64) and 6to4 reach v4 hosts. Mapped
  // addresses are checked as the IPv4 address they hold, below.
  ["64:ff9b::", 96],
  ["64:ff9b:1::", 48],
  ["2002::", 16],
  ["100::", 64],
  ["2001::", 32],
  ["2001:db8::", 32],
  ["fc00::", 7],
  ["fe80::", 10],
  ["ff00::", 8],
] as const) {
  blocked.addSubnet(network, prefix, "ipv6");
}

/** An address on the open internet: not this machine, a private network or a special range. */
export function isPublicAddress(address: string): boolean {
  const version = isIP(address);
  if (version === 4) return !blocked.check(address, "ipv4");
  if (version !== 6) return false;
  const mapped = mappedIpv4(address);
  if (mapped) return isPublicAddress(mapped);
  return !blocked.check(address, "ipv6");
}

/** The IPv4 address inside an IPv4-mapped IPv6 address (::ffff:a.b.c.d), if it is one. */
function mappedIpv4(address: string): string | null {
  const tail = address.toLowerCase().match(/^(?:0{0,4}:){0,4}:?(?:0{0,4}:)?ffff:(.+)$/)?.[1];
  if (!tail) return null;
  if (isIP(tail) === 4) return tail;
  const groups = tail.split(":");
  if (groups.length !== 2 || !groups.every((group) => /^[0-9a-f]{1,4}$/.test(group))) return null;
  const [high, low] = groups.map((group) => parseInt(group, 16));
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

type Resolve = (hostname: string) => Promise<{ address: string; family: number }[]>;

const resolveAll: Resolve = (hostname) => dnsLookup(hostname, { all: true, verbatim: true });

/**
 * The socket's own name lookup, refusing any name with a private address
 * among its answers. Checked at connect time, for every request and redirect.
 */
export function guardLookup(resolve: Resolve = resolveAll): LookupFunction {
  return (hostname, options, callback) => {
    resolve(hostname).then(
      (addresses) => {
        if (!addresses.length || !addresses.every(({ address }) => isPublicAddress(address))) {
          callback(new Error(`${hostname} is not a public host.`), "", 4);
          return;
        }
        if (options.all) {
          // The callback's types only describe the single-address form.
          (callback as unknown as (error: null, all: typeof addresses) => void)(null, addresses);
          return;
        }
        callback(null, addresses[0].address, addresses[0].family);
      },
      (error: NodeJS.ErrnoException) => callback(error, "", 4),
    );
  };
}

export type Fetched = {
  status: number;
  contentType: string | null;
  location: string | null;
  /** The start of the body, as text, never more than the limit. */
  body: () => Promise<string>;
};

export type FetchOnce = (url: URL, signal: AbortSignal) => Promise<Fetched>;

/** One GET, without following redirects, through the guarded lookup. */
const fetchOnce: FetchOnce = (url, signal) =>
  new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.get(
      url,
      {
        lookup: guardLookup(),
        signal,
        headers: { accept: "text/html", "user-agent": userAgent },
      },
      (response) => {
        const header = (name: string) => {
          const value = response.headers[name];
          return typeof value === "string" ? value : null;
        };
        resolve({
          status: response.statusCode ?? 0,
          contentType: header("content-type"),
          location: header("location"),
          body: () =>
            new Promise((done, fail) => {
              const chunks: Buffer[] = [];
              let size = 0;
              response.on("data", (chunk: Buffer) => {
                chunks.push(chunk);
                size += chunk.length;
                if (size >= previewLimits.bytes) response.destroy();
              });
              const finish = () => done(new TextDecoder().decode(Buffer.concat(chunks).subarray(0, previewLimits.bytes)));
              response.on("end", finish);
              response.on("close", finish);
              response.on("error", fail);
            }),
        });
        if (signal.aborted) response.destroy();
      },
    );
    request.on("error", reject);
  });

/** The page's title and site name, or null when it cannot or may not be read. */
export async function readPreview(raw: string, fetchPage: FetchOnce = fetchOnce): Promise<Preview | null> {
  let url = checkUrl(raw);
  const signal = AbortSignal.timeout(previewLimits.timeoutMs);
  try {
    for (let hop = 0; url && hop <= previewLimits.redirects; hop++) {
      const response = await fetchPage(url, signal);
      if (response.status >= 300 && response.status < 400 && response.location) {
        url = checkUrl(new URL(response.location, url).href);
        continue;
      }
      if (response.status !== 200) return null;
      if (!response.contentType?.toLowerCase().startsWith("text/html")) return null;
      return parsePreview(await response.body(), url);
    }
    return null;
  } catch {
    return null;
  }
}

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decode(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] === "#") {
      const point = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : whole;
    }
    return entities[code.toLowerCase()] ?? whole;
  });
}

function clean(text: string, max: number): string | null {
  const flat = decode(text).replace(/\s+/g, " ").trim();
  if (!flat) return null;
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  return `${cut.slice(0, cut.lastIndexOf(" ") > max / 2 ? cut.lastIndexOf(" ") : cut.length)}…`;
}

function meta(html: string, property: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const name = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i)?.[1];
    if (name?.toLowerCase() !== property) continue;
    const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if (content) return content;
  }
  return null;
}

/** The title and site name a page gives for itself. Nothing is summarised. */
export function parsePreview(html: string, url: URL): Preview {
  const title = meta(html, "og:title") ?? html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "";
  const siteName = meta(html, "og:site_name") ?? url.hostname.replace(/^www\./, "");
  return {
    title: clean(title, previewLimits.title),
    siteName: clean(siteName, previewLimits.siteName) ?? url.hostname,
  };
}
