import "jsr:@supabase/functions-js/edge-runtime.d.ts";

import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";
import { JWT } from "npm:google-auth-library@9";
import { SignJWT, importPKCS8 } from "npm:jose@5.10.0";

const PUSH_SECRET = Deno.env.get("YATUT_PUSH_SHARED_SECRET") ?? "";

const VAPID_PUBLIC_KEY =
  "BBZI5sfmY-lHNUCQPubTGIz7iP5lwV3JB6fItEOavsnOwioxIiOdxbyq7AknZ5Kk47QukjC899W8r4cg4Ab95Tk";

const VAPID_PRIVATE_KEY = Deno.env.get("YATUT_VAPID_PRIVATE_KEY") ?? "";

if (!PUSH_SECRET) {
  throw new Error("Missing YATUT_PUSH_SHARED_SECRET");
}

if (!VAPID_PRIVATE_KEY) {
  throw new Error("Missing YATUT_VAPID_PRIVATE_KEY");
}

webpush.setVapidDetails(
  "mailto:push@yatut.app",
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY,
);

function getAdminClient() {
  const url =
    Deno.env.get("SUPABASE_URL") ||
    "";

  const legacy =
    Deno.env.get(
      "SUPABASE_SERVICE_ROLE_KEY",
    );

  if (legacy) {
    return createClient(
      url,
      legacy,
      {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
        },
      },
    );
  }

  const secrets =
    JSON.parse(
      Deno.env.get(
        "SUPABASE_SECRET_KEYS",
      ) ||
        "{}",
    );

  const secret =
    secrets.default;

  if (!secret) {
    throw new Error(
      "Supabase secret key is unavailable.",
    );
  }

  return createClient(
    url,
    secret,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    },
  );
}

function targetForNotification(
  notification: any,
) {
  const payload =
    notification?.payload &&
    typeof notification.payload ===
      "object"
      ? notification.payload
      : {};

  const route =
    notification?.route ||
    (
      notification?.type ===
        "message"
        ? "chats"
        : "notifications"
    );

  if (route === "chats") {
    if (payload.chatId) {
      return `/chats/${encodeURIComponent(
        String(
          payload.chatId,
        ),
      )}`;
    }

    if (payload.personId) {
      return `/chats?person=${encodeURIComponent(
        String(
          payload.personId,
        ),
      )}`;
    }

    return "/chats";
  }

  if (
    route === "friends" &&
    payload.personId
  ) {
    return `/people/${encodeURIComponent(
      String(
        payload.personId,
      ),
    )}`;
  }

  if (
    route === "events" &&
    payload.eventId
  ) {
    return `/events/${encodeURIComponent(
      String(
        payload.eventId,
      ),
    )}`;
  }

  if (
    route === "communities" &&
    payload.communityId
  ) {
    return `/communities/${encodeURIComponent(
      String(
        payload.communityId,
      ),
    )}`;
  }

  if (route === "profile") {
    return "/profile";
  }

  if (route === "home") {
    return "/";
  }

  return route
    ? `/${String(
        route,
      ).replace(
        /^\/+/, 
        "",
      )}`
    : "/notifications";
}

function pushData(
  notification: any,
) {
  const payload =
    notification?.payload &&
    typeof notification.payload ===
      "object"
      ? notification.payload
      : {};

  return {
    notificationId:
      String(
        notification?.id ||
        "",
      ),
    notificationType:
      String(
        notification?.type ||
        "system",
      ),
    route:
      String(
        notification?.route ||
        (
          notification?.type ===
            "message"
            ? "chats"
            : "notifications"
        ),
      ),
    url:
      targetForNotification(
        notification,
      ),
    chatId:
      payload.chatId
        ? String(
            payload.chatId,
          )
        : "",
    personId:
      payload.personId
        ? String(
            payload.personId,
          )
        : "",
    eventId:
      payload.eventId
        ? String(
            payload.eventId,
          )
        : "",
    communityId:
      payload.communityId
        ? String(
            payload.communityId,
          )
        : "",
  };
}

