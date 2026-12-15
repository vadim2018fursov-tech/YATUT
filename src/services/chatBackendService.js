import {
  createChatMediaSignedUrl,
} from "./storageService";

const SUPABASE_URL =
  "https://yqskwqahmkeiconsrhoy.supabase.co";

const SUPABASE_KEY =
  "sb_publishable_v5dIgaWnA2cHe3d15jsoOQ_ub6gsx4W";

function headers(
  session,
  extra = {}
) {
  return {
    apikey:
      SUPABASE_KEY,
    Authorization:
      `Bearer ${
        session?.access_token ||
        SUPABASE_KEY
      }`,
    "Content-Type":
      "application/json",
    ...extra,
  };
}

async function parseResponse(
  response
) {
  const text =
    await response.text();

  let data =
    null;

  try {
    data =
      text
        ? JSON.parse(
            text
          )
        : null;
  } catch {
    data =
      text;
  }

  if (
    !response.ok
  ) {
    const error =
      new Error(
        data?.message ||
        data?.hint ||
        data?.details ||
        data?.error ||
        "Chat backend request failed."
      );

    error.status =
      response.status;

    error.data =
      data;

    throw error;
  }

  return data;
}

async function getProfile(
  session,
  userId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/profiles`
    );

  url.searchParams.set(
    "id",
    `eq.${userId}`
  );

  url.searchParams.set(
    "select",
    "id,username,full_name,avatar_url,city,verified"
  );

  url.searchParams.set(
    "limit",
    "1"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  const profile =
    Array.isArray(
      rows
    )
      ? rows[0] ||
        null
      : null;

  if (!profile) {
    return null;
  }

  const name =
    profile.full_name ||
    profile.username ||
    "Користувач";

  return {
    id:
      profile.id,
    name,
    username:
      profile.username ||
      "user",
    initials:
      name
        .trim()
        .charAt(0)
        .toUpperCase() ||
      "?",
    avatar:
      profile.avatar_url ||
      null,
    city:
      profile.city ||
      "",
    verified:
      Boolean(
        profile.verified
      ),
    online:
      false,
  };
}

async function getConversation(
  session,
  conversationId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/conversations`
    );

  url.searchParams.set(
    "id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "select",
    "id,type,title,created_by,created_at,updated_at,community_id,event_id"
  );

  url.searchParams.set(
    "limit",
    "1"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return Array.isArray(
    rows
  )
    ? rows[0] ||
        null
    : null;
}

async function getOtherMemberId(
  session,
  conversationId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/conversation_members`
    );

  url.searchParams.set(
    "conversation_id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "user_id",
    `neq.${session.user.id}`
  );

  url.searchParams.set(
    "select",
    "user_id"
  );

  url.searchParams.set(
    "limit",
    "1"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return Array.isArray(
    rows
  )
    ? rows[0]
        ?.user_id ||
        null
    : null;
}

async function getConversationMemberIds(
  session,
  conversationId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/conversation_members`
    );

  url.searchParams.set(
    "conversation_id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "select",
    "user_id,role"
  );

  url.searchParams.set(
    "order",
    "joined_at.asc"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return (
    Array.isArray(
      rows
    )
      ? rows
      : []
  ).map(
    (
      row
    ) => ({
      id:
        row.user_id,
      role:
        row.role ||
        "member",
    })
  );
}

