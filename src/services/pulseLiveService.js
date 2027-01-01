const SUPABASE_URL = String(import.meta.env.VITE_SUPABASE_URL || "").trim().replace(/\/+$/, "");
const SUPABASE_KEY = String(
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ""
).trim();

function requireSupabaseConfig() {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    throw new Error("PULSE LIVE не налаштований: перевірте VITE_SUPABASE_URL та VITE_SUPABASE_PUBLISHABLE_KEY.");
  }
}

import { subscribePulseLiveRealtime } from "./realtimeService";

function authHeaders(session, extra = {}) {
  requireSupabaseConfig();
  if (!session?.access_token || !session?.user?.id) {
    throw new Error("Потрібно увійти в акаунт.");
  }

  return {
    apikey: SUPABASE_KEY,
    Authorization: `Bearer ${session.access_token}`,
    "Content-Type": "application/json",
    ...extra,
  };
}

async function parseResponse(response) {
  const text = await response.text();
  let data;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!response.ok) {
    throw new Error(
      data?.message ||
        data?.error_description ||
        data?.error ||
        "Не вдалося виконати дію PULSE LIVE."
    );
  }

  return data;
}

async function invokeControl(session, payload) {
  const response = await fetch(
    `${SUPABASE_URL}/functions/v1/pulse-live-control`,
    {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify(payload),
    }
  );

  return parseResponse(response);
}

export async function loadPulseLiveStreams(session, { limit = 30 } = {}) {
  requireSupabaseConfig();
  const url = new URL(`${SUPABASE_URL}/rest/v1/pulse_live_streams`);
  url.searchParams.set(
    "select",
    "id,host_user_id,title,description,visibility,status,thumbnail_path,started_at,created_at,host:profiles!pulse_live_streams_host_user_id_fkey(id,username,full_name,avatar_url,verified)"
  );
  url.searchParams.set("status", "eq.live");
  url.searchParams.set("order", "started_at.desc");
  url.searchParams.set("limit", String(Math.max(1, Math.min(50, Number(limit) || 30))));

  const response = await fetch(url, {
    headers: authHeaders(session, { Accept: "application/json" }),
  });
  const rows = await parseResponse(response);
  return Array.isArray(rows) ? rows : [];
}

export async function loadPulseLiveChatMessages(session, streamId, { limit = 100 } = {}) {
  if (!streamId) return [];
  requireSupabaseConfig();

  const url = new URL(`${SUPABASE_URL}/rest/v1/pulse_live_chat_messages`);
  url.searchParams.set(
    "select",
    "id,stream_id,author_id,body,created_at,host:profiles!pulse_live_chat_messages_author_id_fkey(id,username,full_name,avatar_url)"
  );
  url.searchParams.set("stream_id", `eq.${streamId}`);
  url.searchParams.set("moderation_state", "eq.visible");
  url.searchParams.set("order", "created_at.asc");
  url.searchParams.set("limit", String(Math.max(1, Math.min(200, Number(limit) || 100))));

  const response = await fetch(url, {
    headers: authHeaders(session, { Accept: "application/json" }),
  });
  const rows = await parseResponse(response);
  return Array.isArray(rows) ? rows : [];
}

export async function createPulseLiveStream(session, {
  title,
  description = "",
  visibility = "public",
} = {}) {
  return invokeControl(session, {
    action: "create",
    title,
    description,
    visibility,
  });
}

export async function startPulseLiveStream(session, streamId) {
  return invokeControl(session, {
    action: "start",
    streamId,
  });
}

export async function joinPulseLiveStream(session, streamId) {
  return invokeControl(session, {
    action: "join",
    streamId,
  });
}

export async function endPulseLiveStream(session, streamId) {
  return invokeControl(session, {
    action: "end",
    streamId,
  });
}

export async function sendPulseLiveChatMessage(session, streamId, body) {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/rpc/send_pulse_live_chat_message`,
    {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        p_stream_id: streamId,
        p_body: String(body || "").trim(),
      }),
    }
  );

  return parseResponse(response);
}

export { subscribePulseLiveRealtime };
