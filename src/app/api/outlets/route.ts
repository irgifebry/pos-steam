import { requireOutlet, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonCachedMasterData, jsonError } from "@/lib/http";
import { outletUpdateSchema } from "@/lib/schemas";
import { listOutlets, updateOutlet } from "@/lib/services/outlets";
import { initializeServer } from "@/lib/server-init";

export async function GET() {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);
    const data = await listOutlets(getDatabase(), outletId);
    return jsonCachedMasterData(data);
  } catch (error) {
    return jsonError(error);
  }
}

export async function PATCH(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);

    const body = await request.json().catch(() => {
      throw new HttpError(400, "INVALID_JSON", "Body permintaan tidak valid");
    });
    const input = outletUpdateSchema.parse(body);
    const data = await updateOutlet(getDatabase(), outletId, input, user.id);

    return Response.json({ data });
  } catch (error) {
    return jsonError(error);
  }
}
