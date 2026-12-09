import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';
import { listOfflineOrders, listOutbox } from '../offline';
import {
  flushOutbox,
  queueOfflineOrder,
  queueOfflineStatus,
} from '../sync';
import type { OrderCreate } from '../../types';

jest.mock('../api', () => ({
  api: { sync: { batch: jest.fn() } },
}));

const batch = api.sync.batch as jest.Mock;

const payload: OrderCreate = {
  clientId: 'client-1',
  vehicleType: 'motor',
  packageId: 'pkg-1',
  addons: [],
  customerName: 'Budi',
  customerPhone: '',
  vehicleName: 'Avanza',
  plate: 'B 1234 ABC',
};

const snapshot = {
  packageName: 'Cuci Reguler',
  packagePrice: 25000,
  addonLines: [],
  subtotal: 25000,
  tax: 0,
  discount: 0,
  grandTotal: 25000,
};

describe('outbox offline', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    batch.mockReset();
  });

  it('menyimpan order dan operasi create saat offline', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });

    expect(await listOfflineOrders()).toHaveLength(1);
    expect(await listOutbox()).toHaveLength(1);
  });

  it('menghapus order lokal setelah create tersinkron', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    batch.mockResolvedValueOnce({
      processed: 1,
      results: [
        { type: 'order.create', clientId: 'client-1', orderId: 'server-1', success: true },
      ],
    });

    const result = await flushOutbox();

    expect(result.synced).toBe(1);
    expect(await listOutbox()).toHaveLength(0);
    expect(await listOfflineOrders()).toHaveLength(0);
    expect(batch).toHaveBeenCalledWith([
      { type: 'order.create', clientId: 'client-1', payload },
    ]);
  });

  it('mempertahankan outbox saat jaringan gagal', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    batch.mockRejectedValueOnce(new Error('offline'));

    const result = await flushOutbox();

    expect(result.pending).toBe(1);
    expect(await listOutbox()).toHaveLength(1);
    expect(await listOfflineOrders()).toHaveLength(1);
  });

  it('menunggu create lalu memakai orderId server untuk aksi status', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    await queueOfflineStatus('client-1', 'proses');

    batch
      .mockResolvedValueOnce({
        processed: 1,
        results: [
          { type: 'order.create', clientId: 'client-1', orderId: 'server-1', success: true },
        ],
      })
      .mockResolvedValueOnce({
        processed: 1,
        results: [{ type: 'order.status', orderId: 'server-1', success: true }],
      });

    const result = await flushOutbox();

    expect(result.synced).toBe(2);
    expect(batch).toHaveBeenNthCalledWith(2, [
      { type: 'order.status', orderId: 'server-1', payload: { status: 'proses' } },
    ]);
    expect(await listOutbox()).toHaveLength(0);
  });
});
