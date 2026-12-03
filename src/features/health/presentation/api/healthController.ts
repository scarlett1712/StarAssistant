import { NextResponse } from "next/server";
import { checkHealth } from "../../application/healthUseCases";

/**
 * Public liveness and readiness check, used by Docker, load balancers and uptime monitors. It needs no sign-in and must
 * never be cached, or a monitor would keep reading an old "ok" after the database went down.
 */
export async function GET() {
  const report = await checkHealth();
  return NextResponse.json(report, {
    status: report.status === "ok" ? 200 : 503,
    headers: { "Cache-Control": "no-store" },
  });
}
