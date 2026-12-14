import {
  BottomTabBarHeightCallbackContext,
  createBottomTabNavigator,
  type BottomTabBarProps,
} from '@react-navigation/bottom-tabs';
import { CommonActions } from '@react-navigation/native';
import * as Haptics from 'expo-haptics';
import { BarChart3, ListChecks, Settings, ShoppingCart } from 'lucide-react-native';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Easing as RnEasing, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { AntreanScreen } from '../screens/AntreanScreen';
import { KasirScreen } from '../screens/KasirScreen';
import { LaporanScreen } from '../screens/LaporanScreen';
import { PengaturanScreen } from '../screens/PengaturanScreen';
import { AppHeader } from '../components/AppHeader';
import { useTheme } from '../theme/ThemeContext';
import { FLOATING_TAB_BAR_HEIGHT, floatingTabBarBottom } from './types';
import { EASE_IN_OUT, EASE_OUT, useReducedMotionFlag } from '../lib/motion';

const Tab = createBottomTabNavigator();

const tabIcons = {
  Kasir: ShoppingCart,
  Antrean: ListChecks,
  Laporan: BarChart3,
  Pengaturan: Settings,
} as const;

// Tab bar melayang betulan: container absolute di atas konten (bukan layer di layout),
// konten scroll lewat di belakangnya. Indikator terpilih adalah pill berukuran tetap
// per-tab (lebar item - 16, tinggi 52) yang meluncur antar-tab dengan timing
// ease-in-out 260ms di UI thread — posisinya selalu simetris di tengah item, termasuk
// tab tepi. Hover/press pada tab tidak aktif menampilkan pill yang sama secara statis
// dengan opacity lebih rendah. Panjang navbar (start/end 16) sama dengan layout
// "Buat antrean" di Kasir. start/end dipakai (bukan left/right) karena di Yoga
// start/end menang atas left/right.
function FloatingTabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const { colors } = useTheme();
  const reduced = useReducedMotionFlag();
  const reportHeight = useContext(BottomTabBarHeightCallbackContext);
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const pillX = useSharedValue(0);
  const pillW = useSharedValue(0);
  const pillInitialized = useRef(false);

  useEffect(() => {
    const layout = layouts[state.routes[state.index]?.key ?? ''];
    if (!layout) return;
    const targetX = layout.x + 8;
    const targetW = Math.max(layout.width - 16, 0);
    if (!pillInitialized.current) {
      pillX.set(targetX);
      pillW.set(targetW);
      pillInitialized.current = true;
      return;
    }
    if (reduced) {
      pillX.set(targetX);
      pillW.set(targetW);
      return;
    }
    pillX.set(withTiming(targetX, { duration: 260, easing: EASE_IN_OUT }));
    pillW.set(withTiming(targetW, { duration: 260, easing: EASE_IN_OUT }));
  }, [state.index, state.routes, layouts, reduced, pillX, pillW]);

  const pillStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: pillX.get() }],
    width: pillW.get(),
  }));

  const navigateToIndex = (index: number) => {
    const route = state.routes[index];
    if (!route || index === state.index) return;
    void Haptics.selectionAsync().catch(() => undefined);
    navigation.dispatch({ ...CommonActions.navigate(route.name, route.params), target: state.key });
  };

  // Tahan pill tab aktif lalu geser: sentuhan ditahan >=350ms lalu bergerak >8dp
  // mengambil alih responder dari Pressable item; pill mengikuti jari (clamp dalam
  // rentang tab pertama-terakhir); lepas di dekat tab lain berpindah ke sana, lepas
  // di tempat semula pill kembali dengan animasi. Tap biasa tetap lewat Pressable.
  const focusedLayout = layouts[state.routes[state.index]?.key ?? ''];
  const focusedPillX = focusedLayout ? focusedLayout.x + 8 : 0;
  const focusedPillW = focusedLayout ? Math.max(focusedLayout.width - 16, 0) : 0;
  const firstLayout = layouts[state.routes[0]?.key ?? ''];
  const lastLayout = layouts[state.routes[state.routes.length - 1]?.key ?? ''];
  const minPillX = firstLayout ? firstLayout.x + 8 : 0;
  const maxPillX = lastLayout ? lastLayout.x + 8 : 0;
  const touchStartRef = useRef({ time: 0 });
  const dragStartRef = useRef(0);
  const dragHandlersRef = useRef<{
    grant: () => void;
    move: (dx: number) => void;
    release: (dx: number, vx: number) => void;
    terminate: () => void;
  } | null>(null);
  useEffect(() => {
    dragHandlersRef.current = {
      grant: () => {
        dragStartRef.current = focusedPillX;
      },
      move: (dx) => {
        pillX.set(Math.min(maxPillX, Math.max(minPillX, dragStartRef.current + dx)));
      },
      release: (dx, vx) => {
        const clamped = Math.min(maxPillX, Math.max(minPillX, dragStartRef.current + dx));
        const centerX = clamped + focusedPillW / 2 + vx * 0.12;
        let nearest = state.index;
        let best = Infinity;
        state.routes.forEach((route, index) => {
          const layout = layouts[route.key];
          if (!layout) return;
          const distance = Math.abs(layout.x + layout.width / 2 - centerX);
          if (distance < best) {
            best = distance;
            nearest = index;
          }
        });
        if (nearest === state.index) {
          pillX.set(withTiming(focusedPillX, { duration: 220, easing: EASE_OUT }));
        } else {
          navigateToIndex(nearest);
        }
      },
      terminate: () => {
        pillX.set(withTiming(focusedPillX, { duration: 220, easing: EASE_OUT }));
      },
    };
  });
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_event, gestureState) =>
          !reduced && Date.now() - touchStartRef.current.time >= 350 && Math.abs(gestureState.dx) > 8,
        onPanResponderGrant: () => dragHandlersRef.current?.grant(),
        onPanResponderMove: (_event, gestureState) => dragHandlersRef.current?.move(gestureState.dx),
        onPanResponderRelease: (_event, gestureState) => dragHandlersRef.current?.release(gestureState.dx, gestureState.vx),
        onPanResponderTerminate: () => dragHandlersRef.current?.terminate(),
      }),
    [reduced],
  );

  return (
    <View
      {...panResponder.panHandlers}
      onTouchStart={() => {
        touchStartRef.current = { time: Date.now() };
      }}
      style={[styles.bar, { bottom: floatingTabBarBottom(insets.bottom), borderColor: colors.line, backgroundColor: colors.tabBarBg, shadowColor: colors.night }]}
      onLayout={(event) => reportHeight?.(event.nativeEvent.layout.height)}
    >
      <Animated.View style={[styles.pill, { backgroundColor: colors.brandSoft }, pillStyle]} />
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key];
        const focused = state.index === index;
        const Icon = tabIcons[route.name as keyof typeof tabIcons];
        const color = focused ? colors.brand : colors.lightMuted;
        const label = typeof options.tabBarLabel === 'string' ? options.tabBarLabel : (options.title ?? route.name);
        const layout = layouts[route.key];
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            void Haptics.selectionAsync().catch(() => undefined);
            navigation.dispatch({ ...CommonActions.navigate(route.name, route.params), target: state.key });
          }
        };
        const onLongPress = () => navigation.emit({ type: 'tabLongPress', target: route.key });
        return (
          <Pressable
            key={route.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={options.tabBarAccessibilityLabel ?? `${label}, tab, ${index + 1} of ${state.routes.length}`}
            onPress={onPress}
            onLongPress={onLongPress}
            onLayout={(event) => {
              const { x, width } = event.nativeEvent.layout;
              setLayouts((prev) =>
                prev[route.key]?.x === x && prev[route.key]?.width === width ? prev : { ...prev, [route.key]: { x, width } },
              );
            }}
            style={styles.item}
          >
            {(pressState) => {
              const hovered = (pressState as { hovered?: boolean }).hovered ?? false;
              const pressed = pressState.pressed;
              return (
                <>
                  {!focused && (hovered || pressed) && layout ? (
                    <View
                      style={[
                        styles.pill,
                        { left: 8, top: 1, width: Math.max(layout.width - 16, 0), backgroundColor: colors.brandSoft, opacity: 0.55 },
                      ]}
                    />
                  ) : null}
                  <Icon color={color} size={22} />
                  <Text numberOfLines={1} style={[styles.label, { color }]}>
                    {label}
                  </Text>
                </>
              );
            }}
          </Pressable>
        );
      })}
    </View>
  );
}

