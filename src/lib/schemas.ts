import { z } from "zod";

export const vehicleTypeSchema = z.enum(["motor", "mobil"]);
export const roleSchema = z.enum(["admin"]);

export const servicePackageInputSchema = z.object({
  name: z.string().trim().min(1, "Nama paket wajib diisi").max(60),
  vehicleType: vehicleTypeSchema,
  price: z.number().int().positive("Harga harus lebih dari 0").max(100_000_000),
  royaltyPrice: z.number().int().nonnegative().max(100_000_000).nullable().optional(),
  ojolPrice: z.number().int().nonnegative().max(100_000_000).nullable().optional(),
  durationMin: z.number().int().nonnegative().max(600).default(0),
  description: z.string().trim().max(200).default(""),
  sortOrder: z.number().int().default(0),
  active: z.boolean().default(true),
});

export const addonInputSchema = z.object({
  name: z.string().trim().min(1, "Nama add-on wajib diisi").max(60),
  price: z.number().int().positive("Harga harus lebih dari 0").max(100_000_000),
  unitLabel: z.string().trim().min(1).max(20).default("pcs"),
  vehicleTypes: z
    .array(vehicleTypeSchema)
    .min(1, "Pilih minimal satu tipe kendaraan")
    .default(["motor", "mobil"]),
  active: z.boolean().default(true),
});

export const outletInputSchema = z.object({
  name: z.string().trim().min(1, "Nama outlet wajib diisi").max(100),
  address: z.string().trim().max(300).default(""),
  phone: z.string().trim().max(30).default(""),
  receiptFooter: z.string().trim().max(200).default(""),
  taxPercent: z.number().min(0).max(100).default(0),
});

export const bankInputSchema = z.object({
  name: z.string().trim().min(1, "Nama bank wajib diisi").max(60),
  accountNumber: z.string().trim().min(1, "Nomor rekening wajib diisi").max(40),
  accountName: z.string().trim().min(1, "Nama pemilik rekening wajib diisi").max(80),
  active: z.boolean().default(true),
});

export const userInputSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(80),
  email: z.string().email("Format email tidak valid").max(160),
  role: roleSchema.default("admin"),
  phone: z.string().trim().max(30).default(""),
  active: z.boolean().default(false),
});

export const servicePackageUpdateSchema = z.object({
  name: z.string().trim().min(1, "Nama paket wajib diisi").max(60).optional(),
  vehicleType: vehicleTypeSchema.optional(),
  price: z.number().int().positive("Harga harus lebih dari 0").max(100_000_000).optional(),
  royaltyPrice: z.number().int().nonnegative().max(100_000_000).nullable().optional(),
  ojolPrice: z.number().int().nonnegative().max(100_000_000).nullable().optional(),
  durationMin: z.number().int().nonnegative().max(600).optional(),
  description: z.string().trim().max(200).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
  active: z.boolean().optional(),
});

export const addonUpdateSchema = z.object({
  name: z.string().trim().min(1, "Nama add-on wajib diisi").max(60).optional(),
  price: z.number().int().positive("Harga harus lebih dari 0").max(100_000_000).optional(),
  unitLabel: z.string().trim().min(1).max(20).optional(),
  vehicleTypes: z.array(vehicleTypeSchema).min(1, "Pilih minimal satu tipe kendaraan").optional(),
  active: z.boolean().optional(),
});

export const outletUpdateSchema = z.object({
  name: z.string().trim().min(1, "Nama outlet wajib diisi").max(100).optional(),
  address: z.string().trim().max(300).optional(),
  phone: z.string().trim().max(30).optional(),
  receiptFooter: z.string().trim().max(200).optional(),
  taxPercent: z.number().min(0).max(100).optional(),
});

export const bankUpdateSchema = z.object({
  name: z.string().trim().min(1, "Nama bank wajib diisi").max(60).optional(),
  accountNumber: z.string().trim().min(1, "Nomor rekening wajib diisi").max(40).optional(),
  accountName: z.string().trim().min(1, "Nama pemilik rekening wajib diisi").max(80).optional(),
  active: z.boolean().optional(),
});

export const userUpdateSchema = z.object({
  name: z.string().trim().min(1, "Nama wajib diisi").max(80).optional(),
  email: z.string().email("Format email tidak valid").max(160).optional(),
  role: roleSchema.optional(),
  phone: z.string().trim().max(30).optional(),
  active: z.boolean().optional(),
});

export const pinSchema = z.string().min(6, "PIN minimal 6 karakter").max(12, "PIN maksimal 12 karakter");

