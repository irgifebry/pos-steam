import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { palette } from '../theme/palettes';

type ErrorBoundaryProps = { children: ReactNode };
type ErrorBoundaryState = { error: Error | null };

/** Menangkap error render agar aplikasi tidak berhenti di red screen. */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  private reset = (): void => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <View style={styles.screen}>
        <Text accessibilityRole="header" style={styles.title}>Terjadi kesalahan</Text>
        <Text style={styles.message}>
          Layar ini gagal ditampilkan. Data yang sudah tersimpan tetap aman.
        </Text>
        <Text selectable style={styles.detail}>{error.message}</Text>
        <Pressable accessibilityRole="button" onPress={this.reset} style={styles.button}>
          <Text style={styles.buttonText}>Coba lagi</Text>
        </Pressable>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 24,
    backgroundColor: palette.bg,
  },
  title: { color: palette.ink, fontSize: 22, fontWeight: '800' },
  message: { color: palette.muted, textAlign: 'center', lineHeight: 20 },
  detail: {
    color: palette.dangerDark,
    backgroundColor: palette.dangerSoft,
    borderRadius: 5,
    padding: 12,
    fontSize: 12,
  },
  button: {
    marginTop: 6,
    backgroundColor: palette.brand,
    borderRadius: 5,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  buttonText: { color: palette.onBrand, fontWeight: '800' },
});
