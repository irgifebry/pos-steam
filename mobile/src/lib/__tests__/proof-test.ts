import { MAX_PROOF_BYTES, toProofDataUrl } from '../proof';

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
