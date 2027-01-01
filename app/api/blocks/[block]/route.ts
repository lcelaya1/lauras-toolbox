import { NextRequest, NextResponse } from "next/server";
import { addLink, deleteLink, listLinks } from "@/lib/block-links";
import { blockOfMeeting, isBlock } from "@/lib/blocks";
import { upcomingEvents } from "@/lib/calendar";

export const maxDuration = 30;

type Ctx = { params: Promise<{ block: string }> };
const notFound = () => NextResponse.json({ error: "Unknown block" }, { status: 404 });

// Next meetings and links of one block. Protected by proxy.ts (signed-in Toolbox user only).
export async function GET(_req: NextRequest, { params }: Ctx) {
  const { block } = await params;
  if (!isBlock(block)) return notFound();
  const [events, links] = await Promise.all([upcomingEvents(30), listLinks(block)]);

  // A repeated meeting shows once, with its next date.
  const seen = new Set<string>();
  const upcoming = events.filter((m) => {
    const key = m.title.trim().toLowerCase();
    return blockOfMeeting(m.title) === block && !seen.has(key) && seen.add(key);
  }).slice(0, 8);
  return NextResponse.json({ upcoming, links }, { headers: { "Cache-Control": "no-store" } });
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
