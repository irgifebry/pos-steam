import { useNavigation } from '@react-navigation/native';
import { ChevronLeft } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { AnimatedPressable } from './AnimatedPressable';
import { useTheme } from '../theme/ThemeContext';

/**
 * Tombol kembali kustom untuk header subhalaman (stack): memberi feedback
 * tekan yang jelas (scale 0,97) seperti tombol utama lain, karena tombol
 * back bawaan native tidak bisa diberi feedback.
 */
export function StackBackButton() {
  const navigation = useNavigation();
  const { colors } = useTheme();
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel="Kembali"
      hitSlop={12}
      onPress={() => navigation.goBack()}
      style={styles.button}
    >
      <ChevronLeft size={26} color={colors.ink} />
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 6,
  },
});
