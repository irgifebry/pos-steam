import AsyncStorage from '@react-native-async-storage/async-storage';
import { clearDataCache, getCachedData, setCachedData } from '../data-cache';

describe('data-cache', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('menyimpan dan membaca kembali data', async () => {
    await setCachedData('master:1', { packages: [{ id: 'p1' }] });
    await expect(getCachedData('master:1')).resolves.toEqual({ packages: [{ id: 'p1' }] });
  });

  it('mengembalikan null untuk key yang tidak ada', async () => {
    await expect(getCachedData('tidak-ada')).resolves.toBeNull();
  });

  it('mengembalikan null untuk cache rusak', async () => {
    await AsyncStorage.setItem('@pos/cache/rusak', '{bukan-json');
    await expect(getCachedData('rusak')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/cache/rusak')).resolves.toBeNull();
  });

  it('menghapus cache versi lama, kedaluwarsa, dan primitif', async () => {
    await AsyncStorage.setItem(
      '@pos/cache/versi-lama',
      JSON.stringify({ version: 999, savedAt: Date.now(), data: { packages: [] } }),
    );
    await expect(getCachedData('versi-lama')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/cache/versi-lama')).resolves.toBeNull();

    await AsyncStorage.setItem(
      '@pos/cache/kedaluwarsa',
      JSON.stringify({ version: 1, savedAt: Date.now() - 8 * 24 * 60 * 60 * 1000, data: [{ id: 'b1' }] }),
    );
    await expect(getCachedData('kedaluwarsa')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/cache/kedaluwarsa')).resolves.toBeNull();

    await AsyncStorage.setItem(
      '@pos/cache/primitif',
      JSON.stringify({ version: 1, savedAt: Date.now(), data: 'bukan-objek' }),
    );
    await expect(getCachedData('primitif')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/cache/primitif')).resolves.toBeNull();
  });

  it('clearDataCache menghapus semua cache tetapi bukan key lain', async () => {
    await setCachedData('master:1', { packages: [{ id: 'p1' }] });
    await setCachedData('banks', [{ id: 'b1' }]);
    await AsyncStorage.setItem('@pos/session', '{"user":{"id":"user-a"}}');

    await clearDataCache();

    await expect(getCachedData('master:1')).resolves.toBeNull();
    await expect(getCachedData('banks')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/session')).resolves.toContain('user-a');
  });
});
