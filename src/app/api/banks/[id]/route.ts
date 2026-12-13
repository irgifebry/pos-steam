import { requireOutlet, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonError } from "@/lib/http";
import { bankUpdateSchema } from "@/lib/schemas";
import { deactivateBank, updateBank } from "@/lib/services/banks";
import { initializeServer } from "@/lib/server-init";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: RouteContext) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);

    const { id } = await params;
    const body = await request.json().catch(() => {
      throw new HttpError(400, "INVALID_JSON", "Format JSON tidak valid");
    });
    const input = bankUpdateSchema.parse(body);
    const data = await updateBank(getDatabase(), id, input, outletId, user.id);

    return Response.json({ data });
  } catch (error) {
    return jsonError(error);
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);

    const { id } = await params;
    await deactivateBank(getDatabase(), id, outletId, user.id);

    return Response.json({ data: { id } });
  } catch (error) {
    return jsonError(error);
  }
}
