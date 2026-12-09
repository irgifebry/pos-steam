import { render } from '@testing-library/react-native';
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
