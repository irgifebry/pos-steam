import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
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

const ItemSeparator = () => <View style={{ height: 10 }} />;

export function AntreanScreen() {
  const { user, activeOutlet } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionFlag();
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const { notify, dialog } = useNoticeDialog();
  const loadingRef = useRef<Promise<void> | null>(null);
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
  const [cancelError, setCancelError] = useState('');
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
    // Cegah request bertumpuk saat polling lebih lambat dari intervalnya;
    // pemanggil (mis. pull-to-refresh) menunggu request yang sedang berjalan.
    if (loadingRef.current) return loadingRef.current;
    const run = (async () => {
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
          // Sama dengan ringkasan /api/board: total = menunggu + proses + selesai.
          const menunggu = list.filter((order) => order.status === 'menunggu').length;
          const proses = list.filter((order) => order.status === 'proses').length;
          const selesai = list.filter((order) => order.status === 'selesai').length;
          setCounts({ menunggu, proses, selesai, total: menunggu + proses + selesai });
          setError('');
        } catch (fallbackCause) {
          setError(fallbackCause instanceof Error ? fallbackCause.message : cause instanceof Error ? cause.message : 'Gagal memuat antrean.');
        }
      } finally {
        setLoading(false);
      }
    })();
    loadingRef.current = run;
    try {
      await run;
    } finally {
      // Hanya lepas slot bila tidak ada request baru yang mengambil alih.
      if (loadingRef.current === run) loadingRef.current = null;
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
      // Tunggu polling yang sedang berjalan dulu agar refresh benar-benar
      // mengambil data baru, bukan menumpang request lama.
      const pending = loadingRef.current;
      if (pending) {
        await pending;
        if (loadingRef.current === pending) loadingRef.current = null;
      }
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
  }, [loadOrders, refreshOffline]);

  // Polling berhenti saat aplikasi di background; daftar dimuat ulang saat kembali aktif.
  const appStateRef = useRef(AppState.currentState);
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      const wasBackground = appStateRef.current !== 'active';
      appStateRef.current = next;
      if (next === 'active' && wasBackground) void loadOrders();
    });
    return () => subscription.remove();
  }, [loadOrders]);

  // Polling, daftar bank, dan sinkronisasi outbox hanya saat tab terlihat.
  // Filter tidak menjadi dependensi: tap chip tidak me-restart polling/bank/outbox.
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
      const timer = setInterval(() => {
        if (appStateRef.current === 'active') void loadOrders();
      }, 10_000);
      return () => clearInterval(timer);
    }, [loadOrders, refreshOffline, syncPending]),
  );

  // Riwayat hanya relevan untuk tab Selesai/Dibatalkan dan dimuat terpisah.
  useFocusEffect(
    useCallback(() => {
      if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') void loadHistory();
    }, [activeStatus, loadHistory]),
  );

  const offlineViews = useMemo(
    () =>
      offlineOrders
        .filter((order) => isOwnedBy(order, offlineOwner) && !order.serverOrderId)
        .map(toOrderView),
    [offlineOrders, offlineOwner],
  );

  // Order offline ikut dihitung di ringkasan agar angka sama dengan daftar.
  const displayCounts = useMemo(() => {
    const pending = offlineViews.filter((order) => order.status === 'menunggu' || order.status === 'proses');
    return {
      menunggu: counts.menunggu + pending.filter((order) => order.status === 'menunggu').length,
      proses: counts.proses + pending.filter((order) => order.status === 'proses').length,
      selesai: counts.selesai,
      total: counts.total + pending.length,
    };
  }, [counts, offlineViews]);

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

  const discardFailedOrder = useCallback(async (order: Order) => {
    const local = offlineOrders.find((item) => item.clientId === order.id);
    await discardOfflineOrder(order.id, local?.serverOrderId);
    await refreshOffline();
  }, [offlineOrders, refreshOffline]);

  const runStatus = useCallback(async (order: Order, status: Extract<OrderStatus, 'proses' | 'selesai'>) => {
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
      if (status === 'selesai') {
        setDoneNotice(order.paid
          ? `Antrean ${order.queueNo} selesai dan lunas.`
          : `Antrean ${order.queueNo} selesai, menunggu pembayaran.`);
      }
      void loadOrders();
      if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') void loadHistory();
    } catch (cause) {
      void loadOrders();
      notify({ title: 'Gagal memperbarui antrean', message: cause instanceof Error ? cause.message : 'Silakan coba lagi.' });
    }
  }, [activeStatus, loadHistory, loadOrders, notify, refreshOffline, syncPending]);

  const cancelOrder = async () => {
    if (!cancelTarget || !cancelReason.trim()) return;
    setSaving(true);
    setCancelError('');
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
      // Error tampil di dalam modal batal: NoticeDialog tidak boleh menumpuk Modal.
      setCancelError(cause instanceof Error ? cause.message : 'Gagal membatalkan pesanan. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  const handleStart = useCallback((order: Order) => {
    // Order yang sudah dibayar (atau total 0) tidak boleh membuka modal bayar lagi.
    if (order.paid || order.grandTotal <= 0) {
      void runStatus(order, 'proses');
      return;
    }
    setStartAfterPay(true);
    setPayTarget(order);
  }, [runStatus]);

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
        // Dilempar agar PaymentModal menampilkan error di dalam modalnya sendiri.
        throw new Error('Pembayaran tidak dapat disimpan di perangkat.');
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
      if (paid) {
        // Pembayaran sudah tersimpan: tutup modal dan beri tahu lewat toast inline.
        setDoneNotice('Pembayaran berhasil, tetapi gagal memulai cuci. Tekan Mulai Cuci lagi.');
        setPayTarget(null);
        setStartAfterPay(false);
      } else {
        void loadOrders();
        // Dilempar agar PaymentModal menampilkan error di dalam modalnya sendiri.
        throw new Error(cause instanceof Error ? cause.message : 'Pembayaran gagal. Silakan coba lagi.');
      }
    } finally {
      if (paid) {
        void loadOrders();
        if (activeStatus === 'selesai' || activeStatus === 'dibatalkan') void loadHistory();
      }
    }
  };

  const openCancel = useCallback((order: Order) => {
    setCancelTarget(order);
    setCancelReason('');
    setCancelError('');
  }, []);
  const handlePay = useCallback((order: Order) => setPayTarget(order), []);
  const handleFinish = useCallback((order: Order) => { void runStatus(order, 'selesai'); }, [runStatus]);
  const handleDiscard = useCallback((order: Order) => { void discardFailedOrder(order); }, [discardFailedOrder]);
  const renderItem = useCallback(({ item }: { item: Order }) => (
    <QueueCard
      order={item}
      onStart={handleStart}
      onFinish={handleFinish}
      onCancel={openCancel}
      onPay={handlePay}
      onDiscard={handleDiscard}
    />
  ), [handleStart, handleFinish, openCancel, handlePay, handleDiscard]);

  return (
    <Animated.View entering={reducedMotion ? SCREEN_FADE : SCREEN_ENTER} style={styles.screen}>
      {!!doneNotice && (
        <Animated.View entering={reducedMotion ? SCREEN_FADE : TOAST_ENTER} exiting={reducedMotion ? undefined : TOAST_EXIT} style={styles.toastWrap}>
          <Pressable accessibilityRole="button" onPress={() => setDoneNotice('')} style={styles.toast}>
            <Text style={styles.toastText}>{doneNotice}</Text>
          </Pressable>
        </Animated.View>
      )}
      <FlatList
        contentInsetAdjustmentBehavior="never"
        data={filtered}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        ItemSeparatorComponent={ItemSeparator}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.heading}>
              <View>
                <Text style={styles.eyebrow}>PEMANTAUAN</Text>
                <Text style={styles.title}>Papan Antrean</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Muat ulang antrean"
                accessibilityState={{ busy: refreshing }}
                onPress={() => void refresh()}
                style={styles.refresh}
              >
                <Text style={styles.refreshText}>Muat ulang</Text>
              </Pressable>
            </View>
            <View style={styles.summary}>
              <View style={styles.stat}>
                <Text style={[styles.summaryValue, styles.waitingValue]}>{displayCounts.menunggu}</Text>
                <Text style={styles.summaryLabel}>Menunggu</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={[styles.summaryValue, styles.processValue]}>{displayCounts.proses}</Text>
                <Text style={styles.summaryLabel}>Diproses</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={[styles.summaryValue, styles.doneValue]}>{displayCounts.selesai}</Text>
                <Text style={styles.summaryLabel}>Selesai</Text>
              </View>
              <View style={styles.statDivider} />
              <View style={styles.stat}>
                <Text style={styles.summaryValue}>{displayCounts.total}</Text>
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
                  accessibilityRole="button"
                  accessibilityState={{ selected: activeStatus === item.status }}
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
                  accessibilityRole="button"
                  accessibilityState={{ selected: vehicleType === item.type }}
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
                <Pressable accessibilityRole="button" onPress={() => { setLoading(true); void loadOrders(); }}>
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
                  if (error) { setLoading(true); void loadOrders(); }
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
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.backdrop, { paddingBottom: 20 + insets.bottom }]}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Batalkan pesanan?</Text>
            <Text style={styles.modalDescription}>Masukkan alasan pembatalan untuk antrean {cancelTarget?.queueNo}.</Text>
            <TextInput
              accessibilityLabel="Alasan pembatalan"
              autoFocus
              multiline
              value={cancelReason}
              onChangeText={(value) => { setCancelReason(value); if (cancelError) setCancelError(''); }}
              placeholder="Alasan pembatalan" placeholderTextColor={colors.muted}
              style={styles.reasonInput}
            />
            {!!cancelError && <Text accessibilityRole="alert" style={styles.errorText}>{cancelError}</Text>}
            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                disabled={saving}
                onPress={() => setCancelTarget(null)}
                style={styles.modalSecondary}
              >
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
        </KeyboardAvoidingView>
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
      minHeight: 44,
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
      borderRadius: 10,
      paddingHorizontal: 13,
      paddingVertical: 7,
    },
    tabActive: { backgroundColor: colors.brand, borderColor: colors.brand },
    tabText: { color: colors.muted, fontSize: 12, fontWeight: '700' },
    tabTextActive: { color: colors.onBrand },
    vehicleRow: { gap: 7 },
    vehicleTab: {
      minHeight: 44,
      justifyContent: 'center',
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
    emptyCtaText: { color: colors.onBrand, fontWeight: '800', fontSize: 13 },
    toastWrap: { position: 'absolute', top: 8, start: 16, end: 16, zIndex: 10 },
    toast: { backgroundColor: colors.successSoft, borderWidth: 1, borderColor: colors.success, borderRadius: 5, paddingHorizontal: 12, paddingVertical: 10 },
    toastText: { color: colors.successDark, fontWeight: '800', fontSize: 13 },
    backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: 20 },
    modalCard: { backgroundColor: colors.surface, borderRadius: 9, padding: 20, gap: 13, borderWidth: 1, borderColor: colors.line },
    modalTitle: { color: colors.ink, fontSize: 20, fontWeight: '800' },
    modalDescription: { color: colors.muted, lineHeight: 20 },
    reasonInput: { minHeight: 88, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 6, padding: 12, textAlignVertical: 'top', color: colors.ink },
    modalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9 },
    modalSecondary: { justifyContent: 'center', paddingHorizontal: 13, minHeight: 44 },
    modalSecondaryText: { color: colors.muted, fontWeight: '700' },
    modalPrimary: { minHeight: 44, backgroundColor: colors.dangerDark, borderRadius: 5, paddingHorizontal: 13, justifyContent: 'center', alignItems: 'center' },
    modalPrimaryText: { color: '#fff', fontWeight: '800' },
    disabled: { opacity: 0.55 },
  });
}
