import { describe, expect, it } from "vitest";
import { escapeCsv, formatCsvRows } from "./csv";

describe("escapeCsv", () => {
  it("mengutip nilai yang mengandung koma, tanda kutip, atau baris baru", () => {
    expect(escapeCsv("a,b")).toBe('"a,b"');
    expect(escapeCsv('dia "bilang"')).toBe('"dia ""bilang"""');
    expect(escapeCsv("satu\ndua")).toBe('"satu\ndua"');
  });

  it.each(["=2+5", "+2+5", "-2+5", "@SUM(A1:A2)", "  =2+5", "\t@2+5"])(
    "menetralkan sel string berbahaya %j",
    (value) => {
      expect(escapeCsv(value).startsWith("'")).toBe(true);
    },
  );

  it("tidak mengubah teks biasa atau angka", () => {
    expect(escapeCsv("Cuci Reguler")).toBe("Cuci Reguler");
    expect(escapeCsv(-5)).toBe("-5");
    expect(escapeCsv(25000)).toBe("25000");
    expect(escapeCsv(null)).toBe("");
    expect(escapeCsv(undefined)).toBe("");
  });

  it("formatCsvRows menulis BOM dan menetralkan sel berbahaya", () => {
    const csv = formatCsvRows([
      ["nama", "total"],
      ["=cmd", 25000],
    ]);
    expect(csv.startsWith("\uFEFFnama,total")).toBe(true);
    expect(csv).toContain("\n'=cmd,25000");
  });
});
