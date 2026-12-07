import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Eye,
  MapPin,
  MessageCircle,
  Radio,
  Send,
  Share2,
} from "lucide-react";

import {
  loadPulseLiveChatMessages,
  loadPulseLiveStreams,
  sendPulseLiveChatMessage,
  subscribePulseLiveRealtime,
} from "../services/pulseLiveService";

import { shareYatutItem } from "../utils/shareYatutItem";

function initials(value = "") {
  return String(value).trim().slice(0, 1).toUpperCase() || "Я";
}

function normalizeStream(row) {
  const host = Array.isArray(row.host) ? row.host[0] : row.host;
  const hostName = host?.full_name || host?.username || "Автор ЯТУТ";

  return {
    id: row.id,
    title: row.title,
    description: row.description || "",
    status: row.status,
    startedAt: row.started_at,
    author: {
      id: host?.id || row.host_user_id,
      name: hostName,
      username: host?.username || "",
      avatarUrl: host?.avatar_url || "",
      initials: initials(hostName),
    },
  };
}

function normalizeMessage(row) {
  const author = Array.isArray(row.host) ? row.host[0] : row.host;
  const name = author?.full_name || author?.username || "Користувач";

  return {
    id: row.id,
    body: row.body,
    createdAt: row.created_at,
    author: {
      name,
      avatarUrl: author?.avatar_url || "",
      initials: initials(name),
    },
  };
}

