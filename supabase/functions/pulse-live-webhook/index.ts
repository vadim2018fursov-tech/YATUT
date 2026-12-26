import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { RoomServiceClient, WebhookReceiver } from "npm:livekit-server-sdk@2";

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

  try {
    const apiKey = requiredEnv("LIVEKIT_API_KEY");
    const apiSecret = requiredEnv("LIVEKIT_API_SECRET");
    const authHeader = request.headers.get("Authorization");
    if (!authHeader) return json({ error: "Missing webhook signature" }, 401);

    const rawBody = await request.text();
    const receiver = new WebhookReceiver(apiKey, apiSecret);
    const event = await receiver.receive(rawBody, authHeader);

    const roomName = event.room?.name;
    if (!roomName) return json({ received: true, ignored: true });

    const supabase = createClient(
      requiredEnv("SUPABASE_URL"),
      requiredEnv("SUPABASE_SERVICE_ROLE_KEY"),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: stream, error } = await supabase
      .from("pulse_live_streams")
      .select("id,host_user_id,status,provider_room_name,host_disconnected_at")
      .eq("provider_room_name", roomName)
      .maybeSingle();

    if (error) throw error;
    if (!stream) return json({ received: true, ignored: true });

    const now = new Date().toISOString();

    if (event.event === "participant_joined" && event.participant?.identity === stream.host_user_id) {
      // Webhooks may be delayed or delivered out of order. A stale
      // participant_joined event must not clear a newer disconnect marker.
      // Confirm the host is still present in the SFU before changing durable state.
      const livekit = new RoomServiceClient(
        requiredEnv("LIVEKIT_API_URL"),
        apiKey,
        apiSecret,
      );
      const participants = await livekit.listParticipants(roomName);
      const hostStillConnected = participants.some(
        (participant) => participant.identity === stream.host_user_id,
      );

      if (hostStillConnected) {
        const { error: updateError } = await supabase
          .from("pulse_live_streams")
          .update({ host_disconnected_at: null, last_activity_at: now })
          .eq("id", stream.id)
          .eq("status", "live");
        if (updateError) throw updateError;
      }
    }

    if (event.event === "participant_left" && event.participant?.identity === stream.host_user_id) {
      const livekit = new RoomServiceClient(
        requiredEnv("LIVEKIT_API_URL"),
        apiKey,
        apiSecret,
      );
      const participants = await livekit.listParticipants(roomName);
      const hostStillConnected = participants.some(
        (participant) => participant.identity === stream.host_user_id,
      );

      if (!hostStillConnected) {
        const { error: updateError } = await supabase
          .from("pulse_live_streams")
          .update({ host_disconnected_at: now, last_activity_at: now })
          .eq("id", stream.id)
          .eq("status", "live");
        if (updateError) throw updateError;

        // Close the race where the host reconnects after the participant
        // snapshot but before the disconnect marker is written. A newer
        // disconnect marker is preserved by the timestamp predicate.
        const latestParticipants = await livekit.listParticipants(roomName);
        const hostReconnected = latestParticipants.some(
          (participant) => participant.identity === stream.host_user_id,
        );
        if (hostReconnected) {
          const { error: clearError } = await supabase
            .from("pulse_live_streams")
            .update({ host_disconnected_at: null, last_activity_at: new Date().toISOString() })
            .eq("id", stream.id)
            .eq("status", "live")
            .eq("host_disconnected_at", now);
          if (clearError) throw clearError;
        }
      }
    }

    if (event.event === "room_finished") {
      // A room_finished webhook can arrive late, after the host has recreated
      // the same room and reconnected. Do not end the durable stream here:
      // mark it for the normal reconnect grace-period reconciliation instead.
      const { error: updateError } = await supabase
        .from("pulse_live_streams")
        .update({
          host_disconnected_at: stream.host_disconnected_at ?? now,
          last_activity_at: now,
        })
        .eq("id", stream.id)
        .eq("status", "live");
      if (updateError) throw updateError;
    }

    return json({ received: true });
  } catch (error) {
    console.error("pulse-live-webhook:", error);
    return json({ error: "Webhook processing failed" }, 500);
  }
});
