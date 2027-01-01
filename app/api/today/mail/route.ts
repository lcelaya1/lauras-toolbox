import { NextResponse } from "next/server";
import { getPendingThreads } from "@/lib/mail";
import { isCompany } from "@/lib/mail/inbox";

export const maxDuration = 60;

// Mail of the last week, sent to one of Laura's addresses and still without her reply. Notices
// from companies she hasn't written to (orders, deliveries) don't wait for one.
// Protected by proxy.ts (signed-in Toolbox user only).
export async function GET() {
  const { threads, errors } = await getPendingThreads(24 * 7);
  return NextResponse.json({
    threads: threads.filter((t) => t.directly_addressed && !(t.message_count === 1 && isCompany(t.from))).map((t) => ({
      id: `${t.account}:${t.thread_id}`, account: t.account, from: t.from.name || t.from.email,
      subject: t.subject, at: t.last_message_at, link: t.gmail_link,
    })),
    failed: errors.map((e) => e.account),
  }, { headers: { "Cache-Control": "no-store" } });
}
