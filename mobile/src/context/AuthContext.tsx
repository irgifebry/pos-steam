import React, { createContext, useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
// 401 dipropagasikan: sesi baru saja ditolak dan handler global sudah
// membersihkannya, jadi pemanggil tidak boleh menulis ulang sesi yang sama.
async function resolveOutlet(result: AuthResponse): Promise<Outlet | null> {
  const fromResponse = result.activeOutlet ?? result.outlet;
  if (fromResponse) return fromResponse;
  try {
    const outlets = await api.outlets.list();
    if (!outlets.length) return null;
    return outlets.find((outlet) => outlet.id === result.user?.outletId) ?? outlets[0];
  } catch (err: unknown) {
    const status = (err as { status?: number })?.status;
    if (status === 401) throw err;
    return null;
  }
}

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSessionState] = useState<Session | null>(null);
  const [activeOutlet, setActiveOutlet] = useState<Outlet | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // Generasi sesi: dinaikkan pada login/logout/401 agar restore lama yang
  // masih menunggu jaringan tidak menimpa sesi yang lebih baru.
  const generationRef = useRef(0);

  // Semua request terautentikasi yang menerima 401 langsung logout, tanpa
  // menunggu layar pemanggil menangani errornya sendiri.
  useEffect(() => {
    setUnauthorizedHandler(async () => {
      generationRef.current += 1;
      await clearSessionData();
      setSessionState(null);
      setUser(null);
      setActiveOutlet(null);
      // Restore yang menunggu 401 ini menjadi basi sesudah kenaikan
      // generasi; loading harus tetap berakhir agar login bisa tampil.
      setIsLoading(false);
    });
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let mounted = true;
    const generation = generationRef.current;
    const isCurrent = () => mounted && generationRef.current === generation;
    async function restoreSession() {
      try {
        const stored = await getSession();
        if (!isCurrent() || !stored) return;
        // Tampilkan UI dari cache lebih dulu agar tidak menunggu jaringan.
        const [cachedUser, cachedOutlet] = await Promise.all([getActiveUser(), getCachedOutlet()]);
        if (!isCurrent()) return;
        if (cachedUser) {
          setSessionState(stored);
          setUser(cachedUser);
          if (cachedOutlet) setActiveOutlet(cachedOutlet);
          setIsLoading(false);
        }
        const result = await api.auth.getSession() as AuthResponse | null;
        if (!isCurrent()) return;
        if (!result?.user) {
          await clearSessionData();
          if (!isCurrent()) return;
          setSessionState(null);
          setUser(null);
          setActiveOutlet(null);
          return;
        }
        const restored: Session = {
          ...result,
          token: result.token ?? result.session?.token ?? stored.token,
          cookie: result.cookie ?? result.session?.cookie ?? stored.cookie,
        };
        // Selesaikan outlet lebih dulu; bila sesi gugur di tengah (401),
        // tidak ada penulisan sesi/user/outlet yang menghidupkannya kembali.
        const outlet = await resolveOutlet(result);
        if (!isCurrent()) return;
        await Promise.all([
          setSession(restored),
          setActiveUser(result.user),
        ]);
        if (!isCurrent()) return;
        if (outlet) await setCachedOutlet(outlet);
        if (!isCurrent()) return;
        setSessionState(restored);
        setUser(result.user);
        if (outlet) setActiveOutlet(outlet);
      } catch (err: unknown) {
        // Hanya hapus auth storage jika server memberikan status 401 Unauthorized
        const status = (err as { status?: number })?.status;
        if (status === 401 && isCurrent()) {
          await clearSessionData();
          if (isCurrent()) {
            setSessionState(null);
            setUser(null);
            setActiveOutlet(null);
          }
        }
      } finally {
        if (isCurrent()) setIsLoading(false);
      }
    }
    void restoreSession();
    return () => { mounted = false; };
  }, []);

  const login = useCallback(async (email: string, passwordOrPin: string) => {
    const generation = ++generationRef.current;
    const result = await api.auth.login(email.trim(), passwordOrPin) as AuthResponse;
    if (generationRef.current !== generation) return;
    const normalized: Session = {
      ...result,
      token: result.token ?? result.session?.token,
      cookie: result.cookie ?? result.session?.cookie,
      expiresAt: result.expiresAt ?? result.session?.expiresAt,
    };
    if (!normalized.user) throw new Error('Data pengguna tidak ditemukan');
    // AuthContext pemilik tunggal persistensi sesi; simpan dulu agar
    // request outlet berikutnya memakai token sesi baru.
    await Promise.all([
      setSession(normalized),
      setActiveUser(normalized.user),
    ]);
    if (generationRef.current !== generation) return;
    const outlet = await resolveOutlet(result);
    if (generationRef.current !== generation) return;
    if (outlet) await setCachedOutlet(outlet);
    if (generationRef.current !== generation) return;
    setSessionState(normalized);
    setUser(normalized.user);
    setActiveOutlet(outlet);
  }, []);

  const logout = useCallback(async () => {
    generationRef.current += 1;
    try { await api.auth.logout(); } finally {
      await clearSessionData();
      setSessionState(null);
      setUser(null);
      setActiveOutlet(null);
    }
  }, []);

  const value = useMemo(() => ({
    user, session, activeOutlet, isAuthenticated: Boolean(user && session), isLoading, login, logout,
  }), [user, session, activeOutlet, isLoading, login, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = React.use(AuthContext);
  if (!context) throw new Error('useAuth harus digunakan di dalam AuthProvider');
  return context;
}
