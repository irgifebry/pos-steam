import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';
import { Easing } from 'react-native-reanimated';

/** Kurva ease-out kuat untuk elemen yang masuk/keluar (tidak pernah ease-in). */
export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
/** Kurva ease-in-out untuk pergerakan di layar (indikator tab meluncur). */
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);

/** Status reduce-motion sistem, reaktif bila pengguna mengubahnya saat aplikasi jalan. */
export function useReducedMotionFlag(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (mounted) setReduced(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);
  return reduced;
}
