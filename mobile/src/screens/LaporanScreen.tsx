import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Image, Modal, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Banknote, CarFront, Clock3, CreditCard, FileSpreadsheet, FolderOpen, Motorbike, ReceiptText, Share2 } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import RAnimated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { useNoticeDialog } from '../components/NoticeDialog';
import { EASE_OUT, useReducedMotionFlag } from '../lib/motion';
import { floatingTabBarClearance, type MainTabParamList } from '../navigation/types';
import { NavbarTouchBlocker } from '../components/NavbarTouchBlocker';
import { StatCard } from '../components/StatCard';
import { api } from '../lib/api';
import { jakartaDateKey, jakartaTime, rupiah } from '../lib/format';
import { downloadReportExcel, openExportedFile, shareExportedFile, type ExportResult } from '../lib/report-export';
import type { Order } from '../types';
import { useTheme } from '../theme/ThemeContext';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palettes';

const LAPORAN_ENTER = [0, 1, 2, 3, 4].map((index) => FadeInDown.duration(300).delay(index * 60).easing(EASE_OUT));
const FADE_ENTER = FadeIn.duration(180);
// API mengembalikan maksimal 500 transaksi per periode.
const MAX_REPORT_ROWS = 500;
// Daftar transaksi dirender bertahap agar ScrollView tidak memasang ratusan baris sekaligus.
const TRANSACTION_PAGE_SIZE = 50;

