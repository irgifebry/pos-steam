import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export function jsonError(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return Response.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: issue?.message ?? "Data tidak valid",
        },
      },
      { status: 400 },
    );
  }

  console.error(error);
  return Response.json(
    { error: { code: "INTERNAL_ERROR", message: "Terjadi kesalahan pada server" } },
    { status: 500 },
  );
}

export const MASTER_DATA_CACHE_CONTROL =
  "private, max-age=60, stale-while-revalidate=300";

export function jsonCachedMasterData(data: unknown): Response {
  return Response.json(
    { data },
    {
      headers: {
        "Cache-Control": MASTER_DATA_CACHE_CONTROL,
        Vary: "Cookie, Authorization",
      },
    },
  );
}

export function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5; depth += 1) {
    if (typeof current !== "object" || current === null) return false;
    if ((current as { code?: string }).code === "23505") return true;
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function parseNonNegativeInt(raw: string, name: string, min: number, max?: number): number {
  if (!/^\d+$/.test(raw)) {
    throw new HttpError(400, "VALIDATION_ERROR", `Parameter ${name} tidak valid`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || (max !== undefined && value > max)) {
    throw new HttpError(400, "VALIDATION_ERROR", `Parameter ${name} tidak valid`);
  }
  return value;
}

export function parsePagination(
  url: URL,
  defaultLimit: number | null,
): { limit: number | null; offset: number } {
  const rawLimit = url.searchParams.get("limit");
  const rawOffset = url.searchParams.get("offset");
  const rawPage = url.searchParams.get("page");

  let limit = rawLimit !== null ? parseNonNegativeInt(rawLimit, "limit", 1, 1000) : defaultLimit;
  if (rawOffset !== null) {
    return { limit, offset: parseNonNegativeInt(rawOffset, "offset", 0) };
  }
  if (rawPage !== null) {
    const page = parseNonNegativeInt(rawPage, "page", 1);
    limit = limit ?? 50;
    return { limit, offset: (page - 1) * limit };
  }
  return { limit, offset: 0 };
}
