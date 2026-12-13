import { sql } from "drizzle-orm";
import { getDatabase } from "@/lib/db/provider";
import { initializeServer } from "@/lib/server-init";

export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    await initializeServer();
    await getDatabase().execute(sql`select 1`);
    return Response.json({ status: "ok", database: "ok", timestamp });
  } catch (error) {
    console.error(error);
    return Response.json(
      { status: "error", database: "error", timestamp },
      { status: 503 },
    );
  }
}
