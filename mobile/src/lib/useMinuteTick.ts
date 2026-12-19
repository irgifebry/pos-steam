import { useEffect, useReducer } from 'react';

// Satu interval per menit dipakai bersama semua subscriber, bukan satu timer
// per kartu antrean.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (!timer) {
    timer = setInterval(
      () =>
        listeners.forEach((notify) => {
          try {
            notify();
          } catch {
            // Listener yang gagal tidak boleh menghentikan tick bagi yang lain.
          }
        }),
      60_000,
    );
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

/** Memicu render ulang setiap menit selama komponen masih ter-mount. */
export function useMinuteTick(): void {
  const [, forceRender] = useReducer((value: number) => value + 1, 0);
  useEffect(() => subscribe(forceRender), []);
}
