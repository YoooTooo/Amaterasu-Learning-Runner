import { SignalingClient, WebRtcTransport, type RoomCredentials } from "@kami-nihongo/multiplayer";

const element = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const server = element<HTMLInputElement>("server");
const room = element<HTMLInputElement>("room");
const code = element<HTMLElement>("code");
const message = element<HTMLInputElement>("message");
const send = element<HTMLButtonElement>("send");
const logElement = element<HTMLElement>("log");
let transport: WebRtcTransport | null = null;

function log(text: string): void {
  logElement.textContent += `${new Date().toLocaleTimeString()} ${text}\n`;
  logElement.scrollTop = logElement.scrollHeight;
}

async function enter(credentials: RoomCredentials): Promise<void> {
  code.textContent = credentials.roomCode;
  room.value = credentials.roomCode;
  log(`Room ${credentials.roomCode}; role=${credentials.role}`);
  const signaling = new SignalingClient({ baseUrl: server.value });
  const peerReady = new Promise<void>((resolve) => {
    if (credentials.role === "guest") resolve();
    else signaling.onSignal((signal) => {
      if (signal.type === "peer-ready") resolve();
    });
  });
  await signaling.connect(credentials);
  log("Signaling authenticated");
  if (credentials.role === "host") {
    log("Waiting for guest…");
    await peerReady;
  }
  transport = new WebRtcTransport({ role: credentials.role, signaling });
  transport.onMessage((data) => log(`Peer: ${data}`));
  transport.onStatus((status) => log(`WebRTC: ${status}`));
  await transport.connect();
  send.disabled = false;
  log("DataChannel ready");
}

element<HTMLButtonElement>("create").addEventListener("click", async () => {
  try {
    const signaling = new SignalingClient({ baseUrl: server.value });
    await enter(await signaling.createRoom());
  } catch (error) {
    log(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
  }
});

element<HTMLButtonElement>("join").addEventListener("click", async () => {
  try {
    const signaling = new SignalingClient({ baseUrl: server.value });
    await enter(await signaling.joinRoom(room.value));
  } catch (error) {
    log(`ERROR: ${error instanceof Error ? error.message : String(error)}`);
  }
});

send.addEventListener("click", () => {
  if (!transport || !message.value) return;
  transport.send(message.value);
  log(`Me: ${message.value}`);
  message.value = "";
});
