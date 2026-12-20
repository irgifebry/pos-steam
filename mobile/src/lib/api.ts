import { getBaseUrl, getSession } from './storage';
import type { Addon, Bank, CashShiftState, Order, OrderCancel, OrderCreate, OrderPaymentInput, OrderStatus, Outlet, Reports, Role, ServicePackage, Session, SyncBatchResult, SyncItem, User } from '../types';

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) { super(message); this.name = 'ApiError'; }
}
type RequestOptions = Omit<RequestInit, 'body'> & { body?: unknown; auth?: boolean };

type UnauthorizedHandler = () => void | Promise<void>;
let unauthorizedHandler: UnauthorizedHandler | null = null;

/** Didaftarkan AuthContext agar satu respons 401 langsung mengakhiri sesi. */
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

/**
 * Memanggil handler 401 global hanya bila token yang dipakai request yang
 * ditolak masih token sesi yang tersimpan saat ini. 401 yang datang terlambat
 * dari sesi lama tidak boleh menghapus sesi login baru. Handler ditunggu dan
 * kegagalannya ditelan agar tidak menjadi unhandled rejection.
 */
export async function notifyUnauthorized(capturedToken?: string | null): Promise<void> {
  if (!unauthorizedHandler) return;
  if (capturedToken) {
    try {
      const current = await getSession();
      if ((current?.token ?? null) !== capturedToken) return;
    } catch {
      // Storage tidak terbaca: jangan berisiko menghapus sesi yang mungkin baru.
      return;
    }
  }
  try {
    await unauthorizedHandler();
  } catch {
    // Pembersihan sesi gagal tidak boleh menutupi error asli pemanggil.
  }
}

function timeoutSignal(ms: number): AbortSignal | undefined {
  return typeof AbortSignal !== 'undefined' && 'timeout' in AbortSignal
    ? AbortSignal.timeout(ms)
    : undefined;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { auth = true, headers: supplied, body, ...init } = options;
  const baseUrl = await getBaseUrl();
  if (!baseUrl) {
    throw new ApiError(
      0,
      'CONFIG_ERROR',
      'Alamat server belum dikonfigurasi. Isi EXPO_PUBLIC_API_BASE_URL pada build.',
    );
  }
  const headers = new Headers(supplied);
  headers.set('Accept', 'application/json');
  // Endpoint master data mengirim Cache-Control max-age=60; tanpa ini, GET
  // sesudah perubahan (mis. toggle bank lalu masuk lagi) bisa mengembalikan
  // data lama dari cache HTTP. no-cache memaksa revalidasi ke server.
  const method = (init.method ?? 'GET').toUpperCase();
  if (method === 'GET' && !headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-cache');
    headers.set('Pragma', 'no-cache');
  }
  // Better Auth validates Origin header; React Native doesn't send one automatically
  if (!headers.has('Origin')) headers.set('Origin', baseUrl);
  const session = auth ? await getSession() : null;
  const requestToken = session?.token ?? null;
  if (session?.token) headers.set('Authorization', `Bearer ${session.token}`);
  if (session?.cookie) headers.set('Cookie', session.cookie);
  if (body !== undefined) headers.set('Content-Type', 'application/json');
  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      // Signal pemanggil bila ada; selain itu timeout agar request tidak menggantung.
      signal: init.signal ?? timeoutSignal(30_000),
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (cause) {
    const timedOut = cause instanceof Error && (cause.name === 'TimeoutError' || cause.name === 'AbortError');
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      timedOut
        ? 'Permintaan ke server kehabisan waktu. Periksa koneksi lalu coba lagi.'
        : 'Tidak dapat terhubung ke server. Periksa koneksi lalu coba lagi.',
    );
  }
  if (response.status === 401 && auth) {
    // Sesi ditolak server: bersihkan state auth sekali di AuthContext,
    // kecuali token request ini sudah bukan token sesi saat ini.
    await notifyUnauthorized(requestToken);
  }
  const text = response.status === 204 ? '' : await response.text();
  let data: unknown = null;
  let isPlainText = false;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
      isPlainText = true;
    }
  }
  if (response.ok && isPlainText) {
    // Semua endpoint API diharapkan JSON; plain-text 2xx bukan payload sah.
    throw new ApiError(
      response.status,
      'INVALID_RESPONSE',
      'Respons server tidak valid. Silakan coba lagi.',
    );
  }
  if (!response.ok) {
    let errorCode = 'HTTP_ERROR';
    let errorMessage = 'Terjadi kesalahan pada server';
    if (data && typeof data === 'object') {
      const obj = data as Record<string, unknown>;
      if (typeof obj.message === 'string') errorMessage = obj.message;
      if (typeof obj.code === 'string') errorCode = obj.code;
      if (obj.error && typeof obj.error === 'object') {
        const errObj = obj.error as Record<string, unknown>;
        if (typeof errObj.message === 'string') errorMessage = errObj.message;
        if (typeof errObj.code === 'string') errorCode = errObj.code;
      } else if (typeof obj.error === 'string') {
        errorMessage = obj.error;
      }
    } else if (typeof data === 'string' && data) {
      errorMessage = data;
    }
    throw new ApiError(response.status, errorCode, errorMessage);
  }
  // Endpoint backend membungkus payload dalam { data }; pertahankan unwrap
  // ini karena pemanggil yang ada bergantung padanya. JSON tidak pernah
  // menghasilkan undefined, jadi penjaga ini hanya untuk keamanan tipe.
  if (data && typeof data === 'object' && 'data' in data) {
    const unwrapped = (data as { data: T }).data;
    if (unwrapped !== undefined) return unwrapped;
  }
  return data as T;
}
/** Error jaringan (bukan penolakan validasi/auth) yang aman untuk diantrekan. */
export function isNetworkError(error: unknown): boolean {
  return error instanceof ApiError && error.status === 0;
}

