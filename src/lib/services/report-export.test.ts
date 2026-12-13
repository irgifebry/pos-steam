import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { buildReportWorkbook } from "./report-export";
import type { ReportTransaction } from "./reports";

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
    paymentMethod: "Transfer",
    proofUrl: PNG_PROOF,
    packageName: "Cuci Reguler",
    addons: [],
    admin: "Kasir",
    total: 25000,
    customerName: "Pelanggan",
    plate: "B 1 ABC",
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
      transactions: [transaction({})],
      cash: [],
      exportedAt: new Date("2026-12-13T10:00:00+07:00"),
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet("Transaksi");
    expect(sheet).toBeDefined();
    expect(sheet?.getCell("K6").value).toBe("Bukti");
    expect(sheet?.getImages().length).toBe(1);
    expect(sheet?.getRow(7).height).toBe(54);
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
    expect(sheet?.getCell("K7").value).toBe("Ada bukti");
    expect(sheet?.getImages().length ?? 0).toBe(0);
  });
});
