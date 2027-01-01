import { NextRequest, NextResponse } from "next/server";
import { listAccounts } from "@/lib/mail";
import { addInbox, findAccount, isWorkspaceAccount, removeInbox } from "@/lib/mail/accounts";
import { personalClientReady } from "@/lib/mail/google";
import { deleteAccount } from "@/lib/mail/store";

export const maxDuration = 30;

// Protected by proxy.ts (signed-in Toolbox user only).
export async function GET() {
  return NextResponse.json({ accounts: await listAccounts(), personal_ready: personalClientReady() }, { headers: { "Cache-Control": "no-store" } });
}

// Adds a Gmail address to the list. It stays "not connected" until Laura accepts Google's permission.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as { email?: unknown; label?: unknown; group?: unknown } | null;
  const email = String(body?.email ?? "").trim().toLowerCase();
  const label = String(body?.label ?? "").trim().slice(0, 40) || email.split("@")[0];
  if (!/^[a-z0-9._+-]+@gmail\.com$/.test(email)) return NextResponse.json({ error: "Escribe una dirección de @gmail.com." }, { status: 400 });
  // One connected with an app password can be added: from then on it connects with Google
  if ((await findAccount(email))?.kind === "oauth") return NextResponse.json({ error: "Esa cuenta ya está en la lista." }, { status: 409 });
  await addInbox(email, label, body?.group === "work" ? "work" : "mine");
  return NextResponse.json({ ok: true });
}

// Disconnect: forget the stored refresh token (revoke access in Google too, from the account's security
// settings). With remove=1, an address that was added here also leaves the list.
export async function DELETE(req: NextRequest) {
  const account = await findAccount(req.nextUrl.searchParams.get("account") ?? "");
  if (!account || account.kind !== "oauth") return NextResponse.json({ error: "Unknown account" }, { status: 400 });
  await deleteAccount(account.email);
  if (req.nextUrl.searchParams.get("remove") === "1" && !isWorkspaceAccount(account.email)) await removeInbox(account.email);
  return NextResponse.json({ ok: true });
}
