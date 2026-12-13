import { requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonError } from "@/lib/http";
import { jakartaDate } from "@/lib/services/orders";
import { isoDateSchema } from "@/lib/schemas";
import { getCashShiftState, getCurrentShiftCash } from "@/lib/services/cash-shifts";
import { getCashReportTotal } from "@/lib/services/reports";
import { initializeServer } from "@/lib/server-init";

export async function GET(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    if (!user.outletId) {
      throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
    }

    const url = new URL(request.url);
    const date = url.searchParams.get("date") || jakartaDate();
    if (!isoDateSchema.safeParse(date).success) {
      throw new HttpError(400, "VALIDATION_ERROR", "Format tanggal tidak valid");
    }

    const db = getDatabase();
    const [state, totalTunai] = await Promise.all([
      getCashShiftState(db, user.outletId),
      getCashReportTotal(db, user.outletId, date),
    ]);

    const open = state.open;
    let expectedCash = 0;
    let selisih: number | null = null;

    if (open) {
      const cashIn = await getCurrentShiftCash(db, user.outletId, open.id);
      expectedCash = open.openingCash + cashIn;
      selisih = 0; // shift masih berjalan
    } else {
      const closedShiftForDate = state.history.find((s) => s.date === date && s.closedAt !== null);
      if (closedShiftForDate) {
        expectedCash = closedShiftForDate.expectedCash ?? 0;
        selisih = closedShiftForDate.difference ?? 0;
      }
    }

    return Response.json({
      data: {
        date,
        open,
        history: state.history,
        expectedCash,
        totalTunai,
        selisih,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
