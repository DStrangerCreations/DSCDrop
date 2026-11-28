import { describe, expect, it } from "vitest";
import { CHUNK, MAX_BESTAND, apparaatNaam, deelTekst, formatBytes, isWebLink, leesControl, stukken, veiligeNaam } from "../src/protocol";

describe("deelTekst", () => {
  it("finds http(s) links inside text and keeps trailing punctuation out", () => {
    expect(deelTekst("Kijk op https://dscportfolio.web.app, echt!")).toEqual([
      { tekst: "Kijk op ", link: false }, { tekst: "https://dscportfolio.web.app", link: true }, { tekst: ", echt!", link: false },
    ]);
  });
  it("never turns other schemes or HTML into links", () => {
    expect(deelTekst("javascript:alert(1) <img src=x onerror=alert(1)>").every((d) => !d.link)).toBe(true);
    expect(deelTekst('http://a.nl"onmouseover="x').find((d) => d.link)?.tekst).toBe("http://a.nl");
  });
});

describe("leesControl", () => {
  it("accepts valid messages", () => {
    expect(leesControl(JSON.stringify({ t: "hoi", apparaat: "iPhone · Safari" }))).toEqual({ t: "hoi", apparaat: "iPhone · Safari" });
    expect(leesControl(JSON.stringify({ t: "bestand", id: "a1", naam: "foto.jpg", grootte: 1234, type: "image/jpeg" })))
      .toEqual({ t: "bestand", id: "a1", naam: "foto.jpg", grootte: 1234, type: "image/jpeg" });
    expect(leesControl(JSON.stringify({ t: "klaar", id: "a1" }))).toEqual({ t: "klaar", id: "a1" });
    expect(leesControl(JSON.stringify({ t: "tekst", tekst: "hoi" }))).toEqual({ t: "tekst", tekst: "hoi" });
  });

  it("rejects garbage, unknown types and bad values", () => {
    for (const raw of ["", "{", "null", "[]", JSON.stringify({ t: "wat" }),
      JSON.stringify({ t: "bestand", id: "../x", naam: "a", grootte: 1 }),
      JSON.stringify({ t: "bestand", id: "a", naam: "a", grootte: -1 }),
      JSON.stringify({ t: "bestand", id: "a", naam: "a", grootte: MAX_BESTAND + 1 }),
      JSON.stringify({ t: "bestand", id: "a", naam: "a", grootte: 1.5 }),
      JSON.stringify({ t: "tekst", tekst: "x".repeat(10_001) }),
      JSON.stringify({ t: "klaar", id: "" })])
      expect(leesControl(raw)).toBeNull();
  });

  it("sanitizes names and mime types from the other side", () => {
    const c = leesControl(JSON.stringify({ t: "bestand", id: "a", naam: "../../etc/passwd", grootte: 1, type: "text/html<script>" }));
    expect(c).toEqual({ t: "bestand", id: "a", naam: "_.._etc_passwd", grootte: 1, type: "application/octet-stream" });
  });
});

describe("veiligeNaam", () => {
  it("removes paths, control characters and leading dots", () => {
    expect(veiligeNaam("C:\\Users\\x\\doc.pdf")).toBe("C__Users_x_doc.pdf");
    expect(veiligeNaam("a\u0000b\nc.txt")).toBe("abc.txt");
    expect(veiligeNaam(".bashrc")).toBe("bashrc");
    expect(veiligeNaam("")).toBe("bestand");
    expect(veiligeNaam("x".repeat(500))).toHaveLength(180);
  });
});

describe("stukken", () => {
  it("covers every byte exactly once", () => {
    for (const size of [0, 1, CHUNK - 1, CHUNK, CHUNK + 1, 5 * CHUNK + 7]) {
      const delen = [...stukken(size)];
      expect(delen.reduce((s, [a, b]) => s + (b - a), 0)).toBe(size);
      delen.forEach(([a, b], i) => { expect(b - a).toBeLessThanOrEqual(CHUNK); if (i) expect(a).toBe(delen[i - 1][1]); });
    }
  });
});

describe("helpers", () => {
  it("formats sizes", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(1536)).toBe("1,5 KB");
    expect(formatBytes(1536, "en")).toBe("1.5 KB");
    expect(formatBytes(5 * 1024 ** 3)).toBe("5 GB");
  });
  it("names devices without details", () => {
    expect(apparaatNaam("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1")).toBe("iPhone · Safari");
    expect(apparaatNaam("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0")).toBe("Windows · Edge");
    expect(apparaatNaam("Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36")).toBe("Android · Chrome");
  });
  it("only treats http(s) as links", () => {
    expect(isWebLink("https://dscportfolio.web.app")).toBe(true);
    expect(isWebLink("javascript:alert(1)")).toBe(false);
    expect(isWebLink("kijk https://x.nl")).toBe(false);
  });
});
