import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { AccessToken, RoomServiceClient } from "npm:livekit-server-sdk@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function requiredEnv(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server configuration: ${name}`);
  return value;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authorization = request.headers.get("Authorization") ?? "";
    const accessToken = authorization.replace(/^Bearer\s+/i, "");
    if (!accessToken || accessToken === authorization) {
      return json({ error: "Authentication required" }, 401);
    }

    const supabaseUrl = requiredEnv("SUPABASE_URL");
    const anonKey = requiredEnv("SUPABASE_ANON_KEY");
    const serviceRoleKey = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
    const livekitApiUrl = requiredEnv("LIVEKIT_API_URL");
    const livekitWsUrl = requiredEnv("LIVEKIT_WS_URL");
    const livekitApiKey = requiredEnv("LIVEKIT_API_KEY");
    const livekitApiSecret = requiredEnv("LIVEKIT_API_SECRET");

    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: `Bearer ${accessToken}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await userClient.auth.getUser(accessToken);
    if (userError || !userData.user) return json({ error: "Invalid session" }, 401);

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const roomService = new RoomServiceClient(livekitApiUrl, livekitApiKey, livekitApiSecret);
    const body = await request.json();
    const action = String(body?.action ?? "");
    const userId = userData.user.id;

    if (action === "create") {
      const title = String(body?.title ?? "").trim();
      const description = String(body?.description ?? "").trim();
      const visibility = String(body?.visibility ?? "public");
      if (title.length < 1 || title.length > 120) return json({ error: "Title must contain 1 to 120 characters" }, 400);
      if (description.length > 2000) return json({ error: "Description is too long" }, 400);
      if (!["public", "followers", "friends", "private"].includes(visibility)) return json({ error: "Invalid visibility" }, 400);

      const { count: activeCount, error: activeError } = await admin
        .from("pulse_live_streams")
        .select("id", { count: "exact", head: true })
        .eq("host_user_id", userId)
        .in("status", ["created", "live"]);
      if (activeError) throw activeError;
      if ((activeCount ?? 0) > 0) {
        return json({ error: "У вас уже є активний або не завершений ефір." }, 409);
      }

      const { count: recentCount, error: recentError } = await admin
        .from("pulse_live_streams")
        .select("id", { count: "exact", head: true })
        .eq("host_user_id", userId)
        .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());
      if (recentError) throw recentError;
      if ((recentCount ?? 0) >= 3) {
        return json({ error: "Досягнуто ліміту створення ефірів. Спробуйте пізніше." }, 429);
      }

      const id = crypto.randomUUID();
      const roomName = `pulse-live-${id}`;
      const { data, error } = await admin.from("pulse_live_streams").insert({
        id, host_user_id: userId, title, description, visibility,
        status: "created", provider: "livekit", provider_room_name: roomName,
      }).select("id,title,description,visibility,status,created_at").single();
      if (error?.code === "23505") {
        return json({ error: "У вас уже є активний або не завершений ефір." }, 409);
      }
      if (error) throw error;
      return json({ stream: data });
    }

    if (action === "start" || action === "join" || action === "end") {
      const streamId = String(body?.streamId ?? "");
      if (!/^[0-9a-f-]{36}$/i.test(streamId)) return json({ error: "Invalid stream id" }, 400);

      if (action === "join") {
        // This read uses the caller JWT and the stream RLS policy; service-role reads are not used for authorization.
        const { data: visibleStream, error: visibleError } = await userClient
          .from("pulse_live_streams")
          .select("id,host_user_id,title,status,provider_room_name")
          .eq("id", streamId)
          .eq("status", "live")
          .maybeSingle();
        if (visibleError || !visibleStream) return json({ error: "Stream is unavailable" }, 404);

        const isHost = visibleStream.host_user_id === userId;
        // A stable host identity supports reconnects. Viewers get a per-connection
        // identity so opening the same LIVE stream on another device does not
        // evict their existing viewer session from the SFU room.
        const participantIdentity = isHost ? userId : `${userId}:${crypto.randomUUID()}`;
        const token = new AccessToken(livekitApiKey, livekitApiSecret, {
          identity: participantIdentity,
          name: userData.user.user_metadata?.full_name ?? userData.user.email ?? userId,
          ttl: "1h",
        });
        token.addGrant({
          roomJoin: true,
          room: visibleStream.provider_room_name,
          canSubscribe: true,
          canPublish: isHost,
          canPublishData: false,
        });
        return json({ url: livekitWsUrl, token: await token.toJwt(), role: isHost ? "host" : "viewer" });
      }

      const { data: stream, error: streamError } = await admin
        .from("pulse_live_streams")
        .select("id,host_user_id,status,provider_room_name")
        .eq("id", streamId)
        .maybeSingle();
      if (streamError || !stream) return json({ error: "Stream not found" }, 404);
      if (stream.host_user_id !== userId) return json({ error: "Only the host can manage this stream" }, 403);

      if (action === "start") {
        if (!["created", "live"].includes(stream.status)) {
          return json({ error: "Stream cannot be started from its current state" }, 409);
        }

        // Ensure the SFU room exists on every host start/reconnect attempt.
        // A room can disappear after an SFU restart or its empty-room timeout
        // while the durable stream row is still live.
        let rooms = await roomService.listRooms([stream.provider_room_name]);
        if (!rooms.some((room) => room.name === stream.provider_room_name)) {
          try {
            await roomService.createRoom({ name: stream.provider_room_name, emptyTimeout: 180 });
          } catch (createError) {
            // A retry may race with another start/reconnect request.
            rooms = await roomService.listRooms([stream.provider_room_name]);
            if (!rooms.some((room) => room.name === stream.provider_room_name)) throw createError;
          }
        }

        if (stream.status === "created") {
          const startedAt = new Date().toISOString();
          const { data: startedRows, error: updateError } = await admin
            .from("pulse_live_streams")
            .update({
              status: "live",
              started_at: startedAt,
              last_activity_at: startedAt,
              // Until the host actually joins, treat this as a pending connection.
              // The reconciler verifies the SFU participant before ending it.
              host_disconnected_at: startedAt,
            })
            .eq("id", streamId)
            .eq("status", "created")
            .select("id");

          if (updateError) throw updateError;
          if (!startedRows?.length) {
            const { data: latest, error: latestError } = await admin
              .from("pulse_live_streams")
              .select("status")
              .eq("id", streamId)
              .single();
            if (latestError) throw latestError;
            if (latest.status !== "live") return json({ error: "Stream could not be started" }, 409);
          }
        }

        const token = new AccessToken(livekitApiKey, livekitApiSecret, {
          identity: userId,
          name: userData.user.user_metadata?.full_name ?? userData.user.email ?? userId,
          ttl: "1h",
        });
        token.addGrant({
          roomJoin: true, room: stream.provider_room_name,
          canSubscribe: true, canPublish: true, canPublishData: false,
        });
        return json({ url: livekitWsUrl, token: await token.toJwt(), role: "host" });
      }

      if (stream.status === "created") {
        const { data: cancelledRows, error: cancelError } = await admin.from("pulse_live_streams").update({
          status: "failed", ended_at: new Date().toISOString(),
        }).eq("id", streamId).eq("status", "created").select("id");
        if (cancelError) throw cancelError;
        if (!cancelledRows?.length) return json({ error: "Stream is no longer available" }, 409);
        return json({ ended: true, cancelled: true });
      }
      if (stream.status !== "live") return json({ error: "Stream is not live" }, 409);
      const { data: endedRows, error: endError } = await admin.from("pulse_live_streams").update({
        status: "ended", ended_at: new Date().toISOString(),
      }).eq("id", streamId).eq("status", "live").select("id");
      if (endError) throw endError;
      if (!endedRows?.length) return json({ error: "Stream is no longer live" }, 409);

      // The durable state changes first. If provider cleanup fails, a later
      // reconciliation task can remove the orphaned room without reopening the stream.
      try {
        await roomService.deleteRoom(stream.provider_room_name);
      } catch (cleanupError) {
        console.error("LiveKit room cleanup pending:", cleanupError);
      }
      return json({ ended: true });
    }

    return json({ error: "Unsupported action" }, 400);
  } catch (error) {
    console.error("pulse-live-control:", error);
    return json({ error: "LIVE service temporarily unavailable" }, 500);
  }
});
