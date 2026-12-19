import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Cache data persisten (AsyncStorage) dengan pola stale-while-revalidate:
 * layar membaca cache lebih dulu agar langsung tampil, lalu selalu memuat
 * ulang dari jaringan di background dan memperbarui cache. Cache yang rusak
 * diabaikan (null) sehingga pemanggil fallback ke loading jaringan biasa.
 */
const PREFIX = '@pos/cache/';

export async function getCachedData<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { data?: T };
    return parsed.data ?? null;
  } catch {
    return null;
  }
}

export async function setCachedData(key: string, data: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), data }));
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
