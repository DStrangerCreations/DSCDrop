/*
 * End-to-end encryption of the connection setup.
 *
 * The invite link looks like https://dscdrop.web.app/#<room>.<key>. Everything after "#"
 * (the fragment) is never sent to any server by the browser, so the AES key only exists in
 * the QR code and on the two devices. Firestore only ever stores ciphertext: even someone
 * who can read the database can't see or tamper with the connection details.
 * (The file transfer itself is encrypted by WebRTC – DTLS – on top of that.)
 */

const b64url = {
  enc(bytes: Uint8Array): string {
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(text: string): Uint8Array<ArrayBuffer> {
    const s = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

/** Random URL-safe id; 16 bytes = 128 bits, impossible to guess. */
export function randomId(bytes = 16): string {
  return b64url.enc(crypto.getRandomValues(new Uint8Array(bytes)));
}

export interface SessieSleutel { key: CryptoKey; raw: string }

/** A fresh AES-256-GCM key, plus its URL-safe form for the invite link. */
export async function nieuweSleutel(): Promise<SessieSleutel> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return { key: await importeerSleutel(b64url.enc(bytes)), raw: b64url.enc(bytes) };
}

export async function importeerSleutel(raw: string): Promise<CryptoKey> {
  const bytes = b64url.dec(raw);
  if (bytes.length !== 32) throw new Error("ongeldige sleutel");
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

/** Encrypts text → URL-safe "iv|ciphertext" (a new random 96-bit IV every time). */
export async function versleutel(key: CryptoKey, tekst: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(tekst)));
  const uit = new Uint8Array(iv.length + ct.length);
  uit.set(iv); uit.set(ct, iv.length);
  return b64url.enc(uit);
}

/** Decrypts; throws if the data was changed or the key is wrong (GCM authenticates). */
export async function ontsleutel(key: CryptoKey, verzegeld: string): Promise<string> {
  const data = b64url.dec(verzegeld);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, key, data.slice(12));
  return new TextDecoder().decode(pt);
}

const ID = /^[A-Za-z0-9_-]{22}$/;
const SLEUTEL = /^[A-Za-z0-9_-]{43}$/;

export const uitnodigingLink = (origin: string, kamer: string, sleutel: string) => `${origin}/#${kamer}.${sleutel}`;

/** Reads "#room.key" from a URL fragment; null for anything else. */
export function leesUitnodiging(hash: string): { kamer: string; sleutel: string } | null {
  const [kamer, sleutel] = hash.replace(/^#/, "").split(".");
  return kamer && sleutel && ID.test(kamer) && SLEUTEL.test(sleutel) ? { kamer, sleutel } : null;
}
