import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';
import {
  FlatList as mockFlatList,
  Image as mockImage,
  ScrollView as mockScrollView,
  Text as mockText,
  View as mockView,
} from 'react-native';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);

const mockSecureStore = new Map<string, string>();

// Dipakai mock Reanimated di bawah; test dapat membaliknya lewat
// (globalThis as { __mockReducedMotion?: boolean }).__mockReducedMotion = true.
(globalThis as { __mockReducedMotion?: boolean }).__mockReducedMotion = false;

beforeEach(async () => {
  await mockAsyncStorage.clear();
  mockSecureStore.clear();
  (globalThis as { __mockReducedMotion?: boolean }).__mockReducedMotion = false;
});

// Reanimated membutuhkan native module Worklets yang tidak tersedia di Jest;
// mock JS minimal ini membuat animasi no-op tapi komponen tetap render normal.
jest.mock('react-native-reanimated', () => {
  const makeBuilder = (): Record<string, () => unknown> => {
    const builder: Record<string, () => unknown> = {};
    const chain = () => builder;
    builder.duration = chain;
    builder.delay = chain;
    builder.easing = chain;
    builder.springify = chain;
    return builder;
  };
  const createAnimatedComponent = (component: unknown) => component;
  return {
    __esModule: true,
    default: {
      View: mockView,
      Text: mockText,
      Image: mockImage,
      ScrollView: mockScrollView,
      FlatList: mockFlatList,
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
    useReducedMotion: () =>
      Boolean((globalThis as { __mockReducedMotion?: boolean }).__mockReducedMotion),
    withTiming: (value: unknown) => value,
    withSpring: (value: unknown) => value,
    interpolate: (_value: number, _input: number[], output: number[]) => output[0],
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    FadeIn: makeBuilder(),
    FadeInDown: makeBuilder(),
    FadeInUp: makeBuilder(),
    FadeOut: makeBuilder(),
    FadeOutDown: makeBuilder(),
    FadeOutUp: makeBuilder(),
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
