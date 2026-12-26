import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Camera, CameraOff, Mic, MicOff, Radio, Square } from "lucide-react";

import {
  createPulseLiveStream,
  endPulseLiveStream,
  startPulseLiveStream,
} from "../services/pulseLiveService";
import {
  connectPulseLiveRoom,
  createPulseLiveLocalTracks,
  stopPulseLiveLocalTracks,
} from "../services/pulseLiveMediaAdapter";

import "../styles/pulse-live-studio.css";

const AUDIENCES = [
  { value: "public", label: "Для всіх" },
  { value: "followers", label: "Підписники" },
  { value: "friends", label: "Друзі" },
  { value: "private", label: "Лише я" },
];

export default function PulseLiveStudio({ authSession, onNavigate }) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [visibility, setVisibility] = useState("public");
  const [busy, setBusy] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [live, setLive] = useState(false);
  const [streamId, setStreamId] = useState(null);
  const [localTracks, setLocalTracks] = useState([]);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [microphoneEnabled, setMicrophoneEnabled] = useState(true);
  const [connectionState, setConnectionState] = useState("idle");
  const [error, setError] = useState("");
  const videoRef = useRef(null);
  const connectionRef = useRef(null);
  const streamRef = useRef(null);
  const tracksRef = useRef([]);
  const sessionRef = useRef(authSession);

  useEffect(() => {
    sessionRef.current = authSession;
  }, [authSession]);

  useEffect(() => {
    const videoTrack = localTracks.find((track) => track.kind === "video");
    if (!videoTrack || !videoRef.current) return undefined;
    const element = videoTrack.attach(videoRef.current);
    element.muted = true;
    element.autoplay = true;
    element.playsInline = true;
    return () => {
      videoTrack.detach(element);
    };
  }, [localTracks]);

  useEffect(() => {
    return () => {
      const connection = connectionRef.current;
      const id = streamRef.current;
      const tracks = tracksRef.current;
      const currentSession = sessionRef.current;
      connectionRef.current = null;
      streamRef.current = null;
      tracksRef.current = [];
      void (async () => {
        if (connection) {
          await connection.disconnect().catch(() => {});
        } else {
          stopPulseLiveLocalTracks(tracks);
        }
        if (id && currentSession?.access_token) {
          await endPulseLiveStream(currentSession, id).catch(() => {});
        }
      })();
    };
  }, []);

  async function preparePreview() {
    if (!authSession?.user?.id || busy || previewBusy || live || tracksRef.current.length) return;
    setPreviewBusy(true);
    setError("");
    try {
      const tracks = await createPulseLiveLocalTracks({ audio: true, video: true });
      tracksRef.current = tracks;
      setLocalTracks(tracks);
      setConnectionState("preview-ready");
    } catch (previewError) {
      setConnectionState("error");
      setError(previewError?.message || "Не вдалося підготувати камеру та мікрофон.");
    } finally {
      setPreviewBusy(false);
    }
  }

  async function startLive() {
    if (busy || previewBusy || live) return;
    if (!authSession?.access_token || !authSession?.user?.id) {
      setConnectionState("error");
      setError("Сесія входу неактивна. Увійдіть у ЯТУТ повторно та спробуйте ще раз.");
      return;
    }
    if (title.trim().length > 120 || description.trim().length > 2000) return;

    setBusy(true);
    setError("");
    let tracks = [];
    let createdStreamId = null;

    try {
      // Capture is deliberately initiated by this button press so the browser
      // permission prompt remains attached to an explicit user gesture.
      tracks = tracksRef.current.length ? tracksRef.current : await createPulseLiveLocalTracks({ audio: true, video: true });
      tracksRef.current = tracks;
      setLocalTracks(tracks);

      const created = await createPulseLiveStream(authSession, {
        title: title.trim() || "LIVE",
        description: description.trim(),
        visibility,
      });
      createdStreamId = created?.stream?.id;
      if (!createdStreamId) throw new Error("Не вдалося створити LIVE-сесію.");
      streamRef.current = createdStreamId;
      setStreamId(createdStreamId);

      const credentials = await startPulseLiveStream(authSession, createdStreamId);
      const connection = await connectPulseLiveRoom({
        url: credentials?.url,
        token: credentials?.token,
        role: "host",
        localTracks: tracks,
        onState: (event) => setConnectionState(event?.state === "audio-playback" ? "publishing" : event?.state || "connected"),
        onError: (mediaError) => setError(mediaError?.message || "Помилка медіапристрою."),
      });

      connectionRef.current = connection;
      setConnectionState("publishing");
      setLive(true);
    } catch (startError) {
      stopPulseLiveLocalTracks(tracks);
      tracksRef.current = [];
      setLocalTracks([]);
      let cleanupPending = false;
      if (createdStreamId) {
        try {
          await endPulseLiveStream(authSession, createdStreamId);
          streamRef.current = null;
          setStreamId(null);
        } catch {
          cleanupPending = true;
          streamRef.current = createdStreamId;
          setStreamId(createdStreamId);
        }
      }
      setConnectionState("error");
      setError(cleanupPending
        ? `${startError?.message || "Не вдалося запустити прямий ефір."} Не вдалося автоматично скасувати сесію — натисніть «Скасувати сесію».`
        : startError?.message || "Не вдалося запустити прямий ефір.");
    } finally {
      setBusy(false);
    }
  }

  async function stopLive() {
    if (busy) return;
    setBusy(true);
    setError("");
    const connection = connectionRef.current;
    const id = streamRef.current;

    let mediaCleanupError = null;
    try {
      if (connection) await connection.disconnect();
      else stopPulseLiveLocalTracks(tracksRef.current);
    } catch (disconnectError) {
      mediaCleanupError = disconnectError;
    }

    try {
      // End the durable stream even if the local media transport failed to disconnect.
      if (id) await endPulseLiveStream(authSession, id);
      connectionRef.current = null;
      streamRef.current = null;
      setConnectionState("ended");
      setLive(false);
      setStreamId(null);
      setLocalTracks([]);
      tracksRef.current = [];
      if (mediaCleanupError) {
        setError("Ефір завершено. Медіаз’єднання закрилося з попередженням; перевірте індикатор камери.");
      }
    } catch (stopError) {
      setError(stopError?.message || "Не вдалося завершити ефір на сервері. Спробуйте ще раз.");
      // Keep the durable session reference so the user can retry server shutdown.
    } finally {
      setBusy(false);
    }
  }

  async function toggleCamera() {
    const next = !cameraEnabled;
    try {
      await connectionRef.current?.setCameraEnabled(next);
      setCameraEnabled(next);
    } catch (toggleError) {
      setError(toggleError?.message || "Не вдалося змінити стан камери.");
    }
  }

  async function toggleMicrophone() {
    const next = !microphoneEnabled;
    try {
      await connectionRef.current?.setMicrophoneEnabled(next);
      setMicrophoneEnabled(next);
    } catch (toggleError) {
      setError(toggleError?.message || "Не вдалося змінити стан мікрофона.");
    }
  }

  return (
    <main className="pulse-live-studio">
      <header className="pulse-live-studio__header">
        <button type="button" onClick={() => onNavigate?.("create")} disabled={busy || live}>
          <ArrowLeft size={18} /> Створити
        </button>
        <div>
          <span><Radio size={18} /></span>
          <div><small>ЯТУТ PULSE</small><h1>Новий прямий ефір</h1></div>
        </div>
        <span className={live ? "is-live" : "is-ready"}>{live ? "LIVE" : "ГОТОВНІСТЬ"}</span>
      </header>

      <div className="pulse-live-studio__layout">
        <section className="pulse-live-studio__preview">
          <video ref={videoRef} autoPlay muted playsInline />
          {!localTracks.length && (
            <div className="pulse-live-studio__placeholder">
              <Radio size={38} />
              <strong>Попередній перегляд камери</strong>
              <p>Камера та мікрофон активуються лише після окремої перевірки або натискання «Почати ефір».</p>
            </div>
          )}
          {live && <span className="pulse-live-studio__live-badge"><i /> LIVE</span>}
          {live && (
            <div className="pulse-live-studio__media-controls">
              <button type="button" onClick={toggleCamera} aria-label={cameraEnabled ? "Вимкнути камеру" : "Увімкнути камеру"}>
                {cameraEnabled ? <Camera size={18} /> : <CameraOff size={18} />}
              </button>
              <button type="button" onClick={toggleMicrophone} aria-label={microphoneEnabled ? "Вимкнути мікрофон" : "Увімкнути мікрофон"}>
                {microphoneEnabled ? <Mic size={18} /> : <MicOff size={18} />}
              </button>
            </div>
          )}
        </section>

        <aside className="pulse-live-studio__settings">
          <label>
            Назва ефіру <span>{title.length}/120</span>
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={120} placeholder="Про що поговоримо?" disabled={live || busy} />
          </label>
          <label>
            Опис <span>{description.length}/2000</span>
            <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} rows={4} placeholder="Додай короткий опис ефіру…" disabled={live || busy} />
          </label>
          <fieldset disabled={live || busy}>
            <legend>Хто побачить ефір</legend>
            <div className="pulse-live-studio__audiences">
              {AUDIENCES.map((item) => (
                <button key={item.value} type="button" className={visibility === item.value ? "is-active" : ""} onClick={() => setVisibility(item.value)}>
                  {item.label}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="pulse-live-studio__status" role="status">
            <span className={connectionState === "publishing" ? "is-live" : ""} />
            {connectionState === "publishing" ? "Ви в ефірі. Відео передається через LiveKit." :
              connectionState === "reconnecting" ? "Відновлюємо з’єднання…" :
              connectionState === "ended" ? "Ефір завершено." :
              connectionState === "error" ? "Потрібна увага." :
              connectionState === "preview-ready" ? "Камера й мікрофон готові. Можна починати ефір." : "Медіапристрої ще не активовані."}
          </div>

          {error && <p className="pulse-live-studio__error" role="alert">{error}</p>}

          {!live ? (
            streamId ? (
              <button className="pulse-live-studio__stop" type="button" onClick={stopLive} disabled={busy}>
                <Square size={17} /> {busy ? "Скасовуємо…" : "Скасувати сесію"}
              </button>
            ) : (
              <>
                {!localTracks.length && (
                  <button className="pulse-live-studio__preview-button" type="button" onClick={preparePreview} disabled={busy || previewBusy || !authSession?.user?.id}>
                    <Camera size={17} /> {previewBusy ? "Перевіряємо пристрої…" : "Перевірити камеру й мікрофон"}
                  </button>
                )}
                <button className="pulse-live-studio__start" type="button" onClick={startLive} disabled={busy || previewBusy || !authSession?.user?.id || !authSession?.access_token}>
                  <Radio size={18} /> {busy ? "Підключаємо…" : previewBusy ? "Очікуємо доступ до пристроїв…" : "Почати ефір"}
                </button>
              </>
            )
          ) : (
            <button className="pulse-live-studio__stop" type="button" onClick={stopLive} disabled={busy}>
              <Square size={17} fill="currentColor" /> {busy ? "Завершуємо…" : "Завершити ефір"}
            </button>
          )}
          <small className="pulse-live-studio__note">
            {streamId ? `ID ефіру: ${streamId}` : "Потрібен стабільний інтернет і дозвіл на камеру та мікрофон."}
          </small>
        </aside>
      </div>
    </main>
  );
}