async function getLatestMessage(
  session,
  conversationId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/messages`
    );

  url.searchParams.set(
    "conversation_id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "select",
    "body,kind,created_at"
  );

  url.searchParams.set(
    "order",
    "created_at.desc"
  );

  url.searchParams.set(
    "limit",
    "1"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return Array.isArray(
    rows
  )
    ? rows[0] ||
        null
    : null;
}

function dedupeBackendMessageRows(
  rows = []
) {
  const seenIds =
    new Set();

  const recentByFingerprint =
    new Map();

  return rows
    .filter(Boolean)
    .filter(
      (
        row
      ) => {
        const id =
          String(
            row.id ||
            ""
          );

        if (
          id &&
          seenIds.has(
            id
          )
        ) {
          return false;
        }

        if (id) {
          seenIds.add(
            id
          );
        }

        const fingerprint = [
          row.conversation_id ||
            "",
          row.sender_id ||
            "",
          row.kind ||
            "text",
          row.body ||
            "",
          row.media_path ||
            "",
          row.file_name ||
            "",
        ].join(
          "::"
        );

        const createdAt =
          Date.parse(
            row.created_at ||
            ""
          );

        const previousAt =
          recentByFingerprint.get(
            fingerprint
          );

        if (
          Number.isFinite(
            previousAt
          ) &&
          Number.isFinite(
            createdAt
          ) &&
          Math.abs(
            createdAt -
              previousAt
          ) <=
            3000
        ) {
          return false;
        }

        if (
          Number.isFinite(
            createdAt
          )
        ) {
          recentByFingerprint.set(
            fingerprint,
            createdAt
          );
        }

        return true;
      }
    );
}

function messagePreview(
  message
) {
  if (!message) {
    return "Новий діалог";
  }

  if (
    message.kind ===
    "image"
  ) {
    return "🖼 Фото";
  }

  if (
    message.kind ===
    "video"
  ) {
    return "🎥 Відео";
  }

  if (
    message.kind ===
    "audio"
  ) {
    return "🎙 Голосове";
  }

  if (
    message.kind ===
    "file"
  ) {
    return "📎 Файл";
  }

  return (
    message.body ||
    "Повідомлення"
  );
}

async function chatFromConversation(
  session,
  conversation
) {
  if (!conversation) {
    return null;
  }

  let person =
    null;

  let personId =
    null;

  if (
    conversation.type ===
    "direct"
  ) {
    personId =
      await getOtherMemberId(
        session,
        conversation.id
      );

    if (
      personId
    ) {
      person =
        await getProfile(
          session,
          personId
        );
    }
  }

  const groupMembers =
    conversation.type ===
      "group"
      ? await getConversationMemberIds(
          session,
          conversation.id
        )
      : [];

  const latest =
    await getLatestMessage(
      session,
      conversation.id
    );

  return {
    id:
      conversation.id,
    backend:
      true,
    type:
      conversation.type,
    communityId:
      conversation.community_id ||
      null,
    eventId:
      conversation.event_id ||
      null,
    communityName:
      conversation.community_id
        ? conversation.title ||
          "Спільнота"
        : null,
    members:
      groupMembers.map(
        (
          member
        ) =>
          member.id
      ),
    memberRoles:
      Object.fromEntries(
        groupMembers.map(
          (
            member
          ) => [
            member.id,
            member.role,
          ]
        )
      ),
    personId,
    person,
    title:
      conversation.title ||
      person?.name ||
      "Чат ЯТУТ",
    initials:
      person?.initials ||
      conversation.title
        ?.charAt(0)
        ?.toUpperCase() ||
      "Я",
    updatedAt:
      Date.parse(
        conversation.updated_at ||
        conversation.created_at ||
        new Date().toISOString()
      ),
    unread:
      0,
    lastMessage:
      messagePreview(
        latest
      ),
  };
}

async function getMyConversationState(
  session
) {
  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_my_conversation_state`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          "{}",
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return new Map(
    (
      Array.isArray(
        rows
      )
        ? rows
        : []
    ).map(
      (
        row
      ) => [
        row.conversation_id,
        {
          unread:
            Number(
              row.unread_count ||
              0
            ),
          lastReadAt:
            row.last_read_at
              ? Date.parse(
                  row.last_read_at
                )
              : null,
        },
      ]
    )
  );
}

