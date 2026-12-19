import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AnimatedPressable } from './AnimatedPressable';
import { useMinuteTick } from '../lib/useMinuteTick';
import { jakartaTime } from '../lib/format';
import type { Order } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palettes';

function buildStatusInfo(colors: Palette): Record<Order['status'], { label: string; color: string; background: string }> {
  return {
    menunggu: { label: 'Menunggu', color: colors.warningDark, background: colors.warningSoft },
    proses: { label: 'Proses', color: colors.brandDark, background: colors.brandSoft },
    selesai: { label: 'Selesai', color: colors.successDark, background: colors.successSoft },
    paid: { label: 'Lunas', color: colors.successDark, background: colors.successSoft },
    dibatalkan: { label: 'Dibatalkan', color: colors.dangerDark, background: colors.dangerSoft },
  };
}

function elapsedSince(date: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60_000));
  if (minutes < 60) return `${minutes} menit`;
  return `${Math.floor(minutes / 60)}j ${minutes % 60}m`;
}

export const QueueCard = memo(function QueueCard({
  order,
  onStart,
  onFinish,
  onCancel,
  onPay,
  onDiscard,
}: {
  order: Order;
  onStart: (order: Order) => void;
  onFinish: (order: Order) => void;
  onCancel: (order: Order) => void;
  onPay?: (order: Order) => void;
  onDiscard?: (order: Order) => void;
}) {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const statusInfo = buildStatusInfo(colors);
  // Satu interval bersama untuk semua kartu; nilai elapsed selalu dihitung
  // dari timestamp order sehingga tidak perlu setState di body effect.
  useMinuteTick();
  const elapsed = elapsedSince(order.startedAt ?? order.createdAt);

  // Status dari server bisa lebih baru dari tipe klien: jangan crash saat tak dikenal.
  const status = statusInfo[order.status] ?? { label: order.status, color: colors.muted, background: colors.bg };

  return (
    <View style={styles.card}>
      <View style={styles.topLine}>
        <Text selectable style={styles.queue}>
          {order.queueNo || `${order.queuePrefix}-${String(order.queueSeq).padStart(3, '0')}`}
        </Text>
        {order.offline && (
          <View style={styles.offlineBadge}>
            <Text style={styles.offlineBadgeText}>Belum sinkron</Text>
          </View>
        )}
        <View style={[styles.badge, { backgroundColor: status.background }]}>
          <Text style={[styles.badgeText, { color: status.color }]}>{status.label}</Text>
        </View>
      </View>
      <View style={styles.details}>
        <Text selectable style={styles.plate}>
          {order.plate || 'Tanpa plat'}
        </Text>
        <View style={[styles.vehicle, order.vehicleType === 'mobil' ? styles.car : styles.motor]}>
          <Text style={styles.vehicleText}>{order.vehicleType === 'mobil' ? 'Mobil' : 'Motor'}</Text>
        </View>
      </View>
      <Text style={styles.package}>{order.packageName}</Text>
      {!!order.syncError && (
        <View style={styles.syncErrorBox}>
          <Text accessibilityRole="alert" style={styles.syncErrorText}>
            Gagal sinkron: {order.syncError}
          </Text>
          {onDiscard && (
            <AnimatedPressable accessibilityRole="button" onPress={() => onDiscard(order)} style={styles.discardButton}>
              <Text style={styles.discardText}>Hapus antrean ini</Text>
            </AnimatedPressable>
          )}
        </View>
      )}
      <Text style={styles.time}>
        {order.status === 'proses'
          ? `Berjalan ${elapsed}`
          : `Masuk ${jakartaTime(order.createdAt)}`}
      </Text>
      {order.status === 'menunggu' && (
        <View style={styles.actions}>
          <AnimatedPressable accessibilityRole="button" onPress={() => onStart(order)} style={[styles.action, styles.primary]}>
            <Text style={styles.primaryText}>Mulai Cuci</Text>
          </AnimatedPressable>
          {order.paid ? (
            <Text style={styles.completed}>Sudah dibayar</Text>
          ) : (
            <AnimatedPressable accessibilityRole="button" onPress={() => onCancel(order)} style={[styles.action, styles.cancel]}>
              <Text style={styles.cancelText}>Batal</Text>
            </AnimatedPressable>
          )}
        </View>
      )}
      {order.status === 'proses' && (
        <AnimatedPressable accessibilityRole="button" onPress={() => onFinish(order)} style={[styles.action, styles.primary]}>
          <Text style={styles.primaryText}>Selesai Cuci</Text>
        </AnimatedPressable>
      )}
      {(order.status === 'selesai' || order.status === 'paid') && (
        order.paid
          ? <Text style={styles.completed}>Lunas</Text>
          : onPay
            ? <AnimatedPressable accessibilityRole="button" onPress={() => onPay(order)} style={[styles.action, styles.primary]}>
                <Text style={styles.primaryText}>Bayar</Text>
              </AnimatedPressable>
            : <Text style={styles.completed}>Selesai</Text>
      )}
    </View>
  );
});

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 8,
      padding: 16,
      gap: 9,
    },
    topLine: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    queue: { color: colors.ink, fontSize: 20, fontWeight: '800' },
    badge: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4 },
    badgeText: { fontSize: 12, fontWeight: '800' },
    offlineBadge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.warningSoft },
    offlineBadgeText: { color: colors.warningDark, fontSize: 11, fontWeight: '800' },
    details: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    plate: { color: colors.ink, fontSize: 16, fontWeight: '800' },
    vehicle: { borderRadius: 3, paddingHorizontal: 8, paddingVertical: 4 },
    motor: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
    car: { backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line },
    vehicleText: { color: colors.muted, fontWeight: '700', fontSize: 11 },
    package: { color: colors.muted, fontSize: 14, fontWeight: '600' },
    time: { color: colors.muted, fontSize: 12 },
    actions: { flexDirection: 'row', gap: 9, marginTop: 4 },
    action: { minHeight: 44, flex: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 5, paddingHorizontal: 12 },
    primary: { backgroundColor: colors.brand },
    primaryText: { color: colors.onBrand, fontWeight: '800' },
    cancel: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.dangerSoft },
    cancelText: { color: colors.danger, fontWeight: '800' },
    completed: { color: colors.successDark, fontWeight: '800', marginTop: 3 },
    syncErrorBox: { backgroundColor: colors.dangerSoft, borderRadius: 5, padding: 10, gap: 8 },
    syncErrorText: { color: colors.dangerDark, fontSize: 12, lineHeight: 17 },
    discardButton: { minHeight: 38, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.danger, borderRadius: 5, paddingHorizontal: 12 },
    discardText: { color: colors.dangerDark, fontWeight: '800', fontSize: 12 },
  });
}
