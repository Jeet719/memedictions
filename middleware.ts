import {
  NextRequest,
  NextResponse,
} from "next/server";

const READ_ROUTES = new Set([
  "/api/devnet-v3/status",
  "/api/devnet-v3/balances",
  "/api/devnet-v3/prices",
  "/api/devnet-v3/prices-onchain",
  "/api/devnet-v3/rounds",
  "/api/devnet-v3/history",
]);

const PREPARATION_ROUTE =
  "/api/devnet-v3/prediction/prepare";

function blocked(code: string) {

  return NextResponse.json(
    {
      ok: false,
      code,
      monetaryOperationsEnabled: false,
      transactionPrepared: false,
      broadcastAllowed: false,
    },
    {
      status: 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

export function middleware(
  request: NextRequest
) {

  const path =
    request.nextUrl.pathname;

  const method =
    request.method.toUpperCase();

  const isApi =
    path === "/api" ||
    path.startsWith("/api/");

  if (!isApi) {
    return NextResponse.next();
  }

  if (
    READ_ROUTES.has(path) &&
    (method === "GET" || method === "HEAD")
  ) {
    return NextResponse.next();
  }

  if (
    path === PREPARATION_ROUTE &&
    method === "POST"
  ) {
    return NextResponse.next();
  }

  if (
    path === "/api/devnet-v3" ||
    path.startsWith("/api/devnet-v3/")
  ) {
    return blocked(
      "V3_ROUTE_NOT_AUTHORIZED"
    );
  }

  return blocked(
    "LEGACY_ROUTE_DISABLED"
  );
}

export const config = {
  matcher: ["/api/:path*"],
};
