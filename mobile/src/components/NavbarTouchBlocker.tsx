import { Pressable, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { floatingTabBarClearance } from '../navigation/types';

type Props = {
  /** Tambahan tinggi untuk konten melayang lain di atas navbar (mis. float bar Kasir). */
  extraHeight?: number;
};

/**
 * Layer penahan sentuh transparan setinggi zona navbar melayang (dari tepi bawah
 * layar sampai atas navbar). Konten yang terlihat lewat di belakang/sekeliling
 * navbar tidak bisa tertekan tidak sengaja; tab bar sendiri berada di layer
 * navigator di atasnya sehingga tetap bisa dipencet normal.
 */
export function NavbarTouchBlocker({ extraHeight = 0 }: Props) {
  const insets = useSafeAreaInsets();
  return (
    <Pressable
      accessible={false}
      focusable={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      onPress={() => undefined}
      style={[styles.blocker, { height: floatingTabBarClearance(insets.bottom) + extraHeight }]}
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
