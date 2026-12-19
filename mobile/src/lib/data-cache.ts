import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Cache data persisten (AsyncStorage) dengan pola stale-while-revalidate:
 * layar membaca cache lebih dulu agar langsung tampil, lalu selalu memuat
 * ulang dari jaringan di background dan memperbarui cache. Cache yang rusak,
 * versi lama, atau kedaluwarsa dihapus dan diabaikan (null) sehingga
 * pemanggil fallback ke loading jaringan biasa.
 */
const PREFIX = '@pos/cache/';
const CACHE_VERSION = 1;
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

async function removeQuietly(key: string): Promise<void> {
  try {
    await AsyncStorage.removeItem(PREFIX + key);
  } catch {
    // Cache bersifat best-effort.
  }
}

export async function getCachedData<T>(key: string): Promise<T | null> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(PREFIX + key);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    await removeQuietly(key);
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    await removeQuietly(key);
    return null;
  }
  const envelope = parsed as { version?: unknown; savedAt?: unknown; data?: unknown };
  if (envelope.version !== CACHE_VERSION) {
    await removeQuietly(key);
    return null;
  }
  if (typeof envelope.savedAt !== 'number' || Date.now() - envelope.savedAt > CACHE_TTL_MS) {
    await removeQuietly(key);
    return null;
  }
  const data = envelope.data;
  // Entri berbentuk objek/array saja yang sah; primitif tidak pernah cocok
  // dengan bentuk yang dibaca pemanggil (mis. `.packages` atau array bank).
  if (!data || typeof data !== 'object') {
    await removeQuietly(key);
    return null;
  }
  return data as T;
}

export async function setCachedData(key: string, data: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(
      PREFIX + key,
      JSON.stringify({ version: CACHE_VERSION, savedAt: Date.now(), data }),
    );
  } catch {
    // Cache bersifat best-effort; gagal simpan tidak boleh mengganggu layar.
  }
}

/** Menghapus semua cache data persisten. Dipanggil saat logout/401 saja. */
export async function clearDataCache(): Promise<void> {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((key) => key.startsWith(PREFIX));
    if (keys.length > 0) await AsyncStorage.multiRemove(keys);
  } catch {
    // Cache bersifat best-effort; gagal hapus tidak boleh mengganggu logout.
  }
}
