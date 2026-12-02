export interface ClockSample {
  roundTripMs: number;
  offsetMs: number;
}

export class ClockSynchronizer {
  #samples: ClockSample[] = [];
  readonly #maxSamples: number;

  constructor(maxSamples = 8) {
    this.#maxSamples = Math.max(1, maxSamples);
  }

  addSample(clientSentAt: number, hostReceivedAt: number, hostSentAt: number, clientReceivedAt: number): ClockSample {
    const roundTripMs = Math.max(0, clientReceivedAt - clientSentAt - (hostSentAt - hostReceivedAt));
    const offsetMs = ((hostReceivedAt - clientSentAt) + (hostSentAt - clientReceivedAt)) / 2;
    const sample = { roundTripMs, offsetMs };
    this.#samples.push(sample);
    this.#samples.sort((a, b) => a.roundTripMs - b.roundTripMs);
    this.#samples = this.#samples.slice(0, this.#maxSamples);
    return sample;
  }

  get roundTripMs(): number {
    return this.#samples[0]?.roundTripMs ?? 0;
  }

  get offsetMs(): number {
    if (!this.#samples.length) return 0;
    const best = this.#samples.slice(0, Math.min(3, this.#samples.length));
    return best.reduce((total, sample) => total + sample.offsetMs, 0) / best.length;
  }

  hostNow(localNow = Date.now()): number {
    return localNow + this.offsetMs;
  }
}
