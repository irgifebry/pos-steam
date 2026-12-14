import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

const mockSecureStore = new Map<string, string>();

// Reanimated membutuhkan native module Worklets yang tidak tersedia di Jest;
// mock JS minimal ini membuat animasi no-op tapi komponen tetap render normal.
jest.mock('react-native-reanimated', () => {
  const { FlatList, Image, ScrollView, Text, View } = require('react-native');
  const builder: Record<string, unknown> = {};
  const chain = () => builder;
  builder.duration = chain;
  builder.delay = chain;
  builder.easing = chain;
  builder.springify = chain;
  const createAnimatedComponent = (component: unknown) => component;
  return {
    __esModule: true,
    default: {
      View,
      Text,
      Image,
      ScrollView,
      FlatList,
      createAnimatedComponent,
    },
    createAnimatedComponent,
    cubicBezier: () => (t: number) => t,
    Easing: {
      bezier: () => (t: number) => t,
      ease: (t: number) => t,
      linear: (t: number) => t,
      in: (fn: (t: number) => number) => fn,
      out: (fn: (t: number) => number) => fn,
      inOut: (fn: (t: number) => number) => fn,
    },
    useSharedValue: (initial: unknown) => ({
      get: () => initial,
      set: () => undefined,
      value: initial,
    }),
    useAnimatedStyle: () => ({}),
    useReducedMotion: () => false,
    withTiming: (value: unknown) => value,
    withSpring: (value: unknown) => value,
    interpolate: (_value: number, _input: number[], output: number[]) => output[0],
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    FadeIn: builder,
    FadeInDown: builder,
    FadeInUp: builder,
    FadeOut: builder,
    FadeOutDown: builder,
    FadeOutUp: builder,
  };
});

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStore.delete(key);
  }),
}));
