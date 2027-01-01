import { NextRequest, NextResponse } from "next/server";
import { addLink, deleteLink, listLinks } from "@/lib/block-links";
import { blockOfMeeting, isBlock } from "@/lib/blocks";
import { upcomingEvents } from "@/lib/calendar";
import { listMeetingTitles } from "@/lib/meetings-store";

export const maxDuration = 30;

type Ctx = { params: Promise<{ block: string }> };
const notFound = () => NextResponse.json({ error: "Unknown block" }, { status: 404 });

// Meetings and links of one block. Protected by proxy.ts (signed-in Toolbox user only).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { block } = await params;
  if (!isBlock(block)) return notFound();
  const [titles, events, links] = await Promise.all([listMeetingTitles(), upcomingEvents(14), listLinks(block)]);

  // A repeated meeting shows once: its next date, or else the last one saved.
  const seen = new Set<string>();
  const once = <T extends { title: string }>(list: T[], max: number) => list.filter((m) => {
    const key = m.title.trim().toLowerCase();
    return blockOfMeeting(m.title) === block && !seen.has(key) && seen.add(key);
  }).slice(0, max);
  const upcoming = once(events, 3);
  return NextResponse.json({ upcoming, saved: once(titles, 5), links }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { block } = await params;
  if (!isBlock(block)) return notFound();
  const body = await req.json().catch(() => null);
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 120) : "";
  const url = typeof body?.url === "string" && body.url.length <= 2000 && URL.canParse(body.url) ? new URL(body.url) : null;
  if (!title || url?.protocol !== "https:") return NextResponse.json({ error: "A title and an https link are required" }, { status: 400 });
  return NextResponse.json(await addLink(block, title, url.href), { status: 201 });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const { block } = await params;
  const id = req.nextUrl.searchParams.get("link");
  if (!isBlock(block) || !id) return notFound();
  await deleteLink(block, id);
  return NextResponse.json({ ok: true });
}
