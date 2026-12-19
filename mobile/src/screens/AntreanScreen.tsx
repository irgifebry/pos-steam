import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { EASE_OUT, useReducedMotionFlag } from '../lib/motion';

const SCREEN_ENTER = FadeInDown.duration(260).easing(EASE_OUT);
const SCREEN_FADE = FadeIn.duration(180);
const TOAST_ENTER = FadeInDown.duration(220).easing(EASE_OUT);
const TOAST_EXIT = FadeOutUp.duration(180).easing(EASE_OUT);
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { useNoticeDialog } from '../components/NoticeDialog';
import { floatingTabBarClearance, type MainTabParamList } from '../navigation/types';
import { NavbarTouchBlocker } from '../components/NavbarTouchBlocker';
import { QueueCard } from '../components/QueueCard';
import { PaymentModal } from '../components/PaymentModal';
import { useAuth } from '../context/AuthContext';
import { api } from '../lib/api';
import { getCachedData, setCachedData } from '../lib/data-cache';
import { isOwnedBy, listOfflineOrders, type OfflineOrder } from '../lib/offline';
import {
  discardOfflineOrder,
  flushOutbox,
  queueOfflinePayment,
  queueOfflineStatus,
  toOrderView,
} from '../lib/sync';
import type { Bank, Order, OrderPaymentInput, OrderStatus, VehicleType } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palettes';

const tabs: { label: string; status?: OrderStatus }[] = [
  { label: 'Semua' },
  { label: 'Menunggu', status: 'menunggu' },
  { label: 'Proses', status: 'proses' },
  { label: 'Selesai', status: 'selesai' },
  { label: 'Dibatalkan', status: 'dibatalkan' },
];

const vehicles: { label: string; type?: VehicleType }[] = [
  { label: 'Semua Kendaraan' },
  { label: 'Motor', type: 'motor' },
  { label: 'Mobil', type: 'mobil' },
];

