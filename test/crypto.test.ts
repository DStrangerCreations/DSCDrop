import { describe, expect, it } from "vitest";
import { importeerSleutel, leesUitnodiging, nieuweSleutel, ontsleutel, randomId, uitnodigingLink, versleutel } from "../src/crypto";

describe("ids and keys", () => {
  it("makes unguessable URL-safe ids", () => {
    const ids = new Set(Array.from({ length: 200 }, () => randomId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[A-Za-z0-9_-]{22}$/);
  });

  it("round-trips a key through its URL form", async () => {
    const s = await nieuweSleutel();
    expect(s.raw).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const k = await importeerSleutel(s.raw);
    expect(await ontsleutel(k, await versleutel(s.key, "hallo"))).toBe("hallo");
  });

  it("rejects keys of the wrong length", async () => {
    await expect(importeerSleutel("abc")).rejects.toThrow();
  });
});

describe("encryption", () => {
  it("encrypts unicode and long SDP-like text", async () => {
    const { key } = await nieuweSleutel();
    const tekst = "v=0\r\no=- 46117 2 IN IP4 127.0.0.1\r\n".repeat(80) + "ëmoji 🚀";
    expect(await ontsleutel(key, await versleutel(key, tekst))).toBe(tekst);
  });

  it("uses a fresh IV every time", async () => {
    const { key } = await nieuweSleutel();
    expect(await versleutel(key, "x")).not.toBe(await versleutel(key, "x"));
  });

  it("detects tampering and wrong keys (AES-GCM authenticates)", async () => {
    const a = await nieuweSleutel(), b = await nieuweSleutel();
    const ct = await versleutel(a.key, "geheim");
    const gewijzigd = ct.slice(0, -2) + (ct.endsWith("A") ? "BB" : "AA");
    await expect(ontsleutel(a.key, gewijzigd)).rejects.toThrow();
    await expect(ontsleutel(b.key, ct)).rejects.toThrow();
  });
});

describe("invite links", () => {
  it("puts room and key in the fragment, never in the path or query", async () => {
    const s = await nieuweSleutel();
    const kamer = randomId();
    const link = uitnodigingLink("https://dscdrop.web.app", kamer, s.raw);
    const url = new URL(link);
    expect(url.pathname).toBe("/");
    expect(url.search).toBe("");
    expect(leesUitnodiging(url.hash)).toEqual({ kamer, sleutel: s.raw });
  });

  it("ignores anything that isn't a valid invite", () => {
    for (const h of ["", "#", "#abc.def", "#<script>.x", `#${"a".repeat(22)}`, `#${"a".repeat(22)}.${"b".repeat(42)}`])
      expect(leesUitnodiging(h)).toBeNull();
  });
});
