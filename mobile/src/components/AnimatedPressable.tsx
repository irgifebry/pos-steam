import { forwardRef, useState, type ComponentRef, type ReactNode } from 'react';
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
 * Properti layout yang tidak boleh diduplikasi ke Animated.View dalam.
 * Margin di kedua lapisan membuat jarak dobel, dan position/inset di dalam
 * membuat Pressable luar berukuran 0 saat tombol absolute sehingga area
 * sentuhnya hilang. flex/width/height tetap dibawa ke dalam agar Animated.View
 * mengisi Pressable luar.
 */
const INNER_EXCLUDED_KEYS = new Set<string>([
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
]);

/** Gabungkan transform pemanggil dengan scale tekan; transform pemanggil tidak ditimpa. */
export function mergePressedTransform(transform: ViewStyle['transform']): ViewStyle['transform'] {
  if (transform === undefined) return [{ scale: 0.97 }];
  if (typeof transform === 'string') return `${transform} scale(0.97)`;
  return [...transform, { scale: 0.97 }];
}

/**
 * Pressable dengan feedback tekan yang fluid: scale 0.97 dengan transisi CSS
 * 120ms ease-out di UI thread. Pressable luar hanya membawa layout (visual
 * transparan), Animated.View dalam membawa style tombol sepenuhnya.
 */
export const AnimatedPressable = forwardRef<ComponentRef<typeof Pressable>, AnimatedPressableProps>(function AnimatedPressable(
  { style, children, onPressIn, onPressOut, ...rest },
  ref,
) {
  const [pressed, setPressed] = useState(false);
  const reduced = useReducedMotionFlag();
  const flat = (StyleSheet.flatten(style) ?? {}) as ViewStyle & Record<string, unknown>;
  const outerStyle: Record<string, unknown> = {};
  const innerStyle: Record<string, unknown> = { ...flat };
  for (const key of LAYOUT_KEYS) {
    if (flat[key] !== undefined) outerStyle[key] = flat[key];
  }
  for (const key of INNER_EXCLUDED_KEYS) delete innerStyle[key];
  const hasOwnTransition = flat.transitionProperty !== undefined || flat.transitionDuration !== undefined;
  return (
    <Pressable
      {...rest}
      ref={ref}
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
      <Animated.View
        style={[
          innerStyle as ViewStyle,
          !hasOwnTransition && transitionStyle,
          pressed && !reduced ? { transform: mergePressedTransform(flat.transform) } : null,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
});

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
});
