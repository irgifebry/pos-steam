import AsyncStorage from '@react-native-async-storage/async-storage';
import type { OrderCreate, OrderPaymentInput } from '../types';

const OUTBOX_KEY = '@pos/outbox';
const OFFLINE_ORDERS_KEY = '@pos/offline-orders';

export type OutboxItem =
  | {
      id: string;
      type: 'order.create';
      clientId: string;
      payload: OrderCreate;
      createdAt: string;
      userId: string;
      outletId: string | null;
    }
  | {
      id: string;
      // Id operasi lokal unik (disimpan hanya di perangkat; kontrak sync
      // server tidak membawanya — lihat catatan di sync.ts).
      operationId?: string;
      type: 'order.status';
      orderId: string;
      payload: { status: 'proses' | 'selesai' };
      createdAt: string;
      userId: string;
      outletId: string | null;
    }
  | {
      id: string;
      operationId?: string;
      type: 'order.payment';
      orderId: string;
      payload: OrderPaymentInput;
      createdAt: string;
      userId: string;
      outletId: string | null;
    };

export type OfflineOrder = {
  clientId: string;
  userId: string;
  outletId: string | null;
  serverOrderId?: string;
  createdAt: string;
  payload: OrderCreate;
  packageName: string;
  packagePrice: number;
  addonLines: { name: string; qty: number; subtotal: number }[];
  subtotal: number;
  tax: number;
  discount: number;
  grandTotal: number;
  status: 'menunggu' | 'proses' | 'selesai' | 'paid' | 'dibatalkan';
  paid: boolean;
  payment?: OrderPaymentInput;
  syncError?: string;
};

// Semua baca-tulis diserialkan agar flush dan aksi kasir tidak saling menimpa.
let chain: Promise<unknown> = Promise.resolve();
function serialize<T>(task: () => Promise<T>): Promise<T> {
  const run = chain.then(task, task);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

async function readJson<T>(key: string): Promise<T[]> {
  let raw: string | null;
  try {
    raw = await AsyncStorage.getItem(key);
  } catch {
    return [];
  }
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    try {
      await AsyncStorage.removeItem(key);
    } catch {
      // Gagal membersihkan entry rusak tidak boleh mengganggu antrean.
    }
    return [];
  }
}

async function writeJson<T>(key: string, items: T[]): Promise<void> {
  if (items.length === 0) await AsyncStorage.removeItem(key);
  else await AsyncStorage.setItem(key, JSON.stringify(items));
}

const readOutboxRaw = () => readJson<OutboxItem>(OUTBOX_KEY);
const readOrdersRaw = () => readJson<OfflineOrder>(OFFLINE_ORDERS_KEY);

export function listOutbox(): Promise<OutboxItem[]> {
  return serialize(readOutboxRaw);
}

export function enqueueOutbox(item: OutboxItem): Promise<OutboxItem[]> {
  return serialize(async () => {
    const items = await readOutboxRaw();
    items.push(item);
    await writeJson(OUTBOX_KEY, items);
    return items;
  });
}

export function removeOutbox(ids: string[]): Promise<OutboxItem[]> {
  return serialize(async () => {
    const remove = new Set(ids);
    const items = (await readOutboxRaw()).filter((item) => !remove.has(item.id));
    await writeJson(OUTBOX_KEY, items);
    return items;
  });
}

export function rewriteOutboxOrderId(from: string, to: string): Promise<OutboxItem[]> {
  return serialize(async () => {
    const items = (await readOutboxRaw()).map((item) =>
      item.type === 'order.create' || item.orderId !== from
        ? item
        : { ...item, orderId: to },
    );
    await writeJson(OUTBOX_KEY, items);
    return items;
  });
}

export function listOfflineOrders(): Promise<OfflineOrder[]> {
  return serialize(readOrdersRaw);
}

export function saveOfflineOrder(order: OfflineOrder): Promise<OfflineOrder[]> {
  return serialize(async () => {
    const orders = await readOrdersRaw();
    const index = orders.findIndex((item) => item.clientId === order.clientId);
    if (index >= 0) orders[index] = order;
    else orders.push(order);
    await writeJson(OFFLINE_ORDERS_KEY, orders);
    return orders;
  });
}

export function updateOfflineOrder(
  clientId: string,
  patch: Partial<OfflineOrder>,
): Promise<OfflineOrder[]> {
  return serialize(async () => {
    const orders = (await readOrdersRaw()).map((item) =>
      item.clientId === clientId ? { ...item, ...patch } : item,
    );
    await writeJson(OFFLINE_ORDERS_KEY, orders);
    return orders;
  });
}

export function removeOfflineOrder(clientId: string): Promise<OfflineOrder[]> {
  return serialize(async () => {
    const orders = (await readOrdersRaw()).filter((item) => item.clientId !== clientId);
    await writeJson(OFFLINE_ORDERS_KEY, orders);
    return orders;
  });
}

export type OfflineOwnership = {
  userId: string | null | undefined;
  outletId?: string | null | undefined;
};

/**
 * Item/order lama tanpa userId (atau userId kosong) tidak dimiliki siapa pun:
 * tidak pernah dikirim dan tidak pernah ditampilkan untuk sesi mana pun,
 * tetapi tetap dibiarkan di storage (bukan dihapus diam-diam).
 */
export function isOwnedBy(
  record: { userId?: string | null | undefined; outletId?: string | null | undefined },
  owner: OfflineOwnership,
): boolean {
  if (!record.userId || !owner.userId || record.userId !== owner.userId) return false;
  if (record.outletId != null && record.outletId !== (owner.outletId ?? null)) return false;
  return true;
}

/** Menghapus seluruh outbox + order offline. Dipanggil saat logout/401 saja. */
export function purgeOfflineData(): Promise<void> {
  return serialize(async () => {
    await AsyncStorage.multiRemove([OUTBOX_KEY, OFFLINE_ORDERS_KEY]);
  });
}
