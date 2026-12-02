import { describe, expect, it } from "vitest";
import { ClockSynchronizer } from "./clock-sync.js";

describe("ClockSynchronizer", () => {
  it("estimates round trip and host offset", () => {
    const clock = new ClockSynchronizer();
    const sample = clock.addSample(1_000, 1_060, 1_070, 1_110);
    expect(sample.roundTripMs).toBe(100);
    expect(sample.offsetMs).toBe(10);
    expect(clock.hostNow(2_000)).toBe(2_010);
  });
});
