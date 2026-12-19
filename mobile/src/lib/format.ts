/** Utilitas format bersama agar layar tidak mendefinisikan helper yang sama berulang. */

export const rupiah = (amount: number) =>
  `Rp ${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(amount)}`;

export const digitsOnly = (value: string) => value.replace(/\D/g, '');

export const groupNumber = (value: string) =>
  digitsOnly(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Tanggal bisnis (YYYY-MM-DD) menurut zona waktu Jakarta. */
export function jakartaDateKey(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Jam lokal transaksi, selalu ditampilkan dalam zona Jakarta. */
export function jakartaTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Jakarta',
  });
}
