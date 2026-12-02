import { one } from "@/lib/db";

export const dynamic = "force-dynamic";

export function GET() {
  const result = one<{ ok: number }>("SELECT 1 AS ok");

  return Response.json(
    {
      status: result?.ok === 1 ? "ok" : "degraded",
      database: result?.ok === 1 ? "ok" : "error",
      timestamp: new Date().toISOString()
    },
    { status: result?.ok === 1 ? 200 : 503 }
  );
}
