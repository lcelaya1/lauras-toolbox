import { gzipSync } from "node:zlib";
import { NextRequest, NextResponse } from "next/server";
import { isAllowedEmail } from "@/lib/auth/config";
import { listRecordings } from "@/lib/blob-store";
import { allHabits } from "@/lib/habits";
import { allMenus } from "@/lib/menu-store";
import { listMeetings, listStandaloneTaskRows } from "@/lib/meetings-store";
import { allSteps } from "@/lib/steps";

export const maxDuration = 60;

// OAuth client of the "Copia de Laura's Toolbox" Apps Script project in Laura's Google
// account. Not a secret: it only pins which app the Google identity must come from, so a
// token that some other app gets when Laura signs in there is useless here.
const BACKUP_CLIENT_ID = "215232497783-v4tsp5tnh9smink79fae0m51sgr7qjke.apps.googleusercontent.com";

// Google checks the signature and expiry; who it belongs to and for which app, we do.
async function isBackupScript(req: NextRequest): Promise<boolean> {
  const token = /^Bearer (.+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!token) return false;
  const res = await fetch("https://oauth2.googleapis.com/tokeninfo", {
    method: "POST",
    body: new URLSearchParams({ id_token: token }),
  });
  if (!res.ok) return false;
  const c = (await res.json()) as { aud?: string; email?: string; email_verified?: string | boolean };
  return c.aud === BACKUP_CLIENT_ID && String(c.email_verified) === "true" && isAllowedEmail(c.email ?? "");
}

// Weekly backup: every meeting, task, recording transcript, habit, step count and menu, compressed. No audios, and
// no mail accounts or access tokens.
export async function GET(req: NextRequest) {
  if (!(await isBackupScript(req))) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const [{ meetings }, tasks, recordings, habits, steps, menu] = await Promise.all([listMeetings(), listStandaloneTaskRows(), listRecordings(), allHabits(), allSteps(), allMenus()]);
  const body = gzipSync(JSON.stringify({ savedAt: new Date().toISOString(), meetings, tasks, recordings, habits, steps, menu }, null, 1));
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "Content-Type": "application/gzip",
      "Cache-Control": "no-store",
      "X-Backup-Counts": `${meetings.length},${tasks.length},${recordings.length}`,
    },
  });
}
