import type { ReactNode } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles } from '../theme/useStyles';
import { radii, type Palette } from '../theme/palettes';

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  error?: string;
  onRequestClose: () => void;
  /** Baris aksi dialog (satu atau beberapa tombol). */
  children: ReactNode;
};

/**
 * Chrome dialog bersama untuk ConfirmDialog dan NoticeDialog: backdrop, kartu,
 * judul, pesan, slot error, dan baris aksi. Isi aksi tetap milik pemanggil.
 */
export function DialogShell({ visible, title, message, error, onRequestClose, children }: Props) {
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onRequestClose}>
      <View style={[styles.backdrop, { paddingBottom: 20 + insets.bottom }]}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          {!!message && <Text style={styles.message}>{message}</Text>}
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
          <View style={styles.actions}>{children}</View>
        </View>
      </View>
    </Modal>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    backdrop: { flex: 1, backgroundColor: colors.scrim, alignItems: 'center', justifyContent: 'center', padding: 20 },
    card: { width: '100%', maxWidth: 360, backgroundColor: colors.surface, borderRadius: radii.lg, padding: 20, gap: 12 },
    title: { color: colors.ink, fontSize: 18, fontWeight: '800' },
    message: { color: colors.muted, fontSize: 14, lineHeight: 20 },
    error: { color: colors.dangerDark, backgroundColor: colors.dangerSoft, padding: 10, borderRadius: 4, fontSize: 13 },
    actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  });
}
