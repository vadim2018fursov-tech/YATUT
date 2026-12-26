import {
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  CalendarDays,
  Check,
  Pencil,
  ChevronLeft,
  Clock3,
  Heart,
  ImagePlus,
  MapPin,
  MessageCircle,
  Search,
  SlidersHorizontal,
  Share2,
  Sparkles,
  Users,
  X,
} from "lucide-react";

import {
  createEvent,
  ensureEventChat,
  loadEvents,
  saveEvents,
  subscribeEvents,
} from "../storage/eventService";

import {
  consumeCommunityEventContext,
} from "../storage/communityEventBridge";

import {
  shareYatutItem,
} from "../utils/shareYatutItem";

import {
  cancelBackendEvent,
  createBackendEvent,
  deleteBackendEvent,
  inviteBackendEventFriends,
  loadBackendEventParticipants,
  loadBackendEvents,
  loadEventInviteCandidates,
  loadEventPlaceOptions,
  removeBackendEventParticipant,
  setBackendEventParticipation,
  toggleBackendEventLike,
  updateBackendEvent,
} from "../services/eventBackendService";

import {
  subscribeEventsRealtime,
} from "../services/realtimeService";

import {
  openBackendEventChat,
} from "../services/chatBackendService";

/* =========================================================
   PEOPLE
========================================================= */

const PEOPLE = {
  me: {
    id: "me",
    name: "Вадим",
    initials: "В",
  },

  maria: {
    id: "maria",
    name: "Марія Коваль",
    initials: "М",
  },

  oleksandr: {
    id: "oleksandr",
    name: "Олександр Бондар",
    initials: "О",
  },

  sofia: {
    id: "sofia",
    name: "Софія Романенко",
    initials: "С",
  },

  yulia: {
    id: "yulia",
    name: "Юлія Савченко",
    initials: "Ю",
  },

  max: {
    id: "max",
    name: "Максим Шевченко",
    initials: "М",
  },

  vlad: {
    id: "vlad",
    name: "Владислав Мороз",
    initials: "В",
  },
};

/* =========================================================
   CATEGORIES
========================================================= */

const CATEGORIES = [
  {
    id: "sport",
    label: "Спорт",
    emoji: "🏃",
  },

  {
    id: "technology",
    label: "Технології",
    emoji: "🚀",
  },

  {
    id: "creative",
    label: "Творчість",
    emoji: "🎨",
  },

  {
    id: "music",
    label: "Музика",
    emoji: "🎵",
  },

  {
    id: "business",
    label: "Бізнес",
    emoji: "💼",
  },

  {
    id: "education",
    label: "Навчання",
    emoji: "🎓",
  },

  {
    id: "food",
    label: "Їжа",
    emoji: "🍕",
  },

  {
    id: "other",
    label: "Інше",
    emoji: "✨",
  },
];

const FILTER_TABS = [
  {
    id: "for-you",
    label: "Для вас",
  },

  {
    id: "nearby",
    label: "Поруч",
  },

  {
    id: "popular",
    label: "Популярні",
  },

  {
    id: "friends",
    label: "Друзі",
  },
];

const CITY_VISUALS = {
  "київ": "/assets/yatut/cities/kyiv/mini-banner.jpg",
  "киев": "/assets/yatut/cities/kyiv/mini-banner.jpg",
  "kyiv": "/assets/yatut/cities/kyiv/mini-banner.jpg",

  "львів": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Ukraine-Lviv-Panorama.jpg?width=1200",
  "львов": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Ukraine-Lviv-Panorama.jpg?width=1200",
  "lviv": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Ukraine-Lviv-Panorama.jpg?width=1200",

  "одеса": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Odessa%20panorama.jpg?width=1200",
  "одесса": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Odessa%20panorama.jpg?width=1200",
  "odesa": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Odessa%20panorama.jpg?width=1200",
  "odessa": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Odessa%20panorama.jpg?width=1200",

  "дніпро": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Dnipro-city%20Panorama.jpg?width=1200",
  "днепр": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Dnipro-city%20Panorama.jpg?width=1200",
  "dnipro": "https://commons.wikimedia.org/wiki/Special:Redirect/file/Dnipro-city%20Panorama.jpg?width=1200",

  "харків": "https://commons.wikimedia.org/wiki/Special:Redirect/file/%2843%29%20PANORAMIC%20VIEW%20ON%20CENTRAL%20DISTRICT%20IN%20CITY%20OF%20KHARKIV%20STATE%20OF%20UKRAINE%20PHOTOGRAPH%20BY%20VIKTOR%20O%20LEDENYOV%2020160621.jpg?width=1200",
  "харьков": "https://commons.wikimedia.org/wiki/Special:Redirect/file/%2843%29%20PANORAMIC%20VIEW%20ON%20CENTRAL%20DISTRICT%20IN%20CITY%20OF%20KHARKIV%20STATE%20OF%20UKRAINE%20PHOTOGRAPH%20BY%20VIKTOR%20O%20LEDENYOV%2020160621.jpg?width=1200",
  "kharkiv": "https://commons.wikimedia.org/wiki/Special:Redirect/file/%2843%29%20PANORAMIC%20VIEW%20ON%20CENTRAL%20DISTRICT%20IN%20CITY%20OF%20KHARKIV%20STATE%20OF%20UKRAINE%20PHOTOGRAPH%20BY%20VIKTOR%20O%20LEDENYOV%2020160621.jpg?width=1200",
};

function normalizeCityName(value) {
  const raw = String(value || "").trim();

  if (!raw) {
    return "Київ";
  }

  return raw
    .split(",")[0]
    .trim() || "Київ";
}

function resolveCityImage(city) {
  return (
    CITY_VISUALS[
      String(city || "")
        .trim()
        .toLowerCase()
    ] ||
    "/assets/yatut/cities/kyiv/city-card.jpg"
  );
}

/* =========================================================
   HELPERS
========================================================= */

function formatDate(
  date
) {
  if (!date) {
    return "Дата не вказана";
  }

  try {
    const parsed =
      new Date(
        `${date}T12:00:00`
      );

    return parsed.toLocaleDateString(
      "uk-UA",
      {
        day: "numeric",
        month: "long",
      }
    );
  } catch {
    return date;
  }
}

