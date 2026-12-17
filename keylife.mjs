// Creating the conductor's key exactly once per device. The store decides: `addKey` refuses an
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
