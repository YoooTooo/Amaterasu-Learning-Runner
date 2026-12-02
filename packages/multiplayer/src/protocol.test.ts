import { describe, expect, it } from "vitest";
import { createEnvelope, isEnvelope, parseEnvelope } from "./protocol.js";

describe("multiplayer protocol", () => {
  it("creates and parses a versioned envelope", () => {
    const envelope = createEnvelope("ready", { ready: true }, {
      sessionId: "room",
      senderId: "host",
      sequence: 2,
      now: 123,
    });
    expect(isEnvelope(envelope)).toBe(true);
    expect(parseEnvelope(JSON.stringify(envelope))).toEqual(envelope);
  });

  it("rejects unknown versions and message types", () => {
    expect(isEnvelope({ version: 2, type: "ready" })).toBe(false);
    expect(() => parseEnvelope('{"version":1,"type":"surprise"}')).toThrow("invalid");
  });
});
