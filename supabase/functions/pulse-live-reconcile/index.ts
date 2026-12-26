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

async function canViewerStillWatch(supabase: any, stream: any, identity: string): Promise<boolean> {
  // Viewer identities are issued as "<auth-user-uuid>:<connection-uuid>".
  const match = identity.match(/^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}):[0-9a-f-]{36}$/i);
  if (!match || stream.status !== "live") return false;
  const viewerId = match[1];
  const hostId = stream.host_user_id;
  if (viewerId === hostId) return false;

  const { data: blocks, error: blockError } = await supabase
    .from("blocks").select("blocker_id")
    .or(`and(blocker_id.eq.${viewerId},blocked_id.eq.${hostId}),and(blocker_id.eq.${hostId},blocked_id.eq.${viewerId})`)
    .limit(1);
  if (blockError) throw blockError;
  if (blocks?.length) return false;

  if (stream.visibility === "public") return true;
  if (stream.visibility === "followers") {
    const { data, error } = await supabase.from("follows").select("follower_id")
      .eq("follower_id", viewerId).eq("following_id", hostId).limit(1);
    if (error) throw error;
    return Boolean(data?.length);
  }
  if (stream.visibility === "friends") {
    const { data, error } = await supabase.from("friendships").select("user_id")
      .or(`and(user_id.eq.${viewerId},friend_id.eq.${hostId}),and(user_id.eq.${hostId},friend_id.eq.${viewerId})`)
      .limit(1);
    if (error) throw error;
    return Boolean(data?.length);
  }
  return false;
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


    // Revalidate every connected viewer against current privacy and block state.
    // This also removes viewers whose access was revoked after their token was issued.
    const { data: activeStreams, error: activeStreamsError } = await supabase
      .from("pulse_live_streams")
      .select("id,host_user_id,visibility,provider_room_name,status")
      .eq("status", "live")
      .limit(100);
    if (activeStreamsError) throw activeStreamsError;

    let revokedViewers = 0;
    let viewerAccessCheckFailures = 0;
    for (const stream of activeStreams ?? []) {
      try {
        const participants = await livekit.listParticipants(stream.provider_room_name);
        for (const participant of participants) {
          if (participant.identity === stream.host_user_id) continue;
          let allowed = false;
          try {
            allowed = await canViewerStillWatch(supabase, stream, participant.identity);
          } catch (accessError) {
            // Fail closed when the authoritative relationship check is unavailable.
            viewerAccessCheckFailures += 1;
            console.error("LIVE viewer access check failed; removing participant:", stream.id, accessError);
          }
          if (!allowed) {
            try {
              await livekit.removeParticipant(stream.provider_room_name, participant.identity);
              revokedViewers += 1;
            } catch (removeError) {
              console.error("LIVE viewer revocation will retry:", stream.id, participant.identity, removeError);
            }
          }
        }
      } catch (roomError) {
        // A missing room is handled by the host reconnect/expiry logic below.
        console.error("LIVE viewer scan skipped for room:", stream.id, roomError);
      }
    }

    const now = Date.now();
    const reconnectCutoff = new Date(now - 3 * 60 * 1000).toISOString();
    const abandonedCutoff = new Date(now - 30 * 60 * 1000).toISOString();

    const { data: disconnected, error: disconnectedError } = await supabase
      .from("pulse_live_streams")
      .select("id,host_user_id,provider_room_name,host_disconnected_at")
      .eq("status", "live")
      .not("host_disconnected_at", "is", null)
      .lt("host_disconnected_at", reconnectCutoff)
      .limit(100);
    if (disconnectedError) throw disconnectedError;

    let ended = 0;
    for (const stream of disconnected ?? []) {
      // Webhook delivery can be delayed or reordered. Check the SFU itself
      // before ending a stream, so a host that has already reconnected survives.
      // A room may already have been removed by LiveKit. Treat a missing
      // room as having no participants; this lets the durable stream expire
      // after the reconnect grace period instead of failing every reconcile run.
      const rooms = await livekit.listRooms([stream.provider_room_name]);
      const roomExists = rooms.some((room) => room.name === stream.provider_room_name);
      const participants = roomExists
        ? await livekit.listParticipants(stream.provider_room_name)
        : [];
      const hostPresent = participants.some(
        (participant) => participant.identity === stream.host_user_id,
      );

      if (hostPresent) {
        // Compare the timestamp we selected so a newer join/leave event is not overwritten.
        const { error: reconnectError } = await supabase
          .from("pulse_live_streams")
          .update({ host_disconnected_at: null, last_activity_at: new Date().toISOString() })
          .eq("id", stream.id)
          .eq("status", "live")
          .eq("host_disconnected_at", stream.host_disconnected_at);
        if (reconnectError) throw reconnectError;
        continue;
      }

      // Conditional timestamp comparison prevents a delayed cleanup from
      // ending a stream after a newer webhook has recorded a reconnection.
      const { data: changed, error: updateError } = await supabase
        .from("pulse_live_streams")
        .update({ status: "ended", ended_at: new Date().toISOString(), host_disconnected_at: null })
        .eq("id", stream.id)
        .eq("status", "live")
        .eq("host_disconnected_at", stream.host_disconnected_at)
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

    // Retry cleanup for recently ended streams. The control endpoint may
    // have persisted "ended" successfully while LiveKit room deletion failed.
    // Checking room existence makes this retry idempotent.
    const endedCutoff = new Date(now - 24 * 60 * 60 * 1000).toISOString();
    const { data: recentlyEnded, error: endedError } = await supabase
      .from("pulse_live_streams")
      .select("id,provider_room_name")
      .eq("status", "ended")
      .gte("ended_at", endedCutoff)
      .order("ended_at", { ascending: false })
      .limit(100);
    if (endedError) throw endedError;

    let cleanedOrphanRooms = 0;
    let orphanCleanupFailures = 0;
    for (const stream of recentlyEnded ?? []) {
      try {
        const rooms = await livekit.listRooms([stream.provider_room_name]);
        if (rooms.some((room) => room.name === stream.provider_room_name)) {
          await livekit.deleteRoom(stream.provider_room_name);
          cleanedOrphanRooms += 1;
        }
      } catch (cleanupError) {
        // One provider/API failure must not block cleanup of other streams.
        orphanCleanupFailures += 1;
        console.error("Orphan room cleanup will retry:", stream.id, cleanupError);
      }
    }

    return json({
      ok: true,
      endedAfterReconnectGrace: ended,
      expiredDraftStreams: expired,
      cleanedOrphanRooms,
      orphanCleanupFailures,
      revokedViewers,
      viewerAccessCheckFailures,
    });
  } catch (error) {
    console.error("pulse-live-reconcile:", error);
    return json({ error: "Reconciliation failed" }, 500);
  }
});
