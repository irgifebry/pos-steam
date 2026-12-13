import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildReportWorkbook } from "./report-export";
import type { ReportTransaction } from "./reports";
import type { CashShiftView } from "./cash-shifts";

const PNG_PROOF =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=";
const WEBP_PROOF = "data:image/webp;base64,UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA";

function transaction(overrides: Partial<ReportTransaction>): ReportTransaction {
  return {
    id: "tx-1",
    invoiceNo: "S-20261213-001",
    date: "2026-12-13",
    queueNo: "M-001",
    vehicleType: "motor",
    vehicleName: "Honda Beat",
    paymentMethod: "Transfer",
    proofUrl: PNG_PROOF,
    bank: "BCA - 1234567890",
    tender: null,
    changeAmount: null,
    discount: 5000,
    tax: 0,
    promoType: null,
    packageSubtotal: 20000,
    packageName: "Cuci Reguler",
    addons: [],
    admin: "Kasir",
    total: 25000,
    customerName: "Pelanggan",
    customerPhone: "08123456789",
    plate: "B 1 ABC",
    ...overrides,
  };
}

function cashShift(overrides: Partial<CashShiftView>): CashShiftView {
  return {
    id: "shift-1",
    date: "2026-12-13",
    openedBy: "user-1",
    openedByName: "Kasir",
    openingCash: 50000,
    closedBy: null,
    closedByName: null,
    closingCash: null,
    expectedCash: null,
    difference: null,
    note: "",
    openedAt: new Date("2026-12-13T08:00:00+07:00"),
    closedAt: null,
    ...overrides,
  };
}

describe("report export excel bukti transfer", () => {
  it("menambahkan kolom Bukti dan menyematkan gambar PNG", async () => {
    const buffer = await buildReportWorkbook({
      type: "transactions",
      from: "2026-12-13",
      to: "2026-12-13",
      outletName: "Outlet Uji",
      transactions: [transaction({ promoType: "royalty" })],
      cash: [],
      exportedAt: new Date("2026-12-13T10:00:00+07:00"),
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet("Transaksi");
    expect(sheet).toBeDefined();
    expect(sheet?.getCell("K6").value).toBe("Telepon");
    expect(sheet?.getCell("L6").value).toBe("Kendaraan");
    expect(sheet?.getCell("M6").value).toBe("Admin");
    expect(sheet?.getCell("N6").value).toBe("Bank Tujuan");
    expect(sheet?.getCell("O6").value).toBe("Tender (Rp)");
    expect(sheet?.getCell("P6").value).toBe("Kembalian (Rp)");
    expect(sheet?.getCell("Q6").value).toBe("Diskon (Rp)");
    expect(sheet?.getCell("R6").value).toBe("Pajak (Rp)");
    expect(sheet?.getCell("S6").value).toBe("Promo");
    expect(sheet?.getCell("T6").value).toBe("Bukti");
    const txDate = sheet?.getCell("B7").value;
    expect(txDate).toBeInstanceOf(Date);
    expect((txDate as Date).toISOString().startsWith("2026-12-13")).toBe(true);
    expect(sheet?.getCell("K7").value).toBe("08123456789");
    expect(sheet?.getCell("L7").value).toBe("Honda Beat");
    expect(sheet?.getCell("M7").value).toBe("Kasir");
    expect(sheet?.getCell("N7").value).toBe("BCA - 1234567890");
    expect(sheet?.getCell("O7").value).toBe("-");
    expect(sheet?.getCell("P7").value).toBe("-");
    expect(sheet?.getCell("Q7").value).toBe(5000);
    expect(sheet?.getCell("R7").value).toBe(0);
    expect(sheet?.getCell("S7").value).toBe("ROYALTY");
    expect(sheet?.getImages().length).toBe(1);
    const anchor = sheet?.getImages()[0]?.range.tl;
    expect(anchor?.col).toBe(19);
    expect(anchor?.row).toBe(6);
    expect(sheet?.getRow(7).height).toBe(54);
  });

  it("sheet Paket hanya menghitung subtotal paket, bukan grandTotal", async () => {
    const buffer = await buildReportWorkbook({
      type: "paket",
      from: "2026-12-13",
      to: "2026-12-13",
      outletName: "Outlet Uji",
      transactions: [
        transaction({ id: "tx-p1", total: 25000, packageSubtotal: 20000, discount: 5000, tax: 0 }),
        transaction({ id: "tx-p2", invoiceNo: "S-20261213-002", total: 40000, packageSubtotal: 20000, discount: 0, tax: 2000 }),
      ],
      cash: [],
      exportedAt: new Date("2026-12-13T10:00:00+07:00"),
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet("Paket");
    expect(sheet?.getCell("A6").value).toBe("Paket");
    expect(sheet?.getCell("A7").value).toBe("Cuci Reguler");
    expect(sheet?.getCell("B7").value).toBe(2);
    expect(sheet?.getCell("C7").value).toBe(40000);
  });

  it("sheet Kas menampilkan '-' untuk shift berjalan dan nilai asli untuk shift tertutup", async () => {
    const buffer = await buildReportWorkbook({
      type: "cash",
      from: "2026-12-12",
      to: "2026-12-13",
      outletName: "Outlet Uji",
      transactions: [],
      cash: [
        cashShift({ id: "shift-jalan", date: "2026-12-13" }),
        cashShift({
          id: "shift-tutup",
          date: "2026-12-12",
          closedBy: "user-1",
          closedByName: "Kasir",
          closingCash: 65000,
          expectedCash: 60000,
          difference: 5000,
          closedAt: new Date("2026-12-12T18:00:00+07:00"),
        }),
      ],
      exportedAt: new Date("2026-12-13T10:00:00+07:00"),
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet("Kas");
    expect(sheet?.getCell("G7").value).toBe("Berjalan");
    expect(sheet?.getCell("D7").value).toBe("-");
    expect(sheet?.getCell("E7").value).toBe("-");
    expect(sheet?.getCell("F7").value).toBe("-");
    expect(sheet?.getCell("G8").value).toBe("Ditutup");
    expect(sheet?.getCell("D8").value).toBe(65000);
    expect(sheet?.getCell("E8").value).toBe(60000);
    expect(sheet?.getCell("F8").value).toBe(5000);
    const kasDate = sheet?.getCell("A7").value;
    expect(kasDate).toBeInstanceOf(Date);
    expect((kasDate as Date).toISOString().startsWith("2026-12-13")).toBe(true);
  });

  it("menandai bukti WebP tanpa menyematkan gambar", async () => {
    const buffer = await buildReportWorkbook({
      type: "transactions",
      from: "2026-12-13",
      to: "2026-12-13",
      outletName: "Outlet Uji",
      transactions: [transaction({ id: "tx-2", proofUrl: WEBP_PROOF })],
      cash: [],
      exportedAt: new Date("2026-12-13T10:00:00+07:00"),
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet("Transaksi");
    expect(sheet?.getCell("T7").value).toBe("Ada bukti");
    expect(sheet?.getImages().length ?? 0).toBe(0);
  });
});
