import { describe, expect, it } from "vitest";
import { createInMemoryTransportPair } from "./in-memory-transport.js";

describe("InMemoryTransport", () => {
  it("delivers messages between paired peers", async () => {
    const [host, guest] = createInMemoryTransportPair();
    await Promise.all([host.connect(), guest.connect()]);
    const received = new Promise<string>((resolve) => guest.onMessage(resolve));
    host.send("hello");
    await expect(received).resolves.toBe("hello");
  });

  it("closes both sides", async () => {
    const [host, guest] = createInMemoryTransportPair();
    await Promise.all([host.connect(), guest.connect()]);
    host.close(1000, "done");
    expect(host.status).toBe("closed");
    expect(guest.status).toBe("closed");
  });
});
