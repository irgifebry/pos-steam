import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearAuthStorage, getSession, setSession } from '../storage';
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

  it('menghapus sesi dan kredensial saat logout', async () => {
    await setSession(session);
    await clearAuthStorage();

    await expect(getSession()).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/session')).resolves.toBeNull();
  });
});