function eventSearchText(
  event
) {
  return [
    event.title,
    event.description,
    event.city,
    event.place,
    event.categoryLabel,
    event.communityName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();
}

function eventCoverStyle(
  event
) {
  if (event.cover) {
    return {
      backgroundImage:
        `url("${event.cover}")`,
    };
  }

  const gradients = {
    sport:
      "linear-gradient(145deg,#6d5dfc,#826cff)",

    technology:
      "linear-gradient(145deg,#252633,#555b7a)",

    creative:
      "linear-gradient(145deg,#ff6f91,#7c3aed)",

    music:
      "linear-gradient(145deg,#ff4f8b,#ff8b6a)",

    business:
      "linear-gradient(145deg,#343746,#6366f1)",

    education:
      "linear-gradient(145deg,#0ea5e9,#6366f1)",

    food:
      "linear-gradient(145deg,#f59e0b,#ef4444)",

    other:
      "linear-gradient(145deg,#8b5cf6,#ff4f8b)",
  };

  return {
    background:
      gradients[
        event.category
      ] ||
      gradients.other,
  };
}

/* =========================================================
   EVENT CARD
========================================================= */

function EventCard({
  event,
  onOpen,
  onToggleLike,
  onToggleGoing,
  onShare,
}) {
  const cancelled =
    event.status ===
    "cancelled";

  const going =
    event.attendees?.includes(
      "me"
    );

  const friendIds =
    (event.attendees || [])
      .filter(
        (id) =>
          id !== "me"
      )
      .slice(
        0,
        3
      );

  return (
    <article
      className={`event-card ${
        event.status ===
        "cancelled"
          ? "is-cancelled"
          : ""
      }`}
    >
      <button
        type="button"
        className="event-card-cover-button"
        onClick={() =>
          onOpen(
            event.id
          )
        }
      >
        <div
          className={`event-card-cover ${
            event.cover
              ? "has-event-photo"
              : ""
          }`}
          style={
            eventCoverStyle(
              event
            )
          }
        >
          {event.cover && (
            <div className="event-cover-shade" />
          )}

          <div className="event-cover-content">
            <span className="event-card-emoji">
              {
                event.emoji
              }
            </span>

            <div className="event-card-cover-info">
              <b>
                {
                  event.categoryLabel
                }
              </b>

              <strong>
                {formatDate(
                  event.date
                )}
              </strong>
            </div>
          </div>
        </div>
      </button>

      <div className="event-card-content">
        {event.status ===
          "cancelled" && (
          <div className="event-cancelled-chip">
            СКАСОВАНО
          </div>
        )}

        {event.communityName && (
          <div className="event-community-chip">
            <Users
              size={12}
            />

            {
              event.communityName
            }
          </div>
        )}

        <button
          type="button"
          className="event-card-title"
          onClick={() =>
            onOpen(
              event.id
            )
          }
        >
          {
            event.title
          }
        </button>

        <div className="event-card-meta">
          <span>
            <Clock3
              size={12}
            />

            {event.time ||
              "Час не вказано"}
          </span>

          <span>
            <MapPin
              size={12}
            />

            {event.place ||
              event.city ||
              "Київ"}
          </span>
        </div>

        <div className="event-friends-going">
          <div className="event-mini-avatars">
            {friendIds.map(
              (id) => (
                <span
                  key={
                    id
                  }
                  title={
                    PEOPLE[id]
                      ?.name
                  }
                >
                  {PEOPLE[id]
                    ?.initials ||
                    "Я"}
                </span>
              )
            )}
          </div>

          <span>
            {event.backend
              ? event.goingCount > 0
                ? event.goingCount + " учасників вже йдуть"
                : "Будьте серед перших"
              : friendIds.length > 0
              ? friendIds.length + " знайомих вже йдуть"
              : "Будьте серед перших"}
          </span>
        </div>

        <footer className="event-card-footer">
          <div>
            <button
              type="button"
              className={
                event.liked
                  ? "active"
                  : ""
              }
              onClick={() =>
                onToggleLike(
                  event.id
                )
              }
            >
              <Heart
                size={14}
                fill={
                  event.liked
                    ? "currentColor"
                    : "none"
                }
              />

              {
                event.likes
              }
            </button>

            <button
              type="button"
              className={
                going
                  ? "going"
                  : ""
              }
              disabled={
                event.status ===
                "cancelled"
              }
              onClick={() =>
                onToggleGoing(
                  event.id
                )
              }
            >
              <Check
                size={14}
              />

              {going
                ? "Йду"
                : "Піду"}
            </button>

            <button
              type="button"
              onClick={() =>
                onShare(
                  event
                )
              }
            >
              <Share2
                size={14}
              />

              Поширити
            </button>
          </div>

          <button
            type="button"
            className="event-open-button"
            onClick={() =>
              onOpen(
                event.id
              )
            }
          >
            Відкрити
          </button>
        </footer>
      </div>
    </article>
  );
}

/* =========================================================
   COMMUNITY CONTEXT
========================================================= */

function CommunityContextBanner({
  community,
}) {
  if (!community) {
    return null;
  }

  return (
    <div className="event-community-context">
      <div className="event-community-context-avatar">
        {community.communityAvatar ? (
          <img
            src={
              community.communityAvatar
            }
            alt=""
          />
        ) : (
          <span>
            {community.communityName?.[
              0
            ] || "С"}
          </span>
        )}
      </div>

      <div>
        <span>
          ПОДІЯ СПІЛЬНОТИ
        </span>

        <strong>
          {
            community.communityName
          }
        </strong>

        <small>
          Подія автоматично з’явиться у цій спільноті.
        </small>
      </div>
    </div>
  );
}

/* =========================================================
   CREATE MODAL
========================================================= */

function CreateEventModal({
  onClose,
  onCreate,
  communityContext = null,
  backendMode = false,
  nearbyPlaces = [],
}) {
  const imageInputRef =
    useRef(null);

  const eventDialogRef = useRef(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const dialog = eventDialogRef.current;
    const previousFocus = document.activeElement;
    const selector = 'button:not([disabled]), input:not([type="hidden"]):not([disabled]):not([hidden]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
    const getFocusable = () => Array.from(dialog?.querySelectorAll(selector) || [])
      .filter((element) =>
        element.getAttribute("aria-hidden") !== "true" &&
        !element.closest('[aria-hidden="true"], [inert]') &&
        element.getClientRects().length > 0
      );
    const focusable = getFocusable();
    const firstInput = focusable.find((element) =>
      element.matches('input:not([type="hidden"]), textarea, select')
    );
    (firstInput || focusable[0] || dialog)?.focus();

    function keepFocusInside(event) {
      if (dialog?.contains(event.target)) return;
      (getFocusable()[0] || dialog)?.focus();
    }

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        event.preventDefault();
        if (!submittingRef.current) onCloseRef.current?.();
        return;
      }
      if (event.key !== "Tab") return;
      const items = getFocusable();
      if (!items.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog?.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog?.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    }
    dialog?.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", keepFocusInside);
    return () => {
      dialog?.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", keepFocusInside);
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    };
  }, []);

  const [
    title,
    setTitle,
  ] = useState("");

  const [
    description,
    setDescription,
  ] = useState("");

  const [
    category,
    setCategory,
  ] = useState(
    "other"
  );

  const [
    date,
    setDate,
  ] = useState("");

  const [
    time,
    setTime,
  ] = useState("");

  const [
    city,
    setCity,
  ] = useState(
    "Київ"
  );

  const [
    place,
    setPlace,
  ] = useState("");

  const [
    nearbyPlaceId,
    setNearbyPlaceId,
  ] = useState("");

  const [
    cover,
    setCover,
  ] = useState(
    communityContext
      ?.communityCover ||
      null
  );

  const [
    coverFile,
    setCoverFile,
  ] = useState(null);

  const [
    publishToFeed,
    setPublishToFeed,
  ] = useState(true);

  const [
    submitting,
    setSubmitting,
  ] = useState(false);

  const [submitError, setSubmitError] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    submittingRef.current = submitting;
  }, [submitting]);

  const selectedCategory =
    CATEGORIES.find(
      (item) =>
        item.id ===
        category
    ) ||
    CATEGORIES[
      CATEGORIES.length -
        1
    ];

  useEffect(() => {
    const old =
      document.body.style
        .overflow;

    document.body.style.overflow =
      "hidden";

    return () => {
      document.body.style.overflow =
        old;
    };
  }, []);

  function chooseCover(
    event
  ) {
    const file =
      event.target.files?.[0];

    if (!file) {
      return;
    }

    if (
      !file.type.startsWith(
        "image/"
      )
    ) {
      return;
    }

    if (
      backendMode
    ) {
      setCoverFile(
        file
      );
    }

    const reader =
      new FileReader();

    reader.onload =
      () => {
        setCover(
          reader.result
        );
      };

    reader.readAsDataURL(
      file
    );
  }

  async function submit() {
    if (
      !title.trim() ||
      !date
    ) {
      return;
    }

    if (
      submitting
    ) {
      return;
    }

    try {
      setSubmitError("");
      setSubmitting(
        true
      );

      const newEvent =
        createEvent({
          title,

          description,

          category:
            selectedCategory.id,

          categoryLabel:
            selectedCategory.label,

          emoji:
            selectedCategory.emoji,

          city,

          place,

          nearbyPlaceId:
            nearbyPlaceId ||
            null,

          date,

          time,

          cover,

          visibility:
            "public",

          communityId:
            communityContext
              ?.communityId ||
            null,

          communityName:
            communityContext
              ?.communityName ||
            null,

          communityAvatar:
            communityContext
              ?.communityAvatar ||
            null,
        });

      await onCreate?.(
        newEvent,
        {
          publishToFeed:
            communityContext
              ? false
              : publishToFeed,

          communityContext,

          coverFile:
            backendMode
              ? coverFile
              : null,
        }
      );
    } catch (error) {
      setSubmitError(
        error?.message || "Не вдалося створити подію. Перевірте з’єднання та спробуйте ще раз."
      );
    } finally {
      setSubmitting(
        false
      );
    }
  }

  return (
    <div
      className="event-modal-backdrop"
      onMouseDown={() => {
        if (!submittingRef.current) onCloseRef.current?.();
      }}
    >
      <section
        className="event-create-modal"
        ref={eventDialogRef}
        tabIndex={-1}
        role="dialog"
        aria-busy={submitting}
        aria-modal="true"
        aria-labelledby="event-create-title"
        onMouseDown={(
          event
        ) =>
          event.stopPropagation()
        }
      >
        <header className="event-create-header">
          <div>
            <span>
              ЯТУТ ПОДІЇ
            </span>

            <h2 id="event-create-title">
              Створити подію
            </h2>
          </div>

          <button
            type="button"
            aria-label="Закрити вікно створення події"
            disabled={submitting}
            onClick={
              onClose
            }
          >
            <X
              size={20}
            />
          </button>
        </header>

        <div className="event-create-body">
          <CommunityContextBanner
            community={
              communityContext
            }
          />

          <div className="event-photo-field">
            <div className="event-photo-label">
              <div>
                <strong>
                  Обкладинка
                </strong>

                <span>
                  Додайте атмосферу події
                </span>
              </div>

              <small>
                JPG / PNG
              </small>
            </div>

            {!cover ? (
              <button
                type="button"
                className="event-photo-upload"
                onClick={() =>
                  imageInputRef.current?.click()
                }
              >
                <div>
                  <ImagePlus
                    size={30}
                  />
                </div>

                <strong>
                  Додати фото
                </strong>

                <span>
                  Натисніть, щоб вибрати
                </span>
              </button>
            ) : (
              <div className="event-photo-preview">
                <img
                  src={
                    cover
                  }
                  alt=""
                />

                <div className="event-photo-preview-actions">
                  <button
                    type="button"
                    onClick={() =>
                      imageInputRef.current?.click()
                    }
                  >
                    Змінити
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCover(
                        null
                      );
                      setCoverFile(
                        null
                      );
                    }}
                  >
                    Видалити
                  </button>
                </div>
              </div>
            )}

            <input
              ref={
                imageInputRef
              }
              type="file"
              aria-label="Файл обкладинки події"
              accept="image/*"
              hidden
              onChange={
                chooseCover
              }
            />
          </div>

          <label className="event-field">
            <span>
              Назва події *
            </span>

            <input
              required
              aria-required="true"
              value={
                title
              }
              onChange={(
                event
              ) =>
                setTitle(
                  event.target
                    .value
                )
              }
              placeholder="Наприклад: Зустріч спільноти у Києві"
            />
          </label>

          <label className="event-field">
            <span>
              Опис
            </span>

            <textarea
              value={
                description
              }
              onChange={(
                event
              ) =>
                setDescription(
                  event.target
                    .value
                )
              }
              placeholder="Розкажіть, що буде відбуватися..."
            />
          </label>

          <div className="event-field-row">
            <label className="event-field">
              <span>
                Категорія
              </span>

              <select
                value={
                  category
                }
                onChange={(
                  event
                ) =>
                  setCategory(
                    event.target
                      .value
                  )
                }
              >
                {CATEGORIES.map(
                  (
                    item
                  ) => (
                    <option
                      key={
                        item.id
                      }
                      value={
                        item.id
                      }
                    >
                      {
                        item.emoji
                      }{" "}
                      {
                        item.label
                      }
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="event-field">
              <span>
                Місто
              </span>

              <input
                value={
                  city
                }
                onChange={(
                  event
                ) =>
                  setCity(
                    event.target
                      .value
                  )
                }
              />
            </label>
          </div>

          <div className="event-field-row">
            <label className="event-field">
              <span>
                Дата *
              </span>

              <input
                type="date"
                required
                aria-required="true"
                value={
                  date
                }
                onChange={(
                  event
                ) =>
                  setDate(
                    event.target
                      .value
                  )
                }
              />
            </label>

            <label className="event-field">
              <span>
                Час
              </span>

              <input
                type="time"
                value={
                  time
                }
                onChange={(
                  event
                ) =>
                  setTime(
                    event.target
                      .value
                  )
                }
              />
            </label>
          </div>

          {backendMode &&
            nearbyPlaces.length > 0 && (
            <label className="event-field event-nearby-place-field">
              <span>
                Прив’язати до місця з Поруч
              </span>

              <select
                value={
                  nearbyPlaceId
                }
                onChange={(
                  event
                ) => {
                  const id =
                    event.target.value;

                  setNearbyPlaceId(
                    id
                  );

                  const selected =
                    nearbyPlaces.find(
                      (
                        item
                      ) =>
                        item.id ===
                        id
                    );

                  if (
                    selected
                  ) {
                    setCity(
                      selected.city ||
                      city
                    );

                    setPlace(
                      selected.address ||
                      selected.title ||
                      ""
                    );
                  }
                }}
              >
                <option value="">
                  Не прив’язувати
                </option>

                {nearbyPlaces.map(
                  (
                    item
                  ) => (
                    <option
                      key={
                        item.id
                      }
                      value={
                        item.id
                      }
                    >
                      {item.title}
                      {item.address
                        ? ` · ${item.address}`
                        : ""}
                    </option>
                  )
                )}
              </select>

              <small>
                Прив’язана подія з’явиться на карті «Поруч» за реальними координатами цього місця.
              </small>
            </label>
          )}

          <label className="event-field">
            <span>
              Місце
            </span>

            <input
              value={
                place
              }
              onChange={(
                event
              ) =>
                setPlace(
                  event.target
                    .value
                )
              }
              placeholder="Парк, заклад, адреса..."
            />
          </label>

          {communityContext ? (
            <div className="event-backend-note">
              <Sparkles
                size={20}
              />

              <div>
                <strong>
                  Подія спільноти
                </strong>

                <span>
                  Вона залишиться всередині спільноти й не потрапить у загальну стрічку.
                </span>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className={`event-feed-toggle ${
                publishToFeed
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                setPublishToFeed(
                  !publishToFeed
                )
              }
            >
              <span>
                {publishToFeed
                  ? "✓"
                  : ""}
              </span>

              <div>
                <strong>
                  Опублікувати у стрічці
                </strong>

                <small>
                  Створити повʼязаний допис про подію
                </small>
              </div>
            </button>
          )}
        </div>

        {submitError && (
          <p className="event-create-error" role="alert" aria-live="assertive">
            {submitError}
          </p>
        )}

        <footer className="event-create-footer">
          <button
            type="button"
            className="event-create-cancel"
            onClick={
              onClose
            }
          >
            Скасувати
          </button>

          <button
            type="button"
            className="event-create-submit"
            disabled={
              !title.trim() ||
              !date ||
              submitting
            }
            onClick={
              submit
            }
          >
            {submitting
              ? "Створюємо..."
              : "Створити подію"}
          </button>
        </footer>
      </section>
    </div>
  );
}

function EditEventModal({
  event,
  onClose,
  onSave,
  nearbyPlaces = [],
}) {
  const [
    title,
    setTitle,
  ] = useState(
    event.title ||
    ""
  );

  const [
    description,
    setDescription,
  ] = useState(
    event.description ||
    ""
  );

  const [
    category,
    setCategory,
  ] = useState(
    event.category ||
    "other"
  );

  const [
    city,
    setCity,
  ] = useState(
    event.city ||
    ""
  );

  const [
    place,
    setPlace,
  ] = useState(
    event.place ||
    ""
  );

  const [
    nearbyPlaceId,
    setNearbyPlaceId,
  ] = useState(
    event.nearbyPlaceId ||
    ""
  );

  const [
    date,
    setDate,
  ] = useState(
    event.date ||
    ""
  );

  const [
    time,
    setTime,
  ] = useState(
    event.time ||
    ""
  );

  const [
    saving,
    setSaving,
  ] = useState(false);

  async function submit() {
    if (
      !title.trim() ||
      !date ||
      saving
    ) {
      return;
    }

    try {
      setSaving(
        true
      );

      await onSave?.({
        title:
          title.trim(),
        description,
        category,
        city,
        place,
        nearbyPlaceId:
          nearbyPlaceId ||
          null,
        date,
        time,
      });
    } finally {
      setSaving(
        false
      );
    }
  }

  return (
    <div
      className="event-modal-backdrop"
      onMouseDown={
        onClose
      }
    >
      <section
        className="event-create-modal"
        onMouseDown={(
          click
        ) =>
          click.stopPropagation()
        }
      >
        <header className="event-create-header">
          <div>
            <span>
              КЕРУВАННЯ ПОДІЄЮ
            </span>

            <h2>
              Редагувати подію
            </h2>
          </div>

          <button
            type="button"
            onClick={
              onClose
            }
          >
            <X size={20} />
          </button>
        </header>

        <div className="event-create-body">
          <label className="event-field">
            <span>
              Назва *
            </span>

            <input
              value={title}
              onChange={(
                input
              ) =>
                setTitle(
                  input.target.value
                )
              }
            />
          </label>

          <label className="event-field">
            <span>
              Опис
            </span>

            <textarea
              value={description}
              onChange={(
                input
              ) =>
                setDescription(
                  input.target.value
                )
              }
            />
          </label>

          <div className="event-field-row">
            <label className="event-field">
              <span>
                Категорія
              </span>

              <select
                value={category}
                onChange={(
                  input
                ) =>
                  setCategory(
                    input.target.value
                  )
                }
              >
                {CATEGORIES.map(
                  (
                    item
                  ) => (
                    <option
                      key={item.id}
                      value={item.id}
                    >
                      {item.emoji} {item.label}
                    </option>
                  )
                )}
              </select>
            </label>

            <label className="event-field">
              <span>
                Місто
              </span>

              <input
                value={city}
                onChange={(
                  input
                ) =>
                  setCity(
                    input.target.value
                  )
                }
              />
            </label>
          </div>

          {nearbyPlaces.length > 0 && (
            <label className="event-field event-nearby-place-field">
              <span>
                Прив’язати до місця з Поруч
              </span>

              <select
                value={
                  nearbyPlaceId
                }
                onChange={(
                  input
                ) => {
                  const id =
                    input.target.value;

                  setNearbyPlaceId(
                    id
                  );

                  const selected =
                    nearbyPlaces.find(
                      (
                        item
                      ) =>
                        item.id ===
                        id
                    );

                  if (
                    selected
                  ) {
                    setCity(
                      selected.city ||
                      city
                    );

                    setPlace(
                      selected.address ||
                      selected.title ||
                      ""
                    );
                  }
                }}
              >
                <option value="">
                  Не прив’язувати
                </option>

                {nearbyPlaces.map(
                  (
                    item
                  ) => (
                    <option
                      key={
                        item.id
                      }
                      value={
                        item.id
                      }
                    >
                      {item.title}
                      {item.address
                        ? ` · ${item.address}`
                        : ""}
                    </option>
                  )
                )}
              </select>

              <small>
                Координати беруться з одобреного місця у «Поруч».
              </small>
            </label>
          )}

          <label className="event-field">
            <span>
              Місце
            </span>

            <input
              value={place}
              onChange={(
                input
              ) => {
                setPlace(
                  input.target.value
                );

                setNearbyPlaceId(
                  ""
                );
              }}
            />
          </label>

          <div className="event-field-row">
            <label className="event-field">
              <span>
                Дата *
              </span>

              <input
                type="date"
                value={date}
                onChange={(
                  input
                ) =>
                  setDate(
                    input.target.value
                  )
                }
              />
            </label>

            <label className="event-field">
              <span>
                Час
              </span>

              <input
                type="time"
                value={time}
                onChange={(
                  input
                ) =>
                  setTime(
                    input.target.value
                  )
                }
              />
            </label>
          </div>

          <div className="event-backend-note">
            <CalendarDays
              size={20}
            />

            <div>
              <strong>
                Учасники отримають сповіщення
              </strong>

              <span>
                Якщо зміниться назва, дата, час або місце, ЯТУТ автоматично повідомить учасників.
              </span>
            </div>
          </div>
        </div>

        <footer className="event-create-footer">
          <button
            type="button"
            className="event-create-cancel"
            onClick={onClose}
          >
            Скасувати
          </button>

          <button
            type="button"
            className="event-create-submit"
            disabled={
              !title.trim() ||
              !date ||
              saving
            }
            onClick={submit}
          >
            {saving
              ? "Зберігаємо..."
              : "Зберегти зміни"}
          </button>
        </footer>
      </section>
    </div>
  );
}

/* =========================================================
   DETAIL
========================================================= */

function EventDetail({
  event,
  onBack,
  onToggleGoing,
  onToggleInterested,
  onToggleLike,
  onOpenDiscussion,
  onDelete,
  onShare,
  onInviteFriends,
  onEdit,
  onCancel,
  onRemoveParticipant,
  backendMode = false,
  backendInviteCandidates = [],
  backendParticipants = [],
}) {
  const cancelled =
    event.status ===
    "cancelled";

  const going =
    event.attendees?.includes(
      "me"
    );

  const interested =
    event.interested?.includes(
      "me"
    );

  const attendees =
    event.attendees || [];

  const [
    inviteOpen,
    setInviteOpen,
  ] = useState(false);

  const [
    selectedInvites,
    setSelectedInvites,
  ] = useState([]);

  const invitedIds =
    backendMode
      ? visibleBackendInviteCandidates
          .filter(
            (
              person
            ) =>
              [
                "pending",
                "accepted",
              ].includes(
                person.inviteStatus
              )
          )
          .map(
            (
              person
            ) =>
              person.id
          )
      : Array.isArray(
          event.invited
        )
      ? event.invited
      : [];

  const inviteCandidates =
    backendMode
      ? visibleBackendInviteCandidates
      : Object.values(
          PEOPLE
        ).filter(
          (
            person
          ) =>
            person.id !==
              "me" &&
            !event.attendees
              ?.includes(
                person.id
              )
        );

  function toggleInvite(
    personId
  ) {
    setSelectedInvites(
      (
        current
      ) =>
        current.includes(
          personId
        )
          ? current.filter(
              (
                id
              ) =>
                id !==
                personId
            )
          : [
              ...current,
              personId,
            ]
    );
  }

  function sendInvites() {
    if (
      !selectedInvites.length
    ) {
      return;
    }

    onInviteFriends?.(
      event.id,
      selectedInvites
    );

    setSelectedInvites(
      []
    );

    setInviteOpen(
      false
    );
  }

  return (
    <section className="event-detail-page">
      <button
        type="button"
        className="event-back-button"
        onClick={
          onBack
        }
      >
        <ChevronLeft
          size={15}
        />

        Назад до подій
      </button>

      {cancelled && (
        <div className="event-cancelled-banner">
          <strong>
            Подію скасовано
          </strong>

          <span>
            Організатор скасував цю подію. Нові участі та запрошення вимкнені.
          </span>
        </div>
      )}

      <div
        className={`event-detail-cover ${
          event.cover
            ? "has-event-photo"
            : ""
        }`}
        style={
          eventCoverStyle(
            event
          )
        }
      >
        <div className="event-cover-content">
          <span className="event-detail-emoji">
            {
              event.emoji
            }
          </span>

          <div className="event-detail-cover-info">
            <small>
              {
                event.categoryLabel
              }
            </small>

            <h1>
              {
                event.title
              }
            </h1>
          </div>
        </div>
      </div>

      <div className="event-detail-layout">
        <main className="event-detail-main">
          <article className="event-detail-card">
            {event.communityName && (
              <div className="event-detail-community">
                <Users
                  size={17}
                />

                <div>
                  <span>
                    ПОДІЯ СПІЛЬНОТИ
                  </span>

                  <strong>
                    {
                      event.communityName
                    }
                  </strong>
                </div>
              </div>
            )}

            <div className="event-detail-date">
              <div>
                <CalendarDays
                  size={20}
                />
              </div>

              <div>
                <strong>
                  {formatDate(
                    event.date
                  )}
                </strong>

                <span>
                  {event.time ||
                    "Час не вказано"}
                </span>
              </div>
            </div>

            <div className="event-detail-date">
              <div>
                <MapPin
                  size={20}
                />
              </div>

              <div>
                <strong>
                  {event.place ||
                    "Місце уточнюється"}
                </strong>

                <span>
                  {event.city ||
                    "Київ"}
                </span>
              </div>
            </div>

            {event.description && (
              <p className="event-description">
                {
                  event.description
                }
              </p>
            )}
          </article>

          <article className="event-detail-card">
            <div className="event-section-title">
              <div>
                <span>
                  УЧАСНИКИ
                </span>

                <h2>
                  Хто йде
                </h2>
              </div>

              <strong>
                {
                  event.backend
                    ? backendParticipants.filter(
                        (
                          person
                        ) =>
                          person.status ===
                          "going"
                      ).length
                    : attendees.length
                }
              </strong>
            </div>

            <div className="event-attendees event-attendees--managed">
              {(backendMode
                ? visibleBackendParticipants
                : attendees.map(
                    (id) => {
                      const person =
                        PEOPLE[id] || {
                          name:
                            "Користувач",
                          initials:
                            "?",
                        };

                      return {
                        id,
                        name:
                          id === "me"
                            ? "Ви"
                            : person.name,
                        initials:
                          person.initials,
                        avatar:
                          person.avatar ||
                          null,
                        status:
                          "going",
                        isOwner:
                          id ===
                          "me",
                      };
                    }
                  )
              ).map(
                (
                  person
                ) => (
                  <div
                    key={
                      person.id
                    }
                    className="event-attendee event-attendee--managed"
                  >
                    <span>
                      {person.avatar ? (
                        <img
                          src={
                            person.avatar
                          }
                          alt=""
                        />
                      ) : (
                        person.initials
                      )}
                    </span>

                    <div className="event-attendee__copy">
                      <strong>
                        {
                          person.name
                        }
                      </strong>

                      <small>
                        {person.isOwner
                          ? "Організатор"
                          : person.status ===
                            "going"
                          ? "Йде"
                          : "Цікавиться"}
                      </small>
                    </div>

                    {backendMode &&
                      event.organizerId ===
                        "me" &&
                      !person.isOwner && (
                      <button
                        type="button"
                        className="event-attendee-remove"
                        onClick={() =>
                          onRemoveParticipant?.(
                            event.id,
                            person.id
                          )
                        }
                      >
                        Прибрати
                      </button>
                    )}
                  </div>
                )
              )}

              {backendMode &&
                backendParticipants.length ===
                  0 && (
                <div className="event-attendees-empty">
                  Учасників ще немає.
                </div>
              )}
            </div>

                <button
                  type="button"
                  className="event-invite-button"
                  disabled={
                    cancelled
                  }
                  onClick={() =>
                    setInviteOpen(
                      (
                        value
                      ) =>
                        !value
                    )
                  }
                >
                  <Users
                    size={15}
                  />

                  {inviteOpen
                    ? "Закрити"
                    : invitedIds.length
                    ? "Запрошено " + invitedIds.length
                    : "Запросити друзів"}
                </button>

            {inviteOpen && (
              <div className="event-invite-panel">
                <div className="event-invite-panel__head">
                  <div>
                    <span>
                      ЗАПРОШЕННЯ
                    </span>

                    <strong>
                      Оберіть друзів
                    </strong>
                  </div>

                  <small>
                    {
                      selectedInvites.length
                    }{" "}
                    вибрано
                  </small>
                </div>

                <div className="event-invite-people">
                  {inviteCandidates.map(
                    (
                      person
                    ) => {
                      const selected =
                        selectedInvites.includes(
                          person.id
                        );

                      const alreadyInvited =
                        invitedIds.includes(
                          person.id
                        );

                      return (
                        <button
                          key={
                            person.id
                          }
                          type="button"
                          className={
                            selected
                              ? "active"
                              : ""
                          }
                          disabled={
                            alreadyInvited
                          }
                          onClick={() =>
                            toggleInvite(
                              person.id
                            )
                          }
                        >
                          <span>
                            {
                              person.initials
                            }
                          </span>

                          <div>
                            <strong>
                              {
                                person.name
                              }
                            </strong>

                            <small>
                              {alreadyInvited
                                ? "Вже запрошено"
                                : selected
                                ? "Обрано"
                                : "Запросити"}
                            </small>
                          </div>

                          <b>
                            {alreadyInvited
                              ? "✓"
                              : selected
                              ? "✓"
                              : "+"}
                          </b>
                        </button>
                      );
                    }
                  )}
                </div>

                <button
                  type="button"
                  className="event-invite-send"
                  disabled={
                    !selectedInvites.length
                  }
                  onClick={
                    sendInvites
                  }
                >
                  Надіслати запрошення
                </button>
              </div>
            )}
          </article>
        </main>

        <aside className="event-detail-side">
          <article className="event-detail-card">
            <div className="event-action-stats">
              <div>
                <strong>
                  {
                    event.backend
                      ? event.goingCount || 0
                      : event.attendees
                          ?.length || 0
                  }
                </strong>

                <span>
                  підуть
                </span>
              </div>

              <div>
                <strong>
                  {
                    event.backend
                      ? event.interestedCount || 0
                      : event.interested
                          ?.length || 0
                  }
                </strong>

                <span>
                  цікавляться
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={
                cancelled
              }
              className={`event-status-main ${
                going
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                onToggleGoing(
                  event.id
                )
              }
            >
              <Check
                size={16}
              />

              {going
                ? "Ви йдете"
                : "Я піду"}
            </button>

            <button
              type="button"
              disabled={
                cancelled
              }
              className={`event-status-secondary ${
                interested
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                onToggleInterested(
                  event.id
                )
              }
            >
              <Sparkles
                size={15}
              />

              {interested
                ? "Цікавить"
                : "Можливо"}
            </button>

            <button
              type="button"
              className="event-discussion-button"
              onClick={() =>
                onOpenDiscussion(
                  event
                )
              }
            >
              <MessageCircle
                size={15}
              />

              Обговорення
            </button>

            <button
              type="button"
              className={`event-status-secondary ${
                event.liked
                  ? "active"
                  : ""
              }`}
              onClick={() =>
                onToggleLike(
                  event.id
                )
              }
            >
              <Heart
                size={15}
                fill={
                  event.liked
                    ? "currentColor"
                    : "none"
                }
              />

              Подобається ·{" "}
              {
                event.likes
              }
            </button>

            <button
              type="button"
              className="event-status-secondary"
              onClick={() =>
                onShare(
                  event
                )
              }
            >
              <Share2
                size={15}
              />

              Поширити
            </button>
          </article>

          <article className="event-detail-card">
            <span className="event-side-label">
              ОРГАНІЗАТОР
            </span>

            <div className="event-organizer">
              <div>
                {PEOPLE[
                  event.organizerId
                ]?.initials ||
                  event.organizerName?.[0] ||
                  "Я"}
              </div>

              <div>
                <strong>
                  {
                    event.organizerName
                  }
                </strong>

                <span>
                  Організатор події
                </span>
              </div>
            </div>
          </article>

          {event.organizerId ===
            "me" && (
            <div className="event-owner-actions">
              {!cancelled && (
                <>
                  <button
                    type="button"
                    className="event-owner-edit"
                    onClick={() =>
                      onEdit?.(
                        event
                      )
                    }
                  >
                    <Pencil
                      size={14}
                    />
                    Редагувати
                  </button>

                  <button
                    type="button"
                    className="event-owner-cancel"
                    onClick={() =>
                      onCancel?.(
                        event
                      )
                    }
                  >
                    Скасувати подію
                  </button>
                </>
              )}

              <button
                type="button"
                className="event-delete-button"
                onClick={() =>
                  onDelete(
                    event.id
                  )
                }
              >
                Видалити назавжди
              </button>
            </div>
          )}
        </aside>
      </div>
    </section>
  );
}

/* =========================================================
   MAIN
========================================================= */

function Events({
  onNavigate,
  createRequestKey = 0,
  authSession = null,
}) {
  const [
    events,
    setEvents,
  ] = useState(
    () =>
      authSession?.user?.id
        ? []
        : loadEvents()
  );

  const [
    activeEventId,
    setActiveEventId,
  ] = useState(null);

  const [
    communityContext,
    setCommunityContext,
  ] = useState(null);

  const [
    createOpen,
    setCreateOpen,
  ] = useState(false);

  const [
    search,
    setSearch,
  ] = useState("");

  const [
    backendInviteCandidates,
    setBackendInviteCandidates,
  ] = useState([]);

  const [
    backendParticipants,
    setBackendParticipants,
  ] = useState([]);

  const [
    editEventTarget,
    setEditEventTarget,
  ] = useState(null);

  const [
    eventPlaceOptions,
    setEventPlaceOptions,
  ] = useState([]);

  const [
    activeTab,
    setActiveTab,
  ] = useState(
    "for-you"
  );

  const currentCity =
    normalizeCityName(
      authSession?.user
        ?.user_metadata
        ?.city ||
      authSession?.user
        ?.user_metadata
        ?.location ||
      events.find(
        (event) =>
          event.city
      )?.city ||
      "Київ"
    );

  const currentCityImage =
    resolveCityImage(
      currentCity
    );

  useEffect(() => {
    if (!authSession?.user?.id) {
      return undefined;
    }

    let active = true;

    loadEventPlaceOptions(authSession, null)
      .then((options) => {
        if (active) setEventPlaceOptions(options);
      })
      .catch((error) => {
        console.warn("EVENT PLACE OPTIONS ERROR:", error);
        if (active) setEventPlaceOptions([]);
      });

    return () => {
      active = false;
    };
  }, [
    authSession?.user?.id,
    authSession?.access_token,
  ]);

  const visibleEventPlaceOptions = authSession?.user?.id
    ? eventPlaceOptions
    : [];

  /* =======================================================
     COMMUNITY → EVENTS BRIDGE
  ======================================================= */

  useEffect(() => {
    let active = true;

    Promise.resolve().then(() => {
      if (!active) return;

      const context = consumeCommunityEventContext();
      if (!context) return;

      setCommunityContext(context);
      setCreateOpen(true);
    });

    return () => {
      active = false;
    };
  }, []);

  /* =======================================================
     NOTIFICATION → EVENT
  ======================================================= */

  useEffect(() => {
    function openFromPayload(
      payload
    ) {
      const requestedId =
        payload?.eventId ||
        payload?.event?.id;

      if (!requestedId) {
        return;
      }

      const resolvedId =
        requestedId ===
        "evening-kyiv"
          ? "event-tech-meetup"
          : requestedId;

      setActiveEventId(
        resolvedId
      );

      try {
        sessionStorage.removeItem(
          "yatut-open-route-payload"
        );
      } catch {
        // No-op.
      }
    }

    try {
      const raw =
        sessionStorage.getItem(
          "yatut-open-route-payload"
        );

      if (raw) {
        const parsed =
          JSON.parse(raw);

        if (
          parsed?.route ===
          "events"
        ) {
          openFromPayload(
            parsed.payload ||
            {}
          );
        }
      }
    } catch (error) {
      console.warn(
        "EVENT ROUTE PAYLOAD ERROR:",
        error
      );
    }

    function handleRoute(
      event
    ) {
      if (
        event?.detail?.route !==
        "events"
      ) {
        return;
      }

      openFromPayload(
        event.detail.payload ||
        {}
      );
    }

    window.addEventListener(
      "yatut:route-payload",
      handleRoute
    );

    return () => {
      window.removeEventListener(
        "yatut:route-payload",
        handleRoute
      );
    };
  }, []);

  /* =======================================================
     EVENT STORAGE SUBSCRIPTION
  ======================================================= */

  useEffect(() => {
    if (
      authSession?.user?.id
    ) {
      return undefined;
    }

    return subscribeEvents(
      setEvents
    );
  }, [
    authSession?.user?.id,
  ]);

  useEffect(() => {
    if (
      !authSession?.user?.id
    ) {
      return undefined;
    }

    let active =
      true;

    let refreshTimer =
      null;

    async function refresh() {
      try {
        const next =
          await loadBackendEvents(
            authSession
          );

        if (active) {
          setEvents(
            next
          );
        }
      } catch (
        error
      ) {
        console.warn(
          "EVENTS BACKEND LOAD ERROR:",
          error
        );
      }
    }

    refresh();

    const channel =
      subscribeEventsRealtime({
        session:
          authSession,
        onChange:
          () => {
            if (
              refreshTimer
            ) {
              window.clearTimeout(
                refreshTimer
              );
            }

            refreshTimer =
              window.setTimeout(
                refresh,
                100
              );
          },
        onStatus:
          (
            status
          ) => {
            if (
              status ===
              "error"
            ) {
              console.warn(
                "EVENTS REALTIME DEGRADED"
              );
            }
          },
      });

    return () => {
      active =
        false;

      if (
        refreshTimer
      ) {
        window.clearTimeout(
          refreshTimer
        );
      }

      channel.close();
    };
  }, [
    authSession?.user?.id,
    authSession?.access_token,
  ]);

  /* =======================================================
     HUB → EVENT CREATOR
  ======================================================= */

  useEffect(() => {
    if (
      !createRequestKey
    ) {
      return;
    }

    setCommunityContext(
      null
    );

    setActiveEventId(
      null
    );

    setCreateOpen(
      true
    );
  }, [
    createRequestKey,
  ]);

  const activeEvent =
    events.find(
      (event) =>
        event.id ===
        activeEventId
    ) ||
    null;

  useEffect(() => {
    if (!authSession?.user?.id || !activeEventId) {
      return undefined;
    }

    Promise.all([
      refreshInviteCandidates(activeEventId),
      refreshParticipants(activeEventId),
    ]).catch((error) => {
      console.warn("EVENT DETAIL DATA ERROR:", error);
    });

    return undefined;
  }, [
    activeEventId,
    authSession?.user?.id,
    authSession?.access_token,
  ]);

  const visibleBackendInviteCandidates =
    authSession?.user?.id && activeEventId
      ? backendInviteCandidates
      : [];
  const visibleBackendParticipants =
    authSession?.user?.id && activeEventId
      ? backendParticipants
      : [];

  const filteredEvents =
    useMemo(() => {
      const query =
        search
          .trim()
          .toLowerCase();

      let result =
        [...events];

      if (query) {
        result =
          result.filter(
            (event) =>
              eventSearchText(
                event
              ).includes(
                query
              )
          );
      }

      if (
        activeTab ===
        "popular"
      ) {
        result.sort(
          (a, b) =>
            (b.likes || 0) -
            (a.likes || 0)
        );
      }

      if (
        activeTab ===
        "friends"
      ) {
        result =
          result.filter(
            (event) =>
              (
                event.attendees ||
                []
              ).some(
                (id) =>
                  id !== "me"
              )
          );
      }

      if (
        activeTab ===
        "nearby"
      ) {
        result =
          result.filter(
            (event) =>
              !event.city ||
              event.city ===
                "Київ"
          );
      }

      return result;
    }, [
      events,
      search,
      activeTab,
    ]);

  async function refreshBackendEvents() {
    if (
      !authSession?.user?.id
    ) {
      return [];
    }

    const next =
      await loadBackendEvents(
        authSession
      );

    setEvents(
      next
    );

    return next;
  }

  function updateEvents(
    updater
  ) {
    setEvents(
      (previous) => {
        const next =
          typeof updater ===
          "function"
            ? updater(
                previous
              )
            : updater;

        saveEvents(
          next
        );

        return next;
      }
    );
  }

  async function toggleLike(
    eventId
  ) {
    if (
      authSession?.user?.id
    ) {
      try {
        await toggleBackendEventLike(
          authSession,
          eventId
        );

        await refreshBackendEvents();
      } catch (
        error
      ) {
        console.warn(
          "EVENT LIKE ERROR:",
          error
        );
      }

      return;
    }

    updateEvents(
      (previous) =>
        previous.map(
          (event) => {
            if (
              event.id !==
              eventId
            ) {
              return event;
            }

            const liked =
              !event.liked;

            return {
              ...event,

              liked,

              likes:
                Math.max(
                  0,
                  Number(
                    event.likes ||
                      0
                  ) +
                    (liked
                      ? 1
                      : -1)
                ),
            };
          }
        )
    );
  }

  async function toggleGoing(
    eventId
  ) {
    if (
      authSession?.user?.id
    ) {
      const target =
        events.find(
          (event) =>
            event.id ===
            eventId
        );

      const current =
        target?.attendees
          ?.includes(
            "me"
          );

      try {
        await setBackendEventParticipation(
          authSession,
          eventId,
          current
            ? null
            : "going"
        );

        await refreshBackendEvents();
      } catch (
        error
      ) {
        console.warn(
          "EVENT GOING ERROR:",
          error
        );
      }

      return;
    }

    updateEvents(
      (previous) =>
        previous.map(
          (event) => {
            if (
              event.id !==
              eventId
            ) {
              return event;
            }

            const attendees =
              Array.isArray(
                event.attendees
              )
                ? event.attendees
                : [];

            const exists =
              attendees.includes(
                "me"
              );

            return {
              ...event,

              attendees:
                exists
                  ? attendees.filter(
                      (id) =>
                        id !==
                        "me"
                    )
                  : [
                      ...attendees,
                      "me",
                    ],
            };
          }
        )
    );
  }

  async function toggleInterested(
    eventId
  ) {
    if (
      authSession?.user?.id
    ) {
      const target =
        events.find(
          (event) =>
            event.id ===
            eventId
        );

      const current =
        target?.interested
          ?.includes(
            "me"
          );

      try {
        await setBackendEventParticipation(
          authSession,
          eventId,
          current
            ? null
            : "interested"
        );

        await refreshBackendEvents();
      } catch (
        error
      ) {
        console.warn(
          "EVENT INTEREST ERROR:",
          error
        );
      }

      return;
    }

    updateEvents(
      (previous) =>
        previous.map(
          (event) => {
            if (
              event.id !==
              eventId
            ) {
              return event;
            }

            const interested =
              Array.isArray(
                event.interested
              )
                ? event.interested
                : [];

            const exists =
              interested.includes(
                "me"
              );

            return {
              ...event,

              interested:
                exists
                  ? interested.filter(
                      (id) =>
                        id !==
                        "me"
                    )
                  : [
                      ...interested,
                      "me",
                    ],
            };
          }
        )
    );
  }

  async function refreshParticipants(
    eventId
  ) {
    if (
      !authSession?.user?.id ||
      !eventId
    ) {
      setBackendParticipants(
        []
      );

      return [];
    }

    const next =
      await loadBackendEventParticipants(
        authSession,
        eventId
      );

    setBackendParticipants(
      next
    );

    return next;
  }

  async function refreshInviteCandidates(
    eventId
  ) {
    if (
      !authSession?.user?.id ||
      !eventId
    ) {
      setBackendInviteCandidates(
        []
      );

      return [];
    }

    const next =
      await loadEventInviteCandidates(
        authSession,
        eventId
      );

    setBackendInviteCandidates(
      next
    );

    return next;
  }

  async function createNewEvent(
    newEvent,
    options = {}
  ) {
    if (
      authSession?.user?.id
    ) {
      try {
        const created =
          await createBackendEvent(
            authSession,
            newEvent,
            options
          );

        const next =
          await refreshBackendEvents();

        setCreateOpen(
          false
        );

        setCommunityContext(
          null
        );

        setActiveEventId(
          created?.id ||
          next[0]?.id ||
          null
        );
      } catch (
        error
      ) {
        console.warn(
          "EVENT CREATE ERROR:",
          error
        );

        throw error;
      }

      return;
    }

    updateEvents(
      (previous) => [
        newEvent,
        ...previous,
      ]
    );

    await ensureEventChat(
      newEvent
    );

    setCreateOpen(
      false
    );

    setCommunityContext(
      null
    );

    setActiveEventId(
      newEvent.id
    );
  }

  async function openDiscussion(
    event
  ) {
    if (
      authSession?.user?.id
    ) {
      try {
        const chat =
          await openBackendEventChat(
            authSession,
            event.id
          );

        if (!chat?.id) {
          return;
        }

        sessionStorage.setItem(
          "yatut-open-chat-id",
          chat.id
        );

        onNavigate?.(
          "chats"
        );
      } catch (
        error
      ) {
        console.warn(
          "EVENT DISCUSSION ERROR:",
          error
        );

        window.alert(
          error?.message ||
          "Не вдалося відкрити обговорення."
        );
      }

      return;
    }

    const latestEvent =
      events.find(
        (item) =>
          item.id ===
          event.id
      ) ||
      event;

    const chat =
      await ensureEventChat(
        latestEvent
      );

    if (!chat?.id) {
      return;
    }

    sessionStorage.setItem(
      "yatut-open-chat-id",
      chat.id
    );

    onNavigate?.(
      "chats"
    );
  }

  async function saveEventChanges(
    changes
  ) {
    const target =
      editEventTarget;

    if (
      !target ||
      !authSession?.user?.id
    ) {
      return;
    }

    try {
      await updateBackendEvent(
        authSession,
        target.id,
        changes
      );

      await refreshBackendEvents();

      await refreshParticipants(
        target.id
      );

      setEditEventTarget(
        null
      );
    } catch (
      error
    ) {
      console.warn(
        "EVENT UPDATE ERROR:",
        error
      );

      window.alert(
        error?.message ||
        "Не вдалося оновити подію."
      );
    }
  }

  async function cancelEvent(
    event
  ) {
    if (
      !event ||
      !authSession?.user?.id
    ) {
      return;
    }

    const confirmed =
      window.confirm(
        `Скасувати подію «${event.title}»? Учасники отримають сповіщення.`
      );

    if (!confirmed) {
      return;
    }

    try {
      await cancelBackendEvent(
        authSession,
        event.id
      );

      await refreshBackendEvents();

      await refreshParticipants(
        event.id
      );

      await refreshInviteCandidates(
        event.id
      );
    } catch (
      error
    ) {
      console.warn(
        "EVENT CANCEL ERROR:",
        error
      );

      window.alert(
        error?.message ||
        "Не вдалося скасувати подію."
      );
    }
  }

  async function removeParticipant(
    eventId,
    userId
  ) {
    const person =
      backendParticipants.find(
        (
          item
        ) =>
          item.id ===
          userId
      );

    const confirmed =
      window.confirm(
        `Прибрати ${person?.name || "учасника"} з події?`
      );

    if (!confirmed) {
      return;
    }

    try {
      await removeBackendEventParticipant(
        authSession,
        eventId,
        userId
      );

      await Promise.all([
        refreshParticipants(
          eventId
        ),
        refreshBackendEvents(),
      ]);
    } catch (
      error
    ) {
      console.warn(
        "EVENT PARTICIPANT REMOVE ERROR:",
        error
      );

      window.alert(
        error?.message ||
        "Не вдалося змінити список учасників."
      );
    }
  }

  async function deleteEvent(
    eventId
  ) {
    const target =
      events.find(
        (event) =>
          event.id ===
          eventId
      );

    if (!target) {
      return;
    }

    const confirmed =
      window.confirm(
        `Видалити подію «${target.title}»?`
      );

    if (!confirmed) {
      return;
    }

    if (
      authSession?.user?.id
    ) {
      try {
        await deleteBackendEvent(
          authSession,
          eventId
        );

        await refreshBackendEvents();

        setActiveEventId(
          null
        );
      } catch (
        error
      ) {
        console.warn(
          "EVENT DELETE ERROR:",
          error
        );

        window.alert(
          error?.message ||
          "Не вдалося видалити подію."
        );
      }

      return;
    }

    updateEvents(
      (previous) =>
        previous.filter(
          (event) =>
            event.id !==
            eventId
        )
    );

    setActiveEventId(
      null
    );
  }

  async function inviteFriends(
    eventId,
    personIds
  ) {
    if (
      authSession?.user?.id
    ) {
      try {
        await inviteBackendEventFriends(
          authSession,
          eventId,
          personIds
        );

        await refreshInviteCandidates(
          eventId
        );
      } catch (
        error
      ) {
        console.warn(
          "EVENT INVITE ERROR:",
          error
        );

        window.alert(
          error?.message ||
          "Не вдалося надіслати запрошення."
        );
      }

      return;
    }

    updateEvents(
      (
        previous
      ) =>
        previous.map(
          (
            event
          ) => {
            if (
              event.id !==
              eventId
            ) {
              return event;
            }

            return {
              ...event,

              invited: [
                ...new Set([
                  ...(
                    event.invited ||
                    []
                  ),

                  ...personIds,
                ]),
              ],
            };
          }
        )
    );
  }

  async function shareEvent(
    event
  ) {
    await shareYatutItem({
      title:
        event.title ||
        "Подія у ЯТУТ",

      text:
        event.description ||
        "Подія у ЯТУТ",

      path:
        `/events/${encodeURIComponent(event.id)}`,
    });
  }

  function openNormalCreator() {
    setCommunityContext(
      null
    );

    setCreateOpen(
      true
    );
  }

  function closeCreator() {
    setCreateOpen(
      false
    );

    setCommunityContext(
      null
    );
  }

  if (
    activeEvent
  ) {
    return (
      <EventDetail
        event={
          activeEvent
        }
        onBack={() =>
          setActiveEventId(
            null
          )
        }
        onToggleGoing={
          toggleGoing
        }
        onToggleInterested={
          toggleInterested
        }
        onToggleLike={
          toggleLike
        }
        onOpenDiscussion={
          openDiscussion
        }
        onDelete={
          deleteEvent
        }
        onShare={
          shareEvent
        }
        onInviteFriends={
          inviteFriends
        }
        onEdit={
          setEditEventTarget
        }
        onCancel={
          cancelEvent
        }
        onRemoveParticipant={
          removeParticipant
        }
        backendMode={
          Boolean(
            authSession?.user?.id
          )
        }
        backendInviteCandidates={
          visibleBackendInviteCandidates
        }
        backendParticipants={
          visibleBackendParticipants
        }
      />
    );
  }

  return (
    <>
      <section className="events-page">
        <section className="events-hero">
          <div>
            <span className="events-eyebrow">
              ЯТУТ ПОДІЇ
            </span>

            <h1>
              Зустрічайтесь у реальному житті
            </h1>

            <p>
              Знаходьте людей, події та нові місця поруч із вами. Створюйте власні зустрічі та збирайте своїх.
            </p>

            <button
              type="button"
              onClick={
                openNormalCreator
              }
            >
              + Створити подію
            </button>
          </div>

          <div className="events-hero-art" aria-hidden="true">
            <img
              src="/assets/yatut/events/events-hero-calendar-v70.svg"
              alt=""
              draggable="false"
            />
          </div>
        </section>

        <section className="events-controls">
          <div className="events-search-row">
            <label className="events-search">
              <Search
                size={18}
              />

              <input
                value={
                  search
                }
                onChange={(
                  event
                ) =>
                  setSearch(
                    event.target
                      .value
                  )
                }
                placeholder="Знайти подію"
              />
            </label>

            <button
              type="button"
              className="events-filter-button"
              aria-label="Скинути фільтри"
              title="Скинути фільтри"
              onClick={() => {
                setSearch("");
                setActiveTab(
                  "for-you"
                );
              }}
            >
              <SlidersHorizontal
                size={18}
              />
            </button>
          </div>

          <nav className="events-tabs">
            {(authSession?.user?.id
              ? FILTER_TABS.filter(
                  (
                    tab
                  ) =>
                    tab.id !==
                    "friends"
                )
              : FILTER_TABS
            ).map(
              (tab) => (
                <button
                  key={
                    tab.id
                  }
                  type="button"
                  className={
                    activeTab ===
                    tab.id
                      ? "active"
                      : ""
                  }
                  onClick={() =>
                    setActiveTab(
                      tab.id
                    )
                  }
                >
                  {
                    tab.label
                  }
                </button>
              )
            )}
          </nav>
        </section>

        <div className="events-layout">
          <main className="events-list">
            <div className="events-section-title">
              <div>
                <span>
                  ДЛЯ ВАС
                </span>

                <h2>
                  Події, які можуть сподобатись
                </h2>
              </div>

              <div className="events-section-title-actions">
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setActiveTab(
                      "for-you"
                    );
                  }}
                >
                  Усі події
                  <span>
                    ›
                  </span>
                </button>

                <strong>
                  {
                    filteredEvents.length
                  }
                </strong>
              </div>
            </div>

            {filteredEvents.length >
            0 ? (
              <div className="events-card-rail">
                {filteredEvents.map(
                  (event) => (
                    <EventCard
                      key={
                        event.id
                      }
                      event={
                        event
                      }
                      onOpen={
                        setActiveEventId
                      }
                      onToggleLike={
                        toggleLike
                      }
                      onToggleGoing={
                        toggleGoing
                      }
                      onShare={
                        shareEvent
                      }
                    />
                  )
                )}
              </div>
            ) : (
              <div className="events-empty">
                <span>
                  🎉
                </span>

                <h3>
                  Подій не знайдено
                </h3>

                <p>
                  Спробуйте інший пошук або створіть власну подію.
                </p>
              </div>
            )}
          </main>

          <aside className="events-side">
            <article
              className="events-side-card events-city-card"
              style={{
                "--events-city-image":
                  `url("${currentCityImage}")`,
              }}
            >
              <div className="events-city-copy">
                <span>
                  ВАШЕ МІСТО
                </span>

                <h3>
                  {currentCity}
                  <MapPin size={17} />
                </h3>

                <p>
                  Події та активності, які відбуваються у вашому місті.
                </p>
              </div>

              <div className="events-city-photo" aria-hidden="true" />

              <div className="events-city-stat">
                <div>
                  <CalendarDays size={18} />

                  <strong>
                    {
                      events.filter(
                        (event) =>
                          normalizeCityName(
                            event.city
                          ).toLowerCase() ===
                          currentCity.toLowerCase()
                      ).length
                    }
                  </strong>

                  <span>
                    подій
                  </span>
                </div>

                <div>
                  <Users size={18} />

                  <strong>
                    {events
                      .filter(
                        (event) =>
                          normalizeCityName(
                            event.city
                          ).toLowerCase() ===
                          currentCity.toLowerCase()
                      )
                      .reduce(
                        (
                          sum,
                          event
                        ) =>
                          sum +
                          (
                            event.backend
                              ? event.goingCount ||
                                0
                              : event.attendees
                                  ?.length ||
                                0
                          ),
                        0
                      )}
                  </strong>

                  <span>
                    учасників
                  </span>
                </div>
              </div>
            </article>

            <article className="events-side-card">
              <span>
                КАТЕГОРІЇ
              </span>

              <div className="events-category-list">
                {CATEGORIES.slice(
                  0,
                  6
                ).map(
                  (
                    category
                  ) => (
                    <button
                      key={
                        category.id
                      }
                      type="button"
                      onClick={() =>
                        setSearch(
                          category.label
                        )
                      }
                    >
                      <span>
                        {
                          category.emoji
                        }
                      </span>

                      <strong>
                        {
                          category.label
                        }
                      </strong>

                      <b>
                        ›
                      </b>
                    </button>
                  )
                )}
              </div>
            </article>

            <article className="events-create-side-card">
              <div className="events-cta-copy">
                <span>
                  ✨
                </span>

                <div>
                  <strong>
                    Збери своїх
                  </strong>

                  <p>
                    {authSession?.user?.id
                      ? "Створи подію, збери учасників і продовжуйте спілкування у серверному чаті ЯТУТ."
                      : "Створи подію, запроси друзів і продовжуйте спілкування у чаті ЯТУТ."}
                  </p>

                  <button
                    type="button"
                    onClick={
                      openNormalCreator
                    }
                  >
                    <span>＋</span>
                    Створити подію
                  </button>
                </div>
              </div>

              <div className="events-cta-art" aria-hidden="true">
                <img
                  src="/assets/yatut/events/events-cta-people-v70.svg"
                  alt=""
                  draggable="false"
                />
              </div>
            </article>
          </aside>
        </div>
      </section>

      {editEventTarget && (
        <EditEventModal
          event={
            editEventTarget
          }
          onClose={() =>
            setEditEventTarget(
              null
            )
          }
          onSave={
            saveEventChanges
          }
          nearbyPlaces={
            visibleEventPlaceOptions
          }
        />
      )}

      {createOpen && (
        <CreateEventModal
          communityContext={
            communityContext
          }
          onClose={
            closeCreator
          }
          onCreate={
            createNewEvent
          }
          backendMode={
            Boolean(
              authSession?.user?.id
            )
          }
          nearbyPlaces={
            visibleEventPlaceOptions
          }
        />
      )}
    </>
  );
}

export default Events;