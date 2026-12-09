import { api } from './api';
import {
  enqueueOutbox,
  listOfflineOrders,
  listOutbox,
  removeOfflineOrder,
  removeOutbox,
  rewriteOutboxOrderId,
  saveOfflineOrder,
  updateOfflineOrder,
  type OfflineOrder,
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
}): Promise<OfflineOrder> {
  const order: OfflineOrder = {
    clientId: input.clientId,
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
  });
  return order;
}

export async function queueOfflineStatus(
  clientId: string,
  status: 'proses' | 'selesai',
): Promise<void> {
  const order = (await listOfflineOrders()).find((item) => item.clientId === clientId);
  if (!order) return;

  const nextStatus = status === 'selesai' && order.paid ? 'paid' : status;
  await updateOfflineOrder(clientId, { status: nextStatus });
  await enqueueOutbox({
    id: operationId('status'),
    type: 'order.status',
    orderId: order.serverOrderId ?? clientId,
    payload: { status },
    createdAt: new Date().toISOString(),
  });
}

export async function queueOfflinePayment(
  clientId: string,
  payment: OrderPaymentInput,
): Promise<void> {
  const order = (await listOfflineOrders()).find((item) => item.clientId === clientId);
  if (!order) return;

  await updateOfflineOrder(clientId, {
    paid: true,
    payment,
    status: order.status === 'selesai' ? 'paid' : order.status,
  });
  await enqueueOutbox({
    id: operationId('payment'),
    type: 'order.payment',
    orderId: order.serverOrderId ?? clientId,
    payload: payment,
    createdAt: new Date().toISOString(),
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

async function cleanupSyncedOrders(): Promise<void> {
  const [items, orders] = await Promise.all([listOutbox(), listOfflineOrders()]);
  const referenced = new Set<string>();
  for (const item of items) {
    referenced.add(item.type === 'order.create' ? item.clientId : item.orderId);
  }
  for (const order of orders) {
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

  try {
    for (let round = 0; round < 4; round += 1) {
      let progressed = false;
      const items = await listOutbox();

      const creates = items
        .filter((item): item is Extract<OutboxItem, { type: 'order.create' }> => item.type === 'order.create')
        .slice(0, 50);

      if (creates.length > 0) {
        const response = await api.sync.batch(creates.map(toSyncItem));
        const removeIds: string[] = [];
        for (let index = 0; index < creates.length; index += 1) {
          const item = creates[index];
          const result = response.results[index];
          if (result?.success && result.orderId) {
            await rewriteOutboxOrderId(item.clientId, result.orderId);
            await updateOfflineOrder(item.clientId, {
              serverOrderId: result.orderId,
              syncError: undefined,
            });
            removeIds.push(item.id);
            synced += 1;
            progressed = true;
          } else if (result?.error && PERMANENT_CREATE_ERRORS.has(result.error.code)) {
            await updateOfflineOrder(item.clientId, { syncError: result.error.message });
            removeIds.push(item.id);
            failed += 1;
            progressed = true;
          } else {
            await updateOfflineOrder(item.clientId, {
              syncError: result?.error?.message ?? 'Gagal sinkron',
            });
            failed += 1;
          }
        }
        if (removeIds.length > 0) await removeOutbox(removeIds);
      }

      const afterCreates = await listOutbox();
      const offline = await listOfflineOrders();
      const waiting = new Set(
        offline.filter((order) => !order.serverOrderId).map((order) => order.clientId),
      );
      const actions = afterCreates
        .filter((item) => item.type !== 'order.create' && !waiting.has(item.orderId))
        .slice(0, 50);

      if (actions.length > 0) {
        const response = await api.sync.batch(actions.map(toSyncItem));
        const removeIds: string[] = [];
        for (let index = 0; index < actions.length; index += 1) {
          const result = response.results[index];
          if (result?.success) {
            removeIds.push(actions[index].id);
            synced += 1;
            progressed = true;
          } else if (result?.error && TERMINAL_ACTION_ERRORS.has(result.error.code)) {
            removeIds.push(actions[index].id);
            failed += 1;
            progressed = true;
          } else {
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

  await cleanupSyncedOrders();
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
  };
}
