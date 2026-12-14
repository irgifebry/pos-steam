import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useAuth } from '../context/AuthContext';
import { LoginScreen } from '../screens/LoginScreen';
import { PaketSettingsScreen } from '../screens/settings/PaketSettingsScreen';
import { RoyaltySettingsScreen } from '../screens/settings/RoyaltySettingsScreen';
import { OjolSettingsScreen } from '../screens/settings/OjolSettingsScreen';
import { AddonSettingsScreen } from '../screens/settings/AddonSettingsScreen';
import { BankSettingsScreen } from '../screens/settings/BankSettingsScreen';
import { PenggunaSettingsScreen } from '../screens/settings/PenggunaSettingsScreen';
import { KasSettingsScreen } from '../screens/settings/KasSettingsScreen';
import { useTheme } from '../theme/ThemeContext';
import { useStyles } from '../theme/useStyles';
import type { Palette } from '../theme/palettes';
import { StackBackButton } from '../components/StackBackButton';
import { useReducedMotionFlag } from '../lib/motion';
import { BottomTabNavigator } from './BottomTabNavigator';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export function RootNavigator() {
  const { isAuthenticated, isLoading } = useAuth();
  const { colors } = useTheme();
  const styles = useStyles(buildStyles);
  const reducedMotion = useReducedMotionFlag();
  const settingsAnimation: 'fade' | 'fade_from_bottom' = reducedMotion ? 'fade' : 'fade_from_bottom';

  if (isLoading) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.brand} />
      </View>
    );
  }
  if (!isAuthenticated) return <LoginScreen />;

  return (
    <NavigationContainer
      theme={{
        ...DefaultTheme,
        colors: {
          ...DefaultTheme.colors,
          primary: colors.brand,
          background: colors.bg,
          card: colors.headerBg,
          text: colors.ink,
          border: colors.line,
          notification: colors.brand,
        },
      }}
    >
      <StatusBar style="dark" />
      <Stack.Navigator screenOptions={{ headerShown: false, headerLeft: () => <StackBackButton /> }}>
        <Stack.Screen name="Main" component={BottomTabNavigator} />
        <Stack.Screen name="Paket" component={PaketSettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Paket Layanan' }} />
        <Stack.Screen name="Royalty" component={RoyaltySettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Pelanggan ROYALTY' }} />
        <Stack.Screen name="Ojol" component={OjolSettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Pelanggan OJOL' }} />
        <Stack.Screen name="Addon" component={AddonSettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Add-on' }} />
        <Stack.Screen name="Bank" component={BankSettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Rekening Bank' }} />
        <Stack.Screen name="Pengguna" component={PenggunaSettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Pengguna' }} />
        <Stack.Screen name="Kas" component={KasSettingsScreen} options={{ animation: settingsAnimation, animationMatchesGesture: true, animationDuration: 350, headerShown: true, title: 'Kas Harian' }} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}

function buildStyles(colors: Palette) {
  return StyleSheet.create({
    loading: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.bg,
    },
  });
}