async function sendWebPushes(
  supabase: any,
  notification: any,
) {
  const {
    data: subscriptions,
    error,
  } =
    await supabase
      .from(
        "push_subscriptions",
      )
      .select(
        "id,endpoint,p256dh,auth",
      )
      .eq(
        "user_id",
        notification.user_id,
      );

  if (error) {
    throw error;
  }

  if (!subscriptions?.length) {
    return {
      delivered: 0,
      attempted: 0,
      removedExpired: 0,
    };
  }

  const data =
    pushData(
      notification,
    );

  const payload =
    JSON.stringify({
      id:
        notification.id,
      title:
        notification.title ||
        "ЯТУТ",
      body:
        notification.body ||
        "У вас нове сповіщення",
      icon:
        "/yatut-icon.svg",
      badge:
        "/yatut-icon.svg",
      route:
        data.route,
      data,
      notificationType:
        data.notificationType,
      createdAt:
        notification.created_at,
      url:
        data.url,
    });

  let delivered =
    0;

  const expired: string[] =
    [];

  await Promise.all(
    subscriptions.map(
      async (
        subscription: any,
      ) => {
        try {
          await webpush
            .sendNotification(
              {
                endpoint:
                  subscription.endpoint,
                keys: {
                  p256dh:
                    subscription.p256dh,
                  auth:
                    subscription.auth,
                },
              },
              payload,
              {
                TTL:
                  60 *
                  60,
                urgency:
                  notification.type ===
                    "message"
                    ? "high"
                    : "normal",
              },
            );

          delivered +=
            1;
        } catch (
          error: any
        ) {
          const statusCode =
            Number(
              error
                ?.statusCode ||
              error?.status ||
              0,
            );

          if (
            statusCode ===
              404 ||
            statusCode ===
              410
          ) {
            expired.push(
              subscription.id,
            );

            return;
          }

          console.error(
            "WEB PUSH SEND ERROR",
            subscription.id,
            error,
          );
        }
      },
    ),
  );

  if (expired.length) {
    await supabase
      .from(
        "push_subscriptions",
      )
      .delete()
      .in(
        "id",
        expired,
      );
  }

  return {
    delivered,
    attempted:
      subscriptions.length,
    removedExpired:
      expired.length,
  };
}

async function firebaseAccessToken(
  serviceAccount: any,
) {
  const client =
    new JWT({
      email:
        serviceAccount.client_email,
      key:
        serviceAccount.private_key,
      scopes: [
        "https://www.googleapis.com/auth/firebase.messaging",
      ],
    });

  const tokens =
    await client.authorize();

  if (
    !tokens.access_token
  ) {
    throw new Error(
      "Firebase access token is unavailable.",
    );
  }

  return tokens
    .access_token;
}

async function sendAndroidPush(
  token: string,
  notification: any,
) {
  const raw =
    Deno.env.get(
      "FIREBASE_SERVICE_ACCOUNT_JSON",
    );

  if (!raw) {
    return {
      configured:
        false,
      delivered:
        false,
      expired:
        false,
    };
  }

  const serviceAccount =
    JSON.parse(
      raw,
    );

  const accessToken =
    await firebaseAccessToken(
      serviceAccount,
    );

  const data =
    pushData(
      notification,
    );

  const response =
    await fetch(
      `https://fcm.googleapis.com/v1/projects/${serviceAccount.project_id}/messages:send`,
      {
        method:
          "POST",
        headers: {
          Authorization:
            `Bearer ${accessToken}`,
          "Content-Type":
            "application/json",
        },
        body:
          JSON.stringify({
            message: {
              token,
              notification: {
                title:
                  notification.title ||
                  "ЯТУТ",
                body:
                  notification.body ||
                  "У вас нове сповіщення",
              },
              data,
              android: {
                priority:
                  notification.type ===
                    "message"
                    ? "high"
                    : "normal",
                notification: {
                  channel_id:
                    "yatut_default",
                  sound:
                    "default",
                },
              },
            },
          }),
      },
    );

  const body =
    await response
      .json()
      .catch(
        () => ({}),
      );

  if (
    response.ok
  ) {
    return {
      configured:
        true,
      delivered:
        true,
      expired:
        false,
    };
  }

  const serialized =
    JSON.stringify(
      body,
    );

  const expired =
    response.status ===
      404 ||
    serialized.includes(
      "UNREGISTERED",
    ) ||
    serialized.includes(
      "registration-token-not-registered",
    );

  console.error(
    "ANDROID PUSH ERROR",
    response.status,
    body,
  );

  return {
    configured:
      true,
    delivered:
      false,
    expired,
  };
}

