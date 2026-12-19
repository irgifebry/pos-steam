import { Image, type ImageStyle, type StyleProp } from 'react-native';
import logoTransparent from '../../assets/kyane-logo-transparent.png';

type KyaneLogoProps = {
  width?: number;
  height?: number;
  style?: StyleProp<ImageStyle>;
};

// Rasio aspek asli logo: 1774 / 887 = 2:1
export function KyaneLogo({ width = 160, height = 80, style }: KyaneLogoProps) {
  return (
    <Image
      alt=""
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no"
      resizeMode="contain"
      source={logoTransparent}
      style={[{ width, height }, style]}
    />
  );
}
