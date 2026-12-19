import AsyncStorage from '@react-native-async-storage/async-storage';
import { api } from '../api';
import { listOfflineOrders, listOutbox, purgeOfflineData } from '../offline';
import { setActiveUser, setCachedOutlet } from '../storage';
import {
  flushOutbox,
  queueOfflineOrder,
  queueOfflinePayment,
  queueOfflineStatus,
} from '../sync';
import type { OrderCreate, Outlet, User } from '../../types';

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

const userA: User = {
  id: 'user-a', name: 'Kasir A', email: 'a@uji.test', role: 'admin', phone: '', active: true,
};
const userB: User = {
  id: 'user-b', name: 'Kasir B', email: 'b@uji.test', role: 'admin', phone: '', active: true,
};
const outlet1: Outlet = {
  id: 'outlet-1', name: 'Outlet 1', address: '', phone: '', receiptFooter: '', taxPercent: 0,
};
const outlet2: Outlet = { ...outlet1, id: 'outlet-2', name: 'Outlet 2' };

describe('outbox offline', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    batch.mockReset();
    await setActiveUser(userA);
    await setCachedOutlet(outlet1);
  });

  it('menyimpan order dan operasi create saat offline', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });

    const orders = await listOfflineOrders();
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ userId: 'user-a', outletId: 'outlet-1' });
    const outbox = await listOutbox();
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ userId: 'user-a', outletId: 'outlet-1' });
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

  it('tidak mengirim item milik user lain, lalu mengirimnya lagi untuk pemiliknya', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    await queueOfflineStatus('client-1', 'proses');
    await queueOfflinePayment('client-1', { method: 'tunai', cashReceived: 25000 });

    await setActiveUser(userB);
    const skipped = await flushOutbox();

    expect(batch).not.toHaveBeenCalled();
    expect(skipped.synced).toBe(0);
    expect(skipped.pending).toBe(3);
    expect(await listOutbox()).toHaveLength(3);
    expect(await listOfflineOrders()).toHaveLength(1);

    await setActiveUser(userA);
    batch
      .mockResolvedValueOnce({
        processed: 1,
        results: [
          { type: 'order.create', clientId: 'client-1', orderId: 'server-1', success: true },
        ],
      })
      .mockResolvedValueOnce({
        processed: 2,
        results: [
          { type: 'order.status', orderId: 'server-1', success: true },
          { type: 'order.payment', orderId: 'server-1', success: true },
        ],
      });

    const sent = await flushOutbox();

    expect(sent.synced).toBe(3);
    expect(batch).toHaveBeenNthCalledWith(2, [
      { type: 'order.status', orderId: 'server-1', payload: { status: 'proses' } },
      { type: 'order.payment', orderId: 'server-1', payload: { method: 'tunai', cashReceived: 25000 } },
    ]);
    expect(await listOutbox()).toHaveLength(0);
  });

  it('tidak mengirim item user yang sama dari outlet lain', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });

    await setCachedOutlet(outlet2);
    const result = await flushOutbox();

    expect(batch).not.toHaveBeenCalled();
    expect(result.pending).toBe(1);
    expect(await listOutbox()).toHaveLength(1);
    expect(await listOfflineOrders()).toHaveLength(1);
  });

  it('tidak pernah mengirim item lama tanpa kepemilikan dan membiarkannya di storage', async () => {
    await AsyncStorage.setItem(
      '@pos/outbox',
      JSON.stringify([
        {
          id: 'legacy-1',
          type: 'order.create',
          clientId: 'client-legacy',
          payload,
          createdAt: '2026-01-01T00:00:00.000Z',
        },
      ]),
    );

    const result = await flushOutbox();

    expect(batch).not.toHaveBeenCalled();
    expect(result.synced).toBe(0);
    expect(result.pending).toBe(1);
    expect(await listOutbox()).toHaveLength(1);
  });

  it('create gagal permanen menandai syncError dan membuang aksi dependen', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    await queueOfflineStatus('client-1', 'proses');
    await queueOfflinePayment('client-1', { method: 'tunai', cashReceived: 25000 });
    batch.mockResolvedValueOnce({
      processed: 1,
      results: [
        {
          type: 'order.create',
          clientId: 'client-1',
          success: false,
          error: { code: 'VALIDATION_ERROR', message: 'Paket tidak ditemukan' },
        },
      ],
    });

    const result = await flushOutbox();

    expect(result.failed).toBeGreaterThanOrEqual(1);
    expect(batch).toHaveBeenCalledTimes(1);
    expect(await listOutbox()).toHaveLength(0);
    const orders = await listOfflineOrders();
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ clientId: 'client-1', syncError: 'Paket tidak ditemukan' });
  });

  it('memasangkan hasil create lewat clientId, bukan urutan', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    await queueOfflineOrder({
      clientId: 'client-2',
      payload: { ...payload, clientId: 'client-2' },
      ...snapshot,
    });
    batch.mockResolvedValueOnce({
      processed: 2,
      results: [
        { type: 'order.create', clientId: 'client-2', orderId: 'server-2', success: true },
        { type: 'order.create', clientId: 'client-1', orderId: 'server-1', success: true },
      ],
    });

    const result = await flushOutbox();

    expect(result.synced).toBe(2);
    expect(await listOutbox()).toHaveLength(0);
    expect(await listOfflineOrders()).toHaveLength(0);
  });

  it('purgeOfflineData menghapus outbox dan order offline', async () => {
    await queueOfflineOrder({ clientId: 'client-1', payload, ...snapshot });
    await queueOfflineStatus('client-1', 'proses');

    await purgeOfflineData();

    expect(await listOutbox()).toEqual([]);
    expect(await listOfflineOrders()).toEqual([]);
    await expect(AsyncStorage.getItem('@pos/outbox')).resolves.toBeNull();
    await expect(AsyncStorage.getItem('@pos/offline-orders')).resolves.toBeNull();
  });
});
