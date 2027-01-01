const DEFAULT_ICE_SERVERS = [
  { urls: "stun:stun.l.google.com:19302" },
];

const MAX_PENDING_CANDIDATES = 64;
const MAX_SIGNAL_BYTES = 16 * 1024;
const DISCONNECT_GRACE_MS = 10_000;

function assertConfig({ role, negotiationId, sendSignal, subscribeSignals }) {
  if (role !== "host" && role !== "viewer") {
    throw new TypeError('P2P role must be "host" or "viewer".');
  }
  if (typeof negotiationId !== "string" || negotiationId.length < 8 || negotiationId.length > 128) {
    throw new TypeError("A valid server-issued negotiation ID is required.");
  }
  if (typeof sendSignal !== "function" || typeof subscribeSignals !== "function") {
    throw new TypeError("A trusted signaling transport is required.");
  }
}

function signalSize(signal) {
  try {
    return new TextEncoder().encode(JSON.stringify(signal)).byteLength;
  } catch {
    return Infinity;
  }
}

/**
 * Isolated one-host/one-viewer WebRTC media transport.
 *
 * IMPORTANT: sendSignal/subscribeSignals must be backed by a private,
 * server-authorized channel and an atomic server-side participant admission
 * mechanism. This module does not authenticate participants or enforce
 * audience limits. It must not be connected to the current public Realtime
 * channels.
 */
