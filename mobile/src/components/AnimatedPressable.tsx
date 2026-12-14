import { Pressable, StyleSheet, type PressableProps, type PressableStateCallbackType, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier, useReducedMotion } from 'react-native-reanimated';

const AnimatedPressableBase = Animated.createAnimatedComponent(Pressable);

type AnimatedPressableProps = Omit<PressableProps, 'style'> & {
  style?: StyleProp<ViewStyle>;
};

/**
 * Pressable dengan feedback tekan yang fluid: scale 0.97 dengan transisi CSS
 * 120ms ease-out di UI thread (bukan animasi JS per frame).
 */
export function AnimatedPressable({ style, children, ...rest }: AnimatedPressableProps) {
  const reduced = useReducedMotion();
  return (
    <AnimatedPressableBase
      {...rest}
      pressRetentionOffset={rest.pressRetentionOffset ?? 16}
      style={({ pressed }: PressableStateCallbackType) => [style, transitionStyle, pressed && !reduced ? styles.pressed : null]}
    >
      {children}
    </AnimatedPressableBase>
  );
}

// Properti transisi CSS Reanimated belum ada di tipe ViewStyle react-native.
const transitionStyle = {
  transitionProperty: 'transform',
  transitionDuration: '120ms',
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
} as unknown as ViewStyle;

const styles = StyleSheet.create({
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
