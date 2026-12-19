import { fireEvent, render } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ErrorBoundary } from '../ErrorBoundary';

function Boom(): never {
  throw new Error('boom');
}

describe('<ErrorBoundary />', () => {
  let consoleError: jest.SpyInstance;

  beforeEach(() => {
    consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    consoleError.mockRestore();
  });

  it('menampilkan fallback saat child melempar error', async () => {
    const { getByText } = await render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );

    expect(getByText('Terjadi kesalahan')).toBeTruthy();
    expect(getByText('Coba lagi')).toBeTruthy();
  });

  it('memount ulang child setelah menekan Coba lagi', async () => {
    function Flaky({ fail }: { fail: boolean }) {
      if (fail) throw new Error('masih gagal');
      return <Text>pulih</Text>;
    }

    const { getByText, rerender } = await render(
      <ErrorBoundary>
        <Flaky fail />
      </ErrorBoundary>,
    );

    expect(getByText('Terjadi kesalahan')).toBeTruthy();

    // Child yang masih error tidak dirender ulang sampai retry diminta.
    await rerender(
      <ErrorBoundary>
        <Flaky fail={false} />
      </ErrorBoundary>,
    );
    expect(() => getByText('pulih')).toThrow();

    await fireEvent.press(getByText('Coba lagi'));
    expect(getByText('pulih')).toBeTruthy();
  });

  it('merender child normal tanpa fallback', async () => {
    const { getByText, queryByText } = await render(
      <ErrorBoundary>
        <Text>aman</Text>
      </ErrorBoundary>,
    );

    expect(getByText('aman')).toBeTruthy();
    expect(queryByText('Terjadi kesalahan')).toBeNull();
  });
});
