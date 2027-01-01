import test from "node:test";
import assert from "node:assert/strict";
import { createPulseLiveP2PConnection } from "../src/services/pulseLiveP2PMediaAdapter.js";

class FakePeerConnection extends EventTarget {
  constructor() {
    super();
    this.connectionState = "new";
    this.signalingState = "stable";
    this.localDescription = null;
    this.remoteDescription = null;
    this.candidates = [];
    this.senders = [];
    this.closed = false;
  }
  addTrack(track, stream) {
    this.senders.push({ track, stream });
  }
  getSenders() {
    return this.senders;
  }
  async createOffer() {
    return { type: "offer", sdp: "fake-offer" };
  }
  async createAnswer() {
    return { type: "answer", sdp: "fake-answer" };
  }
  async setLocalDescription(description) {
    this.localDescription = description;
    this.signalingState = description.type === "offer" ? "have-local-offer" : "stable";
  }
  async setRemoteDescription(description) {
    this.remoteDescription = description;
    this.signalingState = description.type === "offer" ? "have-remote-offer" : "stable";
  }
  async addIceCandidate(candidate) {
    this.candidates.push(candidate);
  }
  close() {
    this.closed = true;
    this.connectionState = "closed";
    this.signalingState = "closed";
  }
}

const originalPeer = globalThis.RTCPeerConnection;

test("rejects an invalid role before opening a peer connection", async () => {
  await assert.rejects(
    createPulseLiveP2PConnection({
      role: "spectator",
      negotiationId: "negotiation-123",
      sendSignal: async () => true,
      subscribeSignals: async () => () => {},
    }),
    /role must be/
  );
});

test("host publishes an offer and releases signaling and peer resources", async () => {
  globalThis.RTCPeerConnection = FakePeerConnection;
  let receive;
  let unsubscribed = false;
  const sent = [];

  try {
    const connection = await createPulseLiveP2PConnection({
      role: "host",
      negotiationId: "negotiation-123",
      localStream: { getTracks: () => [{ readyState: "live" }] },
      sendSignal: async (message) => { sent.push(message); return true; },
      subscribeSignals: async (handler) => {
        receive = handler;
        return () => { unsubscribed = true; };
      },
    });

    assert.equal(sent.length, 1);
    assert.equal(sent[0].type, "offer");
    assert.equal(sent[0].fromRole, "host");
    assert.equal(sent[0].negotiationId, "negotiation-123");

    await connection.close();
    assert.equal(unsubscribed, true);
    assert.equal(connection.getState().closed, true);
  } finally {
    globalThis.RTCPeerConnection = originalPeer;
  }
});

test("viewer answers only a matching host offer", async () => {
  globalThis.RTCPeerConnection = FakePeerConnection;
  let receive;
  const sent = [];

  try {
    const connection = await createPulseLiveP2PConnection({
      role: "viewer",
      negotiationId: "negotiation-123",
      sendSignal: async (message) => { sent.push(message); return true; },
      subscribeSignals: async (handler) => {
        receive = handler;
        return () => {};
      },
    });

    receive({
      type: "offer",
      fromRole: "host",
      negotiationId: "wrong-session",
      description: { type: "offer", sdp: "stale" },
    });
    receive({
      type: "offer",
      fromRole: "host",
      negotiationId: "negotiation-123",
      description: { type: "offer", sdp: "valid" },
    });
    await new Promise((resolve) => setImmediate(resolve));

    assert.equal(sent.length, 1);
    assert.equal(sent[0].type, "answer");
    assert.equal(sent[0].description.type, "answer");

    await connection.close();
  } finally {
    globalThis.RTCPeerConnection = originalPeer;
  }
});
