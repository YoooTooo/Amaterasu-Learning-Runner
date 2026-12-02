export type TransportStatus = "idle" | "connecting" | "open" | "closed" | "error";

export interface TransportCloseEvent {
  code: number;
  reason: string;
}

export interface Transport {
  readonly status: TransportStatus;
  connect(): Promise<void>;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onMessage(listener: (data: string) => void): () => void;
  onStatus(listener: (status: TransportStatus) => void): () => void;
  onClose(listener: (event: TransportCloseEvent) => void): () => void;
}

type ListenerMap = {
  message: (data: string) => void;
  status: (status: TransportStatus) => void;
  close: (event: TransportCloseEvent) => void;
};

export abstract class BaseTransport implements Transport {
  #status: TransportStatus = "idle";
  #listeners: { [K in keyof ListenerMap]: Set<ListenerMap[K]> } = {
    message: new Set(),
    status: new Set(),
    close: new Set(),
  };

  get status(): TransportStatus {
    return this.#status;
  }

  abstract connect(): Promise<void>;
  abstract send(data: string): void;
  abstract close(code?: number, reason?: string): void;

  onMessage(listener: ListenerMap["message"]): () => void {
    return this.subscribe("message", listener);
  }
  onStatus(listener: ListenerMap["status"]): () => void {
    return this.subscribe("status", listener);
  }
  onClose(listener: ListenerMap["close"]): () => void {
    return this.subscribe("close", listener);
  }

  protected setStatus(status: TransportStatus): void {
    if (this.#status === status) return;
    this.#status = status;
    this.emit("status", status);
  }
  protected emitMessage(data: string): void {
    this.emit("message", data);
  }
  protected emitClose(event: TransportCloseEvent): void {
    this.setStatus("closed");
    this.emit("close", event);
  }

  private subscribe<K extends keyof ListenerMap>(type: K, listener: ListenerMap[K]): () => void {
    (this.#listeners[type] as Set<ListenerMap[K]>).add(listener);
    return () => (this.#listeners[type] as Set<ListenerMap[K]>).delete(listener);
  }
  private emit<K extends keyof ListenerMap>(type: K, value: Parameters<ListenerMap[K]>[0]): void {
    for (const listener of this.#listeners[type]) {
      (listener as (item: Parameters<ListenerMap[K]>[0]) => void)(value);
    }
  }
}
