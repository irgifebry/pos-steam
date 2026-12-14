import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { BlurView } from 'expo-blur';
import { BarChart3, ListChecks, Settings, ShoppingCart } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { AntreanScreen } from '../screens/AntreanScreen';
import { KasirScreen } from '../screens/KasirScreen';
import { LaporanScreen } from '../screens/LaporanScreen';
import { PengaturanScreen } from '../screens/PengaturanScreen';
import { AppHeader } from '../components/AppHeader';
import { useTheme } from '../theme/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FLOATING_TAB_BAR_HEIGHT, floatingTabBarBottom } from './types';

const Tab = createBottomTabNavigator();

const tabIcons = {
  Kasir: ShoppingCart,
  Antrean: ListChecks,
  Laporan: BarChart3,
  Pengaturan: Settings,
} as const;

export function BottomTabNavigator() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => {
        const Icon = tabIcons[route.name as keyof typeof tabIcons];
        return {
          header: () => <AppHeader />,
          tabBarActiveTintColor: colors.brand,
          tabBarInactiveTintColor: colors.lightMuted,
          tabBarLabelStyle: {
            fontSize: 11,
            fontWeight: '700',
            marginTop: 0,
          },
          // Liquid glass: blur konten di belakang tab bar + lapisan putih translusen.
          // Android SDK 31+ blur asli; di bawahnya/lainnya fallback translusen dari tint.
          tabBarBackground: () => (
            <View style={styles.glass} pointerEvents="none">
              <BlurView tint="light" intensity={80} blurMethod="dimezisBlurViewSdk31Plus" style={StyleSheet.absoluteFill} />
              <View style={[StyleSheet.absoluteFill, styles.glassTint]} />
            </View>
          ),
          tabBarActiveBackgroundColor: 'rgba(14,165,233,0.16)',
          tabBarItemStyle: { borderRadius: 999, marginVertical: 6, marginHorizontal: 6 },
          // Absolute melayang di atas konten (tanpa background penutup); jarak bawah
          // minimal 24 dari tepi bawah layar agar tidak terlalu dekat tombol native.
          // Layar tab menambah padding bawah sebesar floatingTabBarClearance().
          tabBarStyle: {
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: floatingTabBarBottom(insets.bottom),
            height: FLOATING_TAB_BAR_HEIGHT,
            paddingTop: 6,
            paddingBottom: 6,
            borderRadius: 32,
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.65)',
            backgroundColor: 'transparent',
            elevation: 12,
            shadowColor: colors.night,
            shadowOpacity: 0.16,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 6 },
          },
          tabBarIcon: ({ color, size }) => <Icon color={color} size={size || 22} />,
        };
      }}
    >
      <Tab.Screen name="Kasir" component={KasirScreen} options={{ title: 'Kasir' }} />
      <Tab.Screen name="Antrean" component={AntreanScreen} options={{ title: 'Antrean' }} />
      <Tab.Screen name="Laporan" component={LaporanScreen} options={{ title: 'Laporan' }} />
      <Tab.Screen name="Pengaturan" component={PengaturanScreen} options={{ title: 'Pengaturan' }} />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  glass: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 32, overflow: 'hidden' },
  glassTint: { backgroundColor: 'rgba(255,255,255,0.28)' },
});
