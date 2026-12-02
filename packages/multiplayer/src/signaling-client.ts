export type SignalPayload =
  | { type: "offer"; sdp: RTCSessionDescriptionInit }
  | { type: "answer"; sdp: RTCSessionDescriptionInit }
  | { type: "ice"; candidate: RTCIceCandidateInit }
  | { type: "peer-ready" }
  | { type: "peer-left" };

export interface RoomCredentials {
  roomCode: string;
  participantId: string;
  token: string;
  role: "host" | "guest";
  expiresAt: number;
}

interface RoomResponse {
  roomCode: string;
  participantId: string;
  token: string;
  role: "host" | "guest";
  expiresAt: number;
}

export interface SignalingClientOptions {
  baseUrl: string;
  fetch?: typeof globalThis.fetch;
  webSocketFactory?: (url: string) => WebSocket;
  connectionTimeoutMs?: number;
}

export class SignalingClient extends EventTarget {
  readonly #baseUrl: string;
  readonly #fetch: typeof globalThis.fetch;
  readonly #webSocketFactory: (url: string) => WebSocket;
  readonly #connectionTimeoutMs: number;
  #socket: WebSocket | null = null;

  constructor(options: SignalingClientOptions) {
    super();
    this.#baseUrl = options.baseUrl.replace(/\/$/, "");
    this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
    this.#webSocketFactory = options.webSocketFactory ?? ((url) => new WebSocket(url));
    this.#connectionTimeoutMs = options.connectionTimeoutMs ?? 30_000;
  }

  async createRoom(): Promise<RoomCredentials> {
    return this.roomRequest("/v1/rooms", { method: "POST" });
  }

  async joinRoom(roomCode: string): Promise<RoomCredentials> {
    const code = roomCode.trim().toUpperCase();
    return this.roomRequest(`/v1/rooms/${encodeURIComponent(code)}/join`, { method: "POST" });
  }

  async connect(credentials: RoomCredentials): Promise<void> {
    if (this.#socket) throw new Error("Signaling socket is already active");
    const url = new URL(this.#baseUrl);
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
    url.pathname = `/v1/rooms/${encodeURIComponent(credentials.roomCode)}/connect`;
    const socket = this.#webSocketFactory(url.toString());
    this.#socket = socket;

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        socket.close(4008, "connection timeout");
        reject(new Error("Signaling connection timed out"));
      }, this.#connectionTimeoutMs);
      socket.addEventListener("open", () => {
        socket.send(JSON.stringify({
          type: "authenticate",
          participantId: credentials.participantId,
          token: credentials.token,
        }));
      }, { once: true });
      socket.addEventListener("message", (event) => {
        const message = parseSignal(event.data);
        if (message.type === "authenticated") {
          clearTimeout(timer);
          resolve();
          return;
        }
        if (message.type === "error") {
          clearTimeout(timer);
          reject(new Error(typeof message.message === "string" ? message.message : "Signaling server rejected the connection"));
          return;
        }
        this.dispatchEvent(new CustomEvent<SignalPayload>("signal", { detail: message as SignalPayload }));
      });
      socket.addEventListener("close", (event) => {
        clearTimeout(timer);
        this.#socket = null;
        this.dispatchEvent(new CustomEvent("close", { detail: { code: event.code, reason: event.reason } }));
      });
      socket.addEventListener("error", () => reject(new Error("Signaling WebSocket failed")), { once: true });
    });
  }

  send(signal: Exclude<SignalPayload, { type: "peer-ready" } | { type: "peer-left" }>): void {
    if (!this.#socket || this.#socket.readyState !== WebSocket.OPEN) throw new Error("Signaling socket is not open");
    this.#socket.send(JSON.stringify(signal));
  }

  onSignal(listener: (signal: SignalPayload) => void): () => void {
    const wrapped = (event: Event) => listener((event as CustomEvent<SignalPayload>).detail);
    this.addEventListener("signal", wrapped);
    return () => this.removeEventListener("signal", wrapped);
  }

  close(): void {
    this.#socket?.close(1000, "client closed");
    this.#socket = null;
  }

  private async roomRequest(path: string, init: RequestInit): Promise<RoomCredentials> {
    const response = await this.#fetch(`${this.#baseUrl}${path}`, {
      ...init,
      headers: { "content-type": "application/json", ...init.headers },
    });
    const data = await response.json() as RoomResponse | { error: string };
    if (!response.ok || "error" in data) throw new Error("error" in data ? data.error : `Signaling request failed (${response.status})`);
    return data;
  }
}

function parseSignal(data: unknown): { type: string; [key: string]: unknown } {
  if (typeof data !== "string") throw new Error("Unsupported binary signaling message");
  const value = JSON.parse(data) as unknown;
  if (!value || typeof value !== "object" || typeof (value as { type?: unknown }).type !== "string") {
    throw new Error("Invalid signaling message");
  }
  return value as { type: string; [key: string]: unknown };
}
