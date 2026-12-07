import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import type { Session, User } from '../types';

const KEYS = { session: '@pos/session', user: '@pos/user' } as const;
// SecureStore hanya mengizinkan huruf/angka dan . - _ pada nama key.
const SECURE_KEYS = { token: 'pos.session.token', cookie: 'pos.session.cookie' } as const;

// SecureStore tidak tersedia di Expo Web; web hanya dipakai untuk preview
// pengembangan, jadi sesi di sana tetap memakai AsyncStorage.
const canUseSecureStore = Platform.OS === 'ios' || Platform.OS === 'android';

async function secureGet(key: string): Promise<string | null> {
  if (!canUseSecureStore) return null;
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function secureSet(key: string, value: string | null): Promise<boolean> {
  if (!canUseSecureStore) return false;
  try {
    if (value) await SecureStore.setItemAsync(key, value);
    else await SecureStore.deleteItemAsync(key);
    return true;
  } catch {
    // Perangkat lama/emulator bisa menolak SecureStore. Login tetap harus
    // jalan, jadi pemanggil akan menyimpan sesi penuh di AsyncStorage.
    return false;
  }
}

// Base URL produksi. EXPO_PUBLIC_API_BASE_URL berlaku untuk semua mode.
// Fallback produksi hanya dipakai pada build produksi — di dev, web memakai
// localhost:3001 dan native memakai IP host dari Expo (hostUri).
const PRODUCTION_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  (process.env.NODE_ENV === 'production' ? 'https://pos-cuci-steam.vercel.app' : '')
)
  .trim()
  .replace(/\/+$/, '');

// Alamat server backend embedded (otomatis menyesuaikan host IP Expo atau default LAN)
export function getEmbeddedBaseUrl(): string {
  if (PRODUCTION_BASE_URL) return PRODUCTION_BASE_URL;

  // Ambil host IP dari Expo saat dibuka via Expo Go di HP atau simulator
  const hostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } })?.manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as unknown as { manifest?: { debuggerHost?: string } })?.manifest?.debuggerHost;

  if (hostUri) {
    const ip = hostUri.split(':')[0];
    if (ip && ip !== 'localhost' && ip !== '127.0.0.1') {
      return `http://${ip}:3001`;
    }
  }

  // Fallback IP LAN mesin host tempat Next.js berjalan
  return 'http://192.168.101.4:3001';
}

export const EMBEDDED_BASE_URL = getEmbeddedBaseUrl();

export async function getBaseUrl(): Promise<string> {
  if (PRODUCTION_BASE_URL) return PRODUCTION_BASE_URL;

  // Di web preview, pakai localhost supaya cookie session SameSite=Lax ikut terkirim
  // (host berbeda di HP/native sudah ditangani getEmbeddedBaseUrl).
  if (Platform.OS === 'web') return 'http://localhost:3001';
  return getEmbeddedBaseUrl();
}

export async function getSession(): Promise<Session | null> {
  const value = await AsyncStorage.getItem(KEYS.session);
  if (!value) return null;
  let parsed: Session;
  try {
    parsed = JSON.parse(value) as Session;
  } catch {
    await AsyncStorage.removeItem(KEYS.session);
    return null;
  }

  const [token, cookie] = await Promise.all([
    secureGet(SECURE_KEYS.token),
    secureGet(SECURE_KEYS.cookie),
  ]);

  // Kompatibilitas sesi lama: sebelum migrasi, token/cookie masih ada di
  // AsyncStorage. Biarkan terbaca, lalu setSession berikutnya memindahkannya.
  if (token === null && cookie === null && (parsed.token || parsed.cookie)) {
    return parsed;
  }

  return { ...parsed, token: token ?? undefined, cookie: cookie ?? undefined };
}

export async function setSession(session: Session | null): Promise<void> {
  if (!session) {
    await AsyncStorage.removeItem(KEYS.session);
    await Promise.all([
      secureSet(SECURE_KEYS.token, null),
      secureSet(SECURE_KEYS.cookie, null),
    ]);
    return;
  }

  const [tokenSecured, cookieSecured] = await Promise.all([
    secureSet(SECURE_KEYS.token, session.token ?? null),
    secureSet(SECURE_KEYS.cookie, session.cookie ?? null),
  ]);

  // Jika SecureStore tidak tersedia/gagal, simpan sesi penuh agar login tetap
  // berfungsi (kondisi lama), alih-alih menghilangkan kredensial.
  const stored: Session =
    tokenSecured && cookieSecured
      ? { ...session, token: undefined, cookie: undefined }
      : session;
  await AsyncStorage.setItem(KEYS.session, JSON.stringify(stored));
}

export async function getActiveUser(): Promise<User | null> {
  const value = await AsyncStorage.getItem(KEYS.user);
  if (!value) return null;
  try {
    return JSON.parse(value) as User;
  } catch {
    await AsyncStorage.removeItem(KEYS.user);
    return null;
  }
}

export async function setActiveUser(user: User | null): Promise<void> {
  if (user) await AsyncStorage.setItem(KEYS.user, JSON.stringify(user));
  else await AsyncStorage.removeItem(KEYS.user);
}

export async function clearAuthStorage(): Promise<void> {
  await AsyncStorage.multiRemove([KEYS.session, KEYS.user]);
  await Promise.all([
    secureSet(SECURE_KEYS.token, null),
    secureSet(SECURE_KEYS.cookie, null),
  ]);
}