export async function createPulseLiveP2PConnection({
  role,
  negotiationId,
  localStream = null,
  sendSignal,
  subscribeSignals,
  onTrack = () => {},
  onState = () => {},
  onError = () => {},
  iceServers = DEFAULT_ICE_SERVERS,
}) {
  assertConfig({ role, negotiationId, sendSignal, subscribeSignals });

  if (typeof RTCPeerConnection === "undefined") {
    throw new Error("WebRTC is not supported in this browser or WebView.");
  }
  if (role === "host" && (!localStream || typeof localStream.getTracks !== "function")) {
    throw new TypeError("The host must provide an active local media stream.");
  }
  if (!Array.isArray(iceServers) || iceServers.length > 8) {
    throw new TypeError("Invalid ICE server configuration.");
  }

  const peer = new RTCPeerConnection({ iceServers });
  let unsubscribe = null;
  let closed = false;
  let failed = false;
  let disconnectTimer = null;
  let signalQueue = Promise.resolve();
  let pendingCandidates = [];
  let remoteDescriptionSet = false;
  let offerStarted = false;

  const emitState = (state, detail = null) => {
    try {
      onState(state, detail);
    } catch {
      // UI observers must not break media transport cleanup.
    }
  };

  const fail = (error) => {
    if (closed || failed) return;
    failed = true;
    emitState("failed", error);
    try {
      onError(error);
    } catch {
      // Error observers are isolated from transport cleanup.
    }
    void close();
  };

  async function publish(signal) {
    if (closed || failed) return;
    const envelope = { ...signal, negotiationId };
    if (signalSize(envelope) > MAX_SIGNAL_BYTES) {
      throw new Error("P2P signaling message exceeds the allowed size.");
    }
    const result = await sendSignal(envelope);
    if (result === false) {
      throw new Error("Private P2P signaling channel is not ready.");
    }
  }

  async function flushCandidates() {
    const queued = pendingCandidates;
    pendingCandidates = [];
    for (const candidate of queued) {
      await peer.addIceCandidate(candidate);
    }
  }

  async function handleSignal(signal) {
    if (closed || failed || !signal || typeof signal !== "object") return;
    if (signal.negotiationId !== negotiationId) return;
    if (signalSize(signal) > MAX_SIGNAL_BYTES) return;

    const expectedSenderRole = role === "host" ? "viewer" : "host";
    if (signal.fromRole !== expectedSenderRole) return;

    if (signal.type === "ice-candidate") {
      if (!signal.candidate || typeof signal.candidate !== "object") return;
      if (!remoteDescriptionSet) {
        if (pendingCandidates.length < MAX_PENDING_CANDIDATES) {
          pendingCandidates.push(signal.candidate);
        }
        return;
      }
      await peer.addIceCandidate(signal.candidate);
      return;
    }

    if (role === "viewer" && signal.type === "offer") {
      if (peer.signalingState !== "stable" || remoteDescriptionSet) return;
      if (!signal.description || signal.description.type !== "offer") return;

      await peer.setRemoteDescription(signal.description);
      remoteDescriptionSet = true;
      await flushCandidates();

      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      await publish({
        type: "answer",
        fromRole: role,
        description: peer.localDescription,
      });
      emitState("negotiating");
      return;
    }

    if (role === "host" && signal.type === "answer") {
      if (peer.signalingState !== "have-local-offer" || remoteDescriptionSet) return;
      if (!signal.description || signal.description.type !== "answer") return;

      await peer.setRemoteDescription(signal.description);
      remoteDescriptionSet = true;
      await flushCandidates();
      emitState("negotiating");
    }
  }

  function enqueueSignal(signal) {
    signalQueue = signalQueue
      .then(() => handleSignal(signal))
      .catch((error) => fail(error));
  }

  peer.addEventListener("icecandidate", (event) => {
    if (!event.candidate || closed || failed) return;
    void publish({
      type: "ice-candidate",
      fromRole: role,
      candidate: event.candidate.toJSON(),
    }).catch(fail);
  });

  peer.addEventListener("track", (event) => {
    if (closed || failed) return;
    try {
      onTrack(event.streams?.[0] || null, event);
    } catch (error) {
      fail(error);
    }
  });

  peer.addEventListener("connectionstatechange", () => {
    if (closed || failed) return;
    const state = peer.connectionState;
    emitState(state);

    if (state === "connected") {
      if (disconnectTimer) clearTimeout(disconnectTimer);
      disconnectTimer = null;
    } else if (state === "failed") {
      fail(new Error("P2P connection failed. This network may require a TURN relay."));
    } else if (state === "disconnected" && !disconnectTimer) {
      disconnectTimer = setTimeout(() => {
        disconnectTimer = null;
        if (!closed && peer.connectionState === "disconnected") {
          fail(new Error("P2P connection was lost."));
        }
      }, DISCONNECT_GRACE_MS);
    }
  });

  if (role === "host") {
    for (const track of localStream.getTracks()) {
      if (track.readyState === "live") {
        peer.addTrack(track, localStream);
      }
    }
    if (peer.getSenders().length === 0) {
      peer.close();
      throw new Error("The host media stream has no active tracks.");
    }
  }

  try {
    const cleanup = await subscribeSignals(enqueueSignal);
    if (typeof cleanup !== "function") {
      throw new Error("Signaling transport did not provide a cleanup function.");
    }
    unsubscribe = cleanup;

    if (role === "host" && !offerStarted) {
      offerStarted = true;
      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await publish({
        type: "offer",
        fromRole: role,
        description: peer.localDescription,
      });
      emitState("negotiating");
    } else {
      emitState("waiting-for-host");
    }
  } catch (error) {
    await close();
    throw error;
  }

  async function close() {
    if (closed) return;
    closed = true;

    if (disconnectTimer) clearTimeout(disconnectTimer);
    disconnectTimer = null;

    try {
      unsubscribe?.();
    } catch {
      // Continue releasing the peer connection even if transport cleanup fails.
    }
    unsubscribe = null;

    pendingCandidates = [];
    try {
      peer.close();
    } catch {
      // Peer may already have been closed by the browser.
    }

    emitState(failed ? "failed" : "closed");
  }

  return {
    peerConnection: peer,
    close,
    getState: () => ({
      connectionState: peer.connectionState,
      signalingState: peer.signalingState,
      closed,
      failed,
    }),
  };
}
