import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { RoomServiceClient } from "npm:livekit-server-sdk@2";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

Deno.serve(async (request: Request) => {
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const cronSecret = requiredEnv("PULSE_LIVE_CRON_SECRET");
  if (request.headers.get("Authorization") !== `Bearer ${cronSecret}`) {
    return json({ error: "Unauthorized" }, 401);
  }

  try {
    const supabase = createClient(
      requiredEnv("SUPABASE_URL"),
      requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const livekit = new RoomServiceClient(
      requiredEnv("LIVEKIT_API_URL"),
      requiredEnv("LIVEKIT_API_KEY"),
      requiredEnv("LIVEKIT_API_SECRET"),
    );

    const now = Date.now();
    const reconnectCutoff = new Date(now - 3 * 60 * 1000).toISOString();
    const abandonedCutoff = new Date(now - 30 * 60 * 1000).toISOString();

    const { data: disconnected, error: disconnectedError } = await supabase
      .from("pulse_live_streams")
      .select("id,provider_room_name")
      .eq("status", "live")
      .not("host_disconnected_at", "is", null)
      .lt("host_disconnected_at", reconnectCutoff)
      .limit(100);
    if (disconnectedError) throw disconnectedError;

    let ended = 0;
    for (const stream of disconnected ?? []) {
      const { data: changed, error: updateError } = await supabase
        .from("pulse_live_streams")
        .update({ status: "ended", ended_at: new Date().toISOString(), host_disconnected_at: null })
        .eq("id", stream.id)
        .eq("status", "live")
        .select("id");
      if (updateError) throw updateError;
      if (changed?.length) {
        ended += 1;
        try {
          await livekit.deleteRoom(stream.provider_room_name);
        } catch (cleanupError) {
          console.error("Orphan room cleanup pending:", stream.id, cleanupError);
        }
      }
    }

    const { data: abandoned, error: abandonedError } = await supabase
      .from("pulse_live_streams")
      .select("id,provider_room_name")
      .eq("status", "created")
      .lt("created_at", abandonedCutoff)
      .limit(100);
    if (abandonedError) throw abandonedError;

    let expired = 0;
    for (const stream of abandoned ?? []) {
      const { data: changed, error: updateError } = await supabase
        .from("pulse_live_streams")
        .update({ status: "failed", ended_at: new Date().toISOString() })
        .eq("id", stream.id)
        .eq("status", "created")
        .select("id");
      if (updateError) throw updateError;
      if (changed?.length) {
        expired += 1;
        try {
          await livekit.deleteRoom(stream.provider_room_name);
        } catch {
          // A room may not have been created for a never-started stream.
        }
      }
    }

    return json({ ok: true, endedAfterReconnectGrace: ended, expiredDraftStreams: expired });
  } catch (error) {
    console.error("pulse-live-reconcile:", error);
    return json({ error: "Reconciliation failed" }, 500);
  }
});
