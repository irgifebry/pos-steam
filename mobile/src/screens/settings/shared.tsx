import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { X } from 'lucide-react-native';
import { AnimatedPressable } from '../../components/AnimatedPressable';
import { useTheme } from '../../theme/ThemeContext';
import { useStyles } from '../../theme/useStyles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Palette } from '../../theme/palettes';

export type SettingsStyles = ReturnType<typeof buildStyles>;

export const roleName = (role: string) => (role === 'admin' ? 'Admin' : role);
export const vehicleLabel = (vehicleType: string) => (vehicleType === 'mobil' ? 'Mobil' : 'Motor');

// ─── Modal generik ────────────────────────────────────────────────────────────

export function CrudModal({
  visible,
  title,
  onClose,
  onSave,
  saving,
  error,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onSave: () => void;
  saving: boolean;
  error: string;
  children: React.ReactNode;
}) {
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  const close = () => {
    if (!saving) onClose();
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={[styles.modalOverlay, { paddingBottom: insets.bottom }]} behavior="padding">
        <View style={styles.modalSheet}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>{title}</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Tutup"
              disabled={saving}
              onPress={close}
              style={styles.modalClose}
            >
              <X size={16} color={colors.muted} />
            </Pressable>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.modalBody}>
            {children}
            {!!error && (
              <Text accessibilityRole="alert" style={styles.formError}>
                {error}
              </Text>
            )}
            <AnimatedPressable
              accessibilityRole="button"
              disabled={saving}
              onPress={onSave}
              style={[styles.saveBtn, saving && styles.disabled]}
            >
              {saving ? (
                <ActivityIndicator color={colors.onBrand} />
              ) : (
                <Text style={styles.saveBtnText}>Simpan</Text>
              )}
            </AnimatedPressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ─── Konfirmasi hapus inline ──────────────────────────────────────────────────
// Konfirmasi dirender di dalam CrudModal, bukan sebagai Modal kedua: iOS hanya
// menampilkan satu Modal sehingga dialog bertumpuk bisa tidak terlihat.
export function DeleteAction({
  label,
  onDelete,
  styles,
}: {
  label: string;
  onDelete: () => Promise<void>;
  styles: SettingsStyles;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!armed) {
    return (
      <Pressable accessibilityRole="button" style={styles.deleteBtn} onPress={() => setArmed(true)}>
        <Text style={styles.deleteBtnText}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <View style={styles.deleteConfirm}>
      <Text style={styles.deleteConfirmText}>Hapus permanen? Tindakan ini tidak bisa dibatalkan.</Text>
      {!!error && <Text accessibilityRole="alert" style={styles.deleteConfirmText}>{error}</Text>}
      <View style={styles.rowActions2}>
        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => { setArmed(false); setError(''); }}
          style={[styles.textBtn, busy && styles.disabled]}
        >
          <Text style={styles.textBtnText}>Batal</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            setError('');
            onDelete()
              .catch((cause) => setError(cause instanceof Error ? cause.message : 'Gagal menghapus. Silakan coba lagi.'))
              .finally(() => setBusy(false));
          }}
          style={[styles.textBtn, styles.textBtnDanger, busy && styles.disabled]}
        >
          <Text style={styles.textBtnTextDanger}>{busy ? 'Menghapus…' : 'Hapus'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

// ─── Error state dengan aksi coba lagi ───────────────────────────────────────

export function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  const styles = useStyles(buildStyles);
  return (
    <View style={styles.errorBox}>
      <Text accessibilityRole="alert" style={styles.errorText}>
        {message}
      </Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={styles.retryBtn}>
        <Text style={styles.retryText}>Coba lagi</Text>
      </Pressable>
    </View>
  );
}

// ─── Tab kendaraan ────────────────────────────────────────────────────────────

export type VehicleTabKey = 'motor' | 'mobil';

export function VehicleTabs({
  value,
  onChange,
  motorCount,
  mobilCount,
}: {
  value: VehicleTabKey;
  onChange: (value: VehicleTabKey) => void;
  motorCount: number;
  mobilCount: number;
}) {
  const styles = useStyles(buildStyles);
  const tabs = [
    { key: 'motor' as const, label: 'Motor', count: motorCount },
    { key: 'mobil' as const, label: 'Mobil', count: mobilCount },
  ];
  return (
    <View style={styles.vehicleTabs}>
      {tabs.map((tab) => (
        <Pressable
          key={tab.key}
          accessibilityRole="button"
          accessibilityState={{ selected: value === tab.key }}
          onPress={() => onChange(tab.key)}
          style={[styles.vehicleTab, value === tab.key && styles.vehicleTabActive]}
        >
          <Text style={[styles.vehicleTabText, value === tab.key && styles.vehicleTabTextActive]}>
            {tab.label} · {tab.count}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// ─── Helper kecil ─────────────────────────────────────────────────────────────

export function Field({
  label,
  children,
  styles,
}: React.PropsWithChildren<{
  label: string;
  styles: { field: StyleProp<ViewStyle>; label: StyleProp<TextStyle> };
}>) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {children}
    </View>
  );
}

export function buildStyles(colors: Palette) {
  return StyleSheet.create({
    flex: { flex: 1, backgroundColor: colors.bg },
    content: { padding: 16, gap: 13, flexGrow: 1 },
    eyebrow: { color: colors.brandDark, fontSize: 11, fontWeight: '800', letterSpacing: 1.4 },
    title: { color: colors.ink, fontSize: 24, fontWeight: '800' },
    subtitle: { color: colors.muted, fontSize: 13, marginTop: -2 },
    profileCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8 },
    avatar: { width: 46, height: 46, borderRadius: 8, backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
    avatarText: { color: colors.brandDark, fontSize: 19, fontWeight: '800' },
    profileDetails: { flex: 1, gap: 3 },
    profileName: { color: colors.ink, fontSize: 15, fontWeight: '800' },
    profileEmail: { color: colors.muted, fontSize: 12 },
    profileMeta: { color: colors.brandDark, fontSize: 11, fontWeight: '700' },
    section: { gap: 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line, borderRadius: 8, padding: 16 },
    sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    sectionTitle: { color: colors.ink, fontSize: 15, fontWeight: '800' },
    count: { color: colors.muted, fontSize: 12 },
    vehicleTabs: { flexDirection: 'row', gap: 8, marginTop: 10 },
    vehicleTab: {
      flex: 1,
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 6,
      borderWidth: 1,
      borderColor: colors.line,
      backgroundColor: colors.surface,
    },
    vehicleTabActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
    vehicleTabText: { color: colors.muted, fontSize: 12.5, fontWeight: '800' },
    vehicleTabTextActive: { color: colors.brandDark },
    tabRows: { gap: 8, marginTop: 10 },
    addBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, backgroundColor: colors.brand, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 6 },
    addBtnText: { color: colors.onBrand, fontSize: 12, fontWeight: '800' },
    field: { gap: 6 },
    label: { color: colors.ink, fontSize: 12, fontWeight: '700' },
    input: { minHeight: 46, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 5, paddingHorizontal: 12, color: colors.ink, backgroundColor: colors.surface, fontSize: 14 },
    listRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 9, borderTopWidth: 1, borderTopColor: colors.bg, paddingTop: 10 },
    rowDetails: { flex: 1, gap: 4 },
    rowActions: { gap: 6 },
    rowTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    price: { color: colors.brandDark, fontSize: 12, fontWeight: '700' },
    accountNumber: { color: colors.ink, fontSize: 13, fontWeight: '700' },
    badgeGroup: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
    badge: { alignSelf: 'flex-start', borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3 },
    badgeText: { fontSize: 10, fontWeight: '800' },
    vehicleBadge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line },
    vehicleBadgeText: { color: colors.brandDark, fontSize: 10, fontWeight: '800' },
    inactiveBadge: { borderRadius: 10, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: colors.warningSoft, borderWidth: 1, borderColor: colors.warning },
    inactiveBadgeText: { color: colors.warningDark, fontSize: 10, fontWeight: '800' },
    textBtn: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 4, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
    textBtnPrimary: { borderColor: colors.brandSoft, backgroundColor: colors.brandSoft },
    textBtnWarning: { borderColor: colors.warningSoft, backgroundColor: colors.warningSoft },
    textBtnDanger: { borderColor: colors.dangerSoft, backgroundColor: colors.dangerSoft },
    textBtnText: { fontSize: 12, fontWeight: '800', color: colors.brandDark },
    textBtnTextWarning: { fontSize: 12, fontWeight: '800', color: colors.warningDark },
    textBtnTextDanger: { fontSize: 12, fontWeight: '800', color: colors.dangerDark },
    deleteBtn: {
      minHeight: 44,
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: 5,
      borderWidth: 1,
      borderColor: colors.dangerSoft,
      backgroundColor: colors.dangerSoft,
    },
    deleteBtnText: { color: colors.dangerDark, fontSize: 13, fontWeight: '800' },
    deleteConfirm: { gap: 8, backgroundColor: colors.dangerSoft, borderRadius: 5, padding: 10 },
    deleteConfirmText: { color: colors.dangerDark, fontSize: 12, fontWeight: '700' },
    summaryList: { marginTop: 8 },
    summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: colors.line },
    summaryCopy: { flex: 1, gap: 3 },
    summaryTitle: { color: colors.ink, fontSize: 13, fontWeight: '800' },
    summaryMeta: { color: colors.muted, fontSize: 11 },
    summaryAction: { alignItems: 'flex-end', gap: 6 },
    summaryValue: { color: colors.brandDark, fontSize: 13, fontWeight: '800' },
    summaryValueEmpty: { color: colors.muted, fontSize: 12, fontWeight: '600' },
    royaltyFormHint: { color: colors.muted, fontSize: 11, lineHeight: 15 },
    banner: { backgroundColor: colors.brandSoft, borderWidth: 1, borderColor: colors.line, borderRadius: 6, padding: 12 },
    bannerText: { color: colors.brandDeep, fontSize: 12, lineHeight: 17 },
    specialInputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 6 },
    specialInputWrap: { flex: 1, gap: 5 },
    specialInput: { minHeight: 42, fontSize: 13 },
    specialSaveBtn: { minHeight: 44 },
    specialHint: { color: colors.muted, fontSize: 11, lineHeight: 15 },
    rowActions2: { flexDirection: 'row', gap: 6 },
    saveBtn: { minHeight: 46, backgroundColor: colors.brand, borderRadius: 5, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
    saveBtnText: { color: colors.onBrand, fontSize: 13, fontWeight: '800' },
    disabled: { opacity: 0.55 },
    logoutButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', borderRadius: 6, borderWidth: 1, borderColor: colors.dangerSoft, backgroundColor: colors.surface, paddingHorizontal: 14 },
    logoutText: { color: colors.danger, fontWeight: '800' },
    // Modal styles
    modalOverlay: { flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end' },
    modalSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 12, borderTopRightRadius: 12, maxHeight: '90%' },
    modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 1, borderBottomColor: colors.line },
    modalTitle: { color: colors.ink, fontSize: 18, fontWeight: '800' },
    modalClose: { width: 44, height: 44, borderRadius: 8, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
    modalBody: { padding: 20, gap: 14 },
    formError: { color: colors.dangerDark, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 4, fontSize: 13 },
    errorBox: { backgroundColor: colors.dangerSoft, borderRadius: 5, padding: 11, gap: 6 },
    errorText: { color: colors.dangerDark, fontSize: 13 },
    retryBtn: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
    retryText: { color: colors.brandDark, fontWeight: '800' },
    // Segment control
    segmentRow: { flexDirection: 'row', gap: 8 },
    segment: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.inputBorder, borderRadius: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
    segmentActive: { borderColor: colors.brand, backgroundColor: colors.brandSoft },
    segmentText: { color: colors.muted, fontWeight: '700', fontSize: 13 },
    segmentTextActive: { color: colors.brandDark },
    // 2-col row
    row2: { flexDirection: 'row', gap: 10 },
    muted: { color: colors.muted, fontSize: 12 },
    successText: { color: colors.successDark, fontSize: 12, fontWeight: '700' },
    emptyState: { alignItems: 'flex-start', gap: 10, paddingVertical: 12 },
    emptyCta: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', backgroundColor: colors.brandSoft, borderRadius: 4, paddingHorizontal: 12, paddingVertical: 8 },
    emptyCtaText: { color: colors.brandDark, fontWeight: '800', fontSize: 13 },
  });
}
