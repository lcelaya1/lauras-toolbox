import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";

// Saves a voice note sent from the iPhone ("Send to Toolbox" shortcut, through the
// ios-upload-worker on Cloudflare). It can't sign in with Google, so this one call
// gets past here; the route itself only accepts the worker's notice without a session.
const isShortcutUpload = (req: NextRequest) => req.method === "POST" && req.nextUrl.pathname === "/api/recordings";
// The steps shortcut: the route checks the key that it carries.
const isStepsShortcut = (req: NextRequest) => req.method === "POST" && req.nextUrl.pathname === "/api/steps";

// Pages and APIs that require signing in with an allowed Google account.
// (/api/mcp is protected separately with OAuth bearer tokens, and
// /api/tasks/complete with its own token.)
export function proxy(req: NextRequest) {
  if (getSession(req)) return NextResponse.next();
  const { pathname, search } = req.nextUrl;
  if (isShortcutUpload(req) || isStepsShortcut(req)) return NextResponse.next();
  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }
  return NextResponse.redirect(new URL(`/api/auth/google/login?next=${encodeURIComponent(pathname + search)}`, req.nextUrl));
}

export const config = {
  matcher: ["/", "/ajustes", "/api/today/:path*", "/semana", "/pasos", "/habitos", "/api/habits/:path*", "/menu", "/api/menu/:path*", "/api/steps/:path*", "/cuarto", "/incubacion", "/api/blocks/:path*", "/mail/:path*", "/api/mail/:path*", "/tasks/:path*", "/api/tasks/list", "/api/tasks/toggle", "/api/tasks/add", "/api/tasks/due-date",
    "/api/tasks/update", "/api/tasks/delete", "/api/tasks/restore", "/api/tasks/deleted",
    "/api/tasks/reminder-link", "/api/tasks/all-reminder-links", "/api/tasks/send-to-reminders",
    "/meetings/:path*", "/api/granola/:path*", "/api/meetings/:path*", "/recordings/:path*", "/api/recordings/:path*", "/audio/:path*", "/api/transcribe"],
};