const query = (params: Record<string, string | number | boolean | undefined>) => {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined) search.set(key, String(value)); });
  const result = search.toString(); return result ? `?${result}` : '';
};
const json = (method: string, body?: unknown): RequestOptions => ({ method, body });

export const api = {
  request,
  auth: {
    login: async (email: string, password: string): Promise<Session> => {
      const result = await request<Session & { token?: string; session?: { token?: string; cookie?: string; expiresAt?: string } }>('/api/auth/sign-in/email', { ...json('POST', { email, password }), auth: false });
      // Persistensi sesi dimiliki tunggal oleh AuthContext; lapisan ini
      // hanya menormalisasi respons agar tidak ada penulisan ganda.
      return {
        ...result,
        token: result.token ?? result.session?.token,
        cookie: result.cookie ?? result.session?.cookie,
        expiresAt: result.expiresAt ?? result.session?.expiresAt,
      };
    },
    getSession: () => request<Session & { session?: { token?: string; cookie?: string } } | null>('/api/auth/get-session'),
    logout: () => request<void>('/api/auth/sign-out', json('POST', {})),
  },
  packages: {
    list: async (params: { vehicleType?: string; active?: boolean } = {}) => {
      const result = await request<ServicePackage[] | { packages?: ServicePackage[]; items?: ServicePackage[] }>(`/api/packages${query({ vehicleType: params.vehicleType, includeInactive: params.active === false ? true : undefined })}`);
      return Array.isArray(result) ? result : result.packages ?? result.items ?? [];
    },
    create: (body: Partial<ServicePackage>) => request<ServicePackage>('/api/packages', json('POST', body)),
    update: (id: string, body: Partial<ServicePackage>) => request<ServicePackage>(`/api/packages/${encodeURIComponent(id)}`, json('PATCH', body)),
    delete: (id: string) => request<void>(`/api/packages/${encodeURIComponent(id)}`, json('DELETE')),
  },
  addons: {
    list: async (params: { vehicleType?: string; includeInactive?: boolean } = {}) => {
      const result = await request<Addon[] | { addons?: Addon[]; items?: Addon[] }>(`/api/addons${query(params)}`);
      return Array.isArray(result) ? result : result.addons ?? result.items ?? [];
    },
    create: (body: Partial<Addon>) => request<Addon>('/api/addons', json('POST', body)),
    update: (id: string, body: Partial<Addon>) => request<Addon>(`/api/addons/${encodeURIComponent(id)}`, json('PATCH', body)),
    delete: (id: string) => request<void>(`/api/addons/${encodeURIComponent(id)}`, json('DELETE')),
  },
  orders: {
    list: (params: { date?: string; from?: string; to?: string; includePaid?: boolean } = {}) => request<Order[]>(`/api/orders${query(params)}`),
    create: (body: OrderCreate) => request<Order>('/api/orders', json('POST', body)),
    update: (id: string, body: Partial<OrderCreate>) => request<Order>(`/api/orders/${encodeURIComponent(id)}`, json('PATCH', body)),
    setStatus: (id: string, status: Extract<OrderStatus, 'proses' | 'selesai'>) => request<Order>(`/api/orders/${encodeURIComponent(id)}/status`, json('PATCH', { status })),
    cancel: (id: string, body: OrderCancel) => request<Order>(`/api/orders/${encodeURIComponent(id)}/cancel`, json('POST', body)),
    pay: (id: string, body: OrderPaymentInput) => request<Order>(`/api/orders/${encodeURIComponent(id)}/payments`, json('POST', body)),
  },
  board: () => request<{ orders: Order[]; summary: { menunggu: number; proses: number; selesai: number; total: number; cancelled: number } }>('/api/board'),
  reports: {
    omzet: (from: string, to: string) => request<Reports>(`/api/reports/omzet${query({ from, to })}`),
    transactions: (from: string, to: string) => request<Reports>(`/api/reports/transactions${query({ from, to })}`),
    cash: (date: string) => request<Reports>(`/api/reports/cash${query({ date })}`),
    today: () => request<Reports>('/api/dashboard/today'),
  },
  cashShifts: {
    current: () => request<CashShiftState>('/api/cash-shifts'),
    open: (body: { openingCash: number; note?: string }) => request<CashShiftState>('/api/cash-shifts', json('POST', body)),
    close: (id: string, closingCash: number) => request<CashShiftState>(`/api/cash-shifts/${encodeURIComponent(id)}/close`, json('POST', { closingCash })),
  },
  settings: {
    get: () => request<Record<string, unknown>>('/api/settings'),
    update: (body: Record<string, unknown>) => request<Record<string, unknown>>('/api/settings', json('PATCH', body)),
  },
  outlets: {
    list: async (): Promise<Outlet[]> => {
      const result = await request<Outlet[] | { outlets?: Outlet[]; items?: Outlet[] }>('/api/outlets');
      return Array.isArray(result) ? result : result.outlets ?? result.items ?? [];
    },
    update: async (body: Partial<Outlet>) => {
      const result = await request<Outlet | { outlet?: Outlet }>('/api/outlets', json('PATCH', body));
      return 'outlet' in result && result.outlet ? result.outlet : result as Outlet;
    },
  },
  banks: {
    list: async (includeInactive = false) => {
      const result = await request<Bank[] | { banks?: Bank[]; items?: Bank[] }>(`/api/banks${query({ includeInactive: includeInactive || undefined })}`);
      return Array.isArray(result) ? result : result.banks ?? result.items ?? [];
    },
    create: (body: Partial<Bank>) => request<Bank>('/api/banks', json('POST', body)),
    update: (id: string, body: Partial<Bank>) => request<Bank>(`/api/banks/${encodeURIComponent(id)}`, json('PATCH', body)),
    delete: (id: string) => request<void>(`/api/banks/${encodeURIComponent(id)}`, json('DELETE')),
  },
  sync: {
    bootstrap: () => request<Record<string, unknown>>('/api/sync/bootstrap'),
    batch: (items: SyncItem[]) =>
      request<SyncBatchResult>('/api/sync/batch', json('POST', { items })),
  },
  users: {
    list: (includeInactive = false) => request<User[]>(`/api/users?includeInactive=${includeInactive}`),
    create: (body: { name: string; email: string; role: Role; phone: string; password: string; active: boolean }) =>
      request<User>('/api/users', json('POST', body)),
    update: (id: string, body: { name?: string; email?: string; role?: Role; phone?: string }) =>
      request<User>(`/api/users/${encodeURIComponent(id)}`, json('PATCH', body)),
    setActive: (id: string, active: boolean) =>
      request<User>(`/api/users/${encodeURIComponent(id)}/active`, json('POST', { active })),
    resetPin: (id: string, password: string) =>
      request<void>(`/api/users/${encodeURIComponent(id)}/pin`, json('POST', { password })),
  },
};