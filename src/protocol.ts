/*
 * The little protocol on the WebRTC data channel. Control messages are JSON strings;
 * file contents are binary chunks that belong to the file announced last (files go one
 * at a time over an ordered, reliable channel, so no per-chunk header is needed).
 * Everything that arrives is validated: the other side is not trusted blindly.
 */

/** 16 KiB: the chunk size every browser accepts on a data channel. */
export const CHUNK = 16 * 1024;
/** Received files are kept in memory until downloaded, so keep them reasonable. */
export const MAX_BESTAND = 2 * 1024 ** 3;
export const MAX_TEKST = 10_000;

export type Control =
  | { t: "hoi"; apparaat: string }
  | { t: "bestand"; id: string; naam: string; grootte: number; type: string }
  | { t: "klaar"; id: string }
  | { t: "stop"; id: string }
  | { t: "tekst"; tekst: string };

const isId = (x: unknown): x is string => typeof x === "string" && /^[A-Za-z0-9_-]{1,40}$/.test(x);

/** A file name that is safe to offer as a download: no paths, no control characters, not too long. */
export function veiligeNaam(naam: unknown): string {
  const s = String(naam ?? "")
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/^\.+/, "")
    .trim()
    .slice(0, 180);
  return s || "bestand";
}

/** Parses and validates a control message; anything unexpected → null (ignored). */
export function leesControl(raw: string): Control | null {
  let m: Record<string, unknown>;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!m || typeof m !== "object") return null;
  switch (m.t) {
    case "hoi":
      return { t: "hoi", apparaat: String(m.apparaat ?? "").slice(0, 60) };
    case "bestand": {
      const grootte = Number(m.grootte);
      if (!isId(m.id) || !Number.isSafeInteger(grootte) || grootte < 0 || grootte > MAX_BESTAND) return null;
      const type = typeof m.type === "string" && /^[\w.+-]+\/[\w.+-]+$/.test(m.type) ? m.type : "application/octet-stream";
      return { t: "bestand", id: m.id, naam: veiligeNaam(m.naam), grootte, type };
    }
    case "klaar":
    case "stop":
      return isId(m.id) ? { t: m.t, id: m.id } : null;
    case "tekst":
      return typeof m.tekst === "string" && m.tekst.length <= MAX_TEKST ? { t: "tekst", tekst: m.tekst } : null;
    default:
      return null;
  }
}

/** [start, end) byte ranges for sending a file in chunks. */
export function* stukken(grootte: number, chunk = CHUNK): Generator<[number, number]> {
  for (let start = 0; start < grootte; start += chunk) yield [start, Math.min(grootte, start + chunk)];
}

export function formatBytes(n: number, lang: "nl" | "en" = "nl"): string {
  const eenheden = ["B", "KB", "MB", "GB"];
  let i = 0;
  while (n >= 1024 && i < eenheden.length - 1) { n /= 1024; i++; }
  const getal = n.toLocaleString(lang === "nl" ? "nl-NL" : "en-GB", { maximumFractionDigits: i === 0 ? 0 : n < 10 ? 1 : 0 });
  return `${getal} ${eenheden[i]}`;
}

/** "iPhone · Safari", "Windows · Chrome" – shown to the other side, nothing more specific. */
export function apparaatNaam(ua: string): string {
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android"
    : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Apparaat";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "";
  return browser ? `${os} · ${browser}` : os;
}

/** Only http(s) links in received text become clickable. */
export const isWebLink = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** Splits text into plain parts and http(s) links, so the UI can build safe DOM nodes (never HTML). */
export function deelTekst(tekst: string): { tekst: string; link: boolean }[] {
  const delen: { tekst: string; link: boolean }[] = [];
  let laatste = 0;
  for (const m of tekst.matchAll(/https?:\/\/[^\s<>"']+/gi)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, ""); // trailing punctuation belongs to the sentence
    if (m.index > laatste) delen.push({ tekst: tekst.slice(laatste, m.index), link: false });
    delen.push({ tekst: url, link: true });
    laatste = m.index + url.length;
  }
  if (laatste < tekst.length) delen.push({ tekst: tekst.slice(laatste), link: false });
  return delen;
}
