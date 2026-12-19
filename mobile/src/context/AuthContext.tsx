import React, { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import { clearDataCache } from '../lib/data-cache';
import { purgeOfflineData } from '../lib/offline';
import { clearAuthStorage, getActiveUser, getCachedOutlet, getSession, setActiveUser, setCachedOutlet, setSession } from '../lib/storage';
import type { Outlet, Session, User } from '../types';

type AuthResponse = Session & { token?: string; session?: { token?: string; cookie?: string; expiresAt?: string }; user: User; outlet?: Outlet | null; activeOutlet?: Outlet | null };
type AuthContextValue = {
  user: User | null;
  session: Session | null;
  activeOutlet: Outlet | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, passwordOrPin: string) => Promise<void>;
  logout: () => Promise<void>;
  updateActiveOutlet: (outlet: Outlet) => void;
};

export const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Pembersihan akhir sesi: auth + antrean offline + cache data. Hanya
 * dipanggil saat logout/401 (termasuk sesi ditolak server saat restore),
 * tidak pernah saat aplikasi dibuka dengan sesi yang masih valid/offline.
 */
async function clearSessionData(): Promise<void> {
  await Promise.all([clearAuthStorage(), purgeOfflineData(), clearDataCache()]);
}

// Respons sign-in/get-session tidak membawa data outlet. Ambil dari endpoint
// /api/outlets supaya header dan perhitungan pajak Kasir tidak memakai default.
async function resolveOutlet(result: AuthResponse): Promise<Outlet | null> {
  const fromResponse = result.activeOutlet ?? result.outlet;
  if (fromResponse) return fromResponse;
  try {
    const outlets = await api.outlets.list();
    if (!outlets.length) return null;
    return outlets.find((outlet) => outlet.id === result.user?.outletId) ?? outlets[0];
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSessionState] = useState<Session | null>(null);
  const [activeOutlet, setActiveOutlet] = useState<Outlet | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Semua request terautentikasi yang menerima 401 langsung logout, tanpa
  // menunggu layar pemanggil menangani errornya sendiri.
  useEffect(() => {
    setUnauthorizedHandler(async () => {
      await clearSessionData();
      setSessionState(null);
      setUser(null);
      setActiveOutlet(null);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let mounted = true;
    async function restoreSession() {
      try {
        const stored = await getSession();
        if (!stored) return;
        // Tampilkan UI dari cache lebih dulu agar tidak menunggu jaringan.
        const [cachedUser, cachedOutlet] = await Promise.all([getActiveUser(), getCachedOutlet()]);
        if (mounted && cachedUser) {
          setSessionState(stored);
          setUser(cachedUser);
          if (cachedOutlet) setActiveOutlet(cachedOutlet);
          setIsLoading(false);
        }
        const result = await api.auth.getSession() as AuthResponse | null;
        if (!result?.user) {
          await clearSessionData();
          return;
        }
        const restored: Session = {
          ...result,
          token: result.token ?? result.session?.token ?? stored.token,
          cookie: result.cookie ?? result.session?.cookie ?? stored.cookie,
        };
        const [, , outlet] = await Promise.all([
          setSession(restored),
          setActiveUser(result.user),
          resolveOutlet(result),
        ]);
        await setCachedOutlet(outlet);
        if (mounted) {
          setSessionState(restored);
          setUser(result.user);
          setActiveOutlet(outlet);
        }
      } catch (err: unknown) {
        // Hanya hapus auth storage jika server memberikan status 401 Unauthorized
        const status = (err as { status?: number })?.status;
        if (status === 401) {
          await clearSessionData();
        }
      } finally {
        if (mounted) setIsLoading(false);
      }
    }
    void restoreSession();
    return () => { mounted = false; };
  }, []);

  const login = useCallback(async (email: string, passwordOrPin: string) => {
    const result = await api.auth.login(email.trim(), passwordOrPin) as AuthResponse;
    const normalized: Session = {
      ...result,
      token: result.token ?? result.session?.token,
      cookie: result.cookie ?? result.session?.cookie,
      expiresAt: result.expiresAt ?? result.session?.expiresAt,
    };
    if (!normalized.user) throw new Error('Data pengguna tidak ditemukan');
    const [, , outlet] = await Promise.all([
      setSession(normalized),
      setActiveUser(normalized.user),
      resolveOutlet(result),
    ]);
    await setCachedOutlet(outlet);
    setSessionState(normalized);
    setUser(normalized.user);
    setActiveOutlet(outlet);
  }, []);

  const logout = useCallback(async () => {
    try { await api.auth.logout(); } finally {
      await clearSessionData();
      setSessionState(null);
      setUser(null);
      setActiveOutlet(null);
    }
  }, []);

  const updateActiveOutlet = useCallback((outlet: Outlet) => {
    setActiveOutlet(outlet);
    void setCachedOutlet(outlet);
  }, []);

  const value = useMemo(() => ({
    user, session, activeOutlet, isAuthenticated: Boolean(user && session), isLoading, login, logout, updateActiveOutlet,
  }), [user, session, activeOutlet, isLoading, login, logout, updateActiveOutlet]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.use(AuthContext);
  if (!context) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return context;
}
