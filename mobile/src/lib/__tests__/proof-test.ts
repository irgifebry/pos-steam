jest.mock('expo-image-manipulator', () => {
  const saveAsync = jest.fn(async () => ({ base64: 'Y29tcHJlc3NlZA==', uri: 'file:///out.jpg', width: 1280, height: 720 }));
  const renderAsync = jest.fn(async () => ({ saveAsync, width: 1280, height: 720 }));
  const resize = jest.fn(() => ({ renderAsync }));
  const manipulate = jest.fn(() => ({ resize, renderAsync }));
  return {
    ImageManipulator: { manipulate },
    SaveFormat: { JPEG: 'jpeg' },
    __mock: { manipulate, resize, renderAsync, saveAsync },
  };
});

import { compressProofImage, MAX_PROOF_BYTES, MAX_PROOF_WIDTH, toProofDataUrl } from '../proof';
import * as imageManipulator from 'expo-image-manipulator';

const mock = (imageManipulator as unknown as { __mock: { resize: jest.Mock; saveAsync: jest.Mock } }).__mock;

describe('compressProofImage', () => {
  it('resize ke lebar maksimum lalu simpan JPEG base64', async () => {
    const result = await compressProofImage('file:///bukti.jpg', 3000);
    expect(mock.resize).toHaveBeenCalledWith({ width: MAX_PROOF_WIDTH });
    expect(mock.saveAsync).toHaveBeenCalledWith(expect.objectContaining({ format: 'jpeg', base64: true }));
    expect(result).toEqual({ base64: 'Y29tcHJlc3NlZA==', mimeType: 'image/jpeg' });
  });

  it('tidak resize gambar yang sudah kecil', async () => {
    mock.resize.mockClear();
    await compressProofImage('file:///kecil.jpg', 640);
    expect(mock.resize).not.toHaveBeenCalled();
  });
});

describe('toProofDataUrl', () => {
  it('membuat data URL dari gambar yang valid', () => {
    const result = toProofDataUrl({
      uri: 'file:///bukti.jpg',
      mimeType: 'image/jpeg',
      base64: 'aGVsbG8=',
    });

    expect(result).toEqual({ ok: true, dataUrl: 'data:image/jpeg;base64,aGVsbG8=' });
  });

  it('menolak format selain gambar yang didukung', () => {
    const result = toProofDataUrl({
      uri: 'file:///bukti.gif',
      mimeType: 'image/gif',
      base64: 'aGVsbG8=',
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/JPG, PNG, atau WEBP/);
  });

  it('menolak gambar tanpa data base64', () => {
    const result = toProofDataUrl({ uri: 'file:///bukti.jpg', mimeType: 'image/jpeg' });

    expect(result.ok).toBe(false);
  });

  it('menolak gambar melebihi batas ukuran', () => {
    // Base64 ~4/3 ukuran biner; pastikan melewati batas 2 MB.
    const base64 = 'a'.repeat(Math.ceil((MAX_PROOF_BYTES * 4) / 3) + 4);
    const result = toProofDataUrl({
      uri: 'file:///besar.jpg',
      mimeType: 'image/jpeg',
      base64,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toMatch(/maksimal 2 MB/);
  });

  it('mempertahankan data URL yang sudah jadi', () => {
    const uri = 'data:image/png;base64,aGVsbG8=';
    const result = toProofDataUrl({ uri, mimeType: 'image/png', base64: 'aGVsbG8=' });

    expect(result).toEqual({ ok: true, dataUrl: uri });
  });
});
