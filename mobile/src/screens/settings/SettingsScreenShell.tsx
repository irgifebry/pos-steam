import { ScrollView, StyleSheet } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useStyles } from '../../theme/useStyles';
import { EASE_OUT, useReducedMotionFlag } from '../../lib/motion';
import type { Palette } from '../../theme/palettes';

const SHELL_ENTER = FadeInDown.duration(240).easing(EASE_OUT);
const SHELL_FADE = FadeIn.duration(160);

export function SettingsScreenShell({ children }: { children: React.ReactNode }) {
  const styles = useStyles(buildStyles);
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotionFlag();
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom, 16) + 24 }]}
    >
      <Animated.View entering={reducedMotion ? SHELL_FADE : SHELL_ENTER} style={styles.fill}>
        {children}
      </Animated.View>
    </ScrollView>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    content: { flexGrow: 1, backgroundColor: colors.bg, padding: 16 },
    fill: { flexGrow: 1 },
  });
}
