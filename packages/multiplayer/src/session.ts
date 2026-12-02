import { ClockSynchronizer } from "./clock-sync.js";
import { createEnvelope, parseEnvelope, type MultiplayerMessage, type PlayerRole } from "./protocol.js";
import { SessionStateMachine } from "./state-machine.js";
import type { Transport } from "./transport.js";

export interface MultiplayerSessionOptions {
  sessionId: string;
  participantId: string;
  role: PlayerRole;
  gameId: string;
  clientVersion: string;
  transport: Transport;
  now?: () => number;
}

export class MultiplayerSession<TInput = unknown, TState = unknown> extends EventTarget {
  readonly state = new SessionStateMachine();
  readonly clock = new ClockSynchronizer();
  readonly #options: MultiplayerSessionOptions;
  #sequence = 0;
  #lastRemoteSequence = -1;
  #ready = false;
  #peerReady = false;
  #unsubscribers: Array<() => void> = [];

  constructor(options: MultiplayerSessionOptions) {
    super();
    this.#options = options;
  }

  get role(): PlayerRole {
    return this.#options.role;
  }

  async connect(): Promise<void> {
    this.state.transition("signaling");
    this.#unsubscribers.push(
      this.#options.transport.onMessage((data) => this.receive(data)),
      this.#options.transport.onClose(() => {
        if (this.state.phase !== "closed" && this.state.phase !== "error") this.state.transition("closed");
      }),
    );
    this.state.transition("connecting");
    await this.#options.transport.connect();
    this.state.transition("connected");
    this.send("hello", {
      role: this.role,
      gameId: this.#options.gameId,
      clientVersion: this.#options.clientVersion,
    });
  }

  setReady(ready: boolean): void {
    this.#ready = ready;
    this.send("ready", { ready });
    this.updateReadyState();
  }

  start(): void {
    if (this.role !== "host") throw new Error("Only the host may start an authoritative session");
    if (this.state.phase !== "ready") throw new Error("Both participants must be ready");
    this.state.transition("playing");
  }

  sendInput(tick: number, input: TInput): void {
    this.send("input", { tick, input });
  }

  sendSnapshot(tick: number, state: TState, checksum?: string): void {
    if (this.role !== "host") throw new Error("Only the host may send authoritative snapshots");
    this.send("snapshot", checksum === undefined ? { tick, state } : { tick, state, checksum });
  }

  ping(id = crypto.randomUUID()): void {
    this.send("ping", { id, clientSentAt: this.now() });
  }

  close(reason: "left" | "timeout" | "replaced" | "error" = "left"): void {
    if (this.#options.transport.status === "open") this.send("goodbye", { reason });
    this.#options.transport.close(1000, reason);
    this.#unsubscribers.splice(0).forEach((unsubscribe) => unsubscribe());
    if (this.state.phase !== "closed") this.state.transition("closed");
  }

  private send(type: MultiplayerMessage["type"], payload: unknown): void {
    const envelope = createEnvelope(type, payload, {
      sessionId: this.#options.sessionId,
      senderId: this.#options.participantId,
      sequence: this.#sequence++,
      now: this.now(),
    });
    this.#options.transport.send(JSON.stringify(envelope));
  }

  private receive(data: string): void {
    const message = parseEnvelope(data);
    if (message.sessionId !== this.#options.sessionId || message.senderId === this.#options.participantId) return;
    if (message.sequence <= this.#lastRemoteSequence) return;
    this.#lastRemoteSequence = message.sequence;
    if (message.type === "ready") {
      this.#peerReady = message.payload.ready;
      this.updateReadyState();
    } else if (message.type === "ping") {
      const receivedAt = this.now();
      this.send("pong", { ...message.payload, hostReceivedAt: receivedAt, hostSentAt: this.now() });
    } else if (message.type === "pong") {
      this.clock.addSample(message.payload.clientSentAt, message.payload.hostReceivedAt, message.payload.hostSentAt, this.now());
    } else if (message.type === "goodbye") {
      this.close(message.payload.reason);
      return;
    }
    this.dispatchEvent(new CustomEvent<MultiplayerMessage<TInput, TState>>("message", { detail: message as MultiplayerMessage<TInput, TState> }));
  }

  private updateReadyState(): void {
    if (this.#ready && this.#peerReady && this.state.phase === "connected") this.state.transition("ready");
    else if ((!this.#ready || !this.#peerReady) && this.state.phase === "ready") this.state.transition("connected");
  }

  private now(): number {
    return (this.#options.now ?? Date.now)();
  }
}
