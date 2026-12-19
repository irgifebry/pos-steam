import { useEffect, useReducer } from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useMinuteTick } from '../lib/useMinuteTick';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palettes';
import type { Role } from '../types';
import { KyaneLogo } from './KyaneLogo';

const LOGO_SIZE = { width: 92, height: 46 } as const;
const ROLE_LABELS: Record<Role, string> = { admin: 'Admin' };

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 11) return 'Selamat pagi';
  if (hour < 15) return 'Selamat siang';
  if (hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

/** Sapaan dihitung ulang tiap menit dan saat app kembali aktif, bukan sekali saat render. */
function useGreeting(): string {
  useMinuteTick();
  const [, bump] = useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') bump();
    });
    return () => subscription.remove();
  }, []);
  return getGreeting();
}

export function AppHeader() {
  const insets = useSafeAreaInsets();
  const styles = useStyles(buildStyles);
  const { user } = useAuth();
  const greeting = useGreeting();

  // Peran saat ini hanya admin; fallback tetap aman bila user belum termuat.
  const roleLabel = user ? (ROLE_LABELS[user.role] ?? 'Admin') : 'Admin';
  const displayName = user?.name?.trim() || roleLabel;

  return (
    <View style={[styles.headerWrapper, { paddingTop: Math.max(insets.top, 10) }]}>
      <View style={styles.content}>
        {/* Logo SVG KYANE di sisi kiri */}
        <View style={styles.logoWrap}>
          <KyaneLogo {...LOGO_SIZE} />
        </View>

        <View style={styles.rule} />

        {/* Sapaan dan status login di pojok kanan */}
        <View style={styles.statusInfo}>
          <Text numberOfLines={1} style={styles.greeting}>
            {greeting}, {displayName}
          </Text>
          <Text numberOfLines={1} style={styles.loginStatus}>
            Masuk sebagai {roleLabel}
          </Text>
        </View>
      </View>
    </View>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
  headerWrapper: {
    backgroundColor: colors.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  content: {
    height: 64,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    gap: 14,
  },
  logoWrap: {
    width: LOGO_SIZE.width,
    height: LOGO_SIZE.height,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rule: {
    width: 1,
    height: 28,
    backgroundColor: colors.line,
  },
  statusInfo: {
    flex: 1,
    minWidth: 0,
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 3,
  },
  greeting: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.ink,
    letterSpacing: -0.3,
    textAlign: 'right',
  },
  loginStatus: {
    fontSize: 11.5,
    fontWeight: '500',
    color: colors.muted,
    textAlign: 'right',
  },
  });
}
