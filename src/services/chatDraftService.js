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
  await database.put(STORE_NAME, {
    id,
    text: String(draft?.text || ""),
    replyTo: draft?.replyTo || null,
    updatedAt: Number(draft?.updatedAt) || Date.now(),
  });
}

export async function deleteChatDraft(id) {
  if (!id) return;
  const database = await getDatabase();
  await database.delete(STORE_NAME, id);
}
