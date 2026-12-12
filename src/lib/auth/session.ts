import { headers } from "next/headers";
import { getAuth } from "./provider";
import { HttpError } from "@/lib/http";
import { roleSchema } from "@/lib/schemas";
import type { Role } from "@/lib/types";

export type SessionUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  outletId: string | null;
  phone: string;
  active: boolean;
};

export async function getSessionUser(): Promise<SessionUser | null> {
  const session = await getAuth().api.getSession({ headers: await headers() });
  if (!session) return null;

  const user = session.user as Record<string, unknown>;
  if (user.active === false) return null;

  const role = roleSchema.safeParse(user.role);
  if (!role.success) return null;
  return {
    id: String(user.id),
    name: String(user.name ?? ""),
    email: String(user.email ?? ""),
    role: role.data,
    outletId: (user.outletId as string | null | undefined) ?? null,
    phone: String(user.phone ?? ""),
    active: true,
  };
}

export async function requireUser(): Promise<SessionUser> {
  const user = await getSessionUser();
  if (!user) {
    throw new HttpError(401, "UNAUTHENTICATED", "Silakan masuk kembali");
  }
  return user;
}

export function requireOutlet(user: SessionUser): string {
  if (!user.outletId) {
    throw new HttpError(400, "OUTLET_REQUIRED", "Pengguna belum terhubung ke outlet");
  }
  return user.outletId;
}
