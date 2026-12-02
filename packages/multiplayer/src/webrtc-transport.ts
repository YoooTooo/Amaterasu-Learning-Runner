import type { PlayerRole } from "./protocol.js";
import type { SignalPayload, SignalingClient } from "./signaling-client.js";
import { BaseTransport } from "./transport.js";

export interface WebRtcTransportOptions {
  role: PlayerRole;
  signaling: SignalingClient;
  rtcConfiguration?: RTCConfiguration;
  connectionTimeoutMs?: number;
  peerConnectionFactory?: (configuration: RTCConfiguration) => RTCPeerConnection;
}

const DEFAULT_RTC_CONFIGURATION: RTCConfiguration = {
  iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }],
  iceTransportPolicy: "all",
};

export class WebRtcTransport extends BaseTransport {
  readonly #role: PlayerRole;
  readonly #signaling: SignalingClient;
  readonly #configuration: RTCConfiguration;
  readonly #timeoutMs: number;
  readonly #peerConnectionFactory: (configuration: RTCConfiguration) => RTCPeerConnection;
  #peer: RTCPeerConnection | null = null;
  #channel: RTCDataChannel | null = null;
  #unsubscribeSignal: (() => void) | null = null;
  #pendingIce: RTCIceCandidateInit[] = [];

  constructor(options: WebRtcTransportOptions) {
    super();
    this.#role = options.role;
    this.#signaling = options.signaling;
    this.#configuration = options.rtcConfiguration ?? DEFAULT_RTC_CONFIGURATION;
    this.#timeoutMs = options.connectionTimeoutMs ?? 30_000;
    this.#peerConnectionFactory = options.peerConnectionFactory ?? ((configuration) => new RTCPeerConnection(configuration));
  }

  async connect(): Promise<void> {
    if (this.#peer) throw new Error("WebRTC transport is already active");
    this.setStatus("connecting");
    const peer = this.#peerConnectionFactory(this.#configuration);
    this.#peer = peer;
    peer.onicecandidate = ({ candidate }) => {
      if (candidate) this.#signaling.send({ type: "ice", candidate: candidate.toJSON() });
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "failed") this.fail("WebRTC connection failed");
      if (peer.connectionState === "closed") this.emitClose({ code: 1000, reason: "peer connection closed" });
    };
    peer.ondatachannel = ({ channel }) => this.attachChannel(channel);
    this.#unsubscribeSignal = this.#signaling.onSignal((signal) => {
      void this.handleSignal(signal).catch((error: unknown) => this.fail(error instanceof Error ? error.message : "WebRTC signaling failed"));
    });

    const opened = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("WebRTC connection timed out")), this.#timeoutMs);
      const offStatus = this.onStatus((status) => {
        if (status === "open") {
          clearTimeout(timer);
          offStatus();
          resolve();
        } else if (status === "error" || status === "closed") {
          clearTimeout(timer);
          offStatus();
          reject(new Error("WebRTC transport closed before opening"));
        }
      });
    });

    if (this.#role === "host") {
      this.attachChannel(peer.createDataChannel("kami-nihongo", { ordered: true }));
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      this.#signaling.send({ type: "offer", sdp: offer });
    }
    return opened;
  }

  send(data: string): void {
    if (!this.#channel || this.#channel.readyState !== "open") throw new Error("WebRTC data channel is not open");
    this.#channel.send(data);
  }

  close(code = 1000, reason = "closed"): void {
    this.#unsubscribeSignal?.();
    this.#unsubscribeSignal = null;
    this.#channel?.close();
    this.#peer?.close();
    this.#channel = null;
    this.#peer = null;
    this.#pendingIce = [];
    if (this.status !== "closed") this.emitClose({ code, reason });
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.#channel = channel;
    channel.onopen = () => this.setStatus("open");
    channel.onmessage = (event) => {
      if (typeof event.data === "string") this.emitMessage(event.data);
    };
    channel.onclose = () => {
      if (this.status !== "closed") this.emitClose({ code: 1000, reason: "data channel closed" });
    };
    channel.onerror = () => this.fail("WebRTC data channel error");
  }

  private async handleSignal(signal: SignalPayload): Promise<void> {
    const peer = this.#peer;
    if (!peer) return;
    if (signal.type === "offer" && this.#role === "guest") {
      await peer.setRemoteDescription(signal.sdp);
      await this.flushPendingIce(peer);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      this.#signaling.send({ type: "answer", sdp: answer });
    } else if (signal.type === "answer" && this.#role === "host") {
      await peer.setRemoteDescription(signal.sdp);
      await this.flushPendingIce(peer);
    } else if (signal.type === "ice") {
      if (peer.remoteDescription) await peer.addIceCandidate(signal.candidate);
      else this.#pendingIce.push(signal.candidate);
    } else if (signal.type === "peer-left") {
      this.close(4001, "peer left");
    }
  }

  private fail(reason: string): void {
    this.setStatus("error");
    this.close(4000, reason);
  }

  private async flushPendingIce(peer: RTCPeerConnection): Promise<void> {
    const candidates = this.#pendingIce.splice(0);
    for (const candidate of candidates) await peer.addIceCandidate(candidate);
  }
}
