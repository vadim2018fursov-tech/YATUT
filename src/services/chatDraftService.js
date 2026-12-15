import { openDB } from "idb";

const DATABASE_NAME = "yatut-chat-drafts";
const DATABASE_VERSION = 1;
const STORE_NAME = "drafts";

let databasePromise = null;

function getDatabase() {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new Error("Локальне сховище чернеток недоступне")
    );
  }

  if (!databasePromise) {
    databasePromise = openDB(
      DATABASE_NAME,
      DATABASE_VERSION,
      {
        upgrade(database) {
          if (!database.objectStoreNames.contains(STORE_NAME)) {
            database.createObjectStore(STORE_NAME, {
              keyPath: "id",
            });
          }
        },
      }
    ).catch((error) => {
      databasePromise = null;
      throw error;
    });
  }

  return databasePromise;
}

export async function loadChatDraft(id) {
  if (!id) return null;
  const database = await getDatabase();
  return (await database.get(STORE_NAME, id)) || null;
}

export async function saveChatDraft(id, draft) {
  if (!id) return;
  const database = await getDatabase();
  const record = {
    id,
    text: String(draft?.text || ""),
    replyTo: draft?.replyTo || null,
    attachment: draft?.attachment?.file
      ? {
          file: draft.attachment.file,
          type: draft.attachment.type || "file",
        }
      : null,
    updatedAt: Number(draft?.updatedAt) || Date.now(),
  };

  try {
    await database.put(STORE_NAME, record);
  } catch (error) {
    if (!record.attachment) throw error;

    // Keep the text/reply draft even when browser quota rejects a large file.
    await database.put(STORE_NAME, {
      ...record,
      attachment: null,
    });
    console.warn(
      "CHAT DRAFT ATTACHMENT NOT PERSISTED:",
      error
    );
  }
}

export async function deleteChatDraft(id) {
  if (!id) return;
  const database = await getDatabase();
  await database.delete(STORE_NAME, id);
}