export function AntreanScreen() {
  const { user, activeOutlet } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionFlag();
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const { notify, dialog } = useNoticeDialog();
  const loadingRef = useRef(false);
  const [doneNotice, setDoneNotice] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [offlineOrders, setOfflineOrders] = useState<OfflineOrder[]>([]);
  // Board API sengaja hanya mengembalikan antrean aktif. Order batal dan lunas
  // diambil terpisah agar tab "Dibatalkan" / "Selesai" tidak selalu kosong.
  const [cancelledOrders, setCancelledOrders] = useState<Order[]>([]);
  const [finishedOrders, setFinishedOrders] = useState<Order[]>([]);
  const [counts, setCounts] = useState({ menunggu: 0, proses: 0, selesai: 0, total: 0 });
  const [activeStatus, setActiveStatus] = useState<OrderStatus | undefined>(undefined);
  const [vehicleType, setVehicleType] = useState<VehicleType | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [cancelTarget, setCancelTarget] = useState<Order | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [payTarget, setPayTarget] = useState<Order | null>(null);
  const [startAfterPay, setStartAfterPay] = useState(false);
  const [banks, setBanks] = useState<Bank[]>([]);

  useEffect(() => {
    if (!doneNotice) return;
    const timer = setTimeout(() => setDoneNotice(''), 3500);
    return () => clearTimeout(timer);
  }, [doneNotice]);

  const historyRef = useRef(false);

  // Jalur cepat: hanya papan antrean aktif. Daftar lengkap (sampai 500 order
  // terhidrasi) hanya dimuat saat tab Selesai/Dibatalkan dibuka (loadHistory)
  // atau saat board gagal.
  const loadOrders = useCallback(async () => {
    // Cegah request bertumpuk saat polling lebih lambat dari intervalnya.
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      const board = await api.board();
      setOrders(board.orders);
      setCounts({
        menunggu: board.summary.menunggu,
        proses: board.summary.proses,
        selesai: board.summary.selesai,
        total: board.summary.total,
      });
      setError('');
    } catch (cause) {
      try {
        const list = await api.orders.list({ includePaid: true });
        setOrders(list.filter((order) => order.status !== 'dibatalkan' && order.status !== 'paid' && order.status !== 'selesai'));
        setCancelledOrders(list.filter((order) => order.status === 'dibatalkan'));
        setFinishedOrders(list.filter((order) => order.status === 'selesai' || order.status === 'paid'));
        setCounts({
          menunggu: list.filter((order) => order.status === 'menunggu').length,
          proses: list.filter((order) => order.status === 'proses').length,
          selesai: list.filter((order) => order.status === 'selesai' || order.status === 'paid').length,
          total: list.filter((order) => order.status !== 'dibatalkan' && order.status !== 'paid').length,
        });
        setError('');
      } catch (fallbackCause) {
        setError(fallbackCause instanceof Error ? fallbackCause.message : cause instanceof Error ? cause.message : 'Gagal memuat antrean.');
      }
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    if (historyRef.current) return;
    historyRef.current = true;
    try {
      const allOrders = await api.orders.list({ includePaid: true });
      setCancelledOrders(allOrders.filter((order) => order.status === 'dibatalkan'));
      setFinishedOrders(allOrders.filter((order) => order.status === 'selesai' || order.status === 'paid'));
    } catch {
      // Papan aktif tetap dapat dipakai walau riwayat gagal dimuat.
    } finally {
      historyRef.current = false;
    }
  }, []);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadOrders();
      if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') {
        await loadHistory();
      }
    } finally {
      setRefreshing(false);
    }
  }, [loadOrders, loadHistory, activeStatus]);

  // Order offline milik user sesi ini saja yang boleh tampil (dan outletnya
  // bila order mencatat outlet); milik user lain / item lama tanpa pemilik
  // tidak pernah dirender walau masih ada di storage.
  const offlineOwner = useMemo(
    () => ({ userId: user?.id ?? null, outletId: activeOutlet?.id ?? user?.outletId ?? null }),
    [user?.id, user?.outletId, activeOutlet?.id],
  );
  const refreshOffline = useCallback(async () => {
    const orders = await listOfflineOrders();
    setOfflineOrders(orders.filter((order) => isOwnedBy(order, offlineOwner)));
  }, [offlineOwner]);

  const syncPending = useCallback(async () => {
    await flushOutbox();
    await refreshOffline();
    await loadOrders();
    if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') {
      await loadHistory();
    }
  }, [loadOrders, refreshOffline, loadHistory, activeStatus]);

  // Polling, daftar bank, dan sinkronisasi outbox hanya saat tab terlihat.
  useFocusEffect(
    useCallback(() => {
      void loadOrders();
      void refreshOffline();
      void syncPending();
      void (async () => {
        const cached = await getCachedData<Bank[]>('banks');
        if (cached && Array.isArray(cached)) setBanks(cached);
        try {
          const fresh = await api.banks.list();
          setBanks(fresh);
          await setCachedData('banks', fresh);
        } catch {
          if (!cached) setBanks([]);
        }
      })();
      const timer = setInterval(() => void loadOrders(), 10_000);
      return () => clearInterval(timer);
    }, [loadOrders, refreshOffline, syncPending]),
  );

  const offlineViews = useMemo(
    () =>
      offlineOrders
        .filter((order) => isOwnedBy(order, offlineOwner) && !order.serverOrderId)
        .map(toOrderView),
    [offlineOrders, offlineOwner],
  );

  const filtered = useMemo(() => {
    const matchesVehicle = (order: Order) => !vehicleType || order.vehicleType === vehicleType;
    const pending = offlineViews
      .filter((order) => {
        if (activeStatus === 'dibatalkan') return false;
        if (activeStatus === 'selesai') {
          return order.status === 'selesai' || order.status === 'paid';
        }
        if (activeStatus) return order.status === activeStatus;
        return true;
      })
      .filter(matchesVehicle);

    const source =
      activeStatus === 'dibatalkan' ? cancelledOrders
        : activeStatus === 'selesai' ? finishedOrders
          : orders;
    return [...pending, ...source.filter(matchesVehicle)];
  }, [orders, cancelledOrders, finishedOrders, activeStatus, vehicleType, offlineViews]);

  const discardFailedOrder = async (order: Order) => {
    const local = offlineOrders.find((item) => item.clientId === order.id);
    await discardOfflineOrder(order.id, local?.serverOrderId);
    await refreshOffline();
  };

  const runStatus = async (order: Order, status: Extract<OrderStatus, 'proses' | 'selesai'>) => {
    try {
      if (order.offline) {
        await queueOfflineStatus(order.id, status);
        await refreshOffline();
        void syncPending();
        if (status === 'selesai') setDoneNotice(`Antrean ${order.queueNo} selesai (menunggu sinkron).`);
        return;
      }
      // Update optimistis: kartu langsung berubah, reload berjalan di latar.
      const optimisticStatus = status === 'selesai' && order.paid ? 'paid' : status;
      setOrders((current) =>
        current.map((item) =>
          item.id === order.id
            ? {
                ...item,
                status: optimisticStatus,
                startedAt: status === 'proses' ? item.startedAt ?? new Date().toISOString() : item.startedAt,
                finishedAt: status === 'selesai' ? new Date().toISOString() : item.finishedAt,
              }
            : item,
        ),
      );
      await api.orders.setStatus(order.id, status);
      if (status === 'selesai') setDoneNotice(`Antrean ${order.queueNo} selesai dan lunas.`);
      void loadOrders();
      if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') void loadHistory();
    } catch (cause) {
      void loadOrders();
      notify({ title: 'Gagal memperbarui antrean', message: cause instanceof Error ? cause.message : 'Silakan coba lagi.' });
    }
  };

  const cancelOrder = async () => {
    if (!cancelTarget || !cancelReason.trim()) return;
    setSaving(true);
    try {
      if (cancelTarget.offline) {
        const local = offlineOrders.find((order) => order.clientId === cancelTarget.id);
        if (local?.serverOrderId) {
          await api.orders.cancel(local.serverOrderId, { reason: cancelReason.trim() });
        }
        await discardOfflineOrder(cancelTarget.id, local?.serverOrderId);
        await refreshOffline();
        void loadOrders();
      } else {
        await api.orders.cancel(cancelTarget.id, { reason: cancelReason.trim() });
        void loadOrders();
        if (activeStatus === 'dibatalkan') void loadHistory();
      }
      setCancelTarget(null);
      setCancelReason('');
    } catch (cause) {
      notify({ title: 'Gagal membatalkan pesanan', message: cause instanceof Error ? cause.message : 'Silakan coba lagi.' });
    } finally {
      setSaving(false);
    }
  };

  const handleStart = (order: Order) => {
    // Order yang sudah dibayar (atau total 0) tidak boleh membuka modal bayar lagi.
    if (order.paid || order.grandTotal <= 0) {
      void runStatus(order, 'proses');
      return;
    }
    setStartAfterPay(true);
    setPayTarget(order);
  };

  const payOrder = async (payment: OrderPaymentInput) => {
    if (!payTarget) return;
    if (payTarget.offline) {
      try {
        await queueOfflinePayment(payTarget.id, payment);
        if (startAfterPay) await queueOfflineStatus(payTarget.id, 'proses');
        setPayTarget(null);
        setStartAfterPay(false);
        await refreshOffline();
        void syncPending();
      } catch {
        notify({ title: 'Pembayaran gagal', message: 'Pembayaran tidak dapat disimpan di perangkat.' });
      }
      return;
    }
    let paid = false;
    const target = payTarget;
    try {
      await api.orders.pay(target.id, payment);
      paid = true;
      // Update optimistis segera setelah pembayaran tercatat server.
      const tender = payment.method === 'tunai' ? payment.cashReceived ?? target.grandTotal : null;
      setOrders((current) =>
        current.map((item) =>
          item.id === target.id
            ? {
                ...item,
                paid: true,
                payment: item.payment ?? {
                  id: 'pending',
                  method: payment.method,
                  amount: target.grandTotal,
                  tender,
                  changeAmount: tender != null ? tender - target.grandTotal : null,
                  bank: null,
                  referenceNo: payment.referenceNo ?? null,
                  verifiedAt: new Date().toISOString(),
                },
                status: startAfterPay ? 'proses' : item.status === 'selesai' ? 'paid' : item.status,
                startedAt: startAfterPay ? item.startedAt ?? new Date().toISOString() : item.startedAt,
              }
            : item,
        ),
      );
      if (startAfterPay) await api.orders.setStatus(target.id, 'proses');
      setPayTarget(null);
      setStartAfterPay(false);
    } catch (cause) {
      notify({
        title: paid ? 'Pembayaran tersimpan' : 'Pembayaran gagal',
        message: paid
          ? 'Pembayaran berhasil, tetapi gagal memulai cuci. Tekan Mulai Cuci lagi.'
          : cause instanceof Error ? cause.message : 'Silakan coba lagi.',
      });
      if (paid) {
        setPayTarget(null);
        setStartAfterPay(false);
      } else {
        void loadOrders();
      }
    } finally {
      if (paid) {
        void loadOrders();
        if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') void loadHistory();
      }
    }
  };

  return (
    <Animated.View entering={reducedMotion ? SCREEN_FADE : SCREEN_ENTER} style={styles.screen}>
      {!!doneNotice && (
        <Animated.View entering={reducedMotion ? SCREEN_FADE : TOAST_ENTER} exiting={reducedMotion ? undefined : TOAST_EXIT}>
          <Pressable accessibilityRole="button" onPress={() => setDoneNotice('')} style={styles.toast}>
            <Text style={styles.toastText}>{doneNotice}</Text>
          </Pressable>
        </Animated.View>
      )}
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={({ item }) => (
          <QueueCard
            order={item}
            onStart={handleStart}
            onFinish={(order) => void runStatus(order, 'selesai')}
            onCancel={(order) => {
              setCancelTarget(order);
              setCancelReason('');
            }}
            onPay={(order) => setPayTarget(order)}
            onDiscard={(order) => void discardFailedOrder(order)}
          />
        )}
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.heading}>
              <View>
                <Text style={styles.eyebrow}>PEMANTAUAN</Text>
                <Text style={styles.title}>Papan Antrean</Text>
              </View>
              <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.refresh}>
                <Text style={styles.refreshText}>Muat ulang</Text>
              </Pressable>
            </View>
            <View style={styles.summary}>
              <View style={styles.stat}>
                <Text style={[styles.summaryValue, styles.waitingValue]}>{counts.menunggu}</Text>
                <Text style={styles.summaryLabel}>Menunggu</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={[styles.summaryValue, styles.processValue]}>{counts.proses}</Text>
                <Text style={styles.summaryLabel}>Diproses</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={[styles.summaryValue, styles.doneValue]}>{counts.selesai}</Text>
                <Text style={styles.summaryLabel}>Selesai</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.summaryValue}>{counts.total}</Text>
                <Text style={styles.summaryLabel}>Total antrean</Text>
              </View>
            </View>
            {offlineOrders.length > 0 && (
              <View style={styles.pendingBox}>
                <Text style={styles.pendingText}>
                  {offlineOrders.length} transaksi belum tersinkron. Akan dikirim otomatis saat online.
                </Text>
              </View>
            )}
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={tabs}
              keyExtractor={(item) => item.label}
              contentContainerStyle={styles.tabRow}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => {
                    setActiveStatus(item.status);
                    if (item.status === 'selesai' || item.status === 'dibatalkan') {
                      void loadHistory();
                    }
                  }}
                  style={[styles.tab, activeStatus === item.status && styles.tabActive]}
                >
                  <Text style={[styles.tabText, activeStatus === item.status && styles.tabTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              )}
            />
            <FlatList
              horizontal
              showsHorizontalScrollIndicator={false}
              data={vehicles}
              keyExtractor={(item) => item.label}
              contentContainerStyle={styles.vehicleRow}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => setVehicleType(item.type)}
                  style={[styles.vehicleTab, vehicleType === item.type && styles.vehicleActive]}
                >
                  <Text style={[styles.vehicleText, vehicleType === item.type && styles.vehicleTextActive]}>
                    {item.label}
                  </Text>
                </Pressable>
              )}
            />
            {!!error && (
              <View style={styles.errorBox}>
                <Text accessibilityRole="alert" style={styles.errorText}>
                  {error}
                </Text>
                <Pressable onPress={() => void loadOrders()}>
                  <Text style={styles.retry}>Coba lagi</Text>
                </Pressable>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <ActivityIndicator style={styles.loading} color={colors.brand} />
          ) : (
            <View style={styles.empty}>
              <Text style={styles.emptyTitle}>
                {error
                  ? 'Antrean belum dapat dimuat'
                  : activeStatus === 'dibatalkan' ? 'Tidak ada antrean dibatalkan'
                    : activeStatus === 'selesai' ? 'Tidak ada antrean selesai'
                      : 'Tidak ada antrean'}
              </Text>
              <Text style={styles.emptyText}>
                {error
                  ? 'Periksa koneksi lalu coba lagi.'
                  : activeStatus === 'dibatalkan'
                    ? 'Belum ada pesanan yang dibatalkan hari ini.'
                    : activeStatus === 'selesai'
                      ? 'Belum ada pesanan yang selesai hari ini.'
                      : 'Belum ada pesanan yang sesuai filter.'}
              </Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  if (error) void loadOrders();
                  else if (activeStatus === 'dibatalkan' || activeStatus === 'selesai') setActiveStatus(undefined);
                  else navigation.navigate('Kasir');
                }}
                style={styles.emptyCta}
              >
                <Text style={styles.emptyCtaText}>
                  {error
                    ? 'Coba lagi'
                    : activeStatus === 'dibatalkan' || activeStatus === 'selesai'
                      ? 'Lihat semua antrean'
                      : 'Buat antrean'}
                </Text>
              </Pressable>
            </View>
          )
        }
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.brand} />}
        contentContainerStyle={[styles.listContent, { paddingBottom: floatingTabBarClearance(insets.bottom) }]}
      />
      <Modal visible={Boolean(cancelTarget)} transparent animationType="fade" onRequestClose={() => { if (!saving) setCancelTarget(null); }}>
        <View style={[styles.backdrop, { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Batalkan pesanan?</Text>
            <Text style={styles.modalDescription}>Masukkan alasan pembatalan untuk antrean {cancelTarget?.queueNo}.</Text>
            <TextInput
              accessibilityLabel="Alasan pembatalan"
              autoFocus
              multiline
              value={cancelReason}
              onChangeText={setCancelReason}
              placeholder="Alasan pembatalan" placeholderTextColor={colors.lightMuted}
              style={styles.reasonInput}
            />
            <View style={styles.modalActions}>
              <Pressable disabled={saving} onPress={() => setCancelTarget(null)} style={styles.modalSecondary}>
                <Text style={styles.modalSecondaryText}>Kembali</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                disabled={saving || !cancelReason.trim()}
                onPress={() => void cancelOrder()}
                style={[styles.modalPrimary, (saving || !cancelReason.trim()) && styles.disabled]}
              >
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.modalPrimaryText}>Batalkan pesanan</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <PaymentModal
        key={payTarget?.id ?? 'closed'}
        visible={Boolean(payTarget)}
        total={payTarget ? (payTarget.grandTotal ?? payTarget.total ?? 0) : 0}
        banks={banks}
        onClose={() => { setPayTarget(null); setStartAfterPay(false); }}
        onSubmit={payOrder}
      />
      <NavbarTouchBlocker />
      {dialog}
    </Animated.View>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.bg },
    listContent: { padding: 16, gap: 12, flexGrow: 1 },
    header: { gap: 12, paddingBottom: 4 },
    heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    eyebrow: { color: colors.brandDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
    title: { color: colors.ink, fontSize: 24, fontWeight: '800' },
    refresh: { backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line, borderRadius: 5, paddingHorizontal: 12, paddingVertical: 8 },
    refreshText: { color: colors.brandDark, fontWeight: '800', fontSize: 12 },
    summary: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
      borderRadius: 7,
      paddingVertical: 14,
    },
    stat: { flex: 1, alignItems: 'center', gap: 4 },
    statDivider: { width: 1, height: 30, backgroundColor: colors.line },
    summaryValue: { color: colors.ink, fontSize: 22, fontWeight: '800', fontVariant: ['tabular-nums'] },
    waitingValue: { color: colors.warningDark },
    processValue: { color: colors.brandDark },
    doneValue: { color: colors.successDark },
    summaryLabel: { color: colors.muted, fontSize: 11, fontWeight: '700', textAlign: 'center' },
    tabRow: { gap: 7 },
    tab: {
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      borderRadius: 10,
      paddingHorizontal: 13,
      paddingVertical: 7,
    },
    tabActive: { backgroundColor: colors.brand, borderColor: colors.brand },
    tabText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
    tabTextActive: { color: '#fff' },
    vehicleRow: { gap: 7 },
    vehicleTab: {
      borderRadius: 5,
      paddingHorizontal: 12,
      paddingVertical: 7,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.line,
    },
    vehicleActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
    vehicleText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
    vehicleTextActive: { color: colors.brandDark },
    pendingBox: { backgroundColor: colors.warningSoft, borderRadius: 5, padding: 11 },
    pendingText: { color: colors.warningDark, fontSize: 12, fontWeight: '700', lineHeight: 17 },
    errorBox: { backgroundColor: colors.dangerSoft, borderRadius: 5, padding: 11, gap: 5 },
    errorText: { color: colors.dangerDark, fontSize: 13 },
    retry: { color: colors.brandDark, fontWeight: '800' },
    loading: { marginTop: 35 },
    empty: { alignItems: 'center', padding: 28, gap: 6 },
    emptyTitle: { color: colors.ink, fontWeight: '800', fontSize: 16 },
    emptyText: { color: colors.muted, textAlign: 'center', fontSize: 13 },
    emptyCta: { marginTop: 6, backgroundColor: colors.brand, borderRadius: 5, paddingHorizontal: 16, paddingVertical: 10 },
    emptyCtaText: { color: '#fff', fontWeight: '800', fontSize: 13 },
    toast: { backgroundColor: colors.successSoft, borderWidth: 1, borderColor: colors.success, borderRadius: 5, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10 },
    toastText: { color: colors.successDark, fontWeight: '800', fontSize: 13 },
    backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.52)', justifyContent: 'center', padding: 20 },
    modalCard: { backgroundColor: colors.surface, borderRadius: 9, padding: 20, gap: 13, borderWidth: 1, borderColor: colors.line },
    modalTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
    modalDescription: { color: colors.muted, lineHeight: 20 },
    reasonInput: { minHeight: 88, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 6, padding: 12, textAlignVertical: 'top', color: colors.ink },
    modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9 },
    modalSecondary: { justifyContent: 'center', paddingHorizontal: 13, minHeight: 44 },
    modalSecondaryText: { color: colors.muted, fontWeight: '700' },
    modalPrimary: { minHeight: 44, backgroundColor: colors.danger, borderRadius: 5, paddingHorizontal: 13, justifyContent: 'center', alignItems: 'center' },
    modalPrimaryText: { color: '#fff', fontWeight: '800' },
    disabled: { opacity: 0.55 },
  });
}
