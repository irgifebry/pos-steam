import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAuthStorage, getBaseUrl, getSession, setSession } from '../storage';
import type { Session } from '../../types';

const session: Session = {
  user: {
    id: 'user-1',
    name: 'Admin Uji',
    email: 'admin@uji.test',
    role: 'admin',
    phone: '',
    active: true,
  },
  token: 'token-rahasia',
  cookie: 'session=rahasia',
  expiresAt: '2026-12-31T00:00:00.000Z',
};

describe('penyimpanan sesi', () => {
  beforeEach(async () => {
    await clearAuthStorage();
  });

  it('menyimpan token dan cookie di SecureStore, bukan AsyncStorage', async () => {
    await setSession(session);

    const raw = await AsyncStorage.getItem('@pos/session');
    expect(raw).toBeTruthy();
    expect(raw).not.toContain('token-rahasia');
    expect(raw).not.toContain('session=rahasia');

    await expect(getSession()).resolves.toMatchObject({
      token: 'token-rahasia',
      cookie: 'session=rahasia',
    });
  });

  it('memprioritaskan base URL produksi, lalu dev', async () => {
    const saved = {
      prod: process.env.EXPO_PUBLIC_API_BASE_URL,
      dev: process.env.EXPO_PUBLIC_DEV_API_BASE_URL,
      legacy: process.env.EXPO_PUBLIC_DEV_API_URL,
    };
    try {
      process.env.EXPO_PUBLIC_API_BASE_URL = 'https://prod.example/';
      process.env.EXPO_PUBLIC_DEV_API_BASE_URL = 'http://192.168.1.10:3001/';
      await expect(getBaseUrl()).resolves.toBe('https://prod.example');

      delete process.env.EXPO_PUBLIC_API_BASE_URL;
      await expect(getBaseUrl()).resolves.toBe('http://192.168.1.10:3001');

      delete process.env.EXPO_PUBLIC_DEV_API_BASE_URL;
      process.env.EXPO_PUBLIC_DEV_API_URL = 'http://192.168.1.11:3001/';
      await expect(getBaseUrl()).resolves.toBe('http://192.168.1.11:3001');
    } finally {
      for (const [name, value] of [
        ['EXPO_PUBLIC_API_BASE_URL', saved.prod],
        ['EXPO_PUBLIC_DEV_API_BASE_URL', saved.dev],
        ['EXPO_PUBLIC_DEV_API_URL', saved.legacy],
      ] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it('tidak memakai fallback localhost/hostUri di luar dev', async () => {
    const saved = {
      prod: process.env.EXPO_PUBLIC_API_BASE_URL,
      dev: process.env.EXPO_PUBLIC_DEV_API_BASE_URL,
      legacy: process.env.EXPO_PUBLIC_DEV_API_URL,
    };
    const globals = globalThis as { __DEV__?: boolean };
    const savedDev = globals.__DEV__;
    try {
      delete process.env.EXPO_PUBLIC_API_BASE_URL;
      delete process.env.EXPO_PUBLIC_DEV_API_BASE_URL;
      delete process.env.EXPO_PUBLIC_DEV_API_URL;
      globals.__DEV__ = false;
      await expect(getBaseUrl()).resolves.toBe('');
    } finally {
      globals.__DEV__ = savedDev;
      for (const [name, value] of [
        ['EXPO_PUBLIC_API_BASE_URL', saved.prod],
        ['EXPO_PUBLIC_DEV_API_BASE_URL', saved.dev],
        ['EXPO_PUBLIC_DEV_API_URL', saved.legacy],
      ] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
  });

  it('menghapus sesi dan kredensial saat logout', async () => {
    await setSession(session);
    await clearAuthStorage();

    await expect(getSession()).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/session')).resolves.toBeNull();
  });
});
