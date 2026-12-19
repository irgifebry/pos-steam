import { fireEvent, render } from '@testing-library/react-native';
import { QueueCard } from '../QueueCard';
import type { Order } from '../../types';

const baseOrder: Order = {
  id: 'order-1',
  invoiceNo: 'S-20261207-001',
  businessDate: '2026-12-07',
  queueNo: 'M-001',
  queueSeq: 1,
  queuePrefix: 'M',
  vehicleType: 'motor',
  status: 'menunggu',
  customerName: 'Budi',
  customerPhone: '',
  plate: 'B 1234 ABC',
  total: 25000,
  tax: 0,
  grandTotal: 25000,
  discount: 0,
  createdAt: '2026-12-07T01:00:00.000Z',
  startedAt: null,
  finishedAt: null,
  cancelledReason: null,
  packageName: 'Cuci Reguler',
  packagePrice: 25000,
  estimatedMin: 15,
  addons: [],
  payment: null,
  paid: false,
  createdBy: 'user-1',
  createdByName: 'Admin Uji',
};

function handlers() {
  return {
    onStart: jest.fn(),
    onFinish: jest.fn(),
    onCancel: jest.fn(),
    onPay: jest.fn(),
  };
}

describe('<QueueCard />', () => {
  it('menyembunyikan Batal dan menampilkan status bayar untuk order yang sudah dibayar', async () => {
    const { queryByText, getByText } = await render(
      <QueueCard order={{ ...baseOrder, paid: true }} {...handlers()} />,
    );

    expect(queryByText('Batal')).toBeNull();
    expect(getByText('Sudah dibayar')).toBeTruthy();
  });

  it('memanggil onCancel dari tombol Batal saat order belum dibayar', async () => {
    const props = handlers();
    const { getByText } = await render(<QueueCard order={baseOrder} {...props} />);

    fireEvent.press(getByText('Batal'));

    expect(props.onCancel).toHaveBeenCalledWith(baseOrder);
  });

  it('menampilkan aksi selesai cuci untuk order proses dan memanggil onFinish', async () => {
    const props = handlers();
    const { getByText } = await render(
      <QueueCard order={{ ...baseOrder, status: 'proses', startedAt: '2026-12-07T01:10:00.000Z' }} {...props} />,
    );

    expect(getByText(/Berjalan/)).toBeTruthy();
    fireEvent.press(getByText('Selesai Cuci'));

    expect(props.onFinish).toHaveBeenCalledWith(expect.objectContaining({ id: 'order-1' }));
  });

  it('menawarkan Bayar untuk order selesai yang belum dibayar', async () => {
    const props = handlers();
    const { getByText } = await render(
      <QueueCard order={{ ...baseOrder, status: 'selesai' }} {...props} />,
    );

    fireEvent.press(getByText('Bayar'));

    expect(props.onPay).toHaveBeenCalledWith(expect.objectContaining({ id: 'order-1' }));
  });

  it('menampilkan Selesai tanpa aksi bayar bila onPay tidak diberikan', async () => {
    const { getAllByText, queryByText } = await render(
      <QueueCard order={{ ...baseOrder, status: 'selesai' }} onStart={jest.fn()} onFinish={jest.fn()} onCancel={jest.fn()} />,
    );

    // Badge status dan teks aksi sama-sama "Selesai".
    expect(getAllByText('Selesai')).toHaveLength(2);
    expect(queryByText('Bayar')).toBeNull();
  });

  it('menandai order offline yang belum tersinkron', async () => {
    const { getByText } = await render(<QueueCard order={{ ...baseOrder, offline: true }} {...handlers()} />);

    expect(getByText('Belum sinkron')).toBeTruthy();
  });

  it('tetap render saat status dari server tidak dikenal', async () => {
    const { getByText } = await render(
      <QueueCard order={{ ...baseOrder, status: 'refund' as Order['status'] }} {...handlers()} />,
    );

    expect(getByText('refund')).toBeTruthy();
  });
});
