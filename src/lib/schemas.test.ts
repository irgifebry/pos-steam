import { describe, expect, it } from "vitest";
import {
  addonInputSchema,
  bankInputSchema,
  orderCreateSchema,
  orderPaymentInputSchema,
  orderUpdateSchema,
  outletInputSchema,
  reportRangeSchema,
  servicePackageInputSchema,
  userInputSchema,
  vehicleTypeSchema,
} from "./schemas";

describe("servicePackageInputSchema", () => {
  it("menolak harga 0", () => {
    const result = servicePackageInputSchema.safeParse({
      name: "Komplit",
      vehicleType: "motor",
      price: 0,
      durationMin: 20,
    });
    expect(result.success).toBe(false);
  });

  it("menolak harga negatif", () => {
    const result = servicePackageInputSchema.safeParse({
      name: "Komplit",
      vehicleType: "motor",
      price: -1,
      durationMin: 20,
    });
    expect(result.success).toBe(false);
  });

  it("memotong spasi di nama", () => {
    const result = servicePackageInputSchema.parse({
      name: "  Komplit  ",
      vehicleType: "motor",
      price: 35000,
      durationMin: 20,
    });
    expect(result.name).toBe("Komplit");
  });

  it("memberi default description, sortOrder, active", () => {
    const result = servicePackageInputSchema.parse({
      name: "Komplit",
      vehicleType: "motor",
      price: 35000,
      durationMin: 20,
    });
    expect(result.description).toBe("");
    expect(result.sortOrder).toBe(0);
    expect(result.active).toBe(true);
  });

  it("menolak tipe kendaraan di luar motor/mobil", () => {
    const result = vehicleTypeSchema.safeParse("truk");
    expect(result.success).toBe(false);
  });

  it("menerima ojolPrice nol dan null, menolak nilai negatif", () => {
    const base = { name: "Ojol", vehicleType: "motor", price: 25000 };
    expect(servicePackageInputSchema.parse({ ...base, ojolPrice: 0 }).ojolPrice).toBe(0);
    expect(servicePackageInputSchema.parse({ ...base, ojolPrice: null }).ojolPrice).toBeNull();
    expect(
      servicePackageInputSchema.safeParse({ ...base, ojolPrice: -1 }).success,
    ).toBe(false);
  });
});

describe("reportRangeSchema", () => {
  it("menerima tanggal kalender yang nyata termasuk tahun kabisat", () => {
    expect(reportRangeSchema.safeParse({ from: "2024-02-29", to: "2026-01-31" }).success).toBe(true);
  });

  it.each([
    "2026-02-31",
    "2023-02-29",
    "2026-04-31",
    "2026-13-01",
    "2026-00-10",
    "2026-01-00",
    "31-01-2026",
  ])("menolak tanggal tidak nyata %s", (from) => {
    expect(reportRangeSchema.safeParse({ from, to: "2026-12-31" }).success).toBe(false);
  });
});

describe("orderCreateSchema", () => {
  const base = { vehicleType: "motor", packageId: "paket-1" };

  it("menerima flag ojol opsional", () => {
    expect(orderCreateSchema.parse(base).ojol).toBeUndefined();
    expect(orderCreateSchema.parse({ ...base, ojol: true }).ojol).toBe(true);
    expect(orderCreateSchema.parse({ ...base, ojol: false }).ojol).toBe(false);
  });
});

describe("addonInputSchema", () => {
  it("menolak vehicleTypes kosong", () => {
    const result = addonInputSchema.safeParse({
      name: "Wax",
      price: 10000,
      vehicleTypes: [],
    });
    expect(result.success).toBe(false);
  });

  it("memberi default unitLabel pcs dan semua tipe kendaraan", () => {
    const result = addonInputSchema.parse({ name: "Wax", price: 10000 });
    expect(result.unitLabel).toBe("pcs");
    expect(result.vehicleTypes).toEqual(["motor", "mobil"]);
    expect(result.active).toBe(true);
  });
});

describe("userInputSchema", () => {
  it("menolak email tidak valid", () => {
    const result = userInputSchema.safeParse({
      name: "Siti",
      email: "bukan-email",
    });
    expect(result.success).toBe(false);
  });

  it("default role admin dan active false", () => {
    const result = userInputSchema.parse({ name: "Siti", email: "siti@contoh.id" });
    expect(result.role).toBe("admin");
    expect(result.active).toBe(false);
  });

  it("menolak role di luar admin", () => {
    const result = userInputSchema.safeParse({
      name: "Siti",
      email: "siti@contoh.id",
      role: "owner",
    });
    expect(result.success).toBe(false);
  });
});

describe("outletInputSchema", () => {
  it("default pajak 0 dan field teks kosong", () => {
    const result = outletInputSchema.parse({ name: "Cuci Steam Bersama" });
    expect(result.taxPercent).toBe(0);
    expect(result.address).toBe("");
    expect(result.phone).toBe("");
    expect(result.receiptFooter).toBe("");
  });

  it("menolak pajak di atas 100", () => {
    const result = outletInputSchema.safeParse({ name: "Outlet", taxPercent: 101 });
    expect(result.success).toBe(false);
  });
});

describe("bankInputSchema", () => {
  it("mewajibkan nomor rekening dan nama pemilik", () => {
    const result = bankInputSchema.safeParse({ name: "BCA" });
    expect(result.success).toBe(false);
  });
});

describe("orderPaymentInputSchema", () => {
  it("menerima startProcess opsional", () => {
    const parsed = orderPaymentInputSchema.parse({ method: "tunai", startProcess: true });
    expect(parsed.startProcess).toBe(true);
  });
});

describe("orderUpdateSchema", () => {
  it("menerima royalty dan ojol opsional", () => {
    const parsed = orderUpdateSchema.parse({ royalty: true, ojol: false });
    expect(parsed.royalty).toBe(true);
    expect(parsed.ojol).toBe(false);
  });
});
