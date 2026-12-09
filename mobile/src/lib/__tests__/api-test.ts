import { api, ApiError, setUnauthorizedHandler } from '../api';

jest.mock('../storage', () => ({
  getBaseUrl: jest.fn(async () => 'http://api.test'),
  getSession: jest.fn(async () => ({
    user: { id: 'u1', name: 'Admin', email: 'a@b.c', role: 'admin', phone: '', active: true },
    token: 'token',
    cookie: 'session=1',
  })),
  setSession: jest.fn(),
  setActiveUser: jest.fn(),
  clearAuthStorage: jest.fn(),
}));

function unauthorizedResponse() {
  return {
    ok: false,
    status: 401,
    text: async () =>
      JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Silakan masuk kembali' } }),
  } as unknown as Response;
}

describe('penanganan 401', () => {
  const fetchMock = jest.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    setUnauthorizedHandler(null);
  });

  it('memanggil handler logout untuk request terautentikasi yang ditolak', async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    fetchMock.mockResolvedValue(unauthorizedResponse());

    await expect(api.request('/api/private')).rejects.toBeInstanceOf(ApiError);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('tidak memanggil handler logout saat login gagal (belum ada sesi)', async () => {
    const handler = jest.fn();
    setUnauthorizedHandler(handler);
    fetchMock.mockResolvedValue(unauthorizedResponse());

    await expect(api.auth.login('salah@uji.test', '123456')).rejects.toBeInstanceOf(ApiError);
    expect(handler).not.toHaveBeenCalled();
  });

  it('mengubah kegagalan jaringan menjadi ApiError yang bisa diantrekan', async () => {
    fetchMock.mockRejectedValue(new TypeError('Network request failed'));

    await expect(api.request('/api/private')).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
    });
  });
});
