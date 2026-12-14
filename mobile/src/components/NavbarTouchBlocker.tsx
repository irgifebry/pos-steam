import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { floatingTabBarClearance } from '../navigation/types';

/**
 * Layer penahan sentuh transparan setinggi zona navbar melayang (dari tepi bawah
 * layar sampai atas navbar). Konten yang terlihat lewat di belakang/sekeliling
 * navbar tidak bisa tertekan tidak sengaja; tab bar sendiri berada di layer
 * navigator di atasnya sehingga tetap bisa dipencet normal.
 */
export function NavbarTouchBlocker() {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessibilityElementsHidden
      importantForAccessibility="no"
      onPress={() => undefined}
      style={[styles.blocker, { height: floatingTabBarClearance(insets.bottom) }]}
    />
  );
}

const styles = StyleSheet.create({
  blocker: {
    position: 'absolute',
    start: 0,
    end: 0,
    bottom: 0,
    backgroundColor: 'transparent',
  },
});
