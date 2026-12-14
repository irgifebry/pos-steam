import { createBottomTabNavigator, type BottomTabBarButtonProps } from '@react-navigation/bottom-tabs';
import { PlatformPressable } from '@react-navigation/elements';
import { BarChart3, ListChecks, Settings, ShoppingCart } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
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

// Tombol tab bawaan memakai justifyContent 'flex-start' + padding, sehingga ikon+label
// mengendap di bawah pill. Override di sini agar blok ikon+label tepat di tengah vertikal.
function CenteredTabButton(props: BottomTabBarButtonProps) {
  return <PlatformPressable {...props} style={[props.style, styles.tabButton]} />;
}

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
            lineHeight: 14,
            marginTop: 0,
          },
          tabBarActiveBackgroundColor: 'rgba(14,165,233,0.16)',
          tabBarItemStyle: { borderRadius: 999, marginVertical: 4, marginHorizontal: 4 },
          tabBarButton: CenteredTabButton,
          // Floating pill solid: absolute melayang di atas konten. Di luar pill tidak ada
          // bar/strip sama sekali — area di sekitar pill kosong dan konten tetap terlihat
          // (yang tertutup hanya permukaan pill itu sendiri, bukan bar selebar layar).
          // Panjang navbar (inset 16) sama dengan layout "Buat antrean" di Kasir (kartu
          // Total + tombol, sama-sama inset 16), sehingga tepi-tepinya segaris vertikal.
          // Jarak bawah minimal 24 dari tepi bawah layar agar tidak terlalu dekat tombol native.
          // Layar tab menambah padding bawah sebesar floatingTabBarClearance().
          tabBarStyle: {
            position: 'absolute',
            // start/end (bukan left/right): BottomTabBar internal memakai start/end 0 yang
            // menang atas left/right di Yoga, jadi inset harus lewat start/end agar berlaku.
            start: 16,
            end: 16,
            bottom: floatingTabBarBottom(insets.bottom),
            height: FLOATING_TAB_BAR_HEIGHT,
            paddingTop: 6,
            paddingBottom: 6,
            borderRadius: FLOATING_TAB_BAR_HEIGHT / 2,
            borderWidth: 1,
            borderTopWidth: 1,
            borderBottomWidth: 1,
            borderLeftWidth: 1,
            borderRightWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.tabBarBg,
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
  tabButton: {
    justifyContent: 'center',
    padding: 0,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