export async function listBackendChats(
  session
) {
  if (
    !session?.user?.id
  ) {
    return [];
  }

  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_my_chat_summaries`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          "{}",
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return (
    Array.isArray(
      rows
    )
      ? rows
      : []
  )
    .map(
      (
        row
      ) => {
        const name =
          row.person_name ||
          row.person_username ||
          null;

        const person =
          row.person_id
            ? {
                id:
                  row.person_id,
                name:
                  name ||
                  "Користувач",
                username:
                  row.person_username ||
                  "user",
                initials:
                  (
                    name ||
                    row.person_username ||
                    "?"
                  )
                    .trim()
                    .charAt(0)
                    .toUpperCase() ||
                  "?",
                avatar:
                  row.person_avatar_url ||
                  null,
                verified:
                  Boolean(
                    row.person_verified
                  ),
                online:
                  false,
              }
            : null;

        const members =
          Array.isArray(
            row.member_ids
          )
            ? row.member_ids
            : [];

        const memberRoles =
          row.member_roles &&
          typeof row.member_roles ===
            "object"
            ? row.member_roles
            : {};

        return {
          id:
            row.conversation_id,
          backend:
            true,
          type:
            row.conversation_type ||
            "direct",
          communityId:
            row.community_id ||
            null,
          eventId:
            row.event_id ||
            null,
          communityName:
            row.community_id
              ? row.conversation_title ||
                "Спільнота"
              : null,
          members,
          memberRoles,
          personId:
            row.person_id ||
            null,
          person,
          title:
            row.conversation_title ||
            person?.name ||
            "Чат ЯТУТ",
          initials:
            person?.initials ||
            row.conversation_title
              ?.charAt(0)
              ?.toUpperCase() ||
            "Я",
          updatedAt:
            Date.parse(
              row.updated_at ||
              new Date().toISOString()
            ),
          unread:
            Number(
              row.unread_count ||
              0
            ),
          lastReadAt:
            row.last_read_at
              ? Date.parse(
                  row.last_read_at
                )
              : null,
          lastMessage:
            messagePreview({
              body:
                row.latest_body ||
                "",
              kind:
                row.latest_kind ||
                "text",
            }),
        };
      }
    )
    .filter(Boolean)
    .sort(
      (
        left,
        right
      ) =>
        Number(
          right.updatedAt ||
          0
        ) -
        Number(
          left.updatedAt ||
          0
        )
    );
}

export async function openBackendDirectChat(
  session,
  personId
) {
  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_or_create_direct_conversation`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          JSON.stringify({
            other_user_id:
              personId,
          }),
      }
    );

  const conversationId =
    await parseResponse(
      response
    );

  const conversation =
    await getConversation(
      session,
      conversationId
    );

  return chatFromConversation(
    session,
    conversation
  );
}

export async function createBackendGroupChat(
  session,
  title,
  memberIds
) {
  if (
    !session?.user?.id
  ) {
    return null;
  }

  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/create_group_conversation`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          JSON.stringify({
            group_title:
              title,
            member_ids:
              memberIds,
          }),
      }
    );

  const conversationId =
    await parseResponse(
      response
    );

  if (
    !conversationId
  ) {
    return null;
  }

  const conversation =
    await getConversation(
      session,
      conversationId
    );

  return chatFromConversation(
    session,
    conversation
  );
}

export async function openBackendCommunityChat(
  session,
  communityId
) {
  if (
    !session?.user?.id ||
    !communityId
  ) {
    return null;
  }

  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_or_create_community_conversation`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          JSON.stringify({
            target_community_id:
              communityId,
          }),
      }
    );

  const conversationId =
    await parseResponse(
      response
    );

  if (
    !conversationId
  ) {
    return null;
  }

  const conversation =
    await getConversation(
      session,
      conversationId
    );

  return chatFromConversation(
    session,
    conversation
  );
}

export async function openBackendEventChat(
  session,
  eventId
) {
  if (
    !session?.user?.id ||
    !eventId
  ) {
    return null;
  }

  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/get_or_create_event_conversation`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          JSON.stringify({
            target_event_id:
              eventId,
          }),
      }
    );

  const conversationId =
    await parseResponse(
      response
    );

  if (
    !conversationId
  ) {
    return null;
  }

  const conversation =
    await getConversation(
      session,
      conversationId
    );

  return chatFromConversation(
    session,
    conversation
  );
}

export async function markBackendChatRead(
  session,
  conversationId
) {
  const response =
    await fetch(
      `${SUPABASE_URL}/rest/v1/rpc/mark_conversation_read`,
      {
        method:
          "POST",
        headers:
          headers(
            session
          ),
        body:
          JSON.stringify({
            target_conversation_id:
              conversationId,
          }),
      }
    );

  return parseResponse(
    response
  );
}

export async function getBackendOtherReadAt(
  session,
  conversationId
) {
  if (
    !session?.user?.id
  ) {
    return null;
  }

  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/conversation_members`
    );

  url.searchParams.set(
    "conversation_id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "user_id",
    `neq.${session.user.id}`
  );

  url.searchParams.set(
    "select",
    "user_id,last_read_at"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  const others =
    Array.isArray(
      rows
    )
      ? rows
      : [];

  if (
    !others.length ||
    others.some(
      (
        row
      ) =>
        !row.last_read_at
    )
  ) {
    return null;
  }

  const times =
    others
      .map(
        (
          row
        ) =>
          Date.parse(
            row.last_read_at
          )
      )
      .filter(
        Number.isFinite
      );

  return times.length
    ? Math.min(
        ...times
      )
    : null;
}

