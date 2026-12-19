import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import { useStyles } from '../theme/useStyles';
import { radii, type Palette } from '../theme/palettes';
import { DialogShell } from './DialogShell';

export type ConfirmOptions = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void | Promise<void>;
};

type Props = {
  visible: boolean;
  title: string;
  message?: string;
  confirmLabel: string;
  cancelLabel: string;
  destructive: boolean;
  saving: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel,
  destructive,
  saving,
  error,
  onCancel,
  onConfirm,
}: Props) {
  const styles = useStyles(buildStyles);
  return (
    <DialogShell visible={visible} title={title} message={message} error={error} onRequestClose={onCancel}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: saving }}
        disabled={saving}
        onPress={onCancel}
        style={[styles.cancel, saving && styles.disabled]}
      >
        <Text style={styles.cancelText}>{cancelLabel}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: saving }}
        disabled={saving}
        onPress={onConfirm}
        style={[styles.confirm, destructive && styles.destructive, saving && styles.disabled]}
      >
        {saving ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.confirmText}>{confirmLabel}</Text>
        )}
      </Pressable>
    </DialogShell>
  );
}

/**
 * Konfirmasi yang tampil identik di web dan native.
 * Alert.alert tidak merender dialog di Expo Web, jadi konfirmasi memakai Modal.
 */
export function useConfirmDialog() {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const confirm = useCallback((next: ConfirmOptions) => {
    setError('');
    setOptions(next);
  }, []);

  const cancel = useCallback(() => {
    if (!saving) setOptions(null);
  }, [saving]);

  const accept = useCallback(async () => {
    if (!options || saving) return;
    setSaving(true);
    setError('');
    try {
      await options.onConfirm();
      setOptions(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Silakan coba lagi.');
    } finally {
      setSaving(false);
    }
  }, [options, saving]);

  const dialog = (
    <ConfirmDialog
      visible={Boolean(options)}
      title={options?.title ?? ''}
      message={options?.message}
      confirmLabel={options?.confirmLabel ?? 'Konfirmasi'}
      cancelLabel={options?.cancelLabel ?? 'Batal'}
      destructive={Boolean(options?.destructive)}
      saving={saving}
      error={error}
      onCancel={cancel}
      onConfirm={() => void accept()}
    />
  );

  return { confirm, dialog };
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    cancel: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 13, borderRadius: radii.sm, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
    cancelText: { color: colors.muted, fontWeight: '700' },
    confirm: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 13, borderRadius: radii.sm, backgroundColor: colors.brandDeep },
    destructive: { backgroundColor: colors.dangerDark },
    confirmText: { color: '#fff', fontWeight: '700' },
    disabled: { opacity: 0.65 },
  });
}
