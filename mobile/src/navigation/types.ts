export type MainTabParamList = {
  Kasir: undefined;
  Antrean: undefined;
  Laporan: undefined;
  Pengaturan: undefined;
};

/** Tinggi tab bar melayang (liquid glass) dan jarak minimalnya dari tombol native bawah. */
export const FLOATING_TAB_BAR_HEIGHT = 64;
export const floatingTabBarBottom = (bottomInset: number) => Math.max(bottomInset, 24);
/** Ruang di bawah konten layar tab agar tidak tertutup tab bar melayang. */
export const floatingTabBarClearance = (bottomInset: number) =>
  floatingTabBarBottom(bottomInset) + FLOATING_TAB_BAR_HEIGHT + 16;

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
