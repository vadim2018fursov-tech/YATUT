import { subscribePulseLiveP2PSignaling } from "./realtimeService.js";

const MAX_SIGNAL_BYTES = 16 * 1024;
const CHANNEL_READY_TIMEOUT_MS = 15_000;

function getSignalSize(signal) {
  try {
    return new TextEncoder().encode(JSON.stringify(signal)).byteLength;
  } catch {
    return Infinity;
  }
}

/**
 * Creates an isolated transport for the P2P spike.
 * Requires private Realtime RLS policies and a server-issued participant lease.
 * The client-provided fromRole field is informational only, never authorization.
 */
export function createPulseLiveP2PSignalingTransport({
  session,
  streamId,
  onStatus = () => {},
  subscribeChannel = subscribePulseLiveP2PSignaling,
}) {
  let channel = null;
  let subscribed = false;
  let closed = false;
  let subscribePromise = null;
  let cleanup = null;
  let abortPendingSubscription = null;

  async function subscribeSignals(onSignal) {
    if (closed) {
      throw new Error("P2P signaling transport is closed.");
    }
    if (typeof onSignal !== "function") {
      throw new TypeError("A signal callback is required.");
    }
    if (subscribePromise) {
      throw new Error("P2P signaling is already subscribed.");
    }

    subscribePromise = new Promise((resolve, reject) => {
      let settled = false;
      const timeout = setTimeout(() => {
        finish(new Error("Private P2P signaling channel timed out."));
      }, CHANNEL_READY_TIMEOUT_MS);

      const finish = (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);
        abortPendingSubscription = null;

        if (error) {
          channel?.close();
          channel = null;
          reject(error);
          return;
        }

        subscribed = true;
        cleanup = () => {
          subscribed = false;
          channel?.close();
          channel = null;
        };
        resolve(cleanup);
      };

      abortPendingSubscription = finish;

      try {
        channel = subscribeChannel({
          session,
          streamId,
          onSignal: (signal) => {
            if (closed || !subscribed) return;
            if (!signal || typeof signal !== "object" || getSignalSize(signal) > MAX_SIGNAL_BYTES) {
              return;
            }
            try {
              onSignal(signal);
            } catch {
              // A consumer callback must not break the Realtime socket.
            }
          },
          onStatus: (status, detail) => {
            try {
              onStatus(status, detail);
            } catch {
              // UI status callbacks must not break transport setup.
            }
            if (status === "connected") finish();
            else if (status === "error" && !settled) {
              finish(new Error(detail?.message || "Private P2P signaling authorization failed."));
            }
          },
        });
      } catch (error) {
        finish(error);
      }
    });

    return subscribePromise;
  }

  function sendSignal(signal) {
    if (closed || !subscribed || !channel?.broadcast) return false;
    if (!signal || typeof signal !== "object" || getSignalSize(signal) > MAX_SIGNAL_BYTES) {
      return false;
    }
    return channel.broadcast("p2p_signal", signal);
  }

  function close() {
    if (closed) return;
    closed = true;
    subscribed = false;
    abortPendingSubscription?.(new Error("P2P signaling transport was closed."));
    abortPendingSubscription = null;
    cleanup?.();
    cleanup = null;
    if (channel) {
      channel.close();
      channel = null;
    }
  }

  return {
    sendSignal,
    subscribeSignals,
    close,
    getState: () => ({ subscribed, closed }),
  };
}