export const userCreateSchema = userInputSchema.extend({
  password: pinSchema,
});

export const userActiveSchema = z.object({
  active: z.boolean(),
});

function isRealCalendarDate(value: string): boolean {
  const parts = value.split("-").map(Number);
  if (parts.length !== 3 || parts.some((part) => !Number.isInteger(part))) return false;
  const [year, month, day] = parts;
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const isLeapYear = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const daysInMonth = [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

export const isoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Format tanggal tidak valid")
  .refine(isRealCalendarDate, "Tanggal tidak valid");

export const orderAddonSchema = z.object({
  addonId: z.string().min(1, "Add-on tidak valid"),
  qty: z.number().int().positive("Jumlah add-on minimal 1").max(99),
});

/** Batas panjang proofUrl: ±750 KB biner setelah base64 (frontend mengompres foto bukti). */
export const PROOF_URL_MAX_LENGTH = 1_000_000;

const proofDataUrlPattern = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

export const proofUrlSchema = z
  .string()
  .trim()
  .max(PROOF_URL_MAX_LENGTH, "Bukti pembayaran terlalu besar (maksimal ±750 KB)")
  .regex(
    proofDataUrlPattern,
    "Bukti harus data URL gambar JPEG/PNG/WebP base64",
  );

export const orderPaymentInputSchema = z.object({
  method: z.enum(["tunai", "transfer"]),
  cashReceived: z.number().int().nonnegative().optional(),
  bankId: z.string().min(1).optional(),
  referenceNo: z.string().trim().max(100).optional(),
  proofUrl: proofUrlSchema.optional(),
  startProcess: z.boolean().optional(),
});

export const orderCreateSchema = z
  .object({
    clientId: z.string().min(1).max(128).optional(),
    vehicleType: vehicleTypeSchema,
    packageId: z.string().min(1, "Paket wajib dipilih"),
    addons: z.array(orderAddonSchema).default([]),
    customerName: z.string().trim().max(80).default(""),
    customerPhone: z.string().trim().max(30).default(""),
    vehicleName: z.string().trim().max(80).optional(),
    plate: z.string().trim().max(20).default(""),
    discount: z.number().int().nonnegative().optional(),
    royalty: z.boolean().optional(),
    ojol: z.boolean().optional(),
    payment: orderPaymentInputSchema.optional(),
  })
  .refine((value) => !(value.royalty && value.ojol), {
    message: "ROYALTY dan OJOL tidak bisa aktif bersamaan",
    path: ["ojol"],
  });

export const orderUpdateSchema = z
  .object({
    packageId: z.string().min(1).optional(),
    addons: z.array(orderAddonSchema).optional(),
    customerName: z.string().trim().max(80).optional(),
    customerPhone: z.string().trim().max(30).optional(),
    plate: z.string().trim().max(20).optional(),
    royalty: z.boolean().optional(),
    ojol: z.boolean().optional(),
  })
  .refine((value) => !(value.royalty && value.ojol), {
    message: "ROYALTY dan OJOL tidak bisa aktif bersamaan",
    path: ["ojol"],
  });

export const orderStatusSchema = z.object({
  status: z.enum(["proses", "selesai"]),
});

export const orderCancelSchema = z.object({
  reason: z.string().trim().min(3, "Alasan pembatalan wajib diisi").max(300),
});

export const cashShiftOpenSchema = z.object({
  openingCash: z.number().int().nonnegative("Saldo awal tidak boleh negatif"),
  note: z.string().trim().max(200).default(""),
});

export const cashShiftCloseSchema = z.object({
  closingCash: z.number().int().nonnegative("Kas akhir tidak boleh negatif"),
});

// Pengaturan yang bisa diubah lewat PATCH /api/settings adalah field outlet
// yang sama dengan PATCH /api/outlets.
export const settingsUpdateSchema = outletUpdateSchema;

export const reportRangeSchema = z.object({
  from: isoDateSchema,
  to: isoDateSchema,
});

export const syncBatchItemSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("order.create"),
    clientId: z.string().uuid(),
    payload: orderCreateSchema,
  }),
  z.object({
    type: z.literal("order.status"),
    orderId: z.string().min(1),
    payload: orderStatusSchema,
  }),
  z.object({
    type: z.literal("order.payment"),
    orderId: z.string().min(1),
    payload: orderPaymentInputSchema,
  }),
]);

export const syncBatchSchema = z.object({
  items: z.array(syncBatchItemSchema).max(50),
});
