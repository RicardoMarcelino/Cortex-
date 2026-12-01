import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/** IPs que nunca podem ser acessados pelo servidor (rede interna, local, metadados de nuvem). */
function privateIp(ip: string) {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const s = ip.toLowerCase();
  return s === "::1" || s === "::" || s.startsWith("fc") || s.startsWith("fd") || s.startsWith("fe80") || s.startsWith("::ffff:127.") || s.startsWith("::ffff:10.") || s.startsWith("::ffff:192.168.");
}

export async function assertPublicUrl(raw: string): Promise<URL> {
  const u = new URL(raw);
  if (!["http:", "https:"].includes(u.protocol)) throw new Error("Só links http ou https.");
  if (u.username || u.password) throw new Error("Link com usuário e senha não é aceito.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (!ips.length || ips.some(privateIp)) throw new Error("Endereço não permitido.");
  return u;
}

const decode = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();

/**
 * Título e descrição de uma página, para o cofre de links. Melhor esforço: 4 segundos, até 512 KB,
 * no máximo 3 redirecionamentos, cada um conferido contra a rede interna. Falhou: fica o endereço.
 */
export async function linkMeta(raw: string): Promise<{ title: string | null; description: string | null; finalUrl: string }> {
  let url = await assertPublicUrl(raw);
  for (let hop = 0; hop < 4; hop++) {
    const r = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(4000), headers: { "user-agent": "CortexAI/1.0 (+link preview)", accept: "text/html,application/xhtml+xml" } });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) { url = await assertPublicUrl(new URL(r.headers.get("location")!, url).toString()); continue; }
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("html")) return { title: null, description: null, finalUrl: url.toString() };
    const reader = r.body!.getReader(); let html = ""; let size = 0;
    while (size < 512 * 1024) { const { value, done } = await reader.read(); if (done) break; size += value.length; html += new TextDecoder().decode(value); if (/<\/head>/i.test(html)) break; }
    reader.cancel().catch(() => undefined);
    const meta = (p: string) => html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${p}["'][^>]+content=["']([^"']+)`, "i"))?.[1] ?? html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${p}["']`, "i"))?.[1];
    const title = meta("og:title") ?? html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ?? null;
    const description = meta("og:description") ?? meta("description") ?? null;
    return { title: title ? decode(title).slice(0, 200) : null, description: description ? decode(description).slice(0, 500) : null, finalUrl: url.toString() };
  }
  return { title: null, description: null, finalUrl: url.toString() };
}