async function apnsJwt() {
  const keyId =
    Deno.env.get(
      "APNS_KEY_ID",
    );

  const teamId =
    Deno.env.get(
      "APNS_TEAM_ID",
    );

  const privateKeyRaw =
    Deno.env.get(
      "APNS_PRIVATE_KEY_P8",
    );

  if (
    !keyId ||
    !teamId ||
    !privateKeyRaw
  ) {
    return null;
  }

  const privateKey =
    privateKeyRaw.replace(
      /\\n/g,
      "\n",
    );

  const key =
    await importPKCS8(
      privateKey,
      "ES256",
    );

  return new SignJWT({})
    .setProtectedHeader({
      alg:
        "ES256",
      kid:
        keyId,
    })
    .setIssuer(
      teamId,
    )
    .setIssuedAt()
    .sign(
      key,
    );
}

async function sendApnsRequest(
  host: string,
  token: string,
  jwt: string,
  notification: any,
) {
  const bundleId =
    Deno.env.get(
      "APNS_BUNDLE_ID",
    ) ||
    "com.yatut.app";

  const data =
    pushData(
      notification,
    );

  const response =
    await fetch(
      `https://${host}/3/device/${encodeURIComponent(
        token,
      )}`,
      {
        method:
          "POST",
        headers: {
          authorization:
            `bearer ${jwt}`,
          "apns-topic":
            bundleId,
          "apns-push-type":
            "alert",
          "apns-priority":
            notification.type ===
              "message"
              ? "10"
              : "10",
          "content-type":
            "application/json",
        },
        body:
          JSON.stringify({
            aps: {
              alert: {
                title:
                  notification.title ||
                  "ЯТУТ",
                body:
                  notification.body ||
                  "У вас нове сповіщення",
              },
              sound:
                "default",
            },
            ...data,
          }),
      },
    );

  const body =
    await response
      .json()
      .catch(
        () => ({}),
      );

  return {
    ok:
      response.ok,
    status:
      response.status,
    body,
  };
}

async function sendIosPush(
  token: string,
  notification: any,
) {
  const jwt =
    await apnsJwt();

  if (!jwt) {
    return {
      configured:
        false,
      delivered:
        false,
      expired:
        false,
    };
  }

  let result =
    await sendApnsRequest(
      "api.push.apple.com",
      token,
      jwt,
      notification,
    );

  if (
    !result.ok &&
    (
      result.body
        ?.reason ===
        "BadDeviceToken" ||
      result.body
        ?.reason ===
        "DeviceTokenNotForTopic"
    )
  ) {
    const sandbox =
      await sendApnsRequest(
        "api.sandbox.push.apple.com",
        token,
        jwt,
        notification,
      );

    if (
      sandbox.ok
    ) {
      result =
        sandbox;
    } else if (
      result.body
        ?.reason ===
        "BadDeviceToken"
    ) {
      result =
        sandbox;
    }
  }

  if (
    result.ok
  ) {
    return {
      configured:
        true,
      delivered:
        true,
      expired:
        false,
    };
  }

  const reason =
    result.body
      ?.reason ||
    "";

  const expired =
    result.status ===
      410 ||
    reason ===
      "Unregistered" ||
    reason ===
      "BadDeviceToken";

  console.error(
    "IOS PUSH ERROR",
    result.status,
    result.body,
  );

  return {
    configured:
      true,
    delivered:
      false,
    expired,
  };
}

