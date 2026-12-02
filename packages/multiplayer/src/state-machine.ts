import type { SessionPhase } from "./protocol.js";

const TRANSITIONS: Record<SessionPhase, ReadonlySet<SessionPhase>> = {
  idle: new Set(["signaling", "closed"]),
  signaling: new Set(["connecting", "error", "closed"]),
  connecting: new Set(["connected", "reconnecting", "error", "closed"]),
  connected: new Set(["ready", "reconnecting", "error", "closed"]),
  ready: new Set(["playing", "connected", "reconnecting", "error", "closed"]),
  playing: new Set(["ready", "reconnecting", "error", "closed"]),
  reconnecting: new Set(["connected", "error", "closed"]),
  closed: new Set(),
  error: new Set(["closed"]),
};

export class SessionStateMachine extends EventTarget {
  #phase: SessionPhase = "idle";

  get phase(): SessionPhase {
    return this.#phase;
  }

  canTransition(next: SessionPhase): boolean {
    return this.#phase === next || TRANSITIONS[this.#phase].has(next);
  }

  transition(next: SessionPhase): void {
    if (next === this.#phase) return;
    if (!this.canTransition(next)) throw new Error(`Invalid session transition: ${this.#phase} -> ${next}`);
    const previous = this.#phase;
    this.#phase = next;
    this.dispatchEvent(new CustomEvent("change", { detail: { previous, current: next } }));
  }

  onChange(listener: (event: { previous: SessionPhase; current: SessionPhase }) => void): () => void {
    const wrapped = (event: Event) => listener((event as CustomEvent<{ previous: SessionPhase; current: SessionPhase }>).detail);
    this.addEventListener("change", wrapped);
    return () => this.removeEventListener("change", wrapped);
  }
}
