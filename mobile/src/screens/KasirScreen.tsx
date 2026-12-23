import { useCallback, useEffect, useMemo, useRef, useState, type ElementRef } from 'react';
import { ActivityIndicator, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { randomUUID } from 'expo-crypto';
import Animated, { FadeIn, FadeInDown, FadeInUp, FadeOutDown } from 'react-native-reanimated';
import { AnimatedPressable } from '../components/AnimatedPressable';
import { NavbarTouchBlocker } from '../components/NavbarTouchBlocker';
import { EASE_OUT, useReducedMotionFlag } from '../lib/motion';
import { useAuth } from '../context/AuthContext';
import { PackageList, formatIDR } from '../components/PackageList';
import { VehicleSelector } from '../components/VehicleSelector';
import { api, isNetworkError } from '../lib/api';
import { getCachedData, setCachedData } from '../lib/data-cache';
import { flushOutbox, queueOfflineOrder, toOrderView } from '../lib/sync';
import { useTheme } from '../theme/ThemeContext';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palettes';
import type { Addon, Order, ServicePackage, VehicleType } from '../types';
import { FLOATING_TAB_BAR_GAP, floatingTabBarClearance } from '../navigation/types';

// clientId dipakai backend untuk idempotensi offline dan divalidasi sebagai UUID.
const newClientId = () => randomUUID();

// Font struk dipasang per Text: fontFamily pada View tidak diwarisi anak di RN.
const MONO_FONT = Platform.select({ ios: 'Courier', android: 'monospace', default: 'monospace' });

// Entrance berjenjang untuk header + tiga kartu form (module scope agar builder tidak
// dibangun ulang di setiap render).
const SECTION_ENTER = [0, 1, 2, 3].map((index) => FadeInDown.duration(300).delay(index * 60).easing(EASE_OUT));
const FLOAT_BAR_ENTER = FadeInUp.duration(320).delay(180).easing(EASE_OUT);
const FLOAT_BAR_EXIT = FadeOutDown.duration(180).easing(EASE_OUT);
const FADE_ENTER = FadeIn.duration(180);

export function KasirScreen() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const { user, activeOutlet } = useAuth();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionFlag();
  const [vehicleType, setVehicleType] = useState<VehicleType>('motor');
  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [addons, setAddons] = useState<Addon[]>([]);
  const [packageId, setPackageId] = useState('');
  const [addonIds, setAddonIds] = useState<string[]>([]);
  const [plate, setPlate] = useState('');
  // Kendaraan tanpa plat (baru, plat belum terbit): plat dikirim kosong dan
  // identitasnya memakai nama kendaraan.
  const [noPlate, setNoPlate] = useState(false);
  // Identitas pengganti plat untuk riwayat kendaraan tanpa plat.
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [vehicleName, setVehicleName] = useState('');
  const [royalty, setRoyalty] = useState(false);
  const [ojol, setOjol] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [fieldError, setFieldError] = useState<{ field: 'plate' | 'vehicleName' | 'package'; message: string } | null>(null);
  const plateRef = useRef<TextInputInstance>(null);
  const vehicleNameRef = useRef<TextInputInstance>(null);
  const [receipt, setReceipt] = useState<{ order: Order } | null>(null);
  // Error berbagi struk ditampilkan di dalam modal struk: NoticeDialog tidak
  // boleh dibuka saat Modal struk masih visible (iOS hanya satu Modal).
  const [receiptError, setReceiptError] = useState('');
  const [shareBusy, setShareBusy] = useState(false);
  // Tinggi floatBar overlay diukur agar konten bisa scroll melewati tepat di atasnya.
  const [floatBarHeight, setFloatBarHeight] = useState(120);
  // Saat keyboard terbuka floatBar + touch-blocker disembunyikan agar field yang
  // difokuskan (Plat/Nama) tidak tertutup kartu; muncul lagi saat keyboard tertutup.
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    // iOS mengirim willShow/willHide lebih awal sehingga layout tidak berkedip;
    // Android hanya menyediakan event did*.
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);
  const receiptCardRef = useRef<ElementRef<typeof View>>(null);

  const masterLoadedRef = useRef(false);
  const masterCacheKeyRef = useRef('');
  const masterRequestRef = useRef(0);
  const loadMasterData = useCallback(async () => {
    // Data master jarang berubah: tampilkan cache persisten lebih dulu
    // (stale-while-revalidate), lalu selalu segarkan dari jaringan saat fokus.
    // Tanpa guard waktu: perubahan paket/add-on di Pengaturan langsung terlihat,
    // dan spinner hanya muncul bila belum ada data sama sekali.
    const requestId = ++masterRequestRef.current;
    const cacheKey = `master:${activeOutlet?.id ?? 'global'}`;
    // Outlet berganti: jangan tampilkan data outlet lama tanpa spinner.
    if (masterCacheKeyRef.current !== cacheKey) {
      masterCacheKeyRef.current = cacheKey;
      masterLoadedRef.current = false;
    }
    const cached = await getCachedData<{ packages: ServicePackage[]; addons: Addon[] }>(cacheKey);
    if (cached && Array.isArray(cached.packages) && Array.isArray(cached.addons)) {
      setPackages(cached.packages);
      setAddons(cached.addons);
      masterLoadedRef.current = true;
    }
    if (!masterLoadedRef.current) setLoading(true);
    setError('');
    try {
      const [packageData, addonData] = await Promise.all([api.packages.list(), api.addons.list()]);
      if (requestId !== masterRequestRef.current) return;
      setPackages(packageData); setAddons(addonData);
      masterLoadedRef.current = true;
      await setCachedData(cacheKey, { packages: packageData, addons: addonData });
    } catch (cause) {
      if (requestId === masterRequestRef.current) {
        setError(cause instanceof Error ? cause.message : 'Gagal memuat paket dan add-on.');
      }
    } finally {
      if (requestId === masterRequestRef.current) setLoading(false);
    }
  }, [activeOutlet?.id]);
  useFocusEffect(
    useCallback(() => {
      void loadMasterData();
    }, [loadMasterData]),
  );
  // Pilihan diturunkan dari data, bukan disinkronkan lewat effect: paket yang
  // valid untuk tipe kendaraan aktif selalu terpilih, dan add-on yang tidak
  // berlaku tidak ikut terhitung saat tipe kendaraan berganti.
  const availablePackages = useMemo(
    () => packages.filter((item) => item.active && item.vehicleType === vehicleType),
    [packages, vehicleType],
  );
  const selectedPackage = availablePackages.find((item) => item.id === packageId) ?? availablePackages[0];
  const validAddonIds = useMemo(
    () => addonIds.filter((id) => addons.some((addon) => addon.id === id && addon.active && addon.vehicleTypes.includes(vehicleType))),
    [addonIds, addons, vehicleType],
  );
  const addonTotal = useMemo(
    () => addons.filter((addon) => validAddonIds.includes(addon.id)).reduce((sum, addon) => sum + addon.price, 0),
    [addons, validAddonIds],
  );
  // ROYALTY menang jika kedua toggle aktif. OJOL pakai ojolPrice bila ada, jika kosong pakai harga normal.
  // Add-on tetap bayar penuh.
  const basePackagePrice = selectedPackage?.price ?? 0;
  const isReguler = /reguler/i.test(selectedPackage?.name ?? '');
  const royaltyPrice = royalty
    ? isReguler ? 0 : (selectedPackage?.royaltyPrice ?? basePackagePrice)
    : basePackagePrice;
  const ojolPrice = ojol && vehicleType === 'motor'
    ? (selectedPackage?.ojolPrice ?? basePackagePrice)
    : basePackagePrice;
  // ROYALTY menang bila keduanya aktif; OJOL tidak menambah diskon dalam kondisi itu.
  const packagePrice = royalty ? royaltyPrice : ojol && vehicleType === 'motor' ? ojolPrice : basePackagePrice;
  const royaltyDiscount = royalty ? basePackagePrice - royaltyPrice : 0;
  const ojolDiscount = ojol && vehicleType === 'motor' && !royalty ? basePackagePrice - ojolPrice : 0;
  // Tampilan: Subtotal sebelum diskon, lalu baris diskon, lalu pajak dari subtotal setelah diskon.
  const displaySubtotal = basePackagePrice + addonTotal;
  const taxableSubtotal = packagePrice + addonTotal;
  const tax = Math.round((taxableSubtotal * (activeOutlet?.taxPercent ?? 0)) / 100);
  const total = taxableSubtotal + tax;
  const canSubmit = !loading && !submitting;

  // ROYALTY dan OJOL saling eksklusif (permintaan client): mengaktifkan satu
  // otomatis mematikan yang lain. Server tetap memvalidasi keduanya.
  function handleRoyaltyChange(value: boolean) {
    setRoyalty(value);
    if (value) setOjol(false);
  }

  function handleOjolChange(value: boolean) {
    setOjol(value);
    if (value) setRoyalty(false);
  }

  function handleVehicleTypeChange(value: VehicleType) {
    setVehicleType(value);
    // OJOL hanya berlaku untuk motor — jangan biarkan diskon ojol terbawa saat pindah ke mobil.
    if (value !== 'motor') setOjol(false);
  }

  function handlePackageChange(id: string) {
    setPackageId(id);
    if (fieldError?.field === 'package') setFieldError(null);
  }

  function resetOrderForm() {
    setReceipt(null);
    setReceiptError('');
    setVehicleType('motor');
    setPackageId('');
    setPlate('');
    setNoPlate(false);
    setCustomerName('');
    setCustomerPhone('');
    setVehicleName('');
    setRoyalty(false);
    setOjol(false);
    setAddonIds([]);
    setFieldError(null);
  }

  async function completeOrder() {
    setFieldError(null);
    if (!selectedPackage) { setFieldError({ field: 'package', message: 'Pilih paket cuci terlebih dahulu.' }); return; }
    if (!noPlate && !plate.trim()) {
      setFieldError({ field: 'plate', message: 'Plat nomor wajib diisi.' });
      plateRef.current?.focus();
      return;
    }
    if (!vehicleName.trim()) {
      setFieldError({ field: 'vehicleName', message: 'Nama kendaraan wajib diisi.' });
      vehicleNameRef.current?.focus();
      return;
    }
    setSubmitting(true); setError('');
    const clientId = newClientId();
    const payload = {
      clientId, vehicleType, packageId: selectedPackage.id,
      addons: validAddonIds.map((addonId) => ({ addonId, qty: 1 })),
      vehicleName: vehicleName.trim(),
      plate: noPlate ? '' : plate.trim().toUpperCase(),
      ...(noPlate ? { customerName: customerName.trim(), customerPhone: customerPhone.trim() } : {}),
      royalty: royalty || undefined,
      ojol: ojol && vehicleType === 'motor' ? true : undefined,
    };
    try {
      const order = await api.orders.create(payload);
      setReceiptError('');
      setReceipt({ order });
    } catch (cause) {
      if (isNetworkError(cause)) {
        // Server tidak terjangkau: simpan ke outbox lokal agar transaksi tidak hilang.
        try {
          const pending = await queueOfflineOrder({
            clientId,
            payload,
            userId: user?.id,
            outletId: activeOutlet?.id ?? user?.outletId ?? null,
            packageName: selectedPackage.name,
            packagePrice,
            addonLines: validAddonIds.map((addonId) => {
              const addon = addons.find((item) => item.id === addonId);
              return { name: addon?.name ?? 'Add-on', qty: 1, subtotal: addon?.price ?? 0 };
            }),
            subtotal: taxableSubtotal,
            tax,
            discount: basePackagePrice - packagePrice,
            grandTotal: total,
          });
          setReceipt({ order: toOrderView(pending) });
          void flushOutbox();
        } catch {
          setError('Transaksi gagal disimpan di perangkat. Silakan coba lagi.');
        }
      } else {
        setError(cause instanceof Error ? cause.message : 'Antrean gagal dibuat. Silakan coba lagi.');
      }
    } finally { setSubmitting(false); }
  }

  async function shareReceipt() {
    if (!receipt) return;
    setShareBusy(true);
    const invoice = receipt.order.invoiceNo;
    try {
      if (Platform.OS === 'web' || !receiptCardRef.current) {
        // Web tidak mendukung captureRef — kirim ringkasan teks sebagai fallback.
        const message = [
          `Struk ${invoice}`,
          `Antrean ${receipt.order.queueNo}`,
          `Paket ${receipt.order.packageName}`,
          `Plat ${receipt.order.plate || '-'}`,
          `Total ${formatIDR(receipt.order.grandTotal ?? 0)}`,
          `Terima kasih telah mencuci di ${activeOutlet?.name ?? 'KYANE POS'}.`,
        ].join('\n');
        await Share.share({ message, title: 'Struk digital' });
        return;
      }
      const uri = await captureRef(receiptCardRef, { format: 'png', quality: 1, fileName: `struk-${invoice}.png` });
      await Sharing.shareAsync(`file://${uri}`, { mimeType: 'image/png', dialogTitle: `Struk ${invoice}` });
    } catch (cause) {
      setReceiptError(cause instanceof Error ? cause.message : 'Gagal membagikan struk. Silakan coba lagi.');
    } finally {
      setShareBusy(false);
    }
  }

  return <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <View style={styles.screen}>
    <ScrollView contentInsetAdjustmentBehavior="never" keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingTop: 14, paddingBottom: floatingTabBarClearance(insets.bottom) + floatBarHeight + FLOATING_TAB_BAR_GAP }]}>
      <Animated.View entering={reducedMotion ? FADE_ENTER : SECTION_ENTER[0]} style={styles.header}><View><Text style={styles.eyebrow}>KASIR</Text><Text style={styles.title}>Transaksi baru</Text></View><View style={styles.operator}><Text style={styles.operatorName}>{user?.name ?? 'Operator'}</Text><Text style={styles.outlet}>{activeOutlet?.name ?? 'Outlet'}</Text></View></Animated.View>
      <Animated.View entering={reducedMotion ? FADE_ENTER : SECTION_ENTER[1]} style={styles.section}><Text style={styles.sectionTitle}>Jenis kendaraan</Text><VehicleSelector value={vehicleType} onChange={handleVehicleTypeChange} /></Animated.View>
      <Animated.View entering={reducedMotion ? FADE_ENTER : SECTION_ENTER[2]} style={styles.section}><Text style={styles.sectionTitle}>Data kendaraan</Text>
        <View style={styles.plateLabelRow}>
          <Text style={styles.label}>Plat Nomor {!noPlate && <Text style={styles.requiredMark}>*</Text>}</Text>
          <Pressable accessibilityRole="switch" accessibilityLabel="Tanpa plat" accessibilityState={{ checked: noPlate }} onPress={() => { setNoPlate((value) => !value); if (fieldError?.field === 'plate') setFieldError(null); }} style={[styles.noPlateChip, noPlate && styles.noPlateChipActive]}>
            <Text style={[styles.noPlateChipText, noPlate && styles.noPlateChipTextActive]}>Tanpa plat</Text>
          </Pressable>
        </View>
        <TextInput ref={plateRef} accessibilityLabel="Plat Nomor" autoCapitalize="characters" autoCorrect={false} editable={!noPlate} placeholder={noPlate ? 'Kendaraan tanpa plat' : 'B 1234 ABC'} placeholderTextColor={colors.muted} value={noPlate ? '' : plate} onChangeText={(value) => { setPlate(value.toUpperCase()); if (fieldError?.field === 'plate') setFieldError(null); }} style={[styles.input, noPlate && styles.inputDisabled, fieldError?.field === 'plate' && !noPlate && styles.inputError]} />
        {fieldError?.field === 'plate' && <Text accessibilityRole="alert" style={styles.fieldError}>{fieldError.message}</Text>}
        {noPlate && (
          <>
            <Text style={styles.label}>Nama Pelanggan <Text style={styles.optional}>(untuk riwayat)</Text></Text>
            <TextInput accessibilityLabel="Nama Pelanggan" placeholder="Contoh: Budi" placeholderTextColor={colors.muted} value={customerName} onChangeText={setCustomerName} style={styles.input} />
            <Text style={styles.label}>No. HP <Text style={styles.optional}>(opsional)</Text></Text>
            <TextInput accessibilityLabel="No. HP" keyboardType="phone-pad" placeholder="08xx" placeholderTextColor={colors.muted} value={customerPhone} onChangeText={setCustomerPhone} style={styles.input} />
          </>
        )}
        <Text style={styles.label}>Nama Kendaraan <Text style={styles.requiredMark}>*</Text></Text><TextInput ref={vehicleNameRef} accessibilityLabel="Nama Kendaraan" placeholder="Contoh: Avanza, Fortuner" placeholderTextColor={colors.muted} value={vehicleName} onChangeText={(value) => { setVehicleName(value); if (fieldError?.field === 'vehicleName') setFieldError(null); }} style={[styles.input, fieldError?.field === 'vehicleName' && styles.inputError]} />
        {fieldError?.field === 'vehicleName' && <Text accessibilityRole="alert" style={styles.fieldError}>{fieldError.message}</Text>}
        <View style={styles.royaltyRow}>
          <View style={styles.royaltyCopy}>
            <Text style={styles.royaltyLabel}>Pelanggan ROYALTY</Text>
            <Text style={styles.royaltyHint}>Reguler gratis · paket lain sesuai harga ROYALTY · add-on tetap bayar</Text>
          </View>
          <Switch accessibilityLabel="Pelanggan ROYALTY" accessibilityHint="Aktifkan harga khusus pelanggan ROYALTY" value={royalty} onValueChange={handleRoyaltyChange} trackColor={{ false: colors.lineMuted, true: colors.brand }} thumbColor={colors.surface} />
        </View>
        {vehicleType === 'motor' && (
          <>
            <View style={styles.royaltyRow}>
              <View style={styles.royaltyCopy}>
                <Text style={styles.royaltyLabel}>Pelanggan OJOL</Text>
                <Text style={styles.royaltyHint}>Harga khusus ojol per paket · add-on tetap bayar</Text>
              </View>
              <Switch accessibilityLabel="Pelanggan OJOL" accessibilityHint="Aktifkan harga khusus pengemudi ojol untuk motor" value={ojol} onValueChange={handleOjolChange} trackColor={{ false: colors.lineMuted, true: colors.brand }} thumbColor={colors.surface} />
            </View>
          </>
        )}
      </Animated.View>
      <Animated.View entering={reducedMotion ? FADE_ENTER : SECTION_ENTER[3]} style={styles.section}><Text style={styles.sectionTitle}>Paket & add-on</Text>
        {fieldError?.field === 'package' && <Text accessibilityRole="alert" style={styles.fieldError}>{fieldError.message}</Text>}
        {loading ? <ActivityIndicator color={colors.brand} /> : error && !packages.length ? <View style={styles.notice}><Text accessibilityRole="alert" style={styles.error}>{error}</Text><Pressable onPress={() => void loadMasterData()} style={styles.retry}><Text style={styles.retryText}>Coba lagi</Text></Pressable></View> : <PackageList vehicleType={vehicleType} packages={packages} addons={addons} packageId={selectedPackage?.id ?? ''} addonIds={validAddonIds} onPackageChange={handlePackageChange} onAddonToggle={(id) => setAddonIds((current) => current.includes(id) ? current.filter((value) => value !== id) : [...current, id])} />}
      </Animated.View>
      {!!error && packages.length > 0 && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
    </ScrollView>

    {!keyboardVisible && (
      <>
    {/* Layer penahan sentuh transparan di bawah floatBar: konten yang terlihat di celah
        antara kartu dan navbar (serta di sisi kartu) tidak bisa tertekan tidak sengaja.
        Kartu floatBar sendiri dan navbar (layer navigator di atasnya) tetap bisa dipencet. */}
    <NavbarTouchBlocker extraHeight={floatBarHeight} />
    <Animated.View entering={reducedMotion ? FADE_ENTER : FLOAT_BAR_ENTER} exiting={reducedMotion ? undefined : FLOAT_BAR_EXIT} onLayout={(event) => setFloatBarHeight(event.nativeEvent.layout.height)} style={[styles.floatBar, { paddingBottom: 12, bottom: floatingTabBarClearance(insets.bottom) }]}>
      <View style={styles.floatTotals}>
        {(tax > 0 || royalty || (ojol && vehicleType === 'motor')) && (
          <>
            <View style={styles.summaryLine}>
              <Text style={styles.summaryLabel}>Subtotal</Text>
              <Text style={styles.summaryValue}>{formatIDR(displaySubtotal)}</Text>
            </View>
            {royalty && (
              <View style={styles.summaryLine}>
                <Text style={[styles.summaryLabel, styles.discountLabel]}>Diskon ROYALTY</Text>
                <Text style={[styles.summaryValue, styles.discountLabel]}>−{formatIDR(royaltyDiscount)}</Text>
              </View>
            )}
            {ojolDiscount > 0 && (
              <View style={styles.summaryLine}>
                <Text style={[styles.summaryLabel, styles.discountLabel]}>Diskon OJOL</Text>
                <Text style={[styles.summaryValue, styles.discountLabel]}>−{formatIDR(ojolDiscount)}</Text>
              </View>
            )}
            {tax > 0 && (
              <View style={styles.summaryLine}>
                <Text style={styles.summaryLabel}>Pajak ({activeOutlet?.taxPercent ?? 0}%)</Text>
                <Text style={styles.summaryValue}>{formatIDR(tax)}</Text>
              </View>
            )}
          </>
        )}
        <View style={[styles.summaryLine, (tax > 0 || royalty || (ojol && vehicleType === 'motor')) && styles.totalLine]}>
          <Text style={styles.totalLabel}>Total</Text>
          <Text style={styles.totalValue}>{formatIDR(total)}</Text>
        </View>
      </View>
      <AnimatedPressable accessibilityRole="button" disabled={!canSubmit} onPress={() => void completeOrder()} style={[styles.submit, !canSubmit && styles.disabled]}>{submitting ? <ActivityIndicator color={colors.night} /> : <Text style={styles.submitText}>Buat antrean</Text>}</AnimatedPressable>
    </Animated.View>
      </>
    )}
    </View>
    <Modal visible={Boolean(receipt)} transparent animationType="fade" onRequestClose={() => resetOrderForm()}>
      <View style={[styles.modalBackdrop, { paddingBottom: 20 + insets.bottom }]}>
        <View style={styles.receiptCard}>
          {/* Struk panjang di-scroll di dalam kartu; tombol Bagikan/Selesai tetap terlihat. */}
          <ScrollView style={styles.receiptScroll} contentContainerStyle={styles.receiptScrollContent}>
            <View ref={receiptCardRef} collapsable={false} style={styles.receiptPaper}>
            <Text style={styles.receiptStore}>{(activeOutlet?.name ?? 'KYANE POS').toUpperCase()}</Text>
            {!!activeOutlet?.address && <Text style={styles.receiptCenter}>{activeOutlet.address}</Text>}
            {!!activeOutlet?.phone && <Text style={styles.receiptCenter}>{activeOutlet.phone}</Text>}
            <View style={styles.receiptDash} />
            <View style={styles.receiptRow}><Text style={styles.receiptText}>Invoice</Text><Text style={styles.receiptText}>{receipt?.order.invoiceNo}</Text></View>
            <View style={styles.receiptRow}><Text style={styles.receiptText}>Tanggal</Text><Text style={styles.receiptText}>{receipt ? new Date(receipt.order.createdAt).toLocaleString('id-ID', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}</Text></View>
            <View style={styles.receiptRow}><Text style={styles.receiptText}>Antrean</Text><Text style={styles.receiptText}>{receipt?.order.queueNo} ({receipt?.order.vehicleType === 'motor' ? 'Motor' : 'Mobil'})</Text></View>
            <View style={styles.receiptRow}><Text style={styles.receiptText}>Plat Nomor</Text><Text style={styles.receiptText}>{receipt?.order.plate || '-'}</Text></View>
            <View style={styles.receiptRow}><Text style={styles.receiptText}>Kasir</Text><Text style={styles.receiptText}>{receipt?.order.createdByName}</Text></View>
            <View style={styles.receiptDash} />
            <View style={styles.receiptRow}><Text style={styles.receiptText}>{receipt?.order.packageName}</Text><Text style={styles.receiptText}>{formatIDR(receipt?.order.packagePrice ?? 0)}</Text></View>
            {receipt?.order.addons.map((addon) => (
              <View key={addon.id} style={styles.receiptRow}>
                <Text style={styles.receiptText}>{addon.qty} x {addon.name}</Text>
                <Text style={styles.receiptText}>{formatIDR(addon.subtotal)}</Text>
              </View>
            ))}
            <View style={styles.receiptDash} />
            <View style={styles.receiptRow}><Text style={styles.receiptText}>Subtotal</Text><Text style={styles.receiptText}>{formatIDR((receipt?.order.total ?? 0) + (receipt?.order.discount ?? 0))}</Text></View>
            {!!receipt?.order.discount && receipt.order.discount > 0 && (
              <View style={styles.receiptRow}><Text style={styles.receiptText}>Diskon</Text><Text style={styles.receiptText}>-{formatIDR(receipt.order.discount)}</Text></View>
            )}
            {!!receipt?.order.tax && receipt.order.tax > 0 && (
              <View style={styles.receiptRow}><Text style={styles.receiptText}>Pajak</Text><Text style={styles.receiptText}>{formatIDR(receipt.order.tax)}</Text></View>
            )}
            <View style={styles.receiptRow}><Text style={styles.receiptTotalLabel}>TOTAL</Text><Text style={styles.receiptTotalValue}>{formatIDR(receipt?.order.grandTotal ?? 0)}</Text></View>
            {!!receipt?.order.payment && (
              <>
                <View style={styles.receiptRow}><Text style={styles.receiptText}>Pembayaran</Text><Text style={styles.receiptText}>{receipt.order.payment.method === 'transfer' ? 'Transfer' : 'Tunai'}</Text></View>
                {receipt.order.payment.tender != null && (
                  <View style={styles.receiptRow}><Text style={styles.receiptText}>Uang diterima</Text><Text style={styles.receiptText}>{formatIDR(receipt.order.payment.tender)}</Text></View>
                )}
                {receipt.order.payment.changeAmount != null && (
                  <View style={styles.receiptRow}><Text style={styles.receiptText}>Kembalian</Text><Text style={styles.receiptText}>{formatIDR(receipt.order.payment.changeAmount)}</Text></View>
                )}
              </>
            )}
            {receipt?.order.offline && <Text style={styles.receiptCenter}>(Tersimpan offline, disinkronkan otomatis)</Text>}
            <View style={styles.receiptDash} />
            <Text style={styles.receiptCenter}>{activeOutlet?.receiptFooter || 'Terima kasih atas kunjungan Anda.'}</Text>
            </View>
          </ScrollView>
          {!!receiptError && <Text accessibilityRole="alert" style={styles.error}>{receiptError}</Text>}
        <Pressable accessibilityRole="button" disabled={shareBusy} onPress={() => void shareReceipt()} style={styles.submit}>{shareBusy ? <ActivityIndicator color={colors.night} /> : <Text style={styles.submitText}>Bagikan struk</Text>}</Pressable>
        <Pressable accessibilityRole="button" onPress={() => resetOrderForm()} style={styles.done}><Text style={styles.doneText}>Selesai</Text></Pressable>
      </View></View>
    </Modal>
  </KeyboardAvoidingView>;
}
function buildStyles(colors: Palette) {
  return StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  screen: { flex: 1 },
  content: { paddingHorizontal: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 },
  eyebrow: { color: colors.brand, fontWeight: '800', fontSize: 11, letterSpacing: 1.5 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '800' },
  operator: { alignItems: 'flex-end', maxWidth: '45%' },
  operatorName: { color: colors.ink, fontWeight: '700', fontSize: 13 },
  outlet: { color: colors.muted, fontSize: 12 },
  section: { backgroundColor: colors.surface, borderRadius: 8, borderWidth: 1, borderColor: colors.line, padding: 16, gap: 10 },
  sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
  label: { color: colors.muted, fontSize: 12, fontWeight: '700', marginTop: 2 },
  optional: { color: colors.muted, fontWeight: '400' },
  requiredMark: { color: colors.dangerDark, fontWeight: '800' },
  input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 5, height: 46, paddingHorizontal: 12, color: colors.ink, backgroundColor: colors.surface, fontSize: 15 },
  inputDisabled: { backgroundColor: colors.field, color: colors.muted },
  plateLabelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  noPlateChip: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: colors.surface },
  noPlateChipActive: { backgroundColor: colors.brandSoft, borderColor: colors.brand },
  noPlateChipText: { color: colors.muted, fontSize: 11.5, fontWeight: '700' },
  noPlateChipTextActive: { color: colors.ink },
  royaltyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTopWidth: 1, borderColor: colors.line, paddingTop: 12, marginTop: 2 },
  royaltyCopy: { flex: 1, gap: 2 },
  royaltyLabel: { color: colors.ink, fontSize: 12.5, fontWeight: '800' },
  royaltyHint: { color: colors.muted, fontSize: 11 },
  discountLabel: { color: colors.successDark },
  // Kartu melayang betulan (overlay absolut di atas ScrollView, bukan layer di layout):
  // konten scroll lewat di belakangnya dan area di sekitar kartu transparan.
  // Lebarnya (start/end 16) sama dengan navbar, sehingga tepi-tepinya segaris vertikal.
  floatBar: {
    position: 'absolute',
    start: 16,
    end: 16,
    backgroundColor: colors.tabBarBg,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
    shadowColor: colors.night,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 12,
  },
  floatTotals: { gap: 6 },
  summaryLine: { flexDirection: 'row', justifyContent: 'space-between' },
  summaryLabel: { color: colors.muted, fontSize: 14 },
  summaryValue: { color: colors.ink, fontWeight: '700', fontVariant: ['tabular-nums'] },
  totalLine: { borderTopWidth: 1, borderColor: colors.line, paddingTop: 12 },
  totalLabel: { color: colors.ink, fontSize: 16, fontWeight: '800' },
  totalValue: { color: colors.brand, fontSize: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },
  submit: { minHeight: 48, borderRadius: 999, backgroundColor: colors.brand, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12 },
  submitText: { color: colors.onBrand, fontWeight: '800', fontSize: 15, textAlign: 'center' },
  disabled: { opacity: 0.55 },
  notice: { gap: 10 },
  error: { color: colors.dangerDark, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 5, fontSize: 13 },
  fieldError: { color: colors.dangerDark, fontSize: 12, marginTop: -6 },
  inputError: { borderColor: colors.danger },
  retry: { padding: 10, backgroundColor: colors.brandSoft, alignItems: 'center', borderRadius: 5 },
  retryText: { color: colors.brand, fontWeight: '700' },
  modalBackdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'center', padding: 20 },
  receiptCard: {
    backgroundColor: colors.surface,
    borderRadius: 10,
    padding: 22,
    gap: 12,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: colors.line,
    shadowColor: colors.night,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.18,
    shadowRadius: 24,
    elevation: 12,
  },
  receiptScroll: { flexShrink: 1 },
  receiptScrollContent: { flexGrow: 0 },
  // Struk thermal ritel standar: putih, hitam, monospace, pemisah putus-putus.
  receiptPaper: {
    backgroundColor: '#ffffff',
    paddingHorizontal: 16,
    paddingVertical: 18,
  },
  receiptStore: { color: '#000000', fontFamily: MONO_FONT, fontSize: 17, fontWeight: '700', textAlign: 'center', marginBottom: 4 },
  receiptCenter: { color: '#000000', fontFamily: MONO_FONT, fontSize: 11, textAlign: 'center' },
  receiptDash: { borderTopWidth: 1, borderColor: '#000000', borderStyle: 'dashed', marginVertical: 10 },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  receiptText: { color: '#000000', fontFamily: MONO_FONT, fontSize: 12 },
  receiptTotalLabel: { color: '#000000', fontFamily: MONO_FONT, fontSize: 13, fontWeight: '700' },
  receiptTotalValue: { color: '#000000', fontFamily: MONO_FONT, fontSize: 13, fontWeight: '700' },
  done: { alignItems: 'center', padding: 12 },
  doneText: { color: colors.brand, fontWeight: '700' }
  });
}
