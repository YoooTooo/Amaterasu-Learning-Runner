import { BaseTransport } from "./transport.js";

export interface InMemoryTransportOptions {
  latencyMs?: number;
  dropRate?: number;
  random?: () => number;
}

export class InMemoryTransport extends BaseTransport {
  #peer: InMemoryTransport | null = null;
  #latencyMs: number;
  #dropRate: number;
  #random: () => number;

  constructor(options: InMemoryTransportOptions = {}) {
    super();
    this.#latencyMs = Math.max(0, options.latencyMs ?? 0);
    this.#dropRate = Math.min(1, Math.max(0, options.dropRate ?? 0));
    this.#random = options.random ?? Math.random;
  }

  pairWith(peer: InMemoryTransport): void {
    this.#peer = peer;
  }

  async connect(): Promise<void> {
    if (!this.#peer) throw new Error("In-memory transport has no peer");
    this.setStatus("connecting");
    await Promise.resolve();
    this.setStatus("open");
  }

  send(data: string): void {
    if (this.status !== "open" || !this.#peer || this.#peer.status !== "open") {
      throw new Error("In-memory transport is not open");
    }
    if (this.#random() < this.#dropRate) return;
    const peer = this.#peer;
    setTimeout(() => peer.deliver(data), this.#latencyMs);
  }

  close(code = 1000, reason = "closed"): void {
    if (this.status === "closed") return;
    const peer = this.#peer;
    this.emitClose({ code, reason });
    if (peer && peer.status !== "closed") peer.emitClose({ code, reason });
  }

  private deliver(data: string): void {
    if (this.status === "open") this.emitMessage(data);
  }
}

export function createInMemoryTransportPair(options: InMemoryTransportOptions = {}): readonly [InMemoryTransport, InMemoryTransport] {
  const left = new InMemoryTransport(options);
  const right = new InMemoryTransport(options);
  left.pairWith(right);
  right.pairWith(left);
  return [left, right] as const;
}
