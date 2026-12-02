import { SignalingRoom } from "./room.js";
import type { Env } from "./types.js";

export { SignalingRoom };

const ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("origin");
    const cors = corsHeaders(origin, env.ALLOWED_ORIGINS);
    if (request.method === "OPTIONS") {
      return cors ? new Response(null, { status: 204, headers: cors }) : json({ error: "Origin not allowed" }, 403);
    }
    if (origin && !cors) return json({ error: "Origin not allowed" }, 403);

    const url = new URL(request.url);
    if (request.method === "GET" && url.pathname === "/health") return json({ ok: true }, 200, cors);
    if (request.method === "POST" && url.pathname === "/v1/rooms") {
      for (let attempt = 0; attempt < 5; attempt++) {
        const roomCode = randomRoomCode();
        const response = await env.ROOMS.getByName(roomCode).fetch(new Request("https://room.internal/create", { method: "POST" }));
        if (response.status !== 409) return withHeaders(response, cors);
      }
      return json({ error: "Could not allocate a room code" }, 503, cors);
    }

    const match = url.pathname.match(/^\/v1\/rooms\/([A-Z2-9]{8})\/(join|connect)$/i);
    if (!match) return json({ error: "Not found" }, 404, cors);
    const roomCode = match[1]!.toUpperCase();
    const action = match[2]!.toLowerCase();
    const stub = env.ROOMS.getByName(roomCode);
    if (action === "join" && request.method === "POST") {
      return withHeaders(await stub.fetch(new Request("https://room.internal/join", { method: "POST" })), cors);
    }
    if (action === "connect" && request.method === "GET") {
      if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") {
        return json({ error: "WebSocket upgrade required" }, 426, cors);
      }
      return stub.fetch(new Request("https://room.internal/connect", request));
    }
    return json({ error: "Method not allowed" }, 405, cors);
  },
} satisfies ExportedHandler<Env>;

function randomRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(bytes, (value) => ROOM_CODE_ALPHABET[value % ROOM_CODE_ALPHABET.length]).join("");
}

function corsHeaders(origin: string | null, configured: string): Headers | null {
  if (!origin) return new Headers();
  const allowed = configured.split(",").map((value) => value.trim()).filter(Boolean);
  if (!allowed.includes(origin)) return null;
  return new Headers({
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "vary": "Origin",
  });
}

function json(value: unknown, status: number, extra?: Headers | null): Response {
  const headers = new Headers(extra ?? undefined);
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("cache-control", "no-store");
  return new Response(JSON.stringify(value), { status, headers });
}

function withHeaders(response: Response, extra: Headers | null): Response {
  if (!extra) return response;
  const copy = new Response(response.body, response);
  extra.forEach((value, key) => copy.headers.set(key, value));
  return copy;
}
