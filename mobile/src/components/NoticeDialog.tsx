import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useStyles } from '../theme/useStyles';
import { radii, type Palette } from '../theme/palettes';
import { DialogShell } from './DialogShell';

export type NoticeOptions = { title: string; message?: string; actionLabel?: string };

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  actionLabel: string;
  onClose: () => void;
};

export function NoticeDialog({ visible, title, message, actionLabel, onClose }: Props) {
  const styles = useStyles(buildStyles);
  return (
    <DialogShell visible={visible} title={title} message={message} onRequestClose={onClose}>
      <Pressable accessibilityRole="button" onPress={onClose} style={styles.action}>
        <Text style={styles.actionText}>{actionLabel}</Text>
      </Pressable>
    </DialogShell>
  );
}

/**
 * Pesan/error yang tetap terlihat di Expo Web.
 * Alert.alert tidak merender dialog di web, jadi semua feedback memakai Modal.
 */
export function useNoticeDialog() {
  const [options, setOptions] = useState<NoticeOptions | null>(null);
  const notify = useCallback((next: NoticeOptions) => setOptions(next), []);
  const close = useCallback(() => setOptions(null), []);
  const dialog = (
    <NoticeDialog
      visible={Boolean(options)}
      title={options?.title ?? ''}
      message={options?.message}
      actionLabel={options?.actionLabel ?? 'Tutup'}
      onClose={close}
    />
  );
  return { notify, dialog };
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    action: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 13, borderRadius: radii.sm, backgroundColor: colors.brandDeep },
    actionText: { color: '#fff', fontWeight: '700' },
  });
}
