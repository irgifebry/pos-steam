import { api } from './api';
import { getActiveUser, getCachedOutlet, getSession } from './storage';
import {
  enqueueOutbox,
  isOwnedBy,
  listOfflineOrders,
  listOutbox,
  removeOfflineOrder,
  removeOutbox,
  rewriteOutboxOrderId,
  saveOfflineOrder,
  updateOfflineOrder,
  type OfflineOrder,
  type OfflineOwnership,
  type OutboxItem,
} from './offline';
import type {
  Order,
  OrderCreate,
  OrderPaymentInput,
  SyncItem,
} from '../types';

let flushing = false;

const PERMANENT_CREATE_ERRORS = new Set([
  'VALIDATION_ERROR',
  'OUTLET_REQUIRED',
  'NOT_FOUND',
  'UNAUTHENTICATED',
]);
// Aksi yang sudah tidak relevan (mis. payment dobel) dianggap selesai agar
// antrean tidak macet selamanya.
const TERMINAL_ACTION_ERRORS = new Set(['ALREADY_PAID', 'INVALID_STATUS']);

export type FlushResult = { synced: number; failed: number; pending: number };

// Kontrak batch server (zod) hanya mengenal type/clientId/orderId/payload
// untuk status/payment dan akan membuang field tak dikenal, jadi
// operationId lokal TIDAK ikut ke wire. Sebagai gantinya flush menjamin
// paling banyak sekali kirim per flush: item hanya dihapus dari outbox
// setelah hasil batch-nya terkonfirmasi pada flush yang sama, sebelum
// ronde berikutnya membaca ulang outbox. Duplikat lintas-restart tetap
// ditangani server lewat error terminal ALREADY_PAID/INVALID_STATUS.
function toSyncItem(item: OutboxItem): SyncItem {
  if (item.type === 'order.create') {
    return { type: 'order.create', clientId: item.clientId, payload: item.payload };
  }
  if (item.type === 'order.status') {
    return { type: 'order.status', orderId: item.orderId, payload: item.payload };
  }
  return { type: 'order.payment', orderId: item.orderId, payload: item.payload };
}

