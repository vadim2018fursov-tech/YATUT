import test from "node:test";
import assert from "node:assert/strict";
import { createPulseLiveP2PSignalingTransport } from "../src/services/pulseLiveP2PSignalingAdapter.js";

function createFakeChannelHarness() {
  let callbacks;
  const sent = [];
  let closed = false;

  const subscribeChannel = (options) => {
    callbacks = options;
    return {
      broadcast: (event, payload) => {
        if (closed) return false;
        sent.push({ event, payload });
        return true;
      },
      close: () => { closed = true; },
    };
  };

  return {
    subscribeChannel,
    emitStatus: (status, detail) => callbacks?.onStatus(status, detail),
    emitSignal: (signal) => callbacks?.onSignal(signal),
    sent,
    isClosed: () => closed,
  };
}

test("P2P signaling cannot send before private channel authorization", async () => {
  const fake = createFakeChannelHarness();
  const transport = createPulseLiveP2PSignalingTransport({
    session: { access_token: "test-token", user: { id: "user-1" } },
    streamId: "00000000-0000-4000-8000-000000000001",
    subscribeChannel: fake.subscribeChannel,
    claim: async () => ({ role: "viewer", leaseExpiresAt: "2027-01-01T00:01:30Z" }),
    renew: async () => ({ role: "viewer", leaseExpiresAt: "2027-01-01T00:02:00Z" }),
    release: async () => true,
  });

  const subscription = transport.subscribeSignals(() => {});
  await Promise.resolve();
  assert.equal(transport.sendSignal({ type: "answer", fromRole: "viewer" }), false);

  fake.emitStatus("connected");
  await subscription;

  assert.equal(transport.sendSignal({ type: "answer", fromRole: "viewer" }), true);
  assert.equal(fake.sent.length, 1);
  assert.equal(fake.sent[0].event, "p2p_signal");

  transport.close();
  assert.equal(fake.isClosed(), true);
  assert.deepEqual(transport.getState(), { subscribed: false, closed: true, participantRole: null });
});

test("P2P signaling forwards valid signals and ignores oversized payloads", async () => {
  const fake = createFakeChannelHarness();
  const received = [];
  const transport = createPulseLiveP2PSignalingTransport({
    session: { access_token: "test-token", user: { id: "user-1" } },
    streamId: "00000000-0000-4000-8000-000000000001",
    subscribeChannel: fake.subscribeChannel,
    claim: async () => ({ role: "viewer", leaseExpiresAt: "2027-01-01T00:01:30Z" }),
    renew: async () => ({ role: "viewer", leaseExpiresAt: "2027-01-01T00:02:00Z" }),
    release: async () => true,
  });

  const subscription = transport.subscribeSignals((signal) => received.push(signal));
  await Promise.resolve();
  fake.emitStatus("connected");
  await subscription;

  const valid = { type: "offer", fromRole: "host", negotiationId: "negotiation-1" };
  fake.emitSignal(valid);
  fake.emitSignal({ type: "offer", fromRole: "host", description: { sdp: "x".repeat(20_000) } });

  assert.deepEqual(received, [valid]);
  transport.close();
});


test("closing during channel authorization rejects and releases the pending subscription", async () => {
  const fake = createFakeChannelHarness();
  const transport = createPulseLiveP2PSignalingTransport({
    session: { access_token: "test-token", user: { id: "user-1" } },
    streamId: "00000000-0000-4000-8000-000000000001",
    subscribeChannel: fake.subscribeChannel,
    claim: async () => ({ role: "viewer", leaseExpiresAt: "2027-01-01T00:01:30Z" }),
    renew: async () => ({ role: "viewer", leaseExpiresAt: "2027-01-01T00:02:00Z" }),
    release: async () => true,
  });

  const subscription = transport.subscribeSignals(() => {});
  await Promise.resolve();
  transport.close();

  await assert.rejects(subscription, /was closed/);
  assert.equal(fake.isClosed(), true);
  assert.deepEqual(transport.getState(), { subscribed: false, closed: true, participantRole: null });
});