function formatTime(value) {
  if (!value) return "";
  return new Intl.DateTimeFormat("uk-UA", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

function LiveMiniCard({ stream, active, onOpen }) {
  return (
    <button
      type="button"
      className={`pulse-live-mini ${active ? "is-active" : ""}`}
      onClick={() => onOpen(stream.id)}
    >
      <div className="pulse-live-mini__media">
        <span className="pulse-live-mini__badge">LIVE</span>
      </div>
      <div className="pulse-live-mini__copy">
        <strong>{stream.title}</strong>
        <span>{stream.author.name}</span>
      </div>
    </button>
  );
}

export default function LivePage({
  onNavigate,
  initialVideoId = null,
  authSession = null,
}) {
  const [streams, setStreams] = useState([]);
  const [activeStreamId, setActiveStreamId] = useState(initialVideoId);
  const [chat, setChat] = useState([]);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [chatLoading, setChatLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [chatError, setChatError] = useState("");

  const activeStream = streams.find((stream) => stream.id === activeStreamId) || null;

  useEffect(() => {
    let mounted = true;

    async function refreshStreams() {
      if (!authSession?.access_token || !authSession?.user?.id) {
        if (mounted) {
          setStreams([]);
          setLoading(false);
          setError("Увійдіть до ЯТУТ, щоб переглядати прямі ефіри.");
        }
        return;
      }

      setLoading(true);
      setError("");

      try {
        const rows = await loadPulseLiveStreams(authSession);
        if (!mounted) return;

        const nextStreams = rows.map(normalizeStream);
        setStreams(nextStreams);
        setActiveStreamId((current) => {
          if (current && nextStreams.some((stream) => stream.id === current)) {
            return current;
          }
          if (initialVideoId && nextStreams.some((stream) => stream.id === initialVideoId)) {
            return initialVideoId;
          }
          return nextStreams[0]?.id || null;
        });
      } catch (loadError) {
        if (mounted) setError(loadError?.message || "Не вдалося завантажити ефіри.");
      } finally {
        if (mounted) setLoading(false);
      }
    }

    refreshStreams();
    return () => {
      mounted = false;
    };
  }, [authSession?.access_token, authSession?.user?.id, initialVideoId]);

  useEffect(() => {
    if (!authSession?.access_token || !activeStreamId) {
      setChat([]);
      setChatLoading(false);
      return undefined;
    }

    let mounted = true;

    async function refreshChat() {
      setChatLoading(true);
      try {
        const rows = await loadPulseLiveChatMessages(authSession, activeStreamId);
        if (mounted) {
          setChat(rows.map(normalizeMessage));
          setChatError("");
        }
      } catch (loadError) {
        if (mounted) setChatError(loadError?.message || "Не вдалося завантажити чат.");
      } finally {
        if (mounted) setChatLoading(false);
      }
    }

    async function refreshStreams() {
      try {
        const rows = await loadPulseLiveStreams(authSession);
        if (!mounted) return;
        const nextStreams = rows.map(normalizeStream);
        setStreams(nextStreams);
        if (!nextStreams.some((stream) => stream.id === activeStreamId)) {
          setActiveStreamId(nextStreams[0]?.id || null);
        }
      } catch {
        // Keep the last known stream list; the next realtime event can retry.
      }
    }

    refreshChat();
    const subscription = subscribePulseLiveRealtime({
      session: authSession,
      streamId: activeStreamId,
      onChange: () => {
        refreshChat();
        refreshStreams();
      },
    });

    return () => {
      mounted = false;
      subscription?.close?.();
    };
  }, [authSession?.access_token, authSession?.user?.id, activeStreamId]);

  function openLive(streamId) {
    setActiveStreamId(streamId);
    setChatError("");
    setMessage("");
  }

  async function publishMessage() {
    const body = message.trim();
    if (!body || !activeStreamId || sending) return;

    setSending(true);
    setChatError("");

    try {
      await sendPulseLiveChatMessage(authSession, activeStreamId, body);
      setMessage("");
      const rows = await loadPulseLiveChatMessages(authSession, activeStreamId);
      setChat(rows.map(normalizeMessage));
    } catch (sendError) {
      setChatError(sendError?.message || "Не вдалося надіслати повідомлення.");
    } finally {
      setSending(false);
    }
  }

  async function shareLive() {
    if (!activeStream) return;
    await shareYatutItem({
      title: activeStream.title,
      text: activeStream.description || "Дивись прямий ефір у ЯТУТ PULSE",
      path: `#live=${encodeURIComponent(activeStream.id)}`,
    });
  }

  return (
    <div className="pulse-live-page">
      <header className="pulse-live-page__header">
        <button
          type="button"
          className="pulse-live-page__back"
          onClick={() => onNavigate?.("pulse")}
        >
          <ArrowLeft size={18} />
          PULSE
        </button>

        <div className="pulse-live-page__brand">
          <span><Radio size={17} /></span>
          <div>
            <small>ЯТУТ PULSE</small>
            <strong>LIVE зараз</strong>
          </div>
        </div>

        <div className="pulse-live-page__online">
          <span />
          {streams.length} активних ефірів
        </div>
      </header>

      {loading ? (
        <div className="pulse-live-empty" role="status">
          <Radio size={28} />
          <strong>Завантажуємо прямі ефіри…</strong>
        </div>
      ) : !activeStream ? (
        <div className="pulse-live-empty">
          <Radio size={34} />
          <strong>{error || "Зараз немає активних ефірів"}</strong>
          <p>
            Коли автори розпочнуть трансляції, вони з’являться тут. Демонстраційні ефіри та
            вигадані лічильники не показуються.
          </p>
          <button type="button" onClick={() => onNavigate?.("pulse")}>
            Повернутися до PULSE
          </button>
        </div>
      ) : (
        <div className="pulse-live-layout">
          <main className="pulse-live-main">
            <section className="pulse-live-player">
              <div className="pulse-live-player__shade" />
              <div className="pulse-live-player__top">
                <span className="pulse-live-player__live"><i /> LIVE</span>
                <span className="pulse-live-player__viewers">
                  <Eye size={14} />
                  Трансляція
                </span>
              </div>
              <div className="pulse-live-player__center">
                <span className="pulse-live-player__pulse"><Radio size={29} /></span>
                <small>ВІДЕОПОТІК</small>
                <strong>Підключення відеопотоку ще не завершено</strong>
                <p>Ми не показуємо фальшиве відео або вигадану кількість глядачів.</p>
              </div>
            </section>

            <section className="pulse-live-info">
              <div className="pulse-live-info__title">
                <span>LIVE</span>
                <div>
                  <h1>{activeStream.title}</h1>
                  <p>{activeStream.description || "Автор веде прямий ефір у ЯТУТ."}</p>
                </div>
              </div>
              <div className="pulse-live-info__social">
                <button type="button" onClick={shareLive}>
                  <Share2 size={17} />
                  Поділитися
                </button>
              </div>
            </section>

            <section className="pulse-live-author">
              <button
                type="button"
                className="pulse-live-author__identity"
                onClick={() => onNavigate?.("creator", { creatorId: activeStream.author.id })}
              >
                <span>
                  {activeStream.author.avatarUrl ? (
                    <img src={activeStream.author.avatarUrl} alt="" />
                  ) : (
                    activeStream.author.initials
                  )}
                  <i />
                </span>
                <div>
                  <strong>{activeStream.author.name}</strong>
                  <small>{activeStream.author.username ? `@${activeStream.author.username}` : "Автор ЯТУТ"}</small>
                </div>
              </button>
            </section>

            <section className="pulse-live-more">
              <header>
                <div>
                  <Radio size={18} />
                  <div>
                    <strong>Інші активні ефіри</strong>
                    <small>Трансляції, доступні вашому акаунту</small>
                  </div>
                </div>
              </header>
              <div className="pulse-live-more__grid">
                {streams.map((stream) => (
                  <LiveMiniCard
                    key={stream.id}
                    stream={stream}
                    active={stream.id === activeStream.id}
                    onOpen={openLive}
                  />
                ))}
              </div>
            </section>
          </main>

          <aside className="pulse-live-chat">
            <header className="pulse-live-chat__header">
              <div>
                <MessageCircle size={18} />
                <div>
                  <strong>LIVE чат</strong>
                  <small>Повідомлення учасників ефіру</small>
                </div>
              </div>
              <span>LIVE</span>
            </header>

            <div className="pulse-live-chat__messages" aria-live="polite">
              {chatLoading && chat.length === 0 ? (
                <p className="pulse-live-chat__empty">Завантажуємо чат…</p>
              ) : chat.length === 0 ? (
                <p className="pulse-live-chat__empty">Поки немає повідомлень. Почніть розмову.</p>
              ) : (
                chat.map((item) => (
                  <article key={item.id}>
                    <span className="pulse-live-chat__avatar">
                      {item.author.avatarUrl ? (
                        <img src={item.author.avatarUrl} alt="" />
                      ) : (
                        item.author.initials
                      )}
                    </span>
                    <div>
                      <strong>{item.author.name}</strong>
                      <p>{item.body}</p>
                      <small>{formatTime(item.createdAt)}</small>
                    </div>
                  </article>
                ))
              )}
            </div>

            {chatError && <p className="pulse-live-chat__error" role="alert">{chatError}</p>}

            <div className="pulse-live-chat__create">
              <span>Я</span>
              <div>
                <input
                  type="text"
                  value={message}
                  maxLength={1000}
                  onChange={(event) => setMessage(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey) {
                      event.preventDefault();
                      publishMessage();
                    }
                  }}
                  placeholder="Написати в LIVE чат…"
                  disabled={sending}
                />
                <button
                  type="button"
                  disabled={!message.trim() || sending}
                  onClick={publishMessage}
                  aria-label="Надіслати"
                >
                  <Send size={17} />
                </button>
              </div>
            </div>

            <button
              type="button"
              className="pulse-live-chat__city"
              onClick={() => onNavigate?.("pulse")}
            >
              <MapPin size={17} />
              Повернутися до PULSE
            </button>
          </aside>
        </div>
      )}
    </div>
  );
}
