import { requireOutlet, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonError, parsePagination } from "@/lib/http";
import { reportRangeSchema } from "@/lib/schemas";
import { countReportTransactions, listReportTransactions } from "@/lib/services/reports";
import { initializeServer } from "@/lib/server-init";

export async function GET(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);

    const url = new URL(request.url);
    const range = reportRangeSchema.parse({
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
    });
    if (range.from > range.to) {
      throw new HttpError(400, "VALIDATION_ERROR", "Tanggal awal harus sebelum tanggal akhir");
    }

    const { limit, offset } = parsePagination(url, null);
    const db = getDatabase();
    if (limit !== null) {
      const [data, total] = await Promise.all([
        listReportTransactions(db, outletId, range.from, range.to, { limit, offset }),
        countReportTransactions(db, outletId, range.from, range.to),
      ]);
      return Response.json({ data, meta: { total, limit, offset } });
    }

    const data = await listReportTransactions(db, outletId, range.from, range.to);
    return Response.json({ data, meta: { total: data.length, limit: null, offset: 0 } });
  } catch (error) {
    return jsonError(error);
  }
}
