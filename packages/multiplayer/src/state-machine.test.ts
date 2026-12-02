import { describe, expect, it } from "vitest";
import { SessionStateMachine } from "./state-machine.js";

describe("SessionStateMachine", () => {
  it("accepts the normal connection path", () => {
    const state = new SessionStateMachine();
    state.transition("signaling");
    state.transition("connecting");
    state.transition("connected");
    state.transition("ready");
    state.transition("playing");
    expect(state.phase).toBe("playing");
  });

  it("rejects invalid jumps", () => {
    const state = new SessionStateMachine();
    expect(() => state.transition("playing")).toThrow("Invalid session transition");
  });
});
