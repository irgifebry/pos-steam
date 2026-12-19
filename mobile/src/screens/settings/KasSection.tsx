import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useConfirmDialog } from '../../components/ConfirmDialog';
import { useNoticeDialog } from '../../components/NoticeDialog';
import { api } from '../../lib/api';
import { digitsOnly, groupNumber, jakartaDateKey, jakartaTime, rupiah } from '../../lib/format';
import { useTheme } from '../../theme/ThemeContext';
import { useStyles } from '../../theme/useStyles';
import type { Palette } from '../../theme/palettes';
import type { CashShift, CashShiftState } from '../../types';
import { Field } from './shared';

type CashReport = {
  expectedCash?: number;
  totalTunai?: number;
};

export function KasSection() {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const { notify: notice, dialog: noticeDialog } = useNoticeDialog();
  const { confirm, dialog: confirmDialog } = useConfirmDialog();

  const [state, setState] = useState<CashShiftState | null>(null);
  const [report, setReport] = useState<CashReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openingText, setOpeningText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [closingText, setClosingText] = useState('');
  // Hasil tutup kas ditampilkan inline: NoticeDialog tidak boleh dibuka saat
  // ConfirmDialog masih tampil (iOS hanya menampilkan satu Modal).
  const [closeMessage, setCloseMessage] = useState('');

  const load = useCallback(async () => {
    try {
      const [shiftState, cashReport] = await Promise.all([
        api.cashShifts.current(),
        api.reports.cash(jakartaDateKey()) as Promise<CashReport>,
      ]);
      setState(shiftState);
      setReport(cashReport);
    } catch (cause) {
      notice({ title: 'Gagal memuat kas', message: cause instanceof Error ? cause.message : 'Silakan coba lagi.' });
    } finally {
      setLoading(false);
    }
  }, [notice]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const open = state?.open ?? null;
  const history = state?.history ?? [];
  // Satu sumber nilai kas diharapkan untuk kartu, dialog konfirmasi, dan selisih.
  const expectedCash = report?.expectedCash ?? open?.openingCash ?? 0;

  async function handleOpen() {
    if (openingText.trim() === '') {
      notice({ title: 'Saldo awal kosong', message: 'Isi saldo awal kas sebelum membuka kas.' });
      return;
    }
    const openingCash = Number(digitsOnly(openingText)) || 0;
    setSaving(true);
    try {
      const next = await api.cashShifts.open({ openingCash, note: noteText.trim() });
      setState(next);
      setOpeningText('');
      setNoteText('');
      notice({ title: 'Kas dibuka', message: `Saldo awal ${rupiah(openingCash)}.` });
      void load();
    } catch (cause) {
      notice({ title: 'Gagal membuka kas', message: cause instanceof Error ? cause.message : 'Silakan coba lagi.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleClose() {
    if (!open) return;
    if (closingText.trim() === '') {
      notice({ title: 'Uang fisik kosong', message: 'Isi uang fisik di laci sebelum menutup kas.' });
      return;
    }
    const closingCash = Number(digitsOnly(closingText)) || 0;
    setCloseMessage('');
    confirm({
      title: 'Tutup kas?',
      message: `Uang fisik di laci: ${rupiah(closingCash)}. Kas diharapkan ${rupiah(expectedCash)}.`,
      confirmLabel: 'Tutup kas',
      cancelLabel: 'Batal',
      onConfirm: async () => {
        setSaving(true);
        try {
          const next = await api.cashShifts.close(open.id, closingCash);
          setState(next);
          setClosingText('');
          const closed = next.history.find((shift) => shift.id === open.id);
          const diff = closed?.difference ?? 0;
          setCloseMessage(diff === 0
            ? 'Kas ditutup. Kas cocok dengan sistem.'
            : `Kas ditutup. Selisih ${rupiah(diff)} dari kas diharapkan.`);
          void load();
        } catch (cause) {
          // Error tetap di dalam alur konfirmasi (ConfirmDialog punya slot error).
          throw new Error(cause instanceof Error ? cause.message : 'Gagal menutup kas. Silakan coba lagi.');
        } finally {
          setSaving(false);
        }
      },
    });
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={colors.brand} />
        <Text style={styles.muted}>Memuat kas…</Text>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <Text style={styles.title}>Kas Harian</Text>
      <Text style={styles.subtitle}>
        Buka kas di awal hari dan tutup saat selesai. Transaksi tunai tercatat otomatis ke shift yang terbuka.
      </Text>

      {!!closeMessage && <Text accessibilityRole="alert" style={styles.closeMessage}>{closeMessage}</Text>}

      {open ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Kas sedang terbuka</Text>
          <View style={styles.row}><Text style={styles.label}>Dibuka oleh</Text><Text style={styles.value}>{open.openedByName} · {jakartaTime(open.openedAt)}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Kas awal</Text><Text style={styles.value}>{rupiah(open.openingCash)}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Tunai masuk</Text><Text style={styles.value}>{rupiah(report?.totalTunai ?? 0)}</Text></View>
          <View style={styles.row}><Text style={styles.labelBold}>Kas diharapkan</Text><Text style={styles.valueBold}>{rupiah(expectedCash)}</Text></View>

          <Field label="Uang fisik saat tutup" styles={styles}>
            <TextInput
              accessibilityLabel="Uang fisik saat tutup"
              keyboardType="number-pad"
              onChangeText={(value) => setClosingText(groupNumber(value))}
              placeholder="0"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={closingText}
            />
          </Field>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => void handleClose()} style={[styles.primaryButton, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.primaryText}>Tutup Kas</Text>}
          </Pressable>
        </View>
      ) : (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Belum ada kas terbuka</Text>
          <Field label="Saldo awal kas" styles={styles}>
            <TextInput
              accessibilityLabel="Saldo awal kas"
              keyboardType="number-pad"
              onChangeText={(value) => setOpeningText(groupNumber(value))}
              placeholder="0"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={openingText}
            />
          </Field>
          <Field label="Catatan (opsional)" styles={styles}>
            <TextInput
              accessibilityLabel="Catatan shift kas"
              onChangeText={setNoteText}
              placeholder="Contoh: shift pagi"
              placeholderTextColor={colors.muted}
              style={styles.input}
              value={noteText}
            />
          </Field>
          <Pressable accessibilityRole="button" disabled={saving} onPress={() => void handleOpen()} style={[styles.primaryButton, saving && styles.disabled]}>
            {saving ? <ActivityIndicator color={colors.onBrand} /> : <Text style={styles.primaryText}>Buka Kas</Text>}
          </Pressable>
        </View>
      )}

      <Text style={styles.sectionTitle}>Riwayat Shift</Text>
      {history.length ? history.map((shift: CashShift) => (
        <View key={shift.id} style={styles.historyRow}>
          <View style={styles.historyTop}>
            <Text style={styles.historyDate}>{shift.date === jakartaDateKey() ? 'Hari ini' : shift.date}</Text>
            <Text style={shift.closedAt ? styles.badgeClosed : styles.badgeOpen}>
              {shift.closedAt ? 'Ditutup' : 'Berjalan'}
            </Text>
          </View>
          <Text style={styles.muted}>{shift.openedByName} · dibuka {jakartaTime(shift.openedAt)}</Text>
          <View style={styles.row}><Text style={styles.label}>Awal</Text><Text style={styles.value}>{rupiah(shift.openingCash)}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Akhir fisik</Text><Text style={styles.value}>{shift.closingCash != null ? rupiah(shift.closingCash) : '-'}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Diharapkan</Text><Text style={styles.value}>{shift.expectedCash != null ? rupiah(shift.expectedCash) : '-'}</Text></View>
          <View style={styles.row}><Text style={styles.label}>Selisih</Text><Text style={styles.value}>{shift.difference != null ? rupiah(shift.difference) : '-'}</Text></View>
          {!!shift.note && <Text style={styles.muted}>Catatan: {shift.note}</Text>}
        </View>
      )) : (
        <Text style={styles.muted}>Belum ada riwayat shift kas.</Text>
      )}

      {noticeDialog}
      {confirmDialog}
    </View>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    wrap: { gap: 12 },
    center: { alignItems: 'center', gap: 8, paddingVertical: 32 },
    title: { color: colors.ink, fontSize: 18, fontWeight: '800' },
    subtitle: { color: colors.muted, fontSize: 13, lineHeight: 19 },
    card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 16, gap: 10 },
    cardTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
    sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800', marginTop: 8 },
    row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
    field: { gap: 6 },
    label: { color: colors.muted, fontSize: 13 },
    labelBold: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    value: { color: colors.ink, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
    valueBold: { color: colors.brandDark, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
    input: { borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 5, paddingHorizontal: 12, paddingVertical: 10, color: colors.ink, backgroundColor: colors.surface, fontSize: 15 },
    primaryButton: { minHeight: 48, borderRadius: 6, backgroundColor: colors.brand, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
    primaryText: { color: colors.onBrand, fontWeight: '800' },
    disabled: { opacity: 0.6 },
    muted: { color: colors.muted, fontSize: 12, lineHeight: 17 },
    closeMessage: { color: colors.successDark, backgroundColor: colors.successSoft, borderRadius: 5, padding: 10, fontSize: 13, fontWeight: '700' },
    historyRow: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 7, padding: 14, gap: 6 },
    historyTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    historyDate: { color: colors.ink, fontSize: 14, fontWeight: '800' },
    badgeOpen: { color: colors.warningDark, backgroundColor: colors.warningSoft, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 3, fontSize: 11, fontWeight: '800', overflow: 'hidden' },
    badgeClosed: { color: colors.brandDark, backgroundColor: colors.brandSoft, borderRadius: 5, paddingHorizontal: 8, paddingVertical: 3, fontSize: 11, fontWeight: '800', overflow: 'hidden' },
  });
}
