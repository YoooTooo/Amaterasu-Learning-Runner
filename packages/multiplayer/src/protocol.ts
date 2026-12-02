export const PROTOCOL_VERSION = 1 as const;

export type PlayerRole = "host" | "guest";
export type SessionPhase =
  | "idle"
  | "signaling"
  | "connecting"
  | "connected"
  | "ready"
  | "playing"
  | "reconnecting"
  | "closed"
  | "error";

export interface Envelope<TType extends string = string, TPayload = unknown> {
  version: typeof PROTOCOL_VERSION;
  type: TType;
  sessionId: string;
  senderId: string;
  sequence: number;
  sentAt: number;
  payload: TPayload;
}

export interface HelloPayload {
  role: PlayerRole;
  gameId: string;
  clientVersion: string;
}

export interface ReadyPayload {
  ready: boolean;
}

export interface InputPayload<TInput = unknown> {
  tick: number;
  input: TInput;
}

export interface SnapshotPayload<TState = unknown> {
  tick: number;
  state: TState;
  checksum?: string;
}

export interface PingPayload {
  id: string;
  clientSentAt: number;
}

export interface PongPayload extends PingPayload {
  hostReceivedAt: number;
  hostSentAt: number;
}

export interface GoodbyePayload {
  reason: "left" | "timeout" | "replaced" | "error";
}

export type MultiplayerMessage<TInput = unknown, TState = unknown> =
  | Envelope<"hello", HelloPayload>
  | Envelope<"ready", ReadyPayload>
  | Envelope<"input", InputPayload<TInput>>
  | Envelope<"snapshot", SnapshotPayload<TState>>
  | Envelope<"ping", PingPayload>
  | Envelope<"pong", PongPayload>
  | Envelope<"goodbye", GoodbyePayload>;

const TYPES = new Set(["hello", "ready", "input", "snapshot", "ping", "pong", "goodbye"]);

export function isEnvelope(value: unknown): value is MultiplayerMessage {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    item.version === PROTOCOL_VERSION &&
    typeof item.type === "string" &&
    TYPES.has(item.type) &&
    typeof item.sessionId === "string" &&
    item.sessionId.length > 0 &&
    typeof item.senderId === "string" &&
    item.senderId.length > 0 &&
    Number.isSafeInteger(item.sequence) &&
    (item.sequence as number) >= 0 &&
    typeof item.sentAt === "number" &&
    Number.isFinite(item.sentAt) &&
    "payload" in item
  );
}

export function parseEnvelope(data: string): MultiplayerMessage {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    throw new Error("Received malformed multiplayer JSON");
  }
  if (!isEnvelope(value)) throw new Error("Received an invalid multiplayer message");
  return value;
}

export function createEnvelope<TType extends MultiplayerMessage["type"], TPayload>(
  type: TType,
  payload: TPayload,
  meta: { sessionId: string; senderId: string; sequence: number; now?: number },
): Envelope<TType, TPayload> {
  return {
    version: PROTOCOL_VERSION,
    type,
    sessionId: meta.sessionId,
    senderId: meta.senderId,
    sequence: meta.sequence,
    sentAt: meta.now ?? Date.now(),
    payload,
  };
}
