import { NextRequest, NextResponse } from "next/server";
import { readInbox } from "@/lib/mail";
import { findAccount } from "@/lib/mail/accounts";

export const maxDuration = 60;

// One mailbox for the "Correos" page, which asks for each on its own so the quick ones show first.
// Protected by proxy.ts (signed-in Toolbox user only).
export async function GET(req: NextRequest) {
  const account = await findAccount(req.nextUrl.searchParams.get("account") ?? "");
  if (!account) return NextResponse.json({ error: "Unknown account" }, { status: 400 });
  try {
    return NextResponse.json(await readInbox(account), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("Inbox failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ error: "No se ha podido leer este buzón." }, { status: 502 });
  }
}
