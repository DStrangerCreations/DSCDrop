/*
 * ICE servers for the WebRTC connection.
 * - STUN (public): lets the devices find a direct route to each other.
 * - TURN (Metered, free plan, fallback): a relay for networks that block the direct route,
 *   e.g. one device on Wi-Fi and the other on cable behind a router without NAT hairpinning.
 *   The relay only forwards DTLS-encrypted packets: it can't read the files and stores nothing.
 *   Direct routes always win when they work; the relay has the lowest ICE priority.
 * The Metered API key is meant for front-end use (it can only fetch TURN credentials); if the free
 * quota ever runs out, DSC Drop simply falls back to direct connections only.
 */

export const STUN: RTCIceServer[] = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];

/** Metered endpoint that returns the TURN credentials (front-end API key). Empty = STUN only. */
export const TURN_URL = "https://dscdrop.metered.live/api/v1/turn/credentials?apiKey=0e81118425e766f5e708aa67af229fb57c27";

const geldigeUrl = (u: unknown): u is string =>
  typeof u === "string" && /^(stun|turns?):/.test(u) && !/:53(\?|$)/.test(u); // browsers block port 53

/**
 * Keeps only well-formed entries from the provider's answer (a bare array, or wrapped in
 * `iceServers`) and drops port-53 URLs (without trickle ICE they would only make the
 * candidate gathering wait for a timeout).
 */
export function bruikbaar(data: unknown): RTCIceServer[] {
  const lijst = Array.isArray(data) ? data : (data as { iceServers?: unknown } | null)?.iceServers;
  const items = Array.isArray(lijst) ? lijst : lijst ? [lijst] : [];
  const uit: RTCIceServer[] = [];
  for (const s of items) {
    if (!s || typeof s !== "object") continue;
    const { urls, username, credential } = s as Record<string, unknown>;
    const goed = (Array.isArray(urls) ? urls : [urls]).filter(geldigeUrl);
    if (!goed.length) continue;
    const relay = goed.some((u) => u.startsWith("turn"));
    if (relay && (typeof username !== "string" || typeof credential !== "string")) continue;
    uit.push(relay ? { urls: goed, username: username as string, credential: credential as string } : { urls: goed });
  }
  return uit;
}

/** STUN plus, when the provider answers in time, the TURN relay. Never fails: falls back to STUN only. */
export async function haalIceServers(ms = 3000): Promise<RTCIceServer[]> {
  if (!TURN_URL) return STUN;
  try {
    const r = await fetch(TURN_URL, { signal: AbortSignal.timeout(ms), cache: "no-store" });
    if (!r.ok) return STUN;
    const relay = bruikbaar(await r.json()).filter((s) => [s.urls].flat().some((u) => u.startsWith("turn")));
    return [...STUN, ...relay];
  } catch {
    return STUN;
  }
}
