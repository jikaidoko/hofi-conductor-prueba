// The life of the conductor's key on the device: created exactly once, and used only while it is
// still stored. The store decides: `addKey` refuses an
// occupied slot, so two taps or two tabs at the same time end with the same single key.

/**
 * Returns {key, created}. `created` is false when the device already had a key, which is then
 * returned untouched. Throws when the key could not be stored: a key that is only in memory would
 * look registered and be gone on the next visit.
 */
export async function createKeyOnce(store, makeKey) {
  const existing = await store.loadKey();
  if (existing) return { key: existing, created: false };
  const created = await store.addKey({ ...(await makeKey()), createdAt: Date.now() });
  const key = await store.loadKey();
  if (!key) throw new Error("el navegador no guardó la clave");
  return { key, created };
}

/**
 * Signs with the STORED key, and only if it is still the one this page shows (`held`): another tab
 * may have erased or replaced it, and a copy in memory must not outlive the erase. Returns
 * {key, signed}: the stored key now (or null), and the result of `sign(key)`, or null if it did
 * not sign.
 */
export async function signWithStoredKey(store, held, sign) {
  const key = await store.loadKey();
  if (key?.kid !== held.kid) return { key, signed: null };
  return { key, signed: await sign(key) };
}
