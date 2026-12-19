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
