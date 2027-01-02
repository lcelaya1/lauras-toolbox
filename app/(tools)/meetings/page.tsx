"use client";

import { useEffect, useRef, useState } from "react";
import Icon from "@/components/Icons";
import { dayName, todayInMadrid } from "@/lib/agenda";
import { kindOfMeeting, KINDS } from "@/lib/event-kinds";
import type { MeetingMeta, Task, TaskCategory } from "@/lib/meetings-store";

// Deleted tasks stay in the stored list (so saves keep them restorable) but are never shown.
const liveTasks = (tasks: Task[]) => tasks.filter((t) => !t.deletedAt);

const pending = (m: MeetingMeta) => liveTasks(m.tasks).filter((t) => !t.done).length;

const CATEGORY_LABELS: Record<TaskCategory, string> = {
  FG:     "Future Game",
  COPSUP: "COP / SUP",
  VEN:    "Ventures",
  "4o":   "4º",
  WF:     "Workshop Fundamentals",
  CF:     "Cashflow Fundamentals",
  OPS:    "Operaciones",
  PFGs:   "PFGs",
  TiB:    "Tech in Biz",
};

const CATEGORY_ORDER: TaskCategory[] = ["FG", "COPSUP", "VEN", "4o", "WF", "CF", "OPS", "PFGs", "TiB"];

