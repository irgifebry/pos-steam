import { requireOutlet, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonError, parsePagination } from "@/lib/http";
import { isoDateSchema, orderCreateSchema } from "@/lib/schemas";
import { countOrders, createOrder, jakartaDate, listOrders } from "@/lib/services/orders";
import { initializeServer } from "@/lib/server-init";

function requestedRange(request: Request): { from: string; to: string } {
  const url = new URL(request.url);
  const date = url.searchParams.get("date") || jakartaDate();
  const from = url.searchParams.get("from") || date;
  const to = url.searchParams.get("to") || date;
  if (!isoDateSchema.safeParse(from).success || !isoDateSchema.safeParse(to).success) {
    throw new HttpError(400, "VALIDATION_ERROR", "Format tanggal tidak valid");
  }
  return { from, to };
}

export async function GET(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);

    const url = new URL(request.url);
    const { from, to } = requestedRange(request);
    const includePaid = url.searchParams.get("includePaid") !== "false";
    const { limit, offset } = parsePagination(url, 500);
    const effectiveLimit = limit ?? 500;
    const db = getDatabase();
    const filterOpts = { outletId, from, to, includePaid };
    const [data, total] = await Promise.all([
      listOrders(db, { ...filterOpts, limit: effectiveLimit, offset }),
      countOrders(db, filterOpts),
    ]);

    return Response.json({
      data,
      meta: { total, limit: effectiveLimit, offset },
    });
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    if (!user.outletId) {
      throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
    }

    const body = await request.json().catch(() => {
      throw new HttpError(400, "INVALID_JSON", "Body permintaan tidak valid");
    });
    const input = orderCreateSchema.parse(body);
    const data = await createOrder(getDatabase(), user.outletId, user, input);

    return Response.json({ data }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
