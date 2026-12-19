import { render } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { AnimatedPressable, mergePressedTransform } from '../AnimatedPressable';

describe('<AnimatedPressable />', () => {
  it('menaruh margin/position hanya di Pressable luar, bukan Animated.View dalam', async () => {
    const { getByTestId, getByText } = await render(
      <AnimatedPressable testID="outer" style={{ margin: 12, position: 'absolute', left: 4, padding: 8 }}>
        <Text>Tekan</Text>
      </AnimatedPressable>,
    );

    const outer = StyleSheet.flatten(getByTestId('outer').props.style);
    const inner = StyleSheet.flatten(getByText('Tekan').parent?.props.style);

    expect(outer).toMatchObject({ margin: 12, position: 'absolute', left: 4 });
    expect(inner.margin).toBeUndefined();
    expect(inner.position).toBeUndefined();
    expect(inner.left).toBeUndefined();
    expect(inner.padding).toBe(8);
  });

  it('menggabungkan transform pemanggil dengan scale tekan', () => {
    expect(mergePressedTransform(undefined)).toEqual([{ scale: 0.97 }]);
    expect(mergePressedTransform([{ translateX: 10 }])).toEqual([{ translateX: 10 }, { scale: 0.97 }]);
    expect(mergePressedTransform('translateX(10px)')).toBe('translateX(10px) scale(0.97)');
  });
});
