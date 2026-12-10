import { EXPORT_FOLDER_NAME, reportLocationLabel } from '../report-export';

describe('lokasi ekspor laporan', () => {
  it('menyimpan ekspor di folder KyanePOS dalam Documents', () => {
    expect(EXPORT_FOLDER_NAME).toBe('KyanePOS');
    expect(reportLocationLabel('laporan.xlsx')).toBe('Dokumen/KyanePOS/laporan.xlsx');
  });
});
