// Downloads an image from the public web for the competitor finder, safely: https only, every address
// (and every redirect) must resolve to a public IP, at most 10 MB, and the answer must be an image.
// Addresses are signed by the search route, so only photos the search returned can be fetched at all.
import { createHmac, timingSafeEqual } from "node:crypto";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const secret = () => process.env.SHELFNOTES_N8N_SECRET?.trim() || process.env.N8N_WEBHOOK_SECRET?.trim() || "shelfnotes-dev";
export const signUrl = (url: string) => createHmac("sha256", secret()).update("competitor-image:" + url).digest("hex").slice(0, 32);
export function signedOk(url: string, sig: unknown) {
  if (typeof sig !== "string" || sig.length !== 32) return false;
  return timingSafeEqual(Buffer.from(signUrl(url)), Buffer.from(sig));
}

function privateIp(ip: string) {
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    if (x.startsWith("::ffff:")) return privateIp(x.slice(7));
    return x === "::1" || x === "::" || /^f[cd]/.test(x) || /^fe[89ab]/.test(x);
  }
  const [a, b] = ip.split(".").map(Number);
  return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

async function publicHttps(raw: string) {
  const u = new URL(raw);
  if (u.protocol !== "https:" || (u.port && u.port !== "443") || u.username || u.password) throw new Error("not a public https address");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const addrs = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addrs.length || addrs.some(a => privateIp(a.address))) throw new Error("not a public address");
  return u;
}

export async function fetchPublicImage(raw: string, maxBytes = 10_000_000): Promise<Buffer> {
  let url = raw;
  for (let hop = 0; hop < 4; hop++) {
    const u = await publicHttps(url);
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(20_000), headers: { "User-Agent": "Mozilla/5.0 (compatible; ShelfNotes-research/1.0)", Accept: "image/*" } });
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { url = new URL(res.headers.get("location")!, u).href; continue; }
    if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);
    if (!/^image\//i.test(res.headers.get("content-type") ?? "")) throw new Error("not an image");
    if (Number(res.headers.get("content-length") ?? 0) > maxBytes) throw new Error("too large");
    const chunks: Buffer[] = []; let n = 0;
    for await (const c of res.body as unknown as AsyncIterable<Uint8Array>) { n += c.length; if (n > maxBytes) throw new Error("too large"); chunks.push(Buffer.from(c)); }
    return Buffer.concat(chunks);
  }
  throw new Error("too many redirects");
}
