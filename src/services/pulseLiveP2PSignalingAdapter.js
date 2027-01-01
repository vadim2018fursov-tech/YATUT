import { subscribePulseLiveP2PSignaling } from "./realtimeService.js";

const MAX_SIGNAL_BYTES = 16 * 1024;
const CHANNEL_READY_TIMEOUT_MS = 15_000;
const LEASE_RENEW_INTERVAL_MS = 30_000;

function getSignalSize(signal) {
  try {
    return new TextEncoder().encode(JSON.stringify(signal)).byteLength;
  } catch {
    return Infinity;
  }
}

function getSupabaseConfig() {
  const env = import.meta.env || {};
  const url = String(env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
  const apiKey = String(
    env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY || ""
  ).trim();

  if (!url || !apiKey) {
    throw new Error("Supabase is not configured for P2P participant admission.");
  }
  return { url, apiKey };
}

async function callParticipantRpc({ functionName, session, streamId }) {
  if (!session?.access_token || !streamId) {
    throw new Error("An authenticated session and stream ID are required.");
  }

  const { url, apiKey } = getSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ p_stream_id: streamId }),
  });

  if (!response.ok) {
    throw new Error(`P2P participant request failed (${response.status}).`);
  }
  return response.json();
}

async function claimParticipant({ session, streamId }) {
  const result = await callParticipantRpc({
    functionName: "claim_pulse_live_p2p_participant",
    session,
    streamId,
  });
  const record = Array.isArray(result) ? result[0] : result;
  if (!record?.accepted || !["host", "viewer"].includes(record.participant_role)) {
    throw new Error("P2P participant slot is unavailable or stream access was denied.");
  }
  return {
    role: record.participant_role,
    leaseExpiresAt: record.lease_expires_at,
  };
}

async function releaseParticipant({ session, streamId }) {
  await callParticipantRpc({
    functionName: "release_pulse_live_p2p_participant",
    session,
    streamId,
  });
}

/**
 * Creates an isolated transport for the P2P spike.
 * Requires the DEV participant-lease migration and private Realtime RLS policies.
 * fromRole is checked against the claimed role for client consistency, not as
 * a security boundary; server authorization comes from the authenticated lease.
 */
export function createPulseLiveP2PSignalingTransport({
  session,
  streamId,
  onStatus = () => {},
  subscribeChannel = subscribePulseLiveP2PSignaling,
  claim = claimParticipant,
  renew = claimParticipant,
  release = releaseParticipant,
}) {
  let channel = null;
  let subscribed = false;
  let closed = false;
  let subscribePromise = null;
  let cleanup = null;
  let abortPendingSubscription = null;
  let renewTimer = null;
  let participantRole = null;
  let leaseClaimed = false;
  let releaseStarted = false;
  let renewalInFlight = false;

  function releaseLease() {
    if (!leaseClaimed || releaseStarted) return;
    releaseStarted = true;
    leaseClaimed = false;
    void release({ session, streamId }).catch(() => {});
  }

  function stopRenewal() {
    if (renewTimer) clearInterval(renewTimer);
    renewTimer = null;
  }

  function startRenewal() {
    stopRenewal();
    renewTimer = setInterval(async () => {
      if (closed || !subscribed || renewalInFlight) return;
      renewalInFlight = true;
      try {
        const lease = await renew({ session, streamId });
        if (!lease || lease.role !== participantRole) {
          throw new Error("P2P participant lease could not be renewed.");
        }
      } catch (error) {
        stopRenewal();
        subscribed = false;
        participantRole = null;
        channel?.close();
        releaseLease();
        try {
          onStatus("error", { message: error.message || "P2P participant lease expired." });
        } catch {
          // UI status callbacks must not break cleanup.
        }
      } finally {
        renewalInFlight = false;
      }
    }, LEASE_RENEW_INTERVAL_MS);
  }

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

    subscribePromise = (async () => {
      const lease = await claim({ session, streamId });
      if (!lease || !["host", "viewer"].includes(lease.role)) {
        throw new Error("P2P participant admission was denied.");
      }
      participantRole = lease.role;
      leaseClaimed = true;

      if (closed) {
        participantRole = null;
        releaseLease();
        throw new Error("P2P signaling transport was closed.");
      }

      return new Promise((resolve, reject) => {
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
            participantRole = null;
            releaseLease();
            reject(error);
            return;
          }

          subscribed = true;
          startRenewal();
          cleanup = () => {
            subscribed = false;
            stopRenewal();
            channel?.close();
            channel = null;
            releaseLease();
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
              if (
                !signal ||
                typeof signal !== "object" ||
                signal.fromRole !== (participantRole === "host" ? "viewer" : "host") ||
                getSignalSize(signal) > MAX_SIGNAL_BYTES
              ) {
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
    })();

    return subscribePromise;
  }

  function sendSignal(signal) {
    if (closed || !subscribed || !channel?.broadcast) return false;
    if (
      !signal ||
      typeof signal !== "object" ||
      signal.fromRole !== participantRole ||
      getSignalSize(signal) > MAX_SIGNAL_BYTES
    ) {
      return false;
    }
    return channel.broadcast("p2p_signal", signal);
  }

  function close() {
    if (closed) return;
    closed = true;
    subscribed = false;
    participantRole = null;
    stopRenewal();
    abortPendingSubscription?.(new Error("P2P signaling transport was closed."));
    abortPendingSubscription = null;
    cleanup?.();
    cleanup = null;
    if (channel) {
      channel.close();
      channel = null;
    }
    releaseLease();
  }

  return {
    sendSignal,
    subscribeSignals,
    close,
    getState: () => ({ subscribed, closed, participantRole }),
  };
}
