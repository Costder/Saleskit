import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";
import { isLocalAuthBypassEnabled } from "@/lib/auth";

const clerkProxy = clerkMiddleware(async (auth) => {
  await auth.protect();
});

export default isLocalAuthBypassEnabled()
  ? function localProxy(request: NextRequest) {
      if (["127.0.0.1", "::1", "localhost"].includes(request.nextUrl.hostname)) {
        return NextResponse.next();
      }

      return new NextResponse("Local JobPilot only accepts loopback requests.", { status: 403 });
    }
  : clerkProxy;

export const config = {
  matcher: [
    "/",
    "/pipeline/:path*",
    "/leads/:path*",
    "/api/leads/:path*",
    "/ops/:path*",
    "/stats/:path*",
    "/settings/:path*",
  ],
};
