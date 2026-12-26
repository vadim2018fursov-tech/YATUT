const SUPABASE_URL =
  "https://yqskwqahmkeiconsrhoy.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_v5dIgaWnA2cHe3d15jsoOQ_ub6gsx4W";

function headers(
  session
) {
  return {
    apikey:
      SUPABASE_KEY,
    Authorization:
      `Bearer ${session?.access_token}`,
    "Content-Type":
      "application/json",
  };
}

async function rpc(
  session,
  name,
  body = {}
) {
  if (
    !SUPABASE_URL ||
    !SUPABASE_KEY ||
    !session?.access_token
  ) {
    throw new Error(
      "Admin backend unavailable"
    );
  }

  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/${name}`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          JSON.stringify(
            body
          ),
      }
    );

  if (
    !response.ok
  ) {
    const data =
      await response
        .json()
        .catch(
          () => null
        );

    throw new Error(
      data?.message ||
      data?.error_description ||
      `Admin request failed (${response.status})`
    );
  }

  if (
    response.status ===
    204
  ) {
    return null;
  }

  return response.json();
}

export async function loadSystemAdminDashboard(
  session,
  {
    module = null,
    search = null,
  } = {}
) {
  const data =
    await rpc(
      session,
      "get_system_admin_dashboard",
      {
        module_filter:
          module ||
          null,
        search_query:
          search ||
          null,
      }
    );

  return {
    stats:
      data?.stats ||
      {},
    users:
      Array.isArray(
        data?.users
      )
        ? data.users
        : [],
    reports:
      Array.isArray(
        data?.reports
      )
        ? data.reports
        : [],
    communities:
      Array.isArray(
        data?.communities
      )
        ? data.communities
        : [],
    events:
      Array.isArray(
        data?.events
      )
        ? data.events
        : [],
    posts:
      Array.isArray(
        data?.posts
      )
        ? data.posts
        : [],
    nearby:
      Array.isArray(
        data?.nearby
      )
        ? data.nearby
        : [],
  };
}

export async function setUserReportStatus(
  session,
  reportId,
  status
) {
  await rpc(
    session,
    "set_user_report_status",
    {
      target_report_id:
        reportId,
      next_status:
        status,
    }
  );
}


const PROFILE_BADGE_OPTIONS = [
  { key: "verified", title: "ЯТУТ Перевірено" },
  { key: "official", title: "Офіційна сторінка" },
  { key: "author", title: "Автор" },
  { key: "expert", title: "Експерт" },
  { key: "volunteer", title: "Волонтер" },
  { key: "business", title: "Бізнес-партнер" },
  { key: "community", title: "Серце спільноти" },
  { key: "trusted", title: "Надійний друг" },
  { key: "organizer", title: "Організатор" },
  { key: "leader", title: "Лідер спільноти" },
  { key: "top-week", title: "Топ-автор тижня" },
  { key: "top-month", title: "Топ-автор місяця" },
];

export { PROFILE_BADGE_OPTIONS };

export async function loadProfileBadgeAdminUsers(
  session,
  search = ""
) {
  const data = await rpc(
    session,
    "get_profile_badge_admin_users",
    { search_query: String(search || "").trim().slice(0, 80) || null }
  );

  return Array.isArray(data) ? data : [];
}

export async function grantProfileBadge(
  session,
  userId,
  badgeKey,
  reason = ""
) {
  return rpc(session, "grant_profile_badge", {
    target_user_id: userId,
    badge_key: badgeKey,
    reason: String(reason || "").trim().slice(0, 300),
  });
}

export async function revokeProfileBadge(
  session,
  userId,
  badgeKey,
  reason = ""
) {
  return rpc(session, "revoke_profile_badge", {
    target_user_id: userId,
    target_badge_key: badgeKey,
    reason: String(reason || "").trim().slice(0, 300),
  });
}
