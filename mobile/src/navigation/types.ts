export type MainTabParamList = {
  Kasir: undefined;
  Antrean: undefined;
  Laporan: undefined;
  Pengaturan: undefined;
};

/** Tinggi tab bar melayang (floating pill solid) dan jarak minimalnya dari tombol native bawah. */
export const FLOATING_TAB_BAR_HEIGHT = 68;
/**
 * Jarak bawah tab bar yang adaptif terhadap navigation bar sistem: selalu 8dp di atas
 * bar sistemnya. Mode gesture (inset bawah kecil) menjadi 24, mode tombol 3-angka
 * Android (inset ≈48) menjadi ≈56 sehingga pill tidak menempel ke tombol sistem.
 */
export const floatingTabBarBottom = (bottomInset: number) => Math.max(bottomInset, 16) + 8;
/** Jarak seragam antara konten terbawah layar tab dan tepi atas tab bar melayang. */
export const FLOATING_TAB_BAR_GAP = 24;
/** Ruang di bawah konten layar tab agar tidak tertutup tab bar melayang. */
export const floatingTabBarClearance = (bottomInset: number) =>
  floatingTabBarBottom(bottomInset) + FLOATING_TAB_BAR_HEIGHT + FLOATING_TAB_BAR_GAP;

export type RootStackParamList = {
  Main: undefined;
  Paket: undefined;
  Royalty: undefined;
  Ojol: undefined;
  Addon: undefined;
  Bank: undefined;
  Pengguna: undefined;
  Kas: undefined;
};
