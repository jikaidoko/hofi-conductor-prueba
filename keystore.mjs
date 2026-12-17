// Where the conductor's key lives between visits: IndexedDB, which stores a CryptoKey by
// structured clone. The private key stays non-extractable after storage: the browser keeps the
// key material, and this page can only ask it to sign.
// Safari may evict script-written storage after 7 days without interaction unless the page is
// installed to the home screen (ADR 0012). Losing the key means registering a new public key.

const DB_NAME = "hofi-conductor";
const STORE = "keys";
const SLOT = "conductor";

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run(mode, action) {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      // Only `abort`: when `error` bubbles up, tx.error is still null and the reason would be lost.
      tx.onabort = () => reject(tx.error ?? request.error ?? new Error("storage transaction aborted"));
    });
  } finally {
    db.close();
  }
}

/** The stored conductor key record, or null. */
export async function loadKey() {
  return (await run("readonly", (store) => store.get(SLOT))) ?? null;
}

/**
 * Stores {privateKey, publicKey, publicRaw, publicHex, kid, createdAt} in an EMPTY slot. Returns
 * false if the device already has a key: `add`, unlike `put`, never overwrites, even across tabs.
 */
export async function addKey(record) {
  try {
    await run("readwrite", (store) => store.add(record, SLOT));
    return true;
  } catch (error) {
    if (error?.name === "ConstraintError") return false;
    throw error;
  }
}

export async function deleteKey() {
  await run("readwrite", (store) => store.delete(SLOT));
}

/** Asks the browser not to evict this origin's storage. Returns whether it is persisted. */
export async function requestPersistence() {
  if (!navigator.storage?.persist) return false;
  if (await navigator.storage.persisted()) return true;
  return navigator.storage.persist();
}
