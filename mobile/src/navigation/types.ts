export type MainTabParamList = {
  Kasir: undefined;
  Antrean: undefined;
  Laporan: undefined;
  Pengaturan: undefined;
};

/** Tinggi tab bar melayang (floating rounded solid) dan jarak minimalnya dari tombol native bawah. */
export const FLOATING_TAB_BAR_HEIGHT = 68;
export const floatingTabBarBottom = (bottomInset: number) => Math.max(bottomInset, 24);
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
