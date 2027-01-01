import { NextRequest, NextResponse } from "next/server";
import { removeMeeting, updateTranscript, updateSessionNotes, updateNotes, updateDigest, updateActa, type TaskCategory } from "@/lib/meetings-store";
import { asDigest, isActaUrl } from "@/lib/meeting-digest";
import { addMeetingTask, ensureTaskIds } from "@/lib/meetings-tasks";

const CATEGORIES: TaskCategory[] = ["FG", "COPSUP", "VEN", "4o", "WF", "CF", "OPS", "PFGs", "TiB"];

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const body = await req.json();
  if (typeof body.transcript === "string") {
    await updateTranscript(id, body.transcript);
    return NextResponse.json({ ok: true });
  }
  if (typeof body.sessionNotes === "string") {
    await updateSessionNotes(id, body.sessionNotes);
    return NextResponse.json({ ok: true });
  }
  if (typeof body.summaryMarkdown === "string") {
    await updateNotes(id, body.summaryMarkdown);
    return NextResponse.json({ ok: true });
  }
  if (body.digest !== undefined || body.actaUrl !== undefined) {
    const digest = body.digest === undefined ? null : asDigest(body.digest);
    if (body.digest !== undefined && !digest) return NextResponse.json({ error: "Invalid digest" }, { status: 400 });
    if (body.actaUrl !== undefined && body.actaUrl !== null && !isActaUrl(body.actaUrl)) return NextResponse.json({ error: "Invalid actaUrl" }, { status: 400 });
    const saved = (!digest || await updateDigest(id, digest)) && (body.actaUrl === undefined || await updateActa(id, body.actaUrl));
    return saved ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }
  // Tasks are changed one at a time (here and in /api/tasks/*), never as a whole list,
  // so an open page can't overwrite changes made meanwhile by Claude or another tab.
  if (body.addTask) {
    const { id: taskId, text, category } = body.addTask;
    if (typeof taskId !== "string" || !taskId || typeof text !== "string" || !text.trim() || !CATEGORIES.includes(category)) {
      return NextResponse.json({ error: "Invalid task" }, { status: 400 });
    }
    const task = await addMeetingTask(id, { id: taskId, text: text.trim(), category });
    return task ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }
  if (body.ensureTaskIds === true) {
    const tasks = await ensureTaskIds(id);
    return tasks ? NextResponse.json({ tasks }) : NextResponse.json({ error: "Meeting not found" }, { status: 404 });
  }
  return NextResponse.json({ error: "Invalid body" }, { status: 400 });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  await removeMeeting(id);
  return NextResponse.json({ ok: true });
}
