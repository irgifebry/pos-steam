export const MAX_PROOF_BYTES = 2 * 1024 * 1024;

const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];

export type ProofAsset = {
  uri: string;
  base64?: string | null;
  mimeType?: string | null;
};

export type ProofResult =
  | { ok: true; dataUrl: string }
  | { ok: false; message: string };

/**
 * Mengubah hasil image picker menjadi data URL bukti pembayaran dengan
 * validasi format dan ukuran. Backend membatasi 8 MB; klien membatasi 2 MB
 * agar payload tidak membengkak ke database.
 */
export function toProofDataUrl(asset: ProofAsset): ProofResult {
  const mime = asset.mimeType ?? 'image/jpeg';
  if (!ALLOWED_MIME.includes(mime)) {
    return { ok: false, message: 'Format bukti harus JPG, PNG, atau WEBP.' };
  }

  const base64 = asset.base64 ?? '';
  if (!base64) {
    return { ok: false, message: 'Gambar bukti tidak terbaca. Coba ambil ulang.' };
  }

  // Perkiraan ukuran biner dari panjang base64 (padding diabaikan).
  const approxBytes = Math.ceil((base64.length * 3) / 4);
  if (approxBytes > MAX_PROOF_BYTES) {
    return {
      ok: false,
      message: 'Ukuran bukti maksimal 2 MB. Ambil foto ulang atau pilih gambar yang lebih kecil.',
    };
  }

  return {
    ok: true,
    dataUrl: asset.uri.startsWith('data:') ? asset.uri : `data:${mime};base64,${base64}`,
  };
}
