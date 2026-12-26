let liveKitSdkPromise = null;

async function loadLiveKitSdk() {
  if (!liveKitSdkPromise) {
    liveKitSdkPromise = import("livekit-client").catch((error) => {
      liveKitSdkPromise = null;
      throw error;
    });
  }

  return liveKitSdkPromise;
}

function ensureSupportedBrowser(sdk) {
  if (typeof window === "undefined" || !sdk.isBrowserSupported()) {
    throw new Error("Цей браузер або WebView не підтримує потрібні функції LIVE.");
  }
}

function validateRoomCredentials(url, token) {
  if (!url || !token) {
    throw new Error("Не отримано адресу або токен LIVE-сесії.");
  }

  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error("Адреса LIVE-сервера некоректна.");
  }

  const localDevelopmentHost = ["localhost", "127.0.0.1"].includes(parsed.hostname);
  if (parsed.protocol !== "wss:" && !(localDevelopmentHost && parsed.protocol === "ws:")) {
    throw new Error("LIVE-сервер має використовувати захищене WSS-з'єднання.");
  }
}

export function preloadPulseLiveSdk() {
  return loadLiveKitSdk();
}

export async function getPulseLiveSdkCapabilities() {
  const sdk = await loadLiveKitSdk();
  return {
    supported: typeof window !== "undefined" && sdk.isBrowserSupported(),
    adaptiveStream: sdk.supportsAdaptiveStream(),
    dynacast: sdk.supportsDynacast(),
  };
}

/**
 * Call from an explicit creator action, before requesting the host token.
 * This keeps camera/microphone permission prompts inside a user gesture and
 * prevents a database stream from being marked live before device access works.
 */
export async function createPulseLiveLocalTracks({
  audio = true,
  video = true,
} = {}) {
  const sdk = await loadLiveKitSdk();
  ensureSupportedBrowser(sdk);

  if (!audio && !video) {
    throw new Error("Оберіть камеру або мікрофон для ефіру.");
  }

  try {
    return await sdk.createLocalTracks({ audio, video });
  } catch (error) {
    const name = error?.name || "";
    if (name === "NotAllowedError" || name === "PermissionDeniedError") {
      throw new Error("Немає дозволу на камеру або мікрофон. Перевірте дозволи ЯТУТ у налаштуваннях пристрою.", { cause: error });
    }
    if (name === "NotFoundError" || name === "DevicesNotFoundError") {
      throw new Error("Не знайдено камеру або мікрофон на цьому пристрої.", { cause: error });
    }
    throw error;
  }
}

export function stopPulseLiveLocalTracks(tracks = []) {
  for (const track of tracks) {
    try {
      track.detach();
      track.stop();
    } catch {
      // Continue cleanup for remaining tracks.
    }
  }
}

/**
 * Connects to a room using a short-lived token returned by pulse-live-control.
 * Host tracks must be preflighted with createPulseLiveLocalTracks() before
 * calling the server start action. Viewer sessions never publish local media.
 */
export async function connectPulseLiveRoom({
  url,
  token,
  role = "viewer",
  localTracks = [],
  onTrack,
  onTrackRemoved,
  onState,
  onError,
} = {}) {
  let room = null;

  try {
    validateRoomCredentials(url, token);

    if (role !== "host" && role !== "viewer") {
      throw new Error("Невідома роль учасника LIVE.");
    }
    if (role === "host" && localTracks.length === 0) {
      throw new Error("Спочатку перевірте доступ до камери та мікрофона.");
    }
    if (role === "viewer" && localTracks.length > 0) {
      throw new Error("Глядач не може публікувати локальні медіадоріжки.");
    }

    const sdk = await loadLiveKitSdk();
    ensureSupportedBrowser(sdk);

    room = new sdk.Room({
      adaptiveStream: true,
      dynacast: true,
      stopLocalTrackOnUnpublish: true,
    });

    room
      .on(sdk.RoomEvent.TrackSubscribed, (track, publication, participant) => {
        onTrack?.({ track, publication, participant });
      })
      .on(sdk.RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
        track.detach();
        onTrackRemoved?.({ track, publication, participant });
      })
      .on(sdk.RoomEvent.Reconnecting, () => onState?.({ state: "reconnecting" }))
      .on(sdk.RoomEvent.Reconnected, () => onState?.({ state: "connected" }))
      .on(sdk.RoomEvent.Disconnected, (reason) => {
        onState?.({ state: "disconnected", reason });
      })
      .on(sdk.RoomEvent.MediaDevicesError, (error) => {
        onError?.(error);
      })
      .on(sdk.RoomEvent.AudioPlaybackStatusChanged, () => {
        onState?.({
          state: "audio-playback",
          canPlaybackAudio: room.canPlaybackAudio,
        });
      });

    await room.connect(url, token, { autoSubscribe: true });
    onState?.({ state: "connected", role });

    if (role === "host") {
      for (const track of localTracks) {
        await room.localParticipant.publishTrack(track);
      }
      onState?.({ state: "publishing", role });
    }

    let disconnected = false;
    return {
      room,
      localTracks,
      startAudio: () => room.startAudio(),
      setMicrophoneEnabled: (enabled) =>
        room.localParticipant.setMicrophoneEnabled(Boolean(enabled)),
      setCameraEnabled: (enabled) =>
        room.localParticipant.setCameraEnabled(Boolean(enabled)),
      disconnect: async () => {
        if (disconnected) return;
        disconnected = true;
        try {
          await room.disconnect();
        } finally {
          stopPulseLiveLocalTracks(localTracks);
        }
      },
    };
  } catch (error) {
    if (room) {
      try {
        await room.disconnect();
      } catch {
        // Preserve the original connection or publish error.
      }
    }
    stopPulseLiveLocalTracks(localTracks);
    throw error;
  }
}
