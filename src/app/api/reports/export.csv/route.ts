import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonError } from "@/lib/http";
import { reportRangeSchema } from "@/lib/schemas";
import {
  getAddonReport,
  getPackageReport,
  getPaymentMethodReport,
  listReportTransactions,
} from "@/lib/services/reports";
import { initializeServer } from "@/lib/server-init";

function escapeCsv(value: unknown): string {
  const text = String(value ?? "");
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function formatCsvRows(rows: Array<(string | number)[]>): string {
  return "\uFEFF" + rows.map((row) => row.map(escapeCsv).join(",")).join("\n");
}

export async function GET(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    if (!user.outletId) {
      throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
    }

    const url = new URL(request.url);
    const range = reportRangeSchema.parse({
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    });
    if (range.from > range.to) {
      throw new HttpError(400, "VALIDATION_ERROR", "Tanggal awal harus sebelum tanggal akhir");
    }

    const type = url.searchParams.get("type");
    if (
      type !== "transactions" &&
      type !== "paket" &&
      type !== "addon" &&
      type !== "payment-method"
    ) {
      throw new HttpError(400, "VALIDATION_ERROR", "Tipe ekspor tidak valid");
    }

    const db = getDatabase();
    let csvRows: Array<(string | number)[]>;

    if (type === "transactions") {
      const transactions = await listReportTransactions(
        db,
        user.outletId,
        range.from,
        range.to,
      );
      csvRows = [
        [
          "id",
          "invoiceNo",
          "date",
          "queueNo",
          "vehicleType",
          "paymentMethod",
          "packageName",
          "addons",
          "admin",
          "total",
          "customerName",
          "plate",
        ],
        ...transactions.map((t) => [
          t.id,
          t.invoiceNo,
          t.date,
          t.queueNo,
          t.vehicleType,
          t.paymentMethod,
          t.packageName,
          t.addons.map((a) => `${a.name} (x${a.qty})`).join("; "),
          t.admin,
          t.total,
          t.customerName,
          t.plate,
        ]),
      ];
    } else if (type === "paket") {
      const rows = await getPackageReport(db, user.outletId, range.from, range.to);
      csvRows = [
        ["packageName", "count", "total"],
        ...rows.map((row) => [row.packageName, row.count, row.total]),
      ];
    } else if (type === "addon") {
      const rows = await getAddonReport(db, user.outletId, range.from, range.to);
      csvRows = [
        ["addonName", "qty", "count", "total"],
        ...rows.map((row) => [row.addonName, row.qty, row.count, row.total]),
      ];
    } else {
      const rows = await getPaymentMethodReport(db, user.outletId, range.from, range.to);
      csvRows = [
        ["paymentMethod", "count", "total"],
        ...rows.map((row) => [row.paymentMethod, row.count, row.total]),
      ];
    }

    const body = formatCsvRows(csvRows);
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="laporan-${type}.csv"`,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
