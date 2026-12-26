import "../styles/now-page-v2.css";

import {
  ArrowRight,
  CalendarDays,
  MapPin,
  MessageCircle,
  Radio,
  Users,
  Zap,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { getBackendFriendPeople } from "../services/socialBackendService";
import { loadPulseLiveStreams } from "../services/pulseLiveService";
import { loadBackendEvents } from "../services/eventBackendService";

function NowSection({ icon: Icon, title, subtitle, action, onAction, children, className = "" }) {
  return (
    <section className={`now-v2-card ${className}`}>
      <header className="now-v2-card__header">
        <div className="now-v2-card__heading">
          <span className="now-v2-card__icon"><Icon size={18} /></span>
          <div><strong>{title}</strong><small>{subtitle}</small></div>
        </div>
        {action && (
          <button type="button" className="now-v2-card__action" onClick={onAction}>
            {action}<ArrowRight size={15} />
          </button>
        )}
      </header>
      {children}
    </section>
  );
}

export default function NowPage({ onNavigate, onOpenChat, authSession }) {
  const [friends, setFriends] = useState([]);
  const [liveStreams, setLiveStreams] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState([]);
  const [dataUserId, setDataUserId] = useState(null);

  const visibleFriends = dataUserId === authSession?.user?.id ? friends : [];
  const visibleLiveStreams = dataUserId === authSession?.user?.id ? liveStreams : [];
  const visibleEvents = dataUserId === authSession?.user?.id ? events : [];
  const isLoading = Boolean(authSession?.user?.id) && (loading || dataUserId !== authSession.user.id);

  useEffect(() => {
    let active = true;

    if (!authSession?.user?.id) {
      return undefined;
    }

    Promise.allSettled([
      getBackendFriendPeople(authSession, 6),
      loadPulseLiveStreams(authSession, { limit: 6 }),
      loadBackendEvents(authSession),
    ]).then((results) => {
      if (!active) return;
      const [friendResult, liveResult, eventResult] = results;
      setFriends(friendResult.status === "fulfilled" ? friendResult.value : []);
      setLiveStreams(liveResult.status === "fulfilled" ? liveResult.value : []);
      setEvents(eventResult.status === "fulfilled" ? eventResult.value : []);
      setLoadErrors(results.flatMap((result, index) => result.status === "rejected" ? [index] : []));
      setDataUserId(authSession.user.id);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [authSession?.user?.id, authSession?.access_token]);

  const upcomingEvents = useMemo(() => {
    return visibleEvents
      .filter((event) => event.status === "scheduled" && event.date && event.time)
      .sort((a, b) => new Date(`${a.date}T${a.time}:00`) - new Date(`${b.date}T${b.time}:00`))
      .slice(0, 4);
  }, [visibleEvents]);

  return (
    <div className="now-page now-v2-page">
      <section className="now-v2-hero">
        <div className="now-v2-hero__glow now-v2-hero__glow--one" />
        <div className="now-v2-hero__glow now-v2-hero__glow--two" />
        <div className="now-v2-hero__copy">
          <span className="now-v2-hero__badge"><Zap size={15} />ЯТУТ ЗАРАЗ</span>
          <h1>Твій світ<br />прямо зараз</h1>
          <p>Реальні друзі, активні трансляції та найближчі події з ЯТУТ.</p>
        </div>
        <div className="now-v2-live-orbit" aria-label="Поточна активність ЯТУТ">
          <span className="now-v2-live-orbit__ring now-v2-live-orbit__ring--outer" />
          <span className="now-v2-live-orbit__ring now-v2-live-orbit__ring--middle" />
          <span className="now-v2-live-orbit__core"><i /></span>
          <strong>{visibleFriends.length + visibleLiveStreams.length}</strong>
          <small>завантажених записів</small>
          <div><Users size={13} />Дані ЯТУТ</div>
        </div>
      </section>

      <section className="now-v2-summary">
        <button type="button" onClick={() => onNavigate?.("friends")}>
          <span><Users size={19} /></span>
          <div><strong>{visibleFriends.length}</strong><small>друзів у списку</small></div>
        </button>
        <button type="button" onClick={() => onNavigate?.("live")}>
          <span><Radio size={19} /></span>
          <div><strong>{visibleLiveStreams.length}</strong><small>LIVE трансляцій</small></div>
        </button>
        <button type="button" onClick={() => onNavigate?.("events")}>
          <span><CalendarDays size={19} /></span>
          <div><strong>{upcomingEvents.length}</strong><small>найближчих подій</small></div>
        </button>
      </section>

      {isLoading && <p className="now-v2-empty" role="status">Завантажуємо актуальні дані ЯТУТ…</p>}
      {!isLoading && dataUserId === authSession?.user?.id && loadErrors.length > 0 && (
        <p className="now-v2-empty" role="status">Частина даних тимчасово недоступна. Інші розділи завантажено незалежно.</p>
      )}
      {!authSession?.user?.id && !isLoading && (
        <p className="now-v2-empty">Увійди до ЯТУТ, щоб побачити своїх друзів, LIVE та події.</p>
      )}

      <div className="now-v2-layout">
        <main className="now-v2-main">
          <NowSection icon={Users} title="Друзі" subtitle="Твій список друзів" action="Усі друзі" onAction={() => onNavigate?.("friends")}>
            <div className="now-v2-friends">
              {visibleFriends.map((friend) => (
                <article key={friend.id}>
                  <button type="button" className="now-v2-avatar now-v2-avatar--blue" onClick={() => onOpenChat?.(friend.id)}>
                    {friend.avatar ? <img src={friend.avatar} alt="" /> : friend.initials}
                  </button>
                  <div className="now-v2-friend-copy">
                    <div><strong>{friend.name}</strong></div>
                    <p>{friend.city || "Місто не вказано"}</p>
                    <span>{friend.online ? "Онлайн" : "Статус не підтверджено"}</span>
                  </div>
                  <button type="button" className="now-v2-message" aria-label={`Написати ${friend.name}`} onClick={() => onOpenChat?.(friend.id)}>
                    <MessageCircle size={16} />
                  </button>
                </article>
              ))}
              {!isLoading && visibleFriends.length === 0 && <p className="now-v2-empty">Поки немає друзів для відображення.</p>}
            </div>
          </NowSection>

          <NowSection icon={Radio} title="LIVE зараз" subtitle="Активні трансляції" action="Усі LIVE" onAction={() => onNavigate?.("live")}>
            <div className="now-v2-live-grid">
              {visibleLiveStreams.map((stream) => (
                <button type="button" key={stream.id} onClick={() => onNavigate?.("live", { videoId: stream.id })}>
                  <div className="now-v2-live-preview">
                    <span className="now-v2-live-badge"><i />LIVE</span>
                    <div className="now-v2-live-play"><Radio size={27} /></div>
                  </div>
                  <div className="now-v2-live-copy">
                    <strong>{stream.title || "Прямий ефір"}</strong>
                    <span>{stream.host?.full_name || stream.host?.username || "Автор ЯТУТ"}</span>
                  </div>
                </button>
              ))}
              {!isLoading && visibleLiveStreams.length === 0 && <p className="now-v2-empty">Зараз немає доступних активних трансляцій.</p>}
            </div>
          </NowSection>
        </main>

        <aside className="now-v2-sidebar">
          <NowSection icon={CalendarDays} title="Найближчі події" subtitle="Події з ЯТУТ" action="Усі події" onAction={() => onNavigate?.("events")} className="now-v2-card--events">
            <div className="now-v2-events">
              {upcomingEvents.map((event) => (
                <button type="button" key={event.id} onClick={() => onNavigate?.("events")}>
                  <span className="now-v2-event-time">{event.time}</span>
                  <div><strong>{event.title}</strong><small><MapPin size={10} />{[event.place, event.city].filter(Boolean).join(" · ") || event.date}</small></div>
                </button>
              ))}
              {!isLoading && upcomingEvents.length === 0 && <p className="now-v2-empty">Найближчих подій поки немає.</p>}
            </div>
          </NowSection>
        </aside>
      </div>
    </div>
  );
}