const operationId = (prefix: string) =>
  `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** Pemilik aktif dari sesi tersimpan: user aktif (atau user sesi) + outlet cache. */
async function currentOwnership(): Promise<Required<OfflineOwnership>> {
  try {
    const [storedUser, cachedOutlet, session] = await Promise.all([
      getActiveUser(),
      getCachedOutlet(),
      getSession(),
    ]);
    const user = storedUser ?? session?.user ?? null;
    return {
      userId: user?.id ?? null,
      outletId: cachedOutlet?.id ?? user?.outletId ?? null,
    };
  } catch {
    return { userId: null, outletId: null };
  }
}

/** Menyimpan create order ke outbox lokal saat server tidak terjangkau. */
export async function queueOfflineOrder(input: {
  clientId: string;
  payload: OrderCreate;
  packageName: string;
  packagePrice: number;
  addonLines: { name: string; qty: number; subtotal: number }[];
  subtotal: number;
  tax: number;
  discount: number;
  grandTotal: number;
  userId?: string;
  outletId?: string | null;
}): Promise<OfflineOrder> {
  const owner = await currentOwnership();
  // Tanpa sesi aktif userId dikosongkan: item seperti itu tidak pernah
  // di-flush untuk siapa pun (lihat isOwnedBy), bukan diklaim sesi lain.
  const userId = input.userId ?? owner.userId ?? '';
  const outletId = input.outletId ?? owner.outletId ?? null;
  const order: OfflineOrder = {
    clientId: input.clientId,
    userId,
    outletId,
    createdAt: new Date().toISOString(),
    payload: input.payload,
    packageName: input.packageName,
    packagePrice: input.packagePrice,
    addonLines: input.addonLines,
    subtotal: input.subtotal,
    tax: input.tax,
    discount: input.discount,
    grandTotal: input.grandTotal,
    status: 'menunggu',
    paid: false,
  };

  await saveOfflineOrder(order);
  await enqueueOutbox({
    id: operationId('create'),
    type: 'order.create',
    clientId: input.clientId,
    payload: input.payload,
    createdAt: order.createdAt,
    userId,
    outletId,
  });
  return order;
}

export async function queueOfflineStatus(
  clientId: string,
  status: 'proses' | 'selesai',
): Promise<void> {
  const order = (await listOfflineOrders()).find((item) => item.clientId === clientId);
  if (!order) return;

  // Kepemilikan aksi mengikuti order asal (dicatat saat order dibuat dari
  // sesi aktif); order lama tanpa pemilik memakai sesi aktif sebagai fallback.
  const owner: Required<OfflineOwnership> = order.userId
    ? { userId: order.userId, outletId: order.outletId ?? null }
    : await currentOwnership();
  const nextStatus = status === 'selesai' && order.paid ? 'paid' : status;
  await updateOfflineOrder(clientId, { status: nextStatus });
  const operation = operationId('status');
  await enqueueOutbox({
    id: operation,
    operationId: operation,
    type: 'order.status',
    orderId: order.serverOrderId ?? clientId,
    payload: { status },
    createdAt: new Date().toISOString(),
    userId: owner.userId ?? '',
    outletId: owner.outletId ?? null,
  });
}

export async function queueOfflinePayment(
  clientId: string,
  payment: OrderPaymentInput,
): Promise<void> {
  const order = (await listOfflineOrders()).find((item) => item.clientId === clientId);
  if (!order) return;

  const owner: Required<OfflineOwnership> = order.userId
    ? { userId: order.userId, outletId: order.outletId ?? null }
    : await currentOwnership();
  await updateOfflineOrder(clientId, {
    paid: true,
    payment,
    status: order.status === 'selesai' ? 'paid' : order.status,
  });
  const operation = operationId('payment');
  await enqueueOutbox({
    id: operation,
    operationId: operation,
    type: 'order.payment',
    orderId: order.serverOrderId ?? clientId,
    payload: payment,
    createdAt: new Date().toISOString(),
    userId: owner.userId ?? '',
    outletId: owner.outletId ?? null,
  });
}

/** Membuang order lokal beserta seluruh operasinya. */
export async function discardOfflineOrder(
  clientId: string,
  serverOrderId?: string,
): Promise<void> {
  const items = await listOutbox();
  const ids = items
    .filter(
      (item) =>
        (item.type === 'order.create' && item.clientId === clientId) ||
        (item.type !== 'order.create' &&
          (item.orderId === clientId || (serverOrderId !== undefined && item.orderId === serverOrderId))),
    )
    .map((item) => item.id);
  if (ids.length > 0) await removeOutbox(ids);
  await removeOfflineOrder(clientId);
}

async function cleanupSyncedOrders(owner: OfflineOwnership): Promise<void> {
  const [items, orders] = await Promise.all([listOutbox(), listOfflineOrders()]);
  const referenced = new Set<string>();
  for (const item of items.filter((item) => isOwnedBy(item, owner))) {
    referenced.add(item.type === 'order.create' ? item.clientId : item.orderId);
  }
  for (const order of orders.filter((order) => isOwnedBy(order, owner))) {
    if (
      order.serverOrderId &&
      !referenced.has(order.serverOrderId) &&
      !referenced.has(order.clientId)
    ) {
      await removeOfflineOrder(order.clientId);
    }
  }
}

/**
 * Mengirim outbox ke /api/sync/batch. Create dikirim lebih dulu; aksi untuk
 * order yang belum punya id server ditahan sampai create berhasil.
 */
export async function flushOutbox(): Promise<FlushResult> {
  if (flushing) {
    return { synced: 0, failed: 0, pending: (await listOutbox()).length };
  }
  flushing = true;
  let synced = 0;
  let failed = 0;
  let owner: OfflineOwnership = { userId: null, outletId: null };

  try {
    // Hanya item milik sesi/user (+outlet, bila item mencatatnya) yang boleh
    // dikirim dengan token sesi ini. Item user lain dan item lama tanpa
    // kepemilikan dibiarkan utuh di storage, tidak dikirim/dihapus.
    owner = await currentOwnership();
    if (!owner.userId) {
      return { synced: 0, failed: 0, pending: (await listOutbox()).length };
    }
    for (let round = 0; round < 4; round += 1) {
      let progressed = false;
      const items = await listOutbox();

      const creates = items
        .filter(
          (item): item is Extract<OutboxItem, { type: 'order.create' }> =>
            item.type === 'order.create' && isOwnedBy(item, owner),
        )
        .slice(0, 50);

      const justCreated = new Set<string>();
      if (creates.length > 0) {
        const response = await api.sync.batch(creates.map(toSyncItem));
        // Pasangkan hasil ke item terkirim lewat clientId (bukan indeks):
        // hasil yang urutannya berubah tidak boleh salah alamat.
        const usedResults = new Set<number>();
        const findCreateResult = (clientId: string) =>
          response.results.findIndex(
            (candidate, index) =>
              !usedResults.has(index) &&
              candidate.type === 'order.create' &&
              candidate.clientId === clientId,
          );
        const removeIds: string[] = [];
        for (const item of creates) {
          const resultIndex = findCreateResult(item.clientId);
          const result = resultIndex >= 0 ? response.results[resultIndex] : undefined;
          if (resultIndex >= 0) usedResults.add(resultIndex);
          if (result?.success && result.orderId) {
            await rewriteOutboxOrderId(item.clientId, result.orderId);
            await updateOfflineOrder(item.clientId, {
              serverOrderId: result.orderId,
              syncError: undefined,
            });
            justCreated.add(result.orderId);
            removeIds.push(item.id);
            synced += 1;
            progressed = true;
          } else if (result?.error && PERMANENT_CREATE_ERRORS.has(result.error.code)) {
            // Create gagal permanen: tandai order, buang aksi dependennya
            // agar tidak terkunci menunggu create yang tidak akan pernah
            // ada, lalu tampilkan syncError untuk dibuang manual pengguna.
            await updateOfflineOrder(item.clientId, { syncError: result.error.message });
            const dependentIds = (await listOutbox())
              .filter((queued) => queued.type !== 'order.create' && queued.orderId === item.clientId)
              .map((queued) => queued.id);
            if (dependentIds.length > 0) await removeOutbox(dependentIds);
            removeIds.push(item.id);
            failed += 1;
            progressed = true;
          } else {
            // Termasuk hasil yang tidak ada pasangannya: gagal, tetap antre.
            await updateOfflineOrder(item.clientId, {
              syncError: result?.error?.message ?? 'Gagal sinkron',
            });
            failed += 1;
          }
        }
        if (removeIds.length > 0) await removeOutbox(removeIds);
      }

      // rewriteOutboxOrderId di atas sudah menulis orderId server ke item
      // status/payment antrean ini, jadi aksi dependen langsung memakai id
      // server pada flush yang sama (bukan lagi clientId yang ditahan).
      const afterCreates = await listOutbox();
      const offline = await listOfflineOrders();
      const waiting = new Set(
        offline
          .filter((order) => isOwnedBy(order, owner) && !order.serverOrderId)
          .map((order) => order.clientId),
      );
      const actions = afterCreates
        .filter(
          (item): item is Exclude<OutboxItem, { type: 'order.create' }> =>
            item.type !== 'order.create' && isOwnedBy(item, owner) && !waiting.has(item.orderId),
        )
        .slice(0, 50);

      if (actions.length > 0) {
        const response = await api.sync.batch(actions.map(toSyncItem));
        // Pasangkan lewat type+orderId, konsumsi tiap hasil satu kali agar
        // aksi beruntun untuk order yang sama tidak tertukar.
        const usedResults = new Set<number>();
        const removeIds: string[] = [];
        for (const item of actions) {
          const resultIndex = response.results.findIndex(
            (candidate, index) =>
              !usedResults.has(index) &&
              candidate.type === item.type &&
              candidate.orderId === item.orderId,
          );
          const result = resultIndex >= 0 ? response.results[resultIndex] : undefined;
          if (resultIndex >= 0) usedResults.add(resultIndex);
          if (result?.success) {
            removeIds.push(item.id);
            synced += 1;
            progressed = true;
          } else if (result?.error && TERMINAL_ACTION_ERRORS.has(result.error.code)) {
            removeIds.push(item.id);
            failed += 1;
            progressed = true;
          } else if (result?.error?.code === 'NOT_FOUND' && justCreated.has(item.orderId)) {
            // Order baru dibuat pada flush ini belum terlihat server untuk
            // aksi ini: retryable, bukan terminal, tetap antre.
            failed += 1;
          } else {
            // Gagal sementara atau tanpa hasil pasangan: tetap antre.
            failed += 1;
          }
        }
        if (removeIds.length > 0) await removeOutbox(removeIds);
      }

      if (!progressed) break;
    }
  } catch {
    // Offline/server gagal: outbox dipertahankan untuk percobaan berikutnya.
  } finally {
    flushing = false;
  }

  await cleanupSyncedOrders(owner);
  return { synced, failed, pending: (await listOutbox()).length };
}

/** Order lokal sebagai bentuk Order agar bisa dirender komponen antrean. */
export function toOrderView(order: OfflineOrder): Order {
  const status = order.status === 'selesai' && order.paid ? 'paid' : order.status;
  return {
    id: order.clientId,
    invoiceNo: 'OFFLINE',
    businessDate: order.createdAt.slice(0, 10),
    queueNo: 'OFF',
    queueSeq: 0,
    queuePrefix: 'O',
    vehicleType: order.payload.vehicleType,
    status,
    customerName: order.payload.customerName || 'Pelanggan',
    customerPhone: order.payload.customerPhone || '',
    plate: order.payload.plate || '',
    total: order.subtotal,
    tax: order.tax,
    grandTotal: order.grandTotal,
    discount: order.discount,
    createdAt: order.createdAt,
    startedAt: null,
    finishedAt: null,
    cancelledReason: null,
    packageName: order.packageName,
    packagePrice: order.packagePrice,
    estimatedMin: 0,
    addons: order.addonLines.map((line, index) => ({
      id: `${order.clientId}-addon-${index}`,
      kind: 'addon',
      refId: null,
      name: line.name,
      price: line.qty > 0 ? Math.round(line.subtotal / line.qty) : line.subtotal,
      qty: line.qty,
      subtotal: line.subtotal,
    })),
    payment: order.paid
      ? {
          id: `${order.clientId}-payment`,
          method: order.payment?.method ?? 'tunai',
          amount: order.grandTotal,
          tender: null,
          changeAmount: null,
          bank: null,
          referenceNo: null,
          verifiedAt: null,
        }
      : null,
    paid: order.paid,
    createdBy: 'offline',
    createdByName: 'Mode Offline',
    offline: true,
    syncError: order.syncError,
  };
}
