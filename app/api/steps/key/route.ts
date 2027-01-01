import { NextResponse } from "next/server";
import { newStepsKey } from "@/lib/steps";

// Makes the shortcut's key and shows it this once. Protected by proxy.ts (signed-in Toolbox user only).
export async function POST() {
  return NextResponse.json({ key: await newStepsKey() }, { headers: { "Cache-Control": "no-store" } });
}
