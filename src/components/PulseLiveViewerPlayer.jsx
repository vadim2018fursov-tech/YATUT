import { useEffect, useRef, useState } from "react";
import { Volume2, VolumeX, Wifi, WifiOff } from "lucide-react";
import { joinPulseLiveStream } from "../services/pulseLiveService";
import { connectPulseLiveRoom } from "../services/pulseLiveMediaAdapter";

export default function PulseLiveViewerPlayer({ session, stream }) {
  const mediaRef = useRef(null);
  const connectionRef = useRef(null);
  const [tracks, setTracks] = useState([]);
  const [state, setState] = useState("connecting");
  const [error, setError] = useState("");
  const [audioEnabled, setAudioEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let connection = null;

    async function connect() {
      setTracks([]);
      setState("connecting");
      setError("");
      setAudioEnabled(false);
      try {
        const credentials = await joinPulseLiveStream(session, stream.id);
        if (cancelled) return;
        connection = await connectPulseLiveRoom({
          url: credentials?.url,
          token: credentials?.token,
          role: "viewer",
          onTrack: ({ track }) => {
            if (!cancelled) setTracks((current) => current.includes(track) ? current : [...current, track]);
          },
          onTrackRemoved: ({ track }) => {
            if (!cancelled) setTracks((current) => current.filter((item) => item !== track));
          },
          onState: (event) => {
            if (!cancelled) setState(event?.state === "audio-playback" ? "connected" : event?.state || "connected");
          },
          onError: (mediaError) => {
            if (!cancelled) setError(mediaError?.message || "Помилка медіапотоку.");
          },
        });
        if (cancelled) {
          await connection.disconnect();
          return;
        }
        connectionRef.current = connection;
        setState("connected");
      } catch (connectError) {
        if (!cancelled) {
          setState("error");
          setError(connectError?.message || "Не вдалося підключитися до відеопотоку.");
        }
      }
    }

    connect();
    return () => {
      cancelled = true;
      connectionRef.current = null;
      if (connection) void connection.disconnect().catch(() => {});
    };
  }, [session?.access_token, session?.user?.id, stream.id]);

  useEffect(() => {
    const container = mediaRef.current;
    if (!container) return undefined;
    const attached = tracks.map((track) => {
      const element = track.attach();
      element.autoplay = true;
      if (element.tagName === "VIDEO") {
        element.className = "pulse-live-player__remote-video";
        element.playsInline = true;
        element.muted = true;
      } else {
        element.className = "pulse-live-player__remote-audio";
      }
      container.appendChild(element);
      return { track, element };
    });
    return () => {
      attached.forEach(({ track, element }) => {
        track.detach(element);
        element.remove();
      });
    };
  }, [tracks]);

  async function enableAudio() {
    try {
      await connectionRef.current?.startAudio();
      setAudioEnabled(true);
      const video = mediaRef.current?.querySelector("video");
      if (video) video.muted = true;
    } catch (audioError) {
      setError(audioError?.message || "Не вдалося увімкнути звук. Перевірте гучність пристрою.");
    }
  }

  return (
    <section className="pulse-live-player">
      <div ref={mediaRef} className="pulse-live-player__media" />
      <div className="pulse-live-player__shade" />
      <div className="pulse-live-player__top">
        <span className="pulse-live-player__live"><i /> LIVE</span>
        <span className="pulse-live-player__viewers">
          {state === "connected" ? <Wifi size={14} /> : <WifiOff size={14} />}
          {state === "reconnecting" ? "Відновлення…" : state === "connected" ? "Підключено" : "Підключення"}
        </span>
      </div>
      {(state !== "connected" || tracks.length === 0) && (
        <div className="pulse-live-player__center">
          <span className="pulse-live-player__pulse"><Wifi size={29} /></span>
          <small>ВІДЕОПОТІК</small>
          <strong>{state === "error" ? "Не вдалося підключитися" : state === "connected" ? "Очікуємо відео автора…" : "Підключаємо відео…"}</strong>
          {error && <p>{error}</p>}
        </div>
      )}
      {state === "connected" && !audioEnabled && (
        <button type="button" className="pulse-live-player__audio" onClick={enableAudio}>
          <Volume2 size={16} /> Увімкнути звук
        </button>
      )}
      {audioEnabled && <span className="pulse-live-player__audio-state"><VolumeX size={14} /> Звук увімкнено</span>}
    </section>
  );
}
