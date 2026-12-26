import { useEffect, useMemo, useState } from "react";

import {
  PROFILE_BADGE_OPTIONS,
  grantProfileBadge,
  loadProfileBadgeAdminUsers,
  revokeProfileBadge,
} from "../services/adminBackendService";

import "./AdminBadgesPanel.css";

function formatDate(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("uk-UA", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

export default function AdminBadgesPanel({ authSession }) {
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useState("");
  const [selectedUserId, setSelectedUserId] = useState("");
  const [badgeKey, setBadgeKey] = useState("official");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function refresh(search = query) {
    setLoading(true);
    setError("");
    try {
      const next = await loadProfileBadgeAdminUsers(authSession, search);
      setUsers(next);
      setSelectedUserId((current) =>
        next.some((user) => user.id === current)
          ? current
          : next[0]?.id || ""
      );
    } catch (loadError) {
      setError(loadError?.message || "Не вдалося завантажити користувачів.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const next = await loadProfileBadgeAdminUsers(authSession, "");
        if (active) {
          setUsers(next);
          setSelectedUserId(next[0]?.id || "");
          setError("");
        }
      } catch (loadError) {
        if (active) setError(loadError?.message || "Не вдалося завантажити користувачів.");
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [authSession?.access_token]);

  const selectedUser = useMemo(
    () => users.find((user) => user.id === selectedUserId) || null,
    [users, selectedUserId]
  );

  async function handleGrant() {
    if (!selectedUser || !badgeKey) return;
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const changed = await grantProfileBadge(
        authSession,
        selectedUser.id,
        badgeKey,
        reason
      );
      await refresh(query);
      setNotice(changed
        ? "Відзнаку видано. Вона з’явиться у профілі після оновлення даних."
        : "Ця відзнака вже є в користувача.");
      setReason("");
    } catch (saveError) {
      setError(saveError?.message || "Не вдалося видати відзнаку.");
    } finally {
      setSaving(false);
    }
  }

  async function handleRevoke(key) {
    if (!selectedUser) return;
    const option = PROFILE_BADGE_OPTIONS.find((item) => item.key === key);
    const confirmed = window.confirm(
      `Відкликати «${option?.title || key}» у користувача ${selectedUser.name}?`
    );
    if (!confirmed) return;

    setSaving(true);
    setError("");
    setNotice("");
    try {
      const changed = await revokeProfileBadge(
        authSession,
        selectedUser.id,
        key,
        reason || "Відкликано адміністратором"
      );
      await refresh(query);
      setNotice(changed ? "Відзнаку відкликано." : "Активну ручну відзнаку не знайдено.");
      setReason("");
    } catch (saveError) {
      setError(saveError?.message || "Не вдалося відкликати відзнаку.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-module admin-badges">
      <header>
        <div>
          <span>PROFILE AWARDS</span>
          <h2>Значки та відзнаки</h2>
          <p>Видача й відкликання ручних нагород. Системні досягнення за підписниками нараховуються автоматично.</p>
        </div>
        <strong>{users.length}</strong>
      </header>

      <form
        className="admin-badges-search"
        onSubmit={(event) => {
          event.preventDefault();
          refresh(query);
        }}
      >
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Пошук за ім’ям, username або містом"
          maxLength={80}
        />
        <button type="submit" disabled={loading}>Знайти</button>
      </form>

      {error && <p className="admin-badges-message is-error">{error}</p>}
      {notice && <p className="admin-badges-message">{notice}</p>}

      {loading ? (
        <div className="admin-center-loading">Завантажуємо профілі та відзнаки...</div>
      ) : (
        <div className="admin-badges-layout">
          <div className="admin-badges-users">
            {users.map((user) => (
              <button
                type="button"
                key={user.id}
                className={selectedUserId === user.id ? "is-selected" : ""}
                onClick={() => {
                  setSelectedUserId(user.id);
                  setNotice("");
                }}
              >
                <span className="admin-badges-avatar">
                  {user.avatarUrl
                    ? <img src={user.avatarUrl} alt="" />
                    : String(user.name || "?").charAt(0).toUpperCase()}
                </span>
                <span className="admin-badges-user-copy">
                  <strong>{user.name}</strong>
                  <small>@{user.username}{user.city ? ` · ${user.city}` : ""}</small>
                </span>
                <span className="admin-badges-count">{(user.badges || []).length}</span>
              </button>
            ))}
            {!users.length && <p className="admin-empty">Користувачів не знайдено.</p>}
          </div>

          {selectedUser && (
            <div className="admin-badges-detail">
              <div className="admin-badges-detail-head">
                <span>ОБРАНИЙ ПРОФІЛЬ</span>
                <h3>{selectedUser.name}</h3>
                <small>@{selectedUser.username}</small>
              </div>

              <div className="admin-badges-grant">
                <label htmlFor="admin-badge-key">Відзнака</label>
                <select
                  id="admin-badge-key"
                  value={badgeKey}
                  onChange={(event) => setBadgeKey(event.target.value)}
                >
                  {PROFILE_BADGE_OPTIONS.map((option) => (
                    <option key={option.key} value={option.key}>{option.title}</option>
                  ))}
                </select>

                <label htmlFor="admin-badge-reason">Підстава / коментар</label>
                <textarea
                  id="admin-badge-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  placeholder="Коротко вкажіть підставу видачі або відкликання"
                  maxLength={300}
                  rows={3}
                />

                <button type="button" onClick={handleGrant} disabled={saving}>
                  {saving ? "Зберігаємо..." : "Видати відзнаку"}
                </button>
              </div>

              <section className="admin-badges-current">
                <h4>Активні відзнаки</h4>
                {(selectedUser.badges || []).map((badge) => {
                  const option = PROFILE_BADGE_OPTIONS.find((item) => item.key === badge.badgeKey);
                  const automatic = badge.source === "milestone";
                  return (
                    <article key={badge.badgeKey}>
                      <div>
                        <strong>{option?.title || badge.badgeKey}</strong>
                        <small>{automatic ? "Автоматичне досягнення" : "Видано адміністрацією"} · {formatDate(badge.grantedAt)}</small>
                        {badge.reason && <small>{badge.reason}</small>}
                      </div>
                      <button
                        type="button"
                        disabled={saving || automatic}
                        title={automatic ? "Автоматичні досягнення не відкликаються вручну" : "Відкликати"}
                        onClick={() => handleRevoke(badge.badgeKey)}
                      >
                        {automatic ? "Системна" : "Відкликати"}
                      </button>
                    </article>
                  );
                })}
                {!(selectedUser.badges || []).length && <p className="admin-empty">Активних відзнак поки немає.</p>}
              </section>

              <section className="admin-badges-history">
                <h4>Історія видачі</h4>
                {(selectedUser.history || []).map((entry, index) => {
                  const option = PROFILE_BADGE_OPTIONS.find((item) => item.key === entry.badgeKey);
                  return (
                    <div key={`${entry.badgeKey}-${entry.action}-${entry.createdAt}-${index}`}>
                      <strong>{option?.title || entry.badgeKey}</strong>
                      <span className={entry.action === "revoked" ? "is-revoked" : ""}>
                        {entry.action === "revoked" ? "Відкликано" : "Видано"}
                      </span>
                      <small>{formatDate(entry.createdAt)} · {entry.reason || "Без коментаря"}</small>
                    </div>
                  );
                })}
                {!(selectedUser.history || []).length && <p className="admin-empty">Історія ще порожня.</p>}
              </section>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
