import { useState } from 'react';
import { ActivityIndicator, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatIDR } from './PackageList';
import { compressProofImage, toProofDataUrl } from '../lib/proof';
import type { Bank, OrderPaymentInput } from '../types';
import { useStyles } from '../theme/useStyles';
import { useTheme } from '../theme/ThemeContext';
import type { Palette } from '../theme/palettes';

type Props = { visible: boolean; total: number; banks: Bank[]; onClose: () => void; onSubmit: (payment: OrderPaymentInput) => Promise<void> };
type Method = 'cash' | 'transfer';
const nominalButtons = [{ label: 'Pas', value: 0 }, { label: '20rb', value: 20000 }, { label: '50rb', value: 50000 }, { label: '100rb', value: 100000 }];

export function PaymentModal(props: Props) {
  // Key internal membuat state form (nominal, bank, bukti) segar untuk setiap
  // sesi/order baru meski pemanggil tidak memberi key. Reset lewat useEffect
  // ditolak oleh aturan react-hooks/set-state-in-effect di proyek ini.
  return <PaymentModalBody key={`${props.visible ? 'open' : 'closed'}:${props.total}`} {...props} />;
}

function PaymentModalBody({ visible, total, banks, onClose, onSubmit }: Props) {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  const [method, setMethod] = useState<Method>('cash');
  const [cash, setCash] = useState(String(total));
  const [selectedNominal, setSelectedNominal] = useState<string | null>('Pas');
  const [bankId, setBankId] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Bank pilihan bisa dinonaktifkan/dihapus dari Pengaturan saat modal terbuka.
  // Pilihan dihitung ulang dari daftar aktif, jadi bank basi tidak pernah
  // tampil terpilih maupun ikut terkirim.
  const selectedBank = banks.find((bank) => bank.active && bank.id === bankId) ?? null;

  const amount = Number(cash.replace(/[^\d]/g, '')) || 0;
  const change = amount - total;

  async function takeProof() {
    setError('');
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      setError('Izin kamera diperlukan untuk mengambil bukti pembayaran.');
      return;
    }
    setCapturing(true);
    try {
      const options = {
        mediaTypes: ['images' as const],
        // Tanpa cropping: bukti disimpan full frame apa adanya.
        allowsEditing: false,
        quality: 0.5,
        base64: true,
      };
      // Native wajib kamera; web memakai file picker karena kamera tidak tersedia.
      const result = Platform.OS === 'web'
        ? await ImagePicker.launchImageLibraryAsync(options)
        : await ImagePicker.launchCameraAsync(options);
      if (!result.canceled && result.assets[0]) {
        // Kompres dulu (resize + JPEG) agar bukti tidak membengkakkan database.
        const compressed = await compressProofImage(result.assets[0].uri, result.assets[0].width);
        const proof = toProofDataUrl({
          uri: '',
          base64: compressed.base64,
          mimeType: compressed.mimeType,
        });
        if (!proof.ok) {
          setError(proof.message);
          return;
        }
        setProofUrl(proof.dataUrl);
      }
    } catch {
      setError('Gagal mengambil foto bukti pembayaran.');
    } finally {
      setCapturing(false);
    }
  }

  async function submit() {
    setError('');
    if (method === 'cash' && amount < total) { setError('Uang diterima kurang dari total.'); return; }
    if (method === 'transfer') {
      if (!bankId) { setError('Pilih bank tujuan transfer.'); return; }
      if (!selectedBank) { setError('Bank tujuan tidak lagi aktif. Pilih bank lain.'); return; }
      if (!proofUrl) { setError('Foto bukti pembayaran wajib diambil.'); return; }
    }
    setSaving(true);
    try {
      await onSubmit(method === 'cash' ? { method: 'tunai', cashReceived: amount } : { method: 'transfer', bankId: selectedBank?.id ?? bankId, proofUrl });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Pembayaran gagal. Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { paddingBottom: 22 + insets.bottom }]}>
            <Text style={styles.title}>Pembayaran</Text>
            <Text style={styles.total}>{formatIDR(total)}</Text>

            <View style={styles.row}>
              {(['cash', 'transfer'] as const).map((item) => (
                <Pressable
                  key={item}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: method === item }}
                  onPress={() => { setMethod(item); setError(''); }}
                  style={[styles.method, method === item && styles.active]}
                >
                  <Text style={[styles.methodText, method === item && styles.activeText]}>
                    {item === 'cash' ? 'Tunai' : 'Transfer Bank'}
                  </Text>
                </Pressable>
              ))}
            </View>

            {method === 'cash' ? (
              <>
                <Text style={styles.label}>Nominal diterima</Text>
                <View style={styles.row}>
                  {nominalButtons.map(({ label, value }) => {
                    const selected = selectedNominal === label;
                    return (
                      <Pressable
                        key={label}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        onPress={() => {
                          setCash(String(value === 0 ? total : value));
                          setSelectedNominal(label);
                        }}
                        style={[styles.quick, selected && styles.quickActive]}
                      >
                        <Text style={[styles.quickText, selected && styles.quickActiveText]}>{label}</Text>
                      </Pressable>
                    );
                  })}
                </View>
                <TextInput
                  accessibilityLabel="Uang diterima"
                  keyboardType="number-pad"
                  value={cash}
                  onChangeText={(value) => { setCash(value.replace(/\D/g, '')); setSelectedNominal(null); }}
                  style={styles.input}
                />
                <View style={styles.change}>
                  <Text style={styles.label}>Kembalian</Text>
                  <Text style={styles.changeValue}>{formatIDR(Math.max(0, change))}</Text>
                </View>
              </>
            ) : (
              <>
                <Text style={styles.label}>Pilih bank tujuan</Text>
                {banks.filter((bank) => bank.active).map((bank) => {
                  const selected = selectedBank?.id === bank.id;
                  return (
                    <Pressable
                      key={bank.id}
                      accessibilityRole="radio"
                      accessibilityState={{ selected }}
                      onPress={() => setBankId(bank.id)}
                      style={[styles.bank, selected && styles.active]}
                    >
                      <Text style={[styles.name, selected && styles.activeText]}>
                        {bank.name} · {bank.accountNumber}
                      </Text>
                      <Text style={styles.bankSub}>{bank.accountName}</Text>
                    </Pressable>
                  );
                })}
                {!banks.some((bank) => bank.active) && (
                  <Text style={styles.hint}>Belum ada bank aktif. Tambahkan bank melalui Pengaturan.</Text>
                )}
                <Text style={styles.label}>Bukti pembayaran</Text>
                {!!proofUrl && <Image alt="Pratinjau bukti pembayaran" source={{ uri: proofUrl }} style={styles.proofPreview} resizeMode="cover" />}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ disabled: capturing }}
                  disabled={capturing}
                  onPress={() => void takeProof()}
                  style={styles.proofButton}
                >
                  {capturing ? (
                    <ActivityIndicator color={colors.brandDark} />
                  ) : (
                    <Text style={styles.proofButtonText}>{proofUrl ? 'Ganti foto bukti' : Platform.OS === 'web' ? 'Pilih foto bukti' : 'Ambil foto bukti'}</Text>
                  )}
                </Pressable>
                <Text style={styles.hint}>{Platform.OS === 'web' ? 'Pilih foto bukti transfer dari perangkat.' : 'Ambil foto bukti transfer dari pelanggan yang membayar.'}</Text>
              </>
            )}

            {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}

            <View style={styles.row}>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                disabled={saving}
                onPress={onClose}
                style={[styles.cancel, saving && styles.disabled]}
              >
                <Text style={styles.cancelText}>Batal</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: saving }}
                disabled={saving}
                onPress={() => void submit()}
                style={[styles.confirm, saving && styles.disabled]}
              >
                {saving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.confirmText}>Konfirmasi pembayaran</Text>
                )}
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
  card: { maxHeight: '90%', backgroundColor: colors.surface, borderTopLeftRadius: 12, borderTopRightRadius: 12 },
  content: { padding: 22, gap: 14 },
  title: { color: colors.ink, fontSize: 22, fontWeight: '800' },
  total: { color: colors.brandDark, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  row: { flexDirection: 'row', gap: 8 },
  method: { flex: 1, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 6, padding: 12, alignItems: 'center', backgroundColor: colors.surface },
  active: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  methodText: { color: colors.muted, fontWeight: '700' },
  activeText: { color: colors.brandDark },
  label: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  quick: { flex: 1, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: 5, paddingVertical: 10, alignItems: 'center' },
  quickActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
  quickText: { color: colors.ink, fontWeight: '700' },
  quickActiveText: { color: colors.brandDark },
  input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 6, height: 48, paddingHorizontal: 12, color: colors.ink, backgroundColor: colors.surface, fontVariant: ['tabular-nums'] },
  change: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  changeValue: { color: colors.ink, fontSize: 18, fontWeight: '800', fontVariant: ['tabular-nums'] },
  bank: { borderWidth: 1, borderColor: colors.line, padding: 11, borderRadius: 5, gap: 3, backgroundColor: colors.surface },
  name: { color: colors.ink, fontWeight: '700' },
  bankSub: { color: colors.muted, fontSize: 12 },
  hint: { color: colors.warningDark, fontSize: 13 },
  error: { color: colors.dangerDark, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 4, fontSize: 13 },
  proofPreview: { width: '100%', height: 140, borderRadius: 5, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  proofButton: { minHeight: 44, borderRadius: 5, borderWidth: 1, borderColor: colors.brand, backgroundColor: colors.brandSoft, alignItems: 'center', justifyContent: 'center' },
  proofButtonText: { color: colors.brandDark, fontWeight: '800', fontSize: 13 },
  cancel: { padding: 13, borderRadius: 5, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  cancelText: { color: colors.muted, fontWeight: '700' },
  confirm: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 13, borderRadius: 5, backgroundColor: colors.brandDeep },
  confirmText: { color: '#fff', fontWeight: '700', textAlign: 'center' },
  disabled: { opacity: 0.65 },
  });
}
