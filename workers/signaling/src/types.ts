import type { SignalingRoom } from "./room.js";

export interface Env {
  ROOMS: DurableObjectNamespace<SignalingRoom>;
  ALLOWED_ORIGINS: string;
}

export interface ParticipantRecord {
  id: string;
  role: "host" | "guest";
  token: string;
}

export interface SocketAttachment {
  participantId: string;
  role: "host" | "guest";
  authenticated: true;
}
