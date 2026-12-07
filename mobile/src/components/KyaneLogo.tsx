import { Image, View } from 'react-native';
import Svg, { Image as SvgImage } from 'react-native-svg';
import logoTransparent from '../../assets/kyane-logo-transparent.png';
import logo from '../../assets/kyane-logo.png';

type KyaneLogoProps = {
  width?: number;
  height?: number;
  style?: object;
  /** asli = PNG latar putih; default = PNG transparan */
  variant?: 'default' | 'transparent';
};

// Rasio aspek asli logo: 1774 / 887 = 2:1
export function KyaneLogo({
  width = 160,
  height = 80,
  style,
  variant = 'transparent',
}: KyaneLogoProps) {
  if (variant === 'transparent') {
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

  return (
    <View style={[{ width, height, justifyContent: 'center', alignItems: 'center' }, style]}>
      <Svg width={width} height={height} viewBox="0 0 1774 887">
        <SvgImage
          href={logo}
          x="0"
          y="0"
          width="1774"
          height="887"
          preserveAspectRatio="xMidYMid meet"
        />
      </Svg>
    </View>
  );
}