type OmzetSummary = {
  totalRevenue?: number;
  totalTransactions?: number;
  items?: Array<{ period: string; revenue: number; count: number; cash: number; transfer: number }>;
};
const isoDay = (date: Date) => date.toISOString().slice(0, 10);
function buildExportRanges(today: string) {
  const [year, month, day] = today.split('-').map(Number);
  const base = new Date(Date.UTC(year, month - 1, day));
  const daysAgo = (count: number) => {
    const copy = new Date(base);
    copy.setUTCDate(copy.getUTCDate() - count);
    return isoDay(copy);
  };
  const weekStart = daysAgo((base.getUTCDay() + 6) % 7);
  const monthStart = `${year}-${String(month).padStart(2, '0')}-01`;
  return [
    { key: 'today', label: 'Hari ini', hint: today, from: today, to: today },
    { key: '7days', label: '7 hari terakhir', hint: `${daysAgo(6)} – ${today}`, from: daysAgo(6), to: today },
    { key: 'week', label: 'Minggu ini', hint: `${weekStart} – ${today}`, from: weekStart, to: today },
    { key: 'month', label: 'Bulan ini', hint: `${monthStart} – ${today}`, from: monthStart, to: today },
  ];
}
const WEEKDAYS = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
const displayDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('id-ID', {
  day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC',
});
const monthName = (date: Date) => new Intl.DateTimeFormat('id-ID', {
  month: 'long', year: 'numeric', timeZone: 'UTC',
}).format(date);
function calendarCells(month: Date): Array<{ iso: string; inMonth: boolean }> {
  const year = month.getUTCFullYear();
  const index = month.getUTCMonth();
  // Grid selalu penuh 7 kolom seperti kalender standar: sel sebelum tanggal 1 dan
  // sesudah akhir bulan diisi tanggal bulan sebelahnya (redup, tidak bisa dipilih).
  const offset = new Date(Date.UTC(year, index, 1)).getUTCDay();
  const total = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  const cells: Array<{ iso: string; inMonth: boolean }> = [];
  for (let i = offset; i > 0; i -= 1) {
    cells.push({ iso: isoDay(new Date(Date.UTC(year, index, 1 - i))), inMonth: false });
  }
  for (let day = 1; day <= total; day += 1) {
    cells.push({ iso: isoDay(new Date(Date.UTC(year, index, day))), inMonth: true });
  }
  for (let extra = 1; cells.length % 7 !== 0; extra += 1) {
    cells.push({ iso: isoDay(new Date(Date.UTC(year, index, total + extra))), inMonth: false });
  }
  return cells;
}
function shiftMonth(month: Date, delta: number): Date {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1));
}
function buildStatusStyle(colors: Palette): Record<string, { label: string; color: string; background: string }> {
  return {
    menunggu: { label: 'Menunggu', color: colors.warningDark, background: colors.warningSoft },
    proses: { label: 'Proses', color: colors.brandDark, background: colors.brandSoft },
    selesai: { label: 'Selesai', color: colors.successDark, background: colors.successSoft },
    paid: { label: 'Lunas', color: colors.successDark, background: colors.successSoft },
    dibatalkan: { label: 'Dibatalkan', color: colors.dangerDark, background: colors.dangerSoft },
  };
}
export function LaporanScreen() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const statusStyle = useMemo(() => buildStatusStyle(colors), [colors]);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionFlag();
  const navigation = useNavigation<BottomTabNavigationProp<MainTabParamList>>();
  const { notify, dialog } = useNoticeDialog();
  const [periodIndex, setPeriodIndex] = useState(0);
  const [omzet, setOmzet] = useState<OmzetSummary | null>(null);
  const [transactions, setTransactions] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [rangeModal, setRangeModal] = useState(false);
  const [resultModal, setResultModal] = useState(false);
  const [exportResult, setExportResult] = useState<ExportResult | null>(null);
  const [rangeError, setRangeError] = useState('');
  const [resultError, setResultError] = useState('');
  const [proofPreview, setProofPreview] = useState<{ uri: string; invoiceNo: string } | null>(null);
  const [error, setError] = useState('');
  // today dihitung ulang saat layar fokus agar laporan tidak basi melewati tengah malam.
  const [today, setToday] = useState(() => jakartaDateKey());
  useFocusEffect(
    useCallback(() => {
      const next = jakartaDateKey();
      setToday((current) => (current === next ? current : next));
    }, []),
  );
  const exportRanges = useMemo(() => buildExportRanges(today), [today]);
  const periodKeys = ['today', 'week', 'month'] as const;
  const periodRange = exportRanges.find((range) => range.key === periodKeys[periodIndex]) ?? exportRanges[0];
  const periodLabel = ['Hari ini', 'Minggu ini', 'Bulan ini'][periodIndex];
  const periodTitle = ['Hari Ini', 'Minggu Ini', 'Bulan Ini'][periodIndex];
  const [customFrom, setCustomFrom] = useState(today);
  const [customTo, setCustomTo] = useState(today);
  const [calendarTarget, setCalendarTarget] = useState<'from' | 'to' | null>(null);
  const [viewMonth, setViewMonth] = useState(() => {
    const [year, month] = today.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, 1));
  });
  const cells = useMemo(() => calendarCells(viewMonth), [viewMonth]);
  const [slideDirection, setSlideDirection] = useState(1);
  const calendarFade = useMemo(() => new Animated.Value(0), []);
  const calendarSlide = useMemo(() => new Animated.Value(0), []);
  // Request terakhir menang: respons lama yang datang terlambat diabaikan.
  const requestIdRef = useRef(0);
  const [visibleCount, setVisibleCount] = useState(TRANSACTION_PAGE_SIZE);

  useEffect(() => {
    if (!calendarTarget) return;
    calendarFade.setValue(0);
    Animated.timing(calendarFade, { toValue: 1, duration: 160, useNativeDriver: false }).start();
  }, [calendarTarget, calendarFade]);

  useEffect(() => {
    calendarSlide.setValue(slideDirection * 28);
    Animated.timing(calendarSlide, { toValue: 0, duration: 150, useNativeDriver: false }).start();
  }, [viewMonth, slideDirection, calendarSlide]);

  // Bulan dari sebuah tanggal ISO (YYYY-MM-DD) sebagai Date UTC hari pertama.
  const monthOf = (iso: string) => {
    const [year, month] = iso.split('-').map(Number);
    return new Date(Date.UTC(year, month - 1, 1));
  };

  function changeMonth(delta: number) {
    // Maju dibatasi sampai bulan hari ini (`today` adaptif, bukan hardcode);
    // mundur bebas ke bulan-bulan sebelumnya.
    if (delta > 0 && shiftMonth(viewMonth, delta) > monthOf(today)) return;
    setSlideDirection(delta);
    setViewMonth((current) => shiftMonth(current, delta));
  }

  const load = useCallback(async () => {
    const requestId = ++requestIdRef.current;
    try {
      const [omzetReport, orders] = await Promise.all([
        api.reports.omzet(periodRange.from, periodRange.to),
        api.orders.list({ from: periodRange.from, to: periodRange.to, includePaid: true }),
      ]);
      // Tap periode cepat bisa membuat respons lama tiba setelah yang baru.
      if (requestId !== requestIdRef.current) return;
      setOmzet(omzetReport as OmzetSummary);
      setTransactions(orders);
      setVisibleCount(TRANSACTION_PAGE_SIZE);
      setError('');
    } catch (cause) {
      if (requestId !== requestIdRef.current) return;
      setError(cause instanceof Error ? cause.message : 'Gagal memuat laporan.');
    } finally {
      if (requestId === requestIdRef.current) setLoading(false);
    }
  }, [periodRange.from, periodRange.to]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  function cyclePeriod() {
    setLoading(true);
    setPeriodIndex((index) => (index + 1) % 3);
  }

  // Setiap kali modal export dibuka/ditutup, mulai fresh: tanggal kembali ke
  // hari ini dan kalender kembali ke bulan ini (tidak melanjutkan pilihan lama).
  function openRangeModal() {
    setRangeError('');
    setCustomFrom(today);
    setCustomTo(today);
    setCalendarTarget(null);
    setViewMonth(monthOf(today));
    setRangeModal(true);
  }

  function closeRangeModal() {
    setRangeModal(false);
    setCalendarTarget(null);
    setViewMonth(monthOf(today));
  }

  async function handleExport(from: string, to: string) {
    if (to < from) {
      // Error ditampilkan di dalam modal range, bukan NoticeDialog bertumpuk.
      setRangeError('Tanggal akhir harus sama atau setelah tanggal awal.');
      return;
    }
    setRangeError('');
    closeRangeModal();
    setExporting(true);
    try {
      setExportResult(await downloadReportExcel('transactions', from, to));
      setResultError('');
      setResultModal(true);
    } catch (cause) {
      notify({ title: 'Gagal mengekspor', message: cause instanceof Error ? cause.message : 'Silakan coba lagi.' });
    } finally {
      setExporting(false);
    }
  }

  // Kalender selalu dibuka di bulan tanggal yang sedang dipilih, bukan bulan sisa
  // dari pembukaan kalender sebelumnya (lihat monthOf di atas).
  function pickDate(iso: string) {
    if (calendarTarget === 'from') {
      setCustomFrom(iso);
      setCustomTo(iso);
      // Kalender tanggal akhir dibuka di bulan hari ini (bukan bulan tanggal
      // awal yang dipilih) agar pemilihan tanggal akhir selalu mulai dari hari ini.
      setViewMonth(monthOf(today));
      setCalendarTarget('to');
    } else if (calendarTarget === 'to') {
      // Tanggal akhir tidak boleh lebih mundur dari tanggal awal (sel-nya
      // sudah dikunci di grid); jaga-jaga tetap tidak memindahkan tanggal awal.
      if (iso >= customFrom) setCustomTo(iso);
      setCalendarTarget(null);
    }
  }

  async function handleOpenFile() {
    if (!exportResult) return;
    try {
      await openExportedFile(exportResult);
    } catch (cause) {
      setResultError(cause instanceof Error ? cause.message : 'Gagal membuka file. Silakan coba lagi.');
    }
  }

  async function handleShareFile() {
    if (!exportResult) return;
    try {
      await shareExportedFile(exportResult);
    } catch (cause) {
      setResultError(cause instanceof Error ? cause.message : 'Gagal membagikan file. Silakan coba lagi.');
    }
  }

  const paidTransactions = useMemo(() => transactions.filter((order) => order.paid), [transactions]);
  const visibleTransactions = useMemo(
    () => paidTransactions.slice(0, visibleCount),
    [paidTransactions, visibleCount],
  );
  const motorCount = useMemo(() => transactions.filter((item) => item.vehicleType === 'motor').length, [transactions]);
  const mobilCount = useMemo(() => transactions.filter((item) => item.vehicleType === 'mobil').length, [transactions]);
  const packageBreakdown = useMemo(() => {
    const counts = new Map<string, number>();
    paidTransactions.forEach((order) => counts.set(order.packageName || 'Paket lain', (counts.get(order.packageName || 'Paket lain') ?? 0) + 1));
    const rows = Array.from(counts, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
    return rows.slice(0, 5).map((row) => ({ ...row, percent: paidTransactions.length ? Math.round(row.count / paidTransactions.length * 100) : 0 }));
  }, [paidTransactions]);
  const revenue = omzet?.totalRevenue ?? 0;
  const transactionCount = omzet?.totalTransactions ?? 0;
  const cash = omzet?.items?.reduce((sum, item) => sum + item.cash, 0) ?? 0;
  const transfer = omzet?.items?.reduce((sum, item) => sum + item.transfer, 0) ?? 0;
  const paymentTotal = cash + transfer;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[styles.content, { paddingBottom: floatingTabBarClearance(insets.bottom) }]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load().finally(() => setRefreshing(false)); }} tintColor={colors.brand} />}
      >
        <RAnimated.View entering={reducedMotion ? FADE_ENTER : LAPORAN_ENTER[0]} style={styles.heading}>
          <View>
            <Text style={styles.eyebrow}>RINGKASAN BISNIS</Text>
            <Text style={styles.title}>Laporan Omzet</Text>
          </View>
          <AnimatedPressable
            accessibilityRole="button"
            accessibilityLabel="Export laporan ke Excel"
            disabled={exporting}
            onPress={openRangeModal}
            style={[styles.exportButton, exporting && styles.exportDisabled]}
          >
            {exporting ? (
              <ActivityIndicator size="small" color={colors.night} />
            ) : (
              <FileSpreadsheet size={16} color={colors.night} />
            )}
            <Text style={styles.exportText}>{exporting ? 'Mengekspor…' : 'Export Excel'}</Text>
          </AnimatedPressable>
        </RAnimated.View>
        <View style={styles.dateRow}>
          <Text style={styles.dateText}>
            {new Date(`${today}T12:00:00+07:00`).toLocaleDateString('id-ID', {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              timeZone: 'Asia/Jakarta',
            })}
          </Text>
          <View style={styles.todayPill}>
            <Clock3 size={14} color={colors.brandDark} />
            <Text style={styles.todayText}>{periodLabel}</Text>
          </View>
        </View>
        {transactions.length >= MAX_REPORT_ROWS ? (
          <View style={styles.warningBox}>
            <Text style={styles.warningText}>
              Data mungkin terpotong: API mengembalikan maksimal 500 transaksi per periode.
              Persempit rentang tanggal agar laporan lengkap.
            </Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.errorBox}>
            <Text accessibilityRole="alert" style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => void load()}><Text style={styles.retry}>Coba lagi</Text></Pressable>
          </View>
        ) : null}
        {loading && !omzet ? (
          <ActivityIndicator style={styles.loading} size="large" color={colors.brand} />
        ) : (
          <>
            <RAnimated.View entering={reducedMotion ? FADE_ENTER : LAPORAN_ENTER[1]} style={styles.metricGrid}>
              <StatCard title={`Total Omzet ${periodTitle}`} value={rupiah(revenue)} subtitle="Transaksi lunas · ketuk ganti periode" icon={Banknote} accentColor={colors.brandDark} onPress={cyclePeriod} />
              <StatCard title="Jumlah Transaksi" value={transactionCount} subtitle="Transaksi lunas" icon={ReceiptText} accentColor={colors.brand} />
              <StatCard title="Total Motor" value={motorCount} subtitle="Kendaraan periode ini" icon={Motorbike} accentColor={colors.brand} />
              <StatCard title="Total Mobil" value={mobilCount} subtitle="Kendaraan periode ini" icon={CarFront} accentColor={colors.brandDark} />
            </RAnimated.View>
            <RAnimated.View entering={reducedMotion ? FADE_ENTER : LAPORAN_ENTER[2]} style={styles.section}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Metode Pembayaran</Text>
                <CreditCard size={18} color={colors.brandDark} />
              </View>
              {[
                { label: 'Tunai', amount: cash, icon: Banknote, color: colors.brandDark },
                { label: 'Transfer', amount: transfer, icon: CreditCard, color: colors.brand },
              ].map(({ label, amount, icon: Icon, color }) => {
                const percent = paymentTotal ? Math.round((amount / paymentTotal) * 100) : 0;
                return (
                  <View key={label} style={styles.paymentRow}>
                    <View style={styles.paymentMeta}>
                      <View style={[styles.paymentIcon, { backgroundColor: `${color}18` }]}>
                        <Icon size={17} color={color} />
                      </View>
                      <View style={styles.flex}>
                        <Text style={styles.paymentName}>{label}</Text>
                        <Text style={styles.muted}>{percent}% dari omzet</Text>
                      </View>
                      <Text style={styles.paymentAmount}>{rupiah(amount)}</Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View style={[styles.progressFill, { width: `${percent}%`, backgroundColor: color }]} />
                    </View>
                  </View>
                );
              })}
              {!paymentTotal && !loading ? <Text style={styles.muted}>Belum ada pembayaran hari ini.</Text> : null}
            </RAnimated.View>
            <RAnimated.View entering={reducedMotion ? FADE_ENTER : LAPORAN_ENTER[3]} style={styles.section}>
              <Text style={styles.sectionTitle}>Paket Terlaris</Text>
              {packageBreakdown.length ? (
                packageBreakdown.map((row, index) => (
                  <View key={row.name} style={styles.packageRow}>
                    <Text style={styles.rank}>{String(index + 1).padStart(2, '0')}</Text>
                    <View style={styles.flex}>
                      <View style={styles.packageMeta}>
                        <Text numberOfLines={1} style={styles.packageName}>{row.name}</Text>
                        <Text style={styles.packageCount}>{row.count} transaksi</Text>
                      </View>
                      <View style={styles.progressTrack}>
                        <View style={[styles.progressFill, styles.packageFill, { width: `${row.percent}%` }]} />
                      </View>
                    </View>
                    <Text style={styles.percent}>{row.percent}%</Text>
                  </View>
                ))
              ) : (
                <Text style={styles.muted}>Belum ada paket terjual hari ini.</Text>
              )}
            </RAnimated.View>
            <RAnimated.View entering={reducedMotion ? FADE_ENTER : LAPORAN_ENTER[4]} style={styles.section}>
              <View style={styles.sectionHeading}>
                <Text style={styles.sectionTitle}>Transaksi {periodTitle}</Text>
                <Text style={styles.muted}>{paidTransactions.length} transaksi</Text>
              </View>
              {paidTransactions.length ? (
                visibleTransactions.map((order) => {
                  const status = statusStyle[order.status] ?? statusStyle.menunggu;
                  const proofUrl = order.payment?.proofUrl;
                  return (
                    <View key={order.id} style={styles.transactionRow}>
                      <View style={styles.transactionTop}>
                        <Text style={styles.invoice}>{order.invoiceNo}</Text>
                        <View style={[styles.status, { backgroundColor: status.background }]}>
                          <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
                        </View>
                      </View>
                      <View style={styles.transactionDetails}>
                        <Text style={styles.plate}>{order.plate || 'Tanpa plat'}</Text>
                        <Text style={styles.muted}>{order.vehicleType === 'mobil' ? 'Mobil' : 'Motor'} · {jakartaTime(order.createdAt)}</Text>
                      </View>
                      <View style={styles.transactionBottom}>
                        <Text numberOfLines={1} style={styles.packageName}>{order.packageName}</Text>
                        <Text style={styles.transactionTotal}>{rupiah(order.grandTotal)}</Text>
                      </View>
                      {!!proofUrl && (
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => setProofPreview({ uri: proofUrl, invoiceNo: order.invoiceNo })}
                          style={styles.proofButton}
                        >
                          <Image alt="" accessibilityIgnoresInvertColors source={{ uri: proofUrl }} style={styles.proofThumb} />
                          <Text style={styles.proofButtonText}>Lihat bukti transfer</Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })
              ) : (
                <View style={styles.emptyBlock}>
                  <Text style={styles.muted}>{loading ? 'Memuat transaksi…' : `Belum ada transaksi ${periodLabel.toLowerCase()}.`}</Text>
                  <Pressable accessibilityRole="button" onPress={() => navigation.navigate('Kasir')} style={styles.emptyCta}>
                    <Text style={styles.emptyCtaText}>Buat transaksi di Kasir</Text>
                  </Pressable>
                </View>
              )}
              {paidTransactions.length > visibleTransactions.length && (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => setVisibleCount((count) => count + TRANSACTION_PAGE_SIZE)}
                  style={styles.showMore}
                >
                  <Text style={styles.showMoreText}>
                    Tampilkan {Math.min(TRANSACTION_PAGE_SIZE, paidTransactions.length - visibleTransactions.length)} transaksi lagi
                  </Text>
                </Pressable>
              )}
            </RAnimated.View>
          </>
        )}
      </ScrollView>
      <NavbarTouchBlocker />

      <Modal visible={rangeModal} transparent animationType="fade" onRequestClose={closeRangeModal}>
        <Pressable style={[styles.modalBackdrop, { paddingBottom: 20 + insets.bottom }]} onPress={closeRangeModal}>
          <Pressable style={styles.rangeCard} onPress={(event) => event.stopPropagation()}>
            {calendarTarget ? (
              <Animated.View style={{ opacity: calendarFade, transform: [{ translateX: calendarSlide }] }}>
                <View style={styles.calendarHeader}>
                  <Pressable accessibilityRole="button" accessibilityLabel="Bulan sebelumnya" onPress={() => changeMonth(-1)} style={styles.navButton}>
                    <Text style={styles.navText}>‹</Text>
                  </Pressable>
                  <Text style={styles.calendarTitle}>{monthName(viewMonth)}</Text>
                  <Pressable accessibilityRole="button" accessibilityLabel="Bulan berikutnya" onPress={() => changeMonth(1)} style={styles.navButton}>
                    <Text style={styles.navText}>›</Text>
                  </Pressable>
                </View>
                <Text style={styles.calendarHint}>Pilih tanggal {calendarTarget === 'from' ? 'awal' : 'akhir'}</Text>
                <View style={styles.weekRow}>
                  {WEEKDAYS.map((day) => <Text key={day} style={styles.weekDay}>{day}</Text>)}
                </View>
                <View style={styles.dayGrid}>
                  {cells.map(({ iso, inMonth }) => {
                    // Maksimal hari ini (adaptif dari `today`, bukan hardcode):
                    // laporan masa depan tidak punya transaksi. Saat memilih
                    // tanggal akhir, tanggal sebelum tanggal awal juga dikunci.
                    const isFuture = iso > today;
                    const beforeFrom = calendarTarget === 'to' && iso < customFrom;
                    const disabled = isFuture || beforeFrom;
                    const selected = iso === customFrom || iso === customTo;
                    return (
                      <Pressable
                        key={iso}
                        accessibilityRole="button"
                        accessibilityLabel={displayDate(iso)}
                        onPress={() => pickDate(iso)}
                        disabled={disabled}
                        accessibilityState={{ selected, disabled }}
                        style={[styles.dayCell, iso === today && styles.dayCellToday, selected && styles.daySelected]}
                      >
                        <Text style={[
                          selected ? styles.daySelectedText
                            : disabled ? styles.dayDisabledText
                            : !inMonth ? styles.dayAdjacentText
                            : iso === today ? styles.dayTodayText
                            : styles.dayText,
                        ]}>{Number(iso.slice(8))}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Pressable accessibilityRole="button" onPress={() => setCalendarTarget(null)} style={styles.calendarDone}>
                  <Text style={styles.calendarDoneText}>Selesai</Text>
                </Pressable>
              </Animated.View>
            ) : (
              <>
                <Text style={styles.rangeTitle}>Pilih Jangka Waktu</Text>
                <Text style={styles.rangeSubtitle}>Tentukan tanggal awal dan akhir laporan.</Text>
                {!!rangeError && <Text accessibilityRole="alert" style={styles.formError}>{rangeError}</Text>}
                <View style={styles.modalDivider} />
                <Pressable accessibilityRole="button" onPress={() => { setRangeError(''); setViewMonth(monthOf(customFrom)); setCalendarTarget('from'); }} style={styles.dateField}>
                  <Text style={styles.dateFieldLabel}>Dari tanggal</Text>
                  <Text style={styles.dateFieldValue}>{displayDate(customFrom)}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={() => { setRangeError(''); setViewMonth(monthOf(today)); setCalendarTarget('to'); }} style={styles.dateField}>
                  <Text style={styles.dateFieldLabel}>Sampai tanggal</Text>
                  <Text style={styles.dateFieldValue}>{displayDate(customTo)}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" disabled={exporting} onPress={() => void handleExport(customFrom, customTo)} style={styles.rangePrimary}>
                  <Text style={styles.rangePrimaryText}>Export periode ini</Text>
                </Pressable>
                <Pressable accessibilityRole="button" onPress={closeRangeModal} style={styles.rangeCancel}>
                  <Text style={styles.rangeCancelText}>Batal</Text>
                </Pressable>
              </>
            )}
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={resultModal} transparent animationType="fade" onRequestClose={() => setResultModal(false)}>
        <Pressable style={[styles.modalBackdrop, { paddingBottom: 20 + insets.bottom }]} onPress={() => setResultModal(false)}>
          <Pressable style={styles.rangeCard} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.rangeTitle}>Excel siap</Text>
            <Text style={styles.rangeSubtitle}>{exportResult?.fileName} berhasil diunduh.</Text>
            <View style={styles.pathBox}>
              <Text style={styles.pathLabel}>Lokasi file</Text>
              <Text selectable style={styles.pathValue}>{exportResult?.location}</Text>
            </View>
            {!!resultError && <Text accessibilityRole="alert" style={styles.formError}>{resultError}</Text>}
            <View style={styles.resultActions}>
              {Platform.OS !== 'web' && (
                <Pressable accessibilityRole="button" onPress={() => void handleOpenFile()} style={[styles.resultButton, styles.resultButtonPrimary]}>
                  <FolderOpen size={16} color={colors.night} />
                  <Text style={styles.resultButtonPrimaryText}>Buka file</Text>
                </Pressable>
              )}
              <Pressable accessibilityRole="button" onPress={() => void handleShareFile()} style={[styles.resultButton, styles.resultButtonSecondary]}>
                <Share2 size={16} color={colors.brandDark} />
                <Text style={styles.resultButtonSecondaryText}>Bagikan file</Text>
              </Pressable>
            </View>
            <Pressable accessibilityRole="button" onPress={() => setResultModal(false)} style={styles.rangeCancel}>
              <Text style={styles.rangeCancelText}>Tutup</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      <Modal visible={Boolean(proofPreview)} transparent animationType="fade" onRequestClose={() => setProofPreview(null)}>
        <Pressable style={[styles.modalBackdrop, { paddingBottom: 20 + insets.bottom }]} onPress={() => setProofPreview(null)}>
          <Pressable style={styles.proofCard} onPress={(event) => event.stopPropagation()}>
            <Text style={styles.proofTitle}>Bukti transfer · {proofPreview?.invoiceNo}</Text>
            {!!proofPreview && (
              <Image
                alt={`Bukti transfer ${proofPreview.invoiceNo}`}
                accessibilityLabel={`Bukti transfer ${proofPreview.invoiceNo}`}
                resizeMode="contain"
                source={{ uri: proofPreview.uri }}
                style={styles.proofImage}
              />
            )}
            <Pressable accessibilityRole="button" onPress={() => setProofPreview(null)} style={styles.proofClose}>
              <Text style={styles.proofCloseText}>Tutup</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
      {dialog}
    </View>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 16, gap: 14, flexGrow: 1 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  eyebrow: { color: colors.brandDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '800' },
  todayPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.brandSoft, borderRadius: 10, paddingHorizontal: 11, paddingVertical: 6, borderWidth: 1, borderColor: colors.line },
  todayText: { color: colors.brandDark, fontSize: 12, fontWeight: '800' },
  exportButton: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.brand, borderRadius: 5, paddingHorizontal: 12, paddingVertical: 9, borderWidth: 1, borderColor: colors.brandDark },
  exportDisabled: { opacity: 0.6 },
  exportText: { color: colors.night, fontSize: 12, fontWeight: '800' },
  dateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  dateText: { color: colors.muted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  modalBackdrop: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 20 },
  rangeCard: { width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: 9, padding: 20, gap: 12, borderWidth: 1, borderColor: colors.line },
  rangeTitle: { color: colors.ink, fontSize: 17, fontWeight: '800' },
  rangeSubtitle: { color: colors.muted, fontSize: 12, marginTop: -6 },
  formError: { color: colors.dangerDark, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 4, fontSize: 13 },
  rangeCancel: { alignItems: 'center', paddingVertical: 6 },
  rangeCancelText: { color: colors.brandDark, fontWeight: '800', fontSize: 13 },
  calendarHint: { color: colors.muted, fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 10 },
  calendarDone: { backgroundColor: colors.brand, borderRadius: 5, paddingVertical: 12, alignItems: 'center', marginTop: 8 },
  calendarDoneText: { color: colors.night, fontSize: 13, fontWeight: '800' },
  resultActions: { flexDirection: 'row', gap: 10 },
  resultButton: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 5, paddingVertical: 12, borderWidth: 1 },
  resultButtonPrimary: { backgroundColor: colors.brand, borderColor: colors.brandDark },
  resultButtonSecondary: { backgroundColor: colors.surface, borderColor: colors.line },
  resultButtonPrimaryText: { color: colors.night, fontSize: 12, fontWeight: '800' },
  resultButtonSecondaryText: { color: colors.brandDark, fontSize: 12, fontWeight: '800' },
  modalDivider: { height: 1, backgroundColor: colors.line, marginVertical: 2 },
  dateField: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: colors.line, borderRadius: 5, paddingHorizontal: 12, paddingVertical: 10, backgroundColor: colors.bg },
  dateFieldLabel: { color: colors.muted, fontSize: 12, fontWeight: '700' },
  dateFieldValue: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  rangePrimary: { backgroundColor: colors.brand, borderRadius: 5, paddingVertical: 12, alignItems: 'center', marginTop: 2 },
  rangePrimaryText: { color: colors.night, fontSize: 13, fontWeight: '800' },
  calendarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  calendarTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  navButton: { width: 32, height: 32, borderRadius: 4, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  navText: { color: colors.brandDark, fontSize: 20, fontWeight: '800', lineHeight: 20 },
  weekRow: { flexDirection: 'row' },
  weekDay: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 11, fontWeight: '800', paddingVertical: 6 },
  dayGrid: { flexDirection: 'row', flexWrap: 'wrap' },
  dayCell: { width: '14.28%', height: 38, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  dayCellToday: { borderWidth: 1, borderColor: colors.brand },
  daySelected: { backgroundColor: colors.brand, borderColor: colors.brandDark },
  dayAdjacentText: { color: colors.lineMuted, fontSize: 13, fontWeight: '600' },
  dayDisabledText: { color: colors.lineMuted, fontSize: 13, fontWeight: '600', opacity: 0.6 },
  dayText: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  dayTodayText: { color: colors.brandDark, fontSize: 13, fontWeight: '800' },
  daySelectedText: { color: colors.night, fontSize: 13, fontWeight: '800' },
  pathBox: { backgroundColor: colors.bg, borderRadius: 5, borderWidth: 1, borderColor: colors.line, padding: 12, gap: 4 },
  pathLabel: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  pathValue: { color: colors.ink, fontSize: 12, fontWeight: '600' },
  warningBox: { backgroundColor: colors.warningSoft, borderRadius: 5, padding: 11 },
  warningText: { color: colors.warningDark, fontSize: 13, lineHeight: 18 },
  errorBox: { backgroundColor: colors.dangerSoft, borderRadius: 5, padding: 11, gap: 5 },
  errorText: { color: colors.dangerDark, fontSize: 13 },
  retry: { color: colors.brandDark, fontWeight: '800' },
  loading: { marginTop: 45 },
  metricGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  section: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 16, gap: 13 },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  paymentRow: { gap: 8 },
  paymentMeta: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  paymentIcon: { width: 34, height: 34, borderRadius: 5, alignItems: 'center', justifyContent: 'center' },
  flex: { flex: 1 },
  paymentName: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  muted: { color: colors.muted, fontSize: 11, fontWeight: '600' },
  emptyBlock: { alignItems: 'center', gap: 10, paddingVertical: 8 },
  emptyCta: { backgroundColor: colors.brand, borderRadius: 5, paddingHorizontal: 16, paddingVertical: 10 },
  emptyCtaText: { color: colors.onBrand, fontWeight: '800', fontSize: 13 },
  paymentAmount: { color: colors.ink, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  progressTrack: { height: 6, borderRadius: 4, backgroundColor: colors.bg, overflow: 'hidden', borderWidth: 1, borderColor: colors.line },
  progressFill: { height: '100%', borderRadius: 4 },
  packageFill: { backgroundColor: colors.brand },
  packageRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rank: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  packageMeta: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginBottom: 7 },
  packageName: { flex: 1, color: colors.ink, fontSize: 12, fontWeight: '700' },
  packageCount: { color: colors.muted, fontSize: 11 },
  percent: { width: 33, textAlign: 'right', color: colors.muted, fontSize: 11, fontWeight: '800' },
  transactionRow: { borderTopWidth: 1, borderTopColor: colors.bg, paddingTop: 12, gap: 7 },
  proofButton: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 },
  proofThumb: { width: 44, height: 44, borderRadius: 4, borderWidth: 1, borderColor: colors.line },
  proofButtonText: { color: colors.brandDark, fontSize: 13, fontWeight: '700' },
  proofCard: { width: '100%', height: '88%', borderRadius: 10, padding: 18, gap: 12, backgroundColor: colors.surface },
  proofTitle: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  proofImage: { width: '100%', flex: 1, minHeight: 160, borderRadius: 6, backgroundColor: colors.bg },
  proofClose: { alignItems: 'center', padding: 12 },
  proofCloseText: { color: colors.brandDark, fontWeight: '800' },
  transactionTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  invoice: { color: colors.ink, fontSize: 13, fontWeight: '800' },
  status: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 4 },
  statusText: { fontSize: 10, fontWeight: '800' },
  transactionDetails: { flexDirection: 'row', justifyContent: 'space-between' },
  plate: { color: colors.brandDark, fontWeight: '700', fontSize: 13 },
  transactionBottom: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  transactionTotal: { color: colors.ink, fontWeight: '800', fontSize: 13 },
  showMore: { minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 5, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.bg },
  showMoreText: { color: colors.brandDark, fontWeight: '800', fontSize: 12 },
  });
}
