import { requireOutlet, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonCachedMasterData, jsonError } from "@/lib/http";
import { bankInputSchema } from "@/lib/schemas";
import { createBank, listBanks } from "@/lib/services/banks";
import { initializeServer } from "@/lib/server-init";

export async function GET(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);
    const includeInactive =
      new URL(request.url).searchParams.get("includeInactive") === "true";
    const data = await listBanks(getDatabase(), outletId, { includeInactive });
    return jsonCachedMasterData(data);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);

    const body = await request.json().catch(() => {
      throw new HttpError(400, "INVALID_JSON", "Body permintaan tidak valid");
    });
    const input = bankInputSchema.parse(body);
    const data = await createBank(getDatabase(), outletId, input, user.id);

    return Response.json({ data }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