async function sendNativePushes(
  supabase: any,
  notification: any,
) {
  const {
    data: tokens,
    error,
  } =
    await supabase
      .from(
        "native_push_tokens",
      )
      .select(
        "id,platform,token",
      )
      .eq(
        "user_id",
        notification.user_id,
      )
      .eq(
        "active",
        true,
      );

  if (error) {
    throw error;
  }

  if (!tokens?.length) {
    return {
      delivered:
        0,
      attempted:
        0,
      configured:
        0,
      removedExpired:
        0,
    };
  }

  let delivered =
    0;

  let configured =
    0;

  const expired: string[] =
    [];

  await Promise.all(
    tokens.map(
      async (
        device: any,
      ) => {
        try {
          const result =
            device.platform ===
              "ios"
              ? await sendIosPush(
                  device.token,
                  notification,
                )
              : await sendAndroidPush(
                  device.token,
                  notification,
                );

          if (
            result.configured
          ) {
            configured +=
              1;
          }

          if (
            result.delivered
          ) {
            delivered +=
              1;
          }

          if (
            result.expired
          ) {
            expired.push(
              device.id,
            );
          }
        } catch (
          error
        ) {
          console.error(
            "NATIVE PUSH SEND ERROR",
            device.id,
            error,
          );
        }
      },
    ),
  );

  if (expired.length) {
    await supabase
      .from(
        "native_push_tokens",
      )
      .update({
        active:
          false,
      })
      .in(
        "id",
        expired,
      );
  }

  return {
    delivered,
    attempted:
      tokens.length,
    configured,
    removedExpired:
      expired.length,
  };
}

Deno.serve(
  async (
    req: Request,
  ) => {
    if (
      req.method ===
      "OPTIONS"
    ) {
      return new Response(
        "ok",
        {
          headers: {
            "Access-Control-Allow-Origin":
              "*",
            "Access-Control-Allow-Headers":
              "content-type,x-yatut-push-secret",
          },
        },
      );
    }

    if (
      req.headers.get(
        "x-yatut-push-secret",
      ) !==
      PUSH_SECRET
    ) {
      return Response.json(
        {
          error:
            "Unauthorized",
        },
        {
          status:
            401,
        },
      );
    }

    try {
      const body =
        await req.json();

      const notificationId =
        body
          ?.notification_id;

      if (
        !notificationId
      ) {
        return Response.json(
          {
            error:
              "notification_id is required",
          },
          {
            status:
              400,
          },
        );
      }

      const supabase =
        getAdminClient();

      const {
        data:
          notification,
        error:
          notificationError,
      } =
        await supabase
          .from(
            "notifications",
          )
          .select(
            "id,user_id,actor_id,type,title,body,route,payload,created_at",
          )
          .eq(
            "id",
            notificationId,
          )
          .maybeSingle();

      if (
        notificationError
      ) {
        throw notificationError;
      }

      if (
        !notification
      ) {
        return Response.json({
          ok:
            true,
          delivered:
            0,
          reason:
            "notification_not_found",
        });
      }

      const [
        web,
        native,
      ] =
        await Promise.all([
          sendWebPushes(
            supabase,
            notification,
          ),
          sendNativePushes(
            supabase,
            notification,
          ),
        ]);

      return Response.json({
        ok:
          true,
        web,
        native,
      });
    } catch (
      error: any
    ) {
      console.error(
        "SEND DEVICE PUSH ERROR",
        error,
      );

      return Response.json(
        {
          error:
            error?.message ||
            "Push delivery failed",
        },
        {
          status:
            500,
        },
      );
    }
  },
);