function formatDate(iso: string) {
  return new Date(iso).toLocaleString("es-ES", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** "16 de diciembre", with the year only when it is from long ago. */
function formatDay(iso: string, weekday = false) {
  const old = Date.now() - new Date(iso).getTime() > 330 * 86_400_000;
  return capital(new Date(iso).toLocaleDateString("es-ES", {
    day: "numeric", month: "long", timeZone: "Europe/Madrid",
    ...(weekday && { weekday: "long" }), ...(old && { year: "numeric" }),
  }));
}

// Renders Granola's markdown (### headings, - bullets, nested bullets)
// Inline markdown: **bold** and backslash escapes (e.g. "\~100"). Rendered as React text, never as HTML.
function inline(text: string): React.ReactNode {
  const unescaped = text.replace(/\\([\\`*_{}\[\]()#+\-.!~>|])/g, "$1");
  const parts = unescaped.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, i) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4
      ? <strong key={i} className="font-semibold text-gray-900">{part.slice(2, -2)}</strong>
      : part,
  );
}

function MarkdownNotes({ markdown }: { markdown: string }) {
  if (!markdown) return <p className="text-sm text-gray-400 italic">Sin resumen disponible.</p>;

  // Strip trailing Granola chat link
  const clean = markdown.replace(/\n---\n[\s\S]*$/, "").trim();

  const lines = clean.split("\n");
  const elements: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    const heading = line.match(/^#{1,6}\s+(.*)$/);
    if (heading) {
      elements.push(
        <h3 key={i} className="font-serif text-lg text-gray-900 mt-5 mb-1.5 first:mt-0">
          {inline(heading[1])}
        </h3>,
      );
      i++;
    } else if (/^(\d+\. |- )/.test(line)) {
      // Collect a block of list items
      const items: { text: string; level: number }[] = [];
      while (i < lines.length && /^(\s*[-*]|\s*\d+\. )/.test(lines[i])) {
        const raw = lines[i];
        const level = raw.match(/^(\s*)/)?.[1].length ?? 0;
        const text = raw.replace(/^\s*[-*]\s*/, "").replace(/^\s*\d+\.\s*/, "");
        items.push({ text, level });
        i++;
      }
      elements.push(
        <ul key={`ul-${i}`} className="text-[15px] text-gray-800 leading-relaxed space-y-1">
          {items.map((item, j) => (
            <li key={j} className="flex gap-1.5" style={{ paddingLeft: `${item.level * 0.75}rem` }}>
              <span className="text-gray-300 shrink-0 mt-0.5">{item.level > 0 ? "○" : "•"}</span>
              <span>{inline(item.text)}</span>
            </li>
          ))}
        </ul>,
      );
    } else if (line.trim() === "") {
      i++;
    } else if (/^\s+\S/.test(line)) {
      // Indented paragraph under a list item (e.g. the detail line of a "next step")
      elements.push(
        <p key={i} className="text-sm text-gray-600 leading-relaxed pl-4">{inline(line.trim())}</p>,
      );
      i++;
    } else {
      elements.push(
        <p key={i} className="text-[15px] text-gray-800 leading-relaxed">{inline(line)}</p>,
      );
      i++;
    }
  }

  return <div className="flex flex-col gap-1">{elements}</div>;
}

// Allow a weekend before flagging the sync as late.
function syncIsLate(lastSyncedAt: string): boolean {
  return Date.now() - new Date(lastSyncedAt).getTime() > 3.5 * 24 * 60 * 60 * 1000;
}

export default function MeetingsPage() {
  const [meetings, setMeetings] = useState<MeetingMeta[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncStats, setSyncStats] = useState<{ granola_total: number; app_total: number; added: number } | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    return localStorage.getItem("meetings_selected_id");
  });
  const [refreshing, setRefreshing] = useState(false);
  const [connected, setConnected] = useState(true); // to Granola
  const [refreshNote, setRefreshNote] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [notesOpen, setNotesOpen] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [notesDraft, setNotesDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newDate, setNewDate] = useState("");
  const [newNotes, setNewNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [editingTask, setEditingTask] = useState<{ meetingId: string; index: number } | null>(null);
  const [editingTaskText, setEditingTaskText] = useState("");
  const cancelTaskEditRef = useRef(false);
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskText, setNewTaskText] = useState("");
  const [newTaskCategory, setNewTaskCategory] = useState<TaskCategory>("OPS");

  useEffect(() => {
    if (selectedId) localStorage.setItem("meetings_selected_id", selectedId);
    else localStorage.removeItem("meetings_selected_id");
  }, [selectedId]);

  function showReminderStatus(msg: string) {
    setReminderStatus(msg);
    setTimeout(() => setReminderStatus(null), 3500);
  }

  async function openShortcut(name: string, payload: string) {
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      alert("No se pudo copiar al portapapeles. Asegúrate de dar permiso al navegador.");
      return;
    }
    showReminderStatus("Copiado. Abriendo Atajos…");
    window.open(`shortcuts://run-shortcut?name=${encodeURIComponent(name)}`, "_self");
  }

  async function load(): Promise<string | null> {
    setLoading(true);
    try {
      const res = await fetch("/api/meetings");
      if (res.status === 401) { window.location.reload(); return null; } // session expired → sign in again
      const data = await res.json();
      const meetings: MeetingMeta[] = data.meetings ?? [];

      // Backfill missing task IDs (tasks saved before the id field was added)
      for (const m of meetings) {
        if (m.tasks.some((t) => !t.id)) {
          const fix = await fetch(`/api/meetings/${m.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ensureTaskIds: true }),
          });
          if (fix.ok) m.tasks = (await fix.json()).tasks;
        }
      }

      setMeetings(meetings);
      setLastSyncedAt(data.lastSyncedAt ?? null);
      setSyncStats(data.syncStats ?? null);
      return data.lastSyncedAt ?? null;
    } catch {
      setMeetings([]);
      return null;
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const result = new URLSearchParams(window.location.search).get("granola"); // back from connecting it
    if (result) window.history.replaceState(null, "", "/meetings");
    load();
    sync(result !== "ok");
    if (result === "error") setRefreshNote("No se ha podido conectar con Granola. Vuelve a probar.");
    const onVisible = () => { if (document.visibilityState === "visible") { load(); sync(true); } };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Brings what is new in Granola. Opening the page does it too, without notes (the server spaces those out).
  async function sync(auto = false) {
    if (!auto) { setRefreshing(true); setRefreshNote(null); }
    const res = await fetch("/api/granola/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auto }) }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; } // session expired → sign in again
    const data: { status: string; added?: number; waiting?: number } = (await res?.json().catch(() => null)) ?? { status: "error" };
    setConnected(data.status !== "not_connected");
    if (!auto || data.added) await load();
    if (auto) return;
    setRefreshing(false);
    setRefreshNote({
      ok: data.added ? `${data.added} ${data.added === 1 ? "reunión nueva" : "reuniones nuevas"}`
        : data.waiting ? "Granola aún está escribiendo el resumen" : "Todo al día",
      recent: "Todo al día",
      error: "Granola no responde. Prueba en un rato.",
    }[data.status] ?? null);
    setTimeout(() => setRefreshNote(null), 5000);
  }

  async function handleAddManual() {
    if (!newTitle.trim() || !newDate) return;
    setSaving(true);
    const res = await fetch("/api/meetings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        manual: true,
        title: newTitle.trim(),
        createdAt: new Date(newDate).toISOString(),
        summaryMarkdown: newNotes.trim(),
      }),
    });
    const created = await res.json();
    setMeetings((prev) => [created, ...prev]);
    setSelectedId(created.id);
    setAdding(false);
    setNewTitle(""); setNewDate(""); setNewNotes("");
    setSaving(false);
  }

  async function handleSaveNotes() {
    if (!selected) return;
    setSavingNotes(true);
    await fetch(`/api/meetings/${selected.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ summaryMarkdown: notesDraft }),
    });
    setMeetings((prev) => prev.map((m) => m.id === selected.id ? { ...m, summaryMarkdown: notesDraft } : m));
    setEditingNotes(false);
    setSavingNotes(false);
  }

  async function handleDelete(id: string) {
    if (confirming !== id) { setConfirming(id); return; }
    await fetch(`/api/meetings/${id}`, { method: "DELETE" });
    setConfirming(null);
    if (selectedId === id) setSelectedId(null);
    await load();
  }

  // Shows a task change right away and saves only that task; if saving fails, reloads the real state.
  async function changeTask(meetingId: string, index: number, change: (t: Task) => Task, save: (t: Task) => Promise<Response>) {
    const task = meetings.find((m) => m.id === meetingId)?.tasks[index];
    if (!task) return;
    setMeetings((prev) => prev.map((m) => m.id === meetingId
      ? { ...m, tasks: m.tasks.map((t) => t.id === task.id ? change(t) : t) } : m));
    const res = await save(task).catch(() => null);
    if (!res?.ok) await load();
  }

  const postTask = (action: "toggle" | "delete" | "update", body: object) => fetch(`/api/tasks/${action}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

  function handleToggleTask(meetingId: string, index: number) {
    return changeTask(meetingId, index, (t) => t.done
      ? { ...t, done: false, doneAt: undefined, doneBy: undefined, doneEvidence: undefined }
      : { ...t, done: true, doneAt: new Date().toISOString(), doneBy: "laura", doneEvidence: undefined },
      (t) => postTask("toggle", { taskId: t.id, done: !t.done }));
  }

  // Soft delete: restorable from /tasks, hidden here.
  function handleDeleteTask(meetingId: string, index: number) {
    return changeTask(meetingId, index, (t) => ({ ...t, deletedAt: new Date().toISOString() }),
      (t) => postTask("delete", { taskId: t.id }));
  }

  function handleUpdateTaskCategory(meetingId: string, index: number, category: TaskCategory) {
    return changeTask(meetingId, index, (t) => ({ ...t, category }),
      (t) => postTask("update", { taskId: t.id, category }));
  }

  async function handleAddTask() {
    const text = newTaskText.trim();
    if (!text || !selected) return;
    const meetingId = selected.id;
    setAddingTask(false);
    setNewTaskText("");
    const newTask: Task = { id: crypto.randomUUID(), text, done: false, category: newTaskCategory, createdAt: new Date().toISOString(), source: "manual" };
    setMeetings((prev) => prev.map((m) => m.id === meetingId ? { ...m, tasks: [...m.tasks, newTask] } : m));
    const res = await fetch(`/api/meetings/${meetingId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ addTask: { id: newTask.id, text, category: newTaskCategory } }),
    }).catch(() => null);
    if (!res?.ok) await load();
  }

  async function handleSaveTaskEdit(meetingId: string, index: number) {
    const text = editingTaskText.trim();
    setEditingTask(null);
    const task = meetings.find((m) => m.id === meetingId)?.tasks[index];
    if (!text || !task || task.text === text) return;
    await changeTask(meetingId, index, (t) => ({ ...t, text, originalText: t.originalText ?? t.text }),
      (t) => postTask("update", { taskId: t.id, text }));
  }

  // On the Mac itself reminders are created directly; on the web, through a shortcut and the clipboard.
  async function remind(link: string, shortcut: string) {
    const { payload } = await (await fetch(link)).json();
    if (window.location.hostname !== "localhost") return openShortcut(shortcut, payload);
    const local = await fetch("/api/tasks/send-to-reminders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: payload,
    });
    if (local.ok) return showReminderStatus("Añadido a Recordatorios");
    const err = await local.json().catch(() => ({}));
    alert(`No se pudo enviar a Recordatorios.\n\n${err.detail ?? err.error ?? "Error desconocido"}`);
  }

  const selected = meetings.find((m) => m.id === selectedId) ?? null;

  // Parse attendees from rawJson
  let attendees: string[] = [];
  if (selected?.rawJson) {
    try {
      const raw = JSON.parse(selected.rawJson);
      const people = raw.attendees ?? raw.participants ?? [];
      attendees = Array.isArray(people)
        ? people.map((p: { name?: string; email?: string } | string) =>
            typeof p === "string" ? p : (p.name ?? p.email ?? "")
          ).filter(Boolean)
        : [];
    } catch { /* ignore */ }
  }

  // Pending first; each keeps its place in the stored list, which the handlers use.
  const tasks = (selected?.tasks ?? []).map((task, index) => ({ task, index }))
    .filter(({ task }) => !task.deletedAt)
    .sort((a, b) => Number(a.task.done) - Number(b.task.done));

  return (
    <div className="flex h-full">

      {/* ── Left panel ── */}
      <div className={`${adding || selected ? "hidden md:flex" : "flex"} w-full md:w-80 shrink-0 md:border-r border-gray-100 flex-col`}>
        <div className="px-5 pt-6 pb-3 flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="page-title !text-[26px]">Reuniones</h1>
            {lastSyncedAt ? (
              <p
                className={`text-xs mt-0.5 ${syncIsLate(lastSyncedAt) ? "text-amber-600" : "text-gray-400"}`}
              >
                Sync Granola: {formatDate(lastSyncedAt)}
                {syncStats && syncStats.added > 0 && ` · ${syncStats.added} nueva${syncStats.added !== 1 ? "s" : ""}`}
                {syncIsLate(lastSyncedAt) && " · hace días"}
              </p>
            ) : (
              <p className="text-xs text-gray-400 mt-0.5">Sin sincronizar</p>
            )}
            {refreshNote && <p className="text-xs text-indigo-600 mt-0.5" role="status">{refreshNote}</p>}
            {!connected && <a href="/api/granola/start" className="btn mt-2">Conectar Granola</a>}
          </div>
          <button onClick={() => sync()} disabled={refreshing} title="Traer las reuniones nuevas de Granola" aria-label="Traer las reuniones nuevas de Granola"
            className="text-gray-400 hover:text-gray-600 transition-colors mt-0.5 shrink-0">
            <Icon name="refresh" className={`w-5 h-5 ${refreshing ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Meeting list */}
        <div className="flex-1 overflow-y-auto py-2">
          {loading ? (
            <div className="flex justify-center py-8">
              <svg className="animate-spin h-4 w-4 text-gray-300" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
              </svg>
            </div>
          ) : meetings.length === 0 ? (
            <div className="px-4 py-8 text-center">
              <p className="text-xs text-gray-400">No hay reuniones guardadas.</p>
              <p className="text-xs text-gray-400 mt-1">Cuando acabes una en Granola, saldrá aquí.</p>
            </div>
          ) : (
            meetings.map((m) => (
              <button
                key={m.id}
                onClick={() => { setSelectedId(m.id); setConfirming(null); setEditingNotes(false); setAdding(false); setNotesOpen(false); setAddingTask(false); setNewTaskText(""); }}
                className={`list-row
                  ${selectedId === m.id ? "list-row-active" : ""}`}
              >
                <span aria-hidden="true" className="mt-[7px] h-2 w-2 shrink-0 rounded-full" style={{ background: KINDS[kindOfMeeting(m.title)].dot }} />
                <div className="min-w-0 flex-1">
                  <p className={`line-clamp-2 text-[15px] leading-snug text-gray-900 ${selectedId === m.id ? "font-medium" : ""}`}>{m.title}</p>
                  <p className="mt-0.5 text-[13px] text-gray-600">
                    {formatDay(m.createdAt)}{pending(m) > 0 && ` · ${pending(m)} ${pending(m) === 1 ? "tarea" : "tareas"}`}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>

        {/* New meeting button */}
        <div className="border-t border-gray-100">
          <button
            onClick={() => { setAdding(true); setSelectedId(null); setConfirming(null); }}
            className={`list-row !items-center
              ${adding ? "list-row-active" : ""}`}
          >
            <Icon name="plus" className={`w-5 h-5 shrink-0 ${adding ? "text-indigo-600" : "text-gray-500"}`} />
            <span className={`text-sm font-medium ${adding ? "text-indigo-700" : "text-gray-700"}`}>
              Añadir reunión
            </span>
          </button>
        </div>
      </div>

      {/* ── Right panel ── */}
      <div className={`${adding || selected ? "flex" : "hidden md:flex"} min-w-0 flex-1 overflow-hidden flex-col`}>
        {adding ? (
          <div className="flex-1 overflow-y-auto px-5 md:px-8 py-6 max-w-xl">
            <button onClick={() => setAdding(false)} className="mb-4 flex items-center gap-1 text-sm text-gray-600 md:hidden">
              <Icon name="back" className="-ml-1.5 h-5 w-5" /> Reuniones
            </button>
            <h2 className="detail-title mb-5">Nueva reunión</h2>
            <div className="flex flex-col gap-4">
              <div>
                <label className="label block mb-1.5">Título</label>
                <input
                  autoFocus
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Nombre de la reunión"
                  className="w-full text-sm text-gray-900 border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="label block mb-1.5">Fecha</label>
                <input
                  type="datetime-local"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full text-sm text-gray-900 border border-gray-200 rounded-xl px-3 py-2 outline-none focus:border-indigo-400"
                />
              </div>
              <div>
                <label className="label block mb-1.5">Notas</label>
                <textarea
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  placeholder="Pega aquí las notas de la reunión…"
                  className="w-full h-56 text-sm text-gray-800 border border-gray-200 rounded-xl p-3 resize-none outline-none focus:border-indigo-400 leading-relaxed"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleAddManual}
                  disabled={saving || !newTitle.trim() || !newDate}
                  className="text-sm px-5 py-2 rounded-full bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium transition-colors"
                >
                  {saving ? "Guardando…" : "Guardar reunión"}
                </button>
                <button
                  onClick={() => { setAdding(false); setNewTitle(""); setNewDate(""); setNewNotes(""); }}
                  className="text-sm px-5 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-medium transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </div>
        ) : !selected ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-3 text-center px-5 md:px-8">

            <div className="w-16 h-16 rounded-2xl bg-gray-100 flex items-center justify-center">
              <Icon name="calendar" className="w-8 h-8 text-indigo-500" />
            </div>
            <p className="text-sm text-gray-500">
              {meetings.length === 0 ? "Sincroniza desde Granola para ver tus reuniones" : "Selecciona una reunión"}
            </p>
          </div>
        ) : (
          <>
          {reminderStatus && (
            <p role="status" className="mx-5 mt-4 shrink-0 rounded-xl bg-indigo-50 px-4 py-2.5 text-sm font-medium text-indigo-700 md:mx-10">{reminderStatus}</p>
          )}
          <article key={selected.id} className="flex-1 overflow-y-auto px-5 py-6 md:px-10 md:py-9">
            <div className="max-w-[780px]">
            <button onClick={() => setSelectedId(null)} className="mb-4 flex items-center gap-1 text-sm text-gray-600 md:hidden">
              <Icon name="back" className="-ml-1.5 h-5 w-5" /> Reuniones
            </button>

            <p className="mb-1 text-[15px] text-gray-600">{formatDay(selected.createdAt, true)}</p>
            <div className="mb-7 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
              <h2 className="min-w-0 font-serif text-[28px] leading-[1.15] tracking-tight text-gray-900 md:text-[34px]">{selected.title}</h2>
              {selected.actaUrl && (
                <a href={selected.actaUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex min-h-11 shrink-0 items-center rounded-full border border-indigo-200 px-[18px] text-[15px] font-medium text-indigo-700 transition-colors hover:bg-indigo-50">
                  Abrir el acta
                </a>
              )}
            </div>

            {selected.digest && (
              <section className="mb-8 rounded-[20px] bg-indigo-50 px-5 pb-3 pt-5 md:px-[26px]">
                <h3 className="mb-3 font-serif text-2xl text-gray-900">Lo principal</h3>
                <ol>
                  {selected.digest.points.map((point, i) => (
                    <li key={i} className="flex gap-4 border-t border-indigo-200/70 py-3">
                      <span aria-hidden="true" className="w-4 shrink-0 font-serif text-[22px] leading-[1.2] text-indigo-600 lining-nums">{i + 1}</span>
                      <span className="flex-1 text-[17px] leading-[1.42] text-gray-900">{point}</span>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            <div className="mb-7">
              <section className="min-w-0">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <h3 className="font-serif text-[22px] text-gray-900">Tus tareas</h3>
                  {tasks.length > 0 && (
                    <span className="text-[13px] text-gray-500">{pending(selected) === 0 ? "Todas hechas" : pending(selected) === 1 ? "Queda 1" : `Quedan ${pending(selected)}`}</span>
                  )}
                </div>
                {tasks.length === 0 && <p className="border-t border-gray-200 py-3 text-[15px] text-gray-500">Ninguna en esta reunión.</p>}
                <ul>
                  {tasks.map(({ task, index }) => {
                    const category = task.category ?? "OPS";
                    const editing = editingTask?.meetingId === selected.id && editingTask.index === index;
                    return (
                      <li key={task.id ?? index} className="group flex items-start gap-3 border-t border-gray-200 py-3">
                        <input type="checkbox" className="check mt-0.5 !h-[21px] !w-[21px]" checked={task.done} aria-label={task.text}
                          onChange={() => handleToggleTask(selected.id, index)} />
                        <div className="min-w-0 flex-1">
                          {editing ? (
                            <textarea
                              autoFocus
                              rows={1}
                              value={editingTaskText}
                              aria-label="Texto de la tarea"
                              ref={grow}
                              onChange={(e) => { setEditingTaskText(e.target.value); grow(e.target); }}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSaveTaskEdit(selected.id, index); }
                                if (e.key === "Escape") { cancelTaskEditRef.current = true; setEditingTask(null); }
                              }}
                              onBlur={() => {
                                if (cancelTaskEditRef.current) { cancelTaskEditRef.current = false; return; }
                                handleSaveTaskEdit(selected.id, index);
                              }}
                              className="w-full resize-none overflow-hidden border-b border-indigo-400 bg-transparent text-base leading-snug text-gray-900 outline-none"
                            />
                          ) : task.done ? (
                            <p className="text-base leading-snug text-gray-500 line-through">{task.text}</p>
                          ) : (
                            <button onClick={() => { setEditingTask({ meetingId: selected.id, index }); setEditingTaskText(task.text); }}
                              title="Editar" className="block text-left text-base leading-snug text-gray-900 hover:text-indigo-700">{task.text}</button>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-x-1.5 text-[13px] text-gray-600">
                            {task.done
                              ? <span>{task.doneBy === "claude" ? `Marcada por Claude${task.doneEvidence ? `: ${task.doneEvidence}` : ""}` : "Hecha"}</span>
                              : <>
                                  {task.dueDate && <><span>{capital(dayName(task.dueDate, todayInMadrid()))}</span><span aria-hidden="true">·</span></>}
                                  <CategoryMenu value={category} onChange={(c) => handleUpdateTaskCategory(selected.id, index, c)} />
                                </>}
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-2 pt-0.5 transition-opacity focus-within:opacity-100 group-hover:opacity-100 md:opacity-0">
                          {!task.done && (
                            <button title="Enviar a Recordatorios" aria-label="Enviar a Recordatorios" className="text-gray-400 hover:text-indigo-600"
                              onClick={() => remind(`/api/tasks/reminder-link?${new URLSearchParams({ taskId: task.id, meetingId: selected.id, name: `${category} - ${task.text}` })}`, "Añadir a Reminders")}>
                              <Icon name="bell" className="h-4 w-4" />
                            </button>
                          )}
                          <button title="Eliminar tarea" aria-label="Eliminar tarea" className="text-gray-400 hover:text-red-600" onClick={() => handleDeleteTask(selected.id, index)}>
                            <Icon name="trash" className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                {addingTask ? (
                  <div className="border-t border-gray-200 py-3">
                    <textarea
                      autoFocus
                      rows={1}
                      value={newTaskText}
                      aria-label="Nueva tarea"
                      placeholder="Nueva tarea…"
                      ref={grow}
                      onChange={(e) => { setNewTaskText(e.target.value); grow(e.target); }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleAddTask(); }
                        if (e.key === "Escape") { setAddingTask(false); setNewTaskText(""); }
                      }}
                      className="w-full resize-none overflow-hidden border-b border-indigo-400 bg-transparent text-base leading-snug text-gray-900 outline-none placeholder:text-gray-400"
                    />
                    <div className="mt-2 flex items-center gap-2 text-[13px] text-gray-600">
                      <CategoryMenu value={newTaskCategory} onChange={setNewTaskCategory} />
                      <span className="flex-1" />
                      <button className="btn" onClick={() => { setAddingTask(false); setNewTaskText(""); }}>Cancelar</button>
                      <button className="btn-primary !px-3.5 !py-1.5 !text-xs" disabled={!newTaskText.trim()} onClick={handleAddTask}>Añadir</button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-gray-200 pt-3 text-[13px] text-gray-600">
                    <button onClick={() => setAddingTask(true)} className="flex items-center gap-1.5 hover:text-indigo-700">
                      <Icon name="plus" className="h-4 w-4" /> Añadir tarea
                    </button>
                    {pending(selected) > 0 && (
                      <button onClick={() => remind(`/api/tasks/all-reminder-links?meetingId=${selected.id}`, "Añadir todas a Reminders")} className="flex items-center gap-1.5 hover:text-indigo-700">
                        <Icon name="bell" className="h-4 w-4" /> Enviar a Recordatorios
                      </button>
                    )}
                  </div>
                )}
              </section>
            </div>

            <section className="border-t border-gray-200">
              {/* Without main points the notes are all there is, so they start open. */}
              {selected.digest && (
                <button onClick={() => setNotesOpen(!notesOpen)} aria-expanded={notesOpen}
                  className="flex w-full items-center justify-between gap-3 py-4 text-left text-[15px] font-medium text-indigo-700">
                  {notesOpen ? "Ocultar las notas" : "Ver las notas completas"}
                  <Icon name="plus" className={`h-5 w-5 transition-transform ${notesOpen ? "rotate-45" : ""}`} />
                </button>
              )}
              {(notesOpen || !selected.digest) && (
                <div className={selected.digest ? "pb-4" : "py-5"}>
                  {attendees.length > 0 && <p className="mb-4 text-sm text-gray-600">Con {attendees.join(", ")}</p>}
                  {editingNotes ? (
                    <div className="flex flex-col gap-2">
                      <textarea
                        autoFocus
                        aria-label="Notas"
                        value={notesDraft}
                        onChange={(e) => setNotesDraft(e.target.value)}
                        className="h-80 w-full resize-none rounded-xl border border-gray-200 p-3 text-sm leading-relaxed text-gray-800 outline-none focus:border-indigo-400"
                      />
                      <div className="flex gap-2">
                        <button onClick={handleSaveNotes} disabled={savingNotes} className="btn-primary">{savingNotes ? "Guardando…" : "Guardar"}</button>
                        <button onClick={() => setEditingNotes(false)} className="btn">Cancelar</button>
                      </div>
                    </div>
                  ) : (
                    <MarkdownNotes markdown={selected.summaryMarkdown || selected.summary} />
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 border-t border-gray-200 pt-4">
                {(notesOpen || !selected.digest) && !editingNotes && (
                  <button onClick={() => { setNotesDraft(selected.summaryMarkdown); setEditingNotes(true); }} className="btn">Editar las notas</button>
                )}
                <button onClick={() => handleDelete(selected.id)} className={confirming === selected.id ? "btn-danger" : "btn"}>
                  {confirming === selected.id ? "¿Eliminar del todo?" : "Eliminar reunión"}
                </button>
              </div>
            </section>
            </div>
          </article>
          </>
        )}
      </div>
    </div>
  );
}

// Makes a text box as tall as what's written in it.
function grow(el: HTMLTextAreaElement | null) {
  if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px`; }
}

function CategoryMenu({ value, onChange }: { value: TaskCategory; onChange: (c: TaskCategory) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as TaskCategory)} aria-label="Programa"
      className="cursor-pointer appearance-none bg-transparent text-[13px] text-gray-600 outline-none hover:text-indigo-700 focus-visible:underline">
      {CATEGORY_ORDER.map((c) => <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>)}
    </select>
  );
}
