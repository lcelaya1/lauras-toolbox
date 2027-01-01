import { NextRequest, NextResponse } from "next/server";
import { readPhoto, savePhoto } from "@/lib/menu-store";

// The picture of a recipe. Protected by proxy.ts (signed-in Toolbox user only).
export async function GET(req: NextRequest) {
  const photo = await readPhoto(req.nextUrl.searchParams.get("id") ?? "");
  if (!photo) return NextResponse.json({ error: "No picture" }, { status: 404 });
  return new NextResponse(new Uint8Array(Buffer.from(photo.data, "base64")), {
    headers: { "Content-Type": `image/${photo.type}`, "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=604800" },
  });
}

export async function PUT(req: NextRequest) {
  const b = await req.json().catch(() => null);
  const m = typeof b?.photo === "string" && b.photo.length < 300_000 && /^data:image\/(webp|avif|jpeg);base64,([A-Za-z0-9+/]+=*)$/.exec(b.photo);
  if (!m || typeof b.id !== "string" || !b.id) return NextResponse.json({ error: "A recipe and its picture are required" }, { status: 400 });
  await savePhoto(b.id.slice(0, 100), m[1], m[2]);
  return NextResponse.json({ ok: true });
}