export function BottomTabNavigator() {
  const { colors } = useTheme();
  const reduced = useReducedMotionFlag();
  const duration = reduced ? 140 : 240;
  // Header (logo KYANE + sapaan) dirender sekali di luar navigator sehingga statis
  // saat berpindah tab; animasi transisi scene hanya berlaku untuk konten di bawahnya.
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <AppHeader />
    <Tab.Navigator
      tabBar={(props) => <FloatingTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: { height: FLOATING_TAB_BAR_HEIGHT },
        transitionSpec: { animation: 'timing', config: { duration, easing: RnEasing.bezier(0.23, 1, 0.32, 1) } },
        sceneStyleInterpolator: ({ current }) => ({
          sceneStyle: {
            opacity: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] }),
            transform: reduced
              ? []
              : [
                  { translateY: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [14, 0, -10] }) },
                  { scale: current.progress.interpolate({ inputRange: [-1, 0, 1], outputRange: [0.985, 1, 0.99] }) },
                ],
          },
        }),
      }}
    >
      <Tab.Screen name="Kasir" component={KasirScreen} options={{ title: 'Kasir' }} />
      <Tab.Screen name="Antrean" component={AntreanScreen} options={{ title: 'Antrean' }} />
      <Tab.Screen name="Laporan" component={LaporanScreen} options={{ title: 'Laporan' }} />
      <Tab.Screen name="Pengaturan" component={PengaturanScreen} options={{ title: 'Pengaturan' }} />
    </Tab.Navigator>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  bar: {
    position: 'absolute',
    start: 16,
    end: 16,
    height: FLOATING_TAB_BAR_HEIGHT,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: FLOATING_TAB_BAR_HEIGHT / 2,
    borderWidth: 1,
    elevation: 12,
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    flexDirection: 'row',
  },
  pill: {
    position: 'absolute',
    top: 8,
    left: 0,
    height: 52,
    borderRadius: 14,
  },
  item: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    lineHeight: 14,
    marginTop: 2,
  },
});