export async function loadBackendMessages(
  session,
  conversationId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/messages`
    );

  url.searchParams.set(
    "conversation_id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "select",
    "id,conversation_id,sender_id,body,kind,reply_to,media_path,file_name,mime_type,duration_ms,client_message_id,created_at,edited_at,deleted_at"
  );

  url.searchParams.set(
    "order",
    "created_at.asc"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  const visibleRows =
    dedupeBackendMessageRows(
      (
        Array.isArray(
          rows
        )
          ? rows
          : []
      ).filter(
        (
          row
        ) =>
          !row.deleted_at
      )
    );

  const senderIds =
    [
      ...new Set(
        visibleRows
          .map(
            (
              row
            ) =>
              row.sender_id
          )
          .filter(
            (
              id
            ) =>
              id &&
              id !==
                session.user.id
          )
      ),
    ];

  const senderProfiles =
    new Map(
      (
        await Promise.all(
          senderIds.map(
            async (
              id
            ) => [
              id,
              await getProfile(
                session,
                id
              ),
            ]
          )
        )
      ).filter(
        (
          [
            ,
            profile,
          ]
        ) =>
          Boolean(
            profile
          )
      )
    );

  return Promise.all(
    visibleRows.map(
      async (
        row
      ) => {
        let fileUrl =
          null;

        if (
          row.media_path
        ) {
          try {
            fileUrl =
              await createChatMediaSignedUrl(
                session,
                row.media_path,
                86400
              );
          } catch (
            error
          ) {
            console.warn(
              "CHAT MEDIA URL ERROR:",
              error
            );
          }
        }

        return {
          id:
            row.id,
          chatId:
            row.conversation_id,
          senderId:
            row.sender_id ===
            session.user.id
              ? "me"
              : row.sender_id,
          sender:
            row.sender_id ===
            session.user.id
              ? null
              : senderProfiles.get(
                  row.sender_id
                ) ||
                null,
          type:
            row.kind ===
            "audio"
              ? "voice"
              : row.kind,
          text:
            row.body ||
            "",
          fileUrl,
          mediaPath:
            row.media_path ||
            null,
          fileName:
            row.file_name ||
            null,
          mimeType:
            row.mime_type ||
            null,
          voiceDuration:
            row.duration_ms
              ? Math.round(
                  row.duration_ms /
                  1000
                )
              : null,
          clientMessageId:
            row.client_message_id ||
            null,
          createdAt:
            Date.parse(
              row.created_at
            ),
          edited:
            Boolean(
              row.edited_at
            ),
          editedAt:
            row.edited_at
              ? Date.parse(
                  row.edited_at
                )
              : null,
          pinned:
            false,
          myReaction:
            null,
          replyTo:
            row.reply_to
              ? {
                  id:
                    row.reply_to,
                }
              : null,
          backend:
            true,
        };
      }
    )
  );
}

const CHAT_SEND_RETRY_WINDOW_MS =
  30000;
const CHAT_SEND_ATTEMPT_LIMIT =
  200;

const chatSendAttempts =
  new Map();

function pruneChatSendAttempts(now = Date.now()) {
  for (const [key, attempt] of chatSendAttempts) {
    if (
      !attempt.promise &&
      now - attempt.updatedAt > CHAT_SEND_RETRY_WINDOW_MS
    ) {
      chatSendAttempts.delete(key);
    }
  }

  while (chatSendAttempts.size > CHAT_SEND_ATTEMPT_LIMIT) {
    const oldestKey = chatSendAttempts.keys().next().value;
    if (oldestKey === undefined) break;

    const oldest = chatSendAttempts.get(oldestKey);
    if (oldest?.promise) break;

    chatSendAttempts.delete(oldestKey);
  }
}

export function createChatClientMessageId() {
  const cryptoApi =
    globalThis.crypto;

  if (
    cryptoApi?.randomUUID
  ) {
    return cryptoApi.randomUUID();
  }

  const bytes =
    new Uint8Array(
      16
    );

  if (
    cryptoApi?.getRandomValues
  ) {
    cryptoApi.getRandomValues(
      bytes
    );
  } else {
    for (
      let index = 0;
      index <
      bytes.length;
      index += 1
    ) {
      bytes[index] =
        Math.floor(
          Math.random() *
          256
        );
    }
  }

  bytes[6] =
    (
      bytes[6] &
      0x0f
    ) |
    0x40;

  bytes[8] =
    (
      bytes[8] &
      0x3f
    ) |
    0x80;

  const hex =
    Array.from(
      bytes,
      (
        value
      ) =>
        value
          .toString(16)
          .padStart(
            2,
            "0"
          )
    );

  return [
    hex.slice(
      0,
      4
    ).join(""),
    hex.slice(
      4,
      6
    ).join(""),
    hex.slice(
      6,
      8
    ).join(""),
    hex.slice(
      8,
      10
    ).join(""),
    hex.slice(
      10,
      16
    ).join(""),
  ].join("-");
}

function messageSendFingerprint(
  session,
  conversationId,
  payload
) {
  return [
    session?.user?.id ||
      "",
    conversationId ||
      "",
    payload.kind ||
      "text",
    payload.text ||
      "",
    payload.replyToId ||
      "",
    payload.mediaPath ||
      "",
    payload.fileName ||
      "",
    payload.mimeType ||
      "",
    payload.durationMs ??
      "",
  ].join(
    "\u001f"
  );
}

async function fetchMessageByClientId(
  session,
  conversationId,
  clientMessageId
) {
  const url =
    new URL(
      `${SUPABASE_URL}/rest/v1/messages`
    );

  url.searchParams.set(
    "sender_id",
    `eq.${session.user.id}`
  );

  url.searchParams.set(
    "conversation_id",
    `eq.${conversationId}`
  );

  url.searchParams.set(
    "client_message_id",
    `eq.${clientMessageId}`
  );

  url.searchParams.set(
    "select",
    "id,conversation_id,sender_id,body,kind,reply_to,media_path,file_name,mime_type,duration_ms,client_message_id,created_at,edited_at,deleted_at"
  );

  url.searchParams.set(
    "limit",
    "1"
  );

  const response =
    await fetch(
      url,
      {
        headers:
          headers(
            session
          ),
      }
    );

  const rows =
    await parseResponse(
      response
    );

  return Array.isArray(
    rows
  )
    ? rows[0] ||
        null
    : null;
}

async function mapSentBackendMessage(
  session,
  row
) {
  if (!row) {
    return null;
  }

  let fileUrl =
    null;

  if (
    row.media_path
  ) {
    try {
      fileUrl =
        await createChatMediaSignedUrl(
          session,
          row.media_path,
          86400
        );
    } catch (
      error
    ) {
      console.warn(
        "CHAT MEDIA URL ERROR:",
        error
      );
    }
  }

  return {
    id:
      row.id,
    chatId:
      row.conversation_id,
    senderId:
      "me",
    type:
      row.kind ===
      "audio"
        ? "voice"
        : row.kind,
    text:
      row.body ||
      "",
    fileUrl,
    mediaPath:
      row.media_path ||
      null,
    fileName:
      row.file_name ||
      null,
    mimeType:
      row.mime_type ||
      null,
    voiceDuration:
      row.duration_ms
        ? Math.round(
            row.duration_ms /
            1000
          )
        : null,
    clientMessageId:
      row.client_message_id ||
      null,
    createdAt:
      Date.parse(
        row.created_at
      ),
    edited:
      Boolean(
        row.edited_at
      ),
    pinned:
      false,
    myReaction:
      null,
    replyTo:
      row.reply_to
        ? {
            id:
              row.reply_to,
          }
        : null,
    backend:
      true,
  };
}

export async function sendBackendMessage(
  session,
  conversationId,
  {
    text = "",
    kind = "text",
    replyToId = null,
    mediaPath = null,
    fileName = null,
    mimeType = null,
    durationMs = null,
    clientMessageId = null,
  } = {}
) {
  const payload = {
    text,
    kind,
    replyToId,
    mediaPath,
    fileName,
    mimeType,
    durationMs,
  };

  const fingerprint =
    messageSendFingerprint(
      session,
      conversationId,
      payload
    );

  const now =
    Date.now();

  pruneChatSendAttempts(now);

  let attempt =
    chatSendAttempts.get(
      fingerprint
    );

  if (
    attempt &&
    now -
      attempt.updatedAt >
      CHAT_SEND_RETRY_WINDOW_MS
  ) {
    chatSendAttempts.delete(
      fingerprint
    );

    attempt =
      null;
  }

  if (
    attempt?.promise
  ) {
    return attempt.promise;
  }

  if (!attempt) {
    attempt = {
      clientMessageId:
        clientMessageId ||
        createChatClientMessageId(),
      updatedAt:
        now,
      promise:
        null,
    };

    chatSendAttempts.set(
      fingerprint,
      attempt
    );
  } else if (
    clientMessageId
  ) {
    attempt.clientMessageId =
      clientMessageId;
  }

  const request =
    (async () => {
      const url =
        new URL(
          `${SUPABASE_URL}/rest/v1/messages`
        );

      url.searchParams.set(
        "on_conflict",
        "sender_id,client_message_id"
      );

      const response =
        await fetch(
          url,
          {
            method:
              "POST",
            headers:
              headers(
                session,
                {
                  Prefer:
                    "resolution=ignore-duplicates,return=representation",
                }
              ),
            body:
              JSON.stringify({
                conversation_id:
                  conversationId,
                sender_id:
                  session.user.id,
                body:
                  text,
                kind,
                reply_to:
                  replyToId,
                media_path:
                  mediaPath,
                file_name:
                  fileName,
                mime_type:
                  mimeType,
                duration_ms:
                  durationMs,
                client_message_id:
                  attempt.clientMessageId,
              }),
          }
        );

      const rows =
        await parseResponse(
          response
        );

      let row =
        Array.isArray(
          rows
        )
          ? rows[0] ||
            null
          : null;

      if (!row) {
        row =
          await fetchMessageByClientId(
            session,
            conversationId,
            attempt.clientMessageId
          );
      }

      if (
        !row ||
        row.sender_id !== session.user.id ||
        row.conversation_id !== conversationId
      ) {
        throw new Error(
          "Повідомлення не вдалося підтвердити у потрібному чаті."
        );
      }

      return mapSentBackendMessage(
        session,
        row
      );
    })();

  attempt.promise =
    request;

  attempt.updatedAt =
    now;

  try {
    const result =
      await request;

    if (
      chatSendAttempts.get(
        fingerprint
      ) ===
      attempt
    ) {
      chatSendAttempts.delete(
        fingerprint
      );
    }

    return result;
  } catch (
    error
  ) {
    attempt.promise =
      null;

    attempt.updatedAt =
      Date.now();

    throw error;
  }
}

export async function editBackendMessage(
  session,
  messageId,
  text
) {
  const response =
    await fetch(
      SUPABASE_URL +
        "/rest/v1/messages?id=eq." +
        encodeURIComponent(messageId),
      {
        method:
          "PATCH",
        headers:
          headers(
            session,
            {
              Prefer:
                "return=representation",
            }
          ),
        body:
          JSON.stringify({
            body:
              text,
            edited_at:
              new Date().toISOString(),
          }),
      }
    );

  const rows =
    await parseResponse(response);

  if (
    !Array.isArray(rows) ||
    !rows.some((row) => row.id === messageId)
  ) {
    throw new Error(
      "Повідомлення не вдалося оновити. Перевірте доступ до нього."
    );
  }

  return rows[0];
}

export async function deleteBackendMessage(
  session,
  messageId
) {
  const response =
    await fetch(
      SUPABASE_URL +
        "/rest/v1/messages?id=eq." +
        encodeURIComponent(messageId),
      {
        method:
          "PATCH",
        headers:
          headers(
            session,
            {
              Prefer:
                "return=representation",
            }
          ),
        body:
          JSON.stringify({
            deleted_at:
              new Date().toISOString(),
          }),
      }
    );

  const rows =
    await parseResponse(response);

  if (
    !Array.isArray(rows) ||
    !rows.some((row) => row.id === messageId)
  ) {
    throw new Error(
      "Повідомлення не вдалося видалити. Перевірте доступ до нього."
    );
  }

  return rows[0];
}
