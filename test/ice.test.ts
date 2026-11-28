import { describe, expect, it } from "vitest";
import { bruikbaar } from "../src/ice";

describe("bruikbaar", () => {
  it("keeps STUN and TURN entries from the Cloudflare answer", () => {
    const uit = bruikbaar({
      iceServers: [
        { urls: ["stun:stun.cloudflare.com:3478"] },
        { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u", credential: "c" },
      ],
    });
    expect(uit).toEqual([
      { urls: ["stun:stun.cloudflare.com:3478"] },
      { urls: ["turn:turn.cloudflare.com:3478?transport=udp", "turns:turn.cloudflare.com:443?transport=tcp"], username: "u", credential: "c" },
    ]);
  });

  it("drops port 53, other schemes and TURN without credentials", () => {
    const uit = bruikbaar({
      iceServers: [
        { urls: ["turn:turn.cloudflare.com:53?transport=udp", "https://evil.example"], username: "u", credential: "c" },
        { urls: "turn:turn.cloudflare.com:3478" },
        "rommel",
      ],
    });
    expect(uit).toEqual([]);
  });

  it("accepts Metered's bare array", () => {
    expect(bruikbaar([
      { urls: "stun:stun.relay.metered.ca:80" },
      { urls: "turns:global.relay.metered.ca:443?transport=tcp", username: "u", credential: "c" },
    ])).toEqual([
      { urls: ["stun:stun.relay.metered.ca:80"] },
      { urls: ["turns:global.relay.metered.ca:443?transport=tcp"], username: "u", credential: "c" },
    ]);
  });

  it("accepts the older single-object shape and survives garbage", () => {
    expect(bruikbaar({ iceServers: { urls: "turn:t.example:3478", username: "u", credential: "c" } }))
      .toEqual([{ urls: ["turn:t.example:3478"], username: "u", credential: "c" }]);
    expect(bruikbaar(null)).toEqual([]);
    expect(bruikbaar({ iceServers: 5 })).toEqual([]);
  });
});
