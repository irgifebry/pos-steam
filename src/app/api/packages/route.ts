import { requireOutlet, requireUser } from "@/lib/auth/session";
import { getDatabase } from "@/lib/db/provider";
import { HttpError, jsonCachedMasterData, jsonError } from "@/lib/http";
import { servicePackageInputSchema } from "@/lib/schemas";
import {
  createServicePackage,
  listServicePackages,
} from "@/lib/services/service-packages";
import { initializeServer } from "@/lib/server-init";
import type { VehicleType } from "@/lib/types";

function parseVehicleType(value: string | null): VehicleType | undefined {
  if (value === null || value === "") return undefined;
  if (value === "motor" || value === "mobil") return value;
  throw new HttpError(400, "VALIDATION_ERROR", "Tipe kendaraan tidak valid");
}

export async function GET(request: Request) {
  try {
    await initializeServer();
    const user = await requireUser();
    const outletId = requireOutlet(user);
    const url = new URL(request.url);

    const data = await listServicePackages(getDatabase(), {
      outletId,
      vehicleType: parseVehicleType(url.searchParams.get("vehicleType")),
      includeInactive: url.searchParams.get("includeInactive") === "true",
    });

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
    const input = servicePackageInputSchema.parse(body);
    const data = await createServicePackage(getDatabase(), outletId, input, user.id);

    return Response.json({ data }, { status: 201 });
  } catch (error) {
    return jsonError(error);
  }
}
