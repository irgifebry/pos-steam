import AsyncStorage from '@react-native-async-storage/async-storage';
import { getCachedData, setCachedData } from '../data-cache';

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
});
