import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cubicBezier } from 'react-native-reanimated';
import { useReducedMotionFlag } from '../lib/motion';

type AnimatedPressableProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

const LAYOUT_KEYS = [
  'flex',
  'flexGrow',
  'flexShrink',
  'alignSelf',
  'width',
  'height',
  'minWidth',
  'minHeight',
  'maxWidth',
  'maxHeight',
  'margin',
  'marginHorizontal',
  'marginVertical',
  'marginTop',
  'marginBottom',
  'marginLeft',
  'marginRight',
  'marginStart',
  'marginEnd',
  'position',
  'start',
  'end',
  'top',
  'bottom',
  'left',
  'right',
] as const;

/**
 * Pressable dengan feedback tekan yang fluid: scale 0.97 dengan transisi CSS
 * 120ms ease-out di UI thread. Pressable luar hanya membawa layout (visual
 * transparan), Animated.View dalam membawa style tombol sepenuhnya.
 */
export function AnimatedPressable({ style, children, onPressIn, onPressOut, ...rest }: AnimatedPressableProps) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotionFlag();
  const flat = StyleSheet.flatten(style) ?? {};
  const outerStyle: Record<string, unknown> = {};
  for (const key of LAYOUT_KEYS) {
    if (flat[key] !== undefined) outerStyle[key] = flat[key];
  }
  return (
    <Pressable
      {...rest}
      pressRetentionOffset={rest.pressRetentionOffset ?? 16}
      onPressIn={(event) => {
        setPressed(true);
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setPressed(false);
        onPressOut?.(event);
      }}
      style={[outerStyle as ViewStyle, styles.outer]}
    >
      <Animated.View style={[style, transitionStyle, pressed && !reduced ? styles.pressed : null]}>{children}</Animated.View>
    </Pressable>
  );
}

// Properti transisi CSS Reanimated belum ada di tipe ViewStyle react-native.
const transitionStyle = {
  transitionProperty: 'transform',
  transitionDuration: '120ms',
  transitionTimingFunction: cubicBezier(0.23, 1, 0.32, 1),
} as unknown as ViewStyle;

const styles = StyleSheet.create({
  outer: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    // alignItems dari style tombol (mis. 'center') tidak boleh menyusutkan Animated.View
    // dalam; ia harus stretch selebar Pressable luar.
    alignItems: 'stretch',
  },
  pressed: {
    transform: [{ scale: 0.97 }],
  },
});
