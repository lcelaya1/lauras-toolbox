"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icons";
import { Empty, post } from "@/components/Lists";
import { agenda, dayName, daysBetween, subtitle, title, todayInMadrid } from "@/lib/agenda";
import { PROGRAM_OF } from "@/lib/blocks";
import type { TaskCategory } from "@/lib/meetings-store";
import type { DeletedTaskView, TaskView } from "@/lib/meetings-tasks";

interface TaskEdit { text: string; category: TaskCategory; due_date: string | null }
interface Toast { text: string; undo: () => void }

const SHOWN = 5; // tasks without a date before "Ver las demás"
const DONE_BY: Record<string, string> = { laura: "ti", claude: "Claude", reminders: "Recordatorios" };

const programOf = (t: TaskView) => PROGRAM_OF[t.category ?? "OPS"];
const shortDate = (iso: string) => new Date(iso).toLocaleDateString("es-ES", { day: "numeric", month: "short" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function TasksPage() {
  const [open, setOpen] = useState<TaskView[] | null>(null);
  const [done, setDone] = useState<TaskView[]>([]);
  const [deleted, setDeleted] = useState<DeletedTaskView[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [today, setToday] = useState<string | null>(null);
  const [category, setCategory] = useState<TaskCategory | "all">("all");
  const [past, setPast] = useState<"done" | "deleted" | null>(null);
  const [all, setAll] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    setToday(todayInMadrid());
    const res = await fetch("/api/tasks/list", { cache: "no-store" }).catch(() => null);
    if (res?.status === 401) { window.location.reload(); return; } // session expired: sign in again
    if (!res?.ok) { setFailed(true); return; }
    const data = await res.json();
    setFailed(false);
    setOpen(data.open ?? []);
    setDone((data.recently_done ?? []).sort((a: TaskView, b: TaskView) => (b.done_at ?? "").localeCompare(a.done_at ?? "")));
  }, []);

  const loadDeleted = useCallback(async () => {
    const res = await fetch("/api/tasks/deleted", { cache: "no-store" }).catch(() => null);
    setDeleted(res?.ok ? (await res.json()).deleted ?? [] : []);
  }, []);

  useEffect(() => {
    load();
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  function notify(text: string, undo: () => void) {
    if (timer.current) clearTimeout(timer.current);
    setToast({ text, undo });
    timer.current = setTimeout(() => setToast(null), 7000);
  }

  // Every change shows at once; if it can't be saved, the list goes back to what is stored.
  async function save(url: string, body: unknown): Promise<boolean> {
    const res = await post(url, body).catch(() => null);
    if (res?.ok) return true;
    setToast(null);
    alert("No se ha podido guardar. Vuelve a intentarlo.");
    await load();
    return false;
  }

  const without = (list: TaskView[], t: TaskView) => list.filter((x) => x.task_id !== t.task_id);

  async function toggle(t: TaskView) {
    const next = !t.done;
    if (next) {
      setOpen((prev) => prev && without(prev, t));
      setDone((prev) => [{ ...t, done: true, done_by: "laura", done_at: new Date().toISOString(), done_evidence: null }, ...without(prev, t)]);
      notify(`Hecha: ${t.text}`, () => toggle({ ...t, done: true }));
    } else {
      setDone((prev) => without(prev, t));
      setOpen((prev) => [...without(prev ?? [], t), { ...t, done: false }]);
    }
    await save("/api/tasks/toggle", { taskId: t.task_id, done: next });
  }

  async function setDue(t: TaskView, dueDate: string | null, undoable = true) {
    setOpen((prev) => prev && prev.map((x) => (x.task_id === t.task_id ? { ...x, due_date: dueDate } : x)));
    if (undoable && dueDate && today) notify(`Para ${dayName(dueDate, today)}: ${t.text}`, () => setDue(t, t.due_date, false));
    await save("/api/tasks/due-date", { taskId: t.task_id, dueDate });
  }

  async function edit(t: TaskView, e: TaskEdit) {
    setOpen((prev) => prev && prev.map((x) => (x.task_id === t.task_id ? { ...x, ...e } : x)));
    await save("/api/tasks/update", { taskId: t.task_id, text: e.text, category: e.category, dueDate: e.due_date });
  }

  async function remove(t: TaskView) {
    setOpen((prev) => prev && without(prev, t));
    setDone((prev) => without(prev, t));
    notify(`Eliminada: ${t.text}`, () => restore(t.task_id));
    if (await save("/api/tasks/delete", { taskId: t.task_id }) && past === "deleted") await loadDeleted();
  }

  async function restore(taskId: string) {
    setDeleted((prev) => prev?.filter((x) => x.task_id !== taskId) ?? null);
    if (await save("/api/tasks/restore", { taskId })) await load();
  }

  const inCategory = (t: TaskView) => category === "all" || (t.category ?? "OPS") === category;
  const tasks = (open ?? []).filter(inCategory);
  const groups = today ? agenda(tasks, today) : [];
  const undated = tasks.filter((t) => !t.due_date).sort((a, b) => b.age_days - a.age_days);
  const shown = all ? undated : undated.slice(0, SHOWN);
  const categories = [...new Set((open ?? []).map((t) => t.category ?? "OPS"))].sort((a, b) => PROGRAM_OF[a].name.localeCompare(PROGRAM_OF[b].name));
  const actions = { onToggle: toggle, onEdit: edit, onDelete: remove };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <header className="mb-7 flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
        <div className="min-w-0 flex-[1_1_24rem]">
          <h1 className="min-h-[1.12em] text-balance font-serif text-[30px] leading-[1.12] tracking-tight text-gray-900 md:text-[40px]">
            {open ? title(tasks.length) : failed ? "No he podido cargar tus tareas" : ""}
          </h1>
          <p className="mt-1.5 min-h-6 text-gray-600">{open && today && subtitle(groups, today)}</p>
        </div>
        <QuickTask category={category === "all" ? "OPS" : category} onSaved={load} />
      </header>

      {open && today && (
        <div className={undated.length ? "grid gap-x-11 gap-y-9 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]" : ""}>
          {undated.length > 0 && (
            <aside className="min-w-0 self-start rounded-[22px] bg-[#f8f8f5] px-4 py-5 md:px-5.5 md:py-6 lg:col-start-2 lg:row-start-1">
              <h2 className="mb-3 font-serif text-[22px] leading-tight text-gray-900">Sin fecha</h2>
              {shown.map((t) => <Undated key={t.task_id} t={t} today={today} onDate={(date) => setDue(t, date)} {...actions} />)}
              {undated.length > SHOWN && (
                <button onClick={() => setAll(!all)} className="w-full border-t border-gray-200 pt-3 text-left text-sm font-medium text-indigo-600 hover:text-indigo-800">
                  {all ? "Ver menos" : `Ver las ${undated.length}`}
                </button>
              )}
            </aside>
          )}

          <div className="min-w-0 lg:col-start-1 lg:row-start-1">
            {groups.length === 0 && <Empty>{undated.length ? "Ninguna tiene fecha todavía." : "No tienes tareas pendientes."}</Empty>}
            {groups.map((g) => (
              <section key={g.key} className="mb-8 gap-6 sm:flex">
                <div className="mb-2 flex items-baseline gap-3 sm:mb-0 sm:block sm:w-32 sm:shrink-0 sm:pt-3">
                  <h2 className="font-serif text-[26px] leading-[1.1] text-gray-900">{g.title}</h2>
                  <p className="text-sm text-gray-600 sm:mt-1">{g.note}</p>
                </div>
                <div className="min-w-0 flex-1">
                  {g.tasks.map((t) => (
                    <Task key={t.task_id} t={t} note={g.key === "late" ? `${plural(daysBetween(t.due_date!, today), "día", "días")} tarde` : undefined} {...actions} />
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>
      )}

      {open && (
        <footer className="mt-6 border-t border-gray-200 pt-4">
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-gray-600">
            <select value={category} onChange={(e) => setCategory(e.target.value as TaskCategory | "all")} aria-label="Ver un programa"
              className="-ml-1 min-h-9 cursor-pointer bg-transparent hover:text-gray-900">
              <option value="all">Todos los programas</option>
              {categories.map((c) => <option key={c} value={c}>{PROGRAM_OF[c].name}</option>)}
            </select>
            {([["done", "Hechas"], ["deleted", "Eliminadas"]] as const).map(([key, label]) => (
              <button key={key} aria-expanded={past === key} className={`min-h-9 hover:text-gray-900 ${past === key ? "font-medium text-gray-900" : ""}`}
                onClick={() => { setPast(past === key ? null : key); if (key === "deleted") loadDeleted(); }}>{label}</button>
            ))}
          </div>

          {past === "done" && (
            <div className="mt-3">
              {done.filter(inCategory).length === 0 && <Empty>Nada en las últimas dos semanas.</Empty>}
              {done.filter(inCategory).map((t) => (
                <Task key={t.task_id} t={t} {...actions}
                  note={`${t.done_at ? `Hecha el ${shortDate(t.done_at)} por ${DONE_BY[t.done_by ?? ""] ?? "ti"}` : "Hecha"}${t.done_by === "claude" && t.done_evidence ? `: ${t.done_evidence}` : ""}`} />
              ))}
            </div>
          )}
          {past === "deleted" && (
            <div className="mt-3">
              {deleted === null ? <Empty>Cargando…</Empty> : deleted.length === 0 && <Empty>Nada en los últimos 30 días.</Empty>}
              {deleted?.map((t) => (
                <div key={t.task_id} className="flex items-start gap-4 border-t border-gray-200 py-3">
                  <p className="min-w-0 flex-1 break-words text-[15px] text-gray-600">{t.text}<span className="block text-[13px] text-gray-500">Eliminada el {shortDate(t.deleted_at)}</span></p>
                  <button onClick={() => restore(t.task_id)} className="min-h-9 shrink-0 text-sm font-medium text-indigo-600 hover:text-indigo-800">Restaurar</button>
                </div>
              ))}
            </div>
          )}
        </footer>
      )}

      {toast && (
        <div role="status" className="fixed bottom-24 left-1/2 z-50 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-4 rounded-full bg-gray-900 px-5 py-2.5 text-sm text-white shadow-lg md:bottom-6">
          <span className="truncate">{toast.text}</span>
          <button onClick={() => { setToast(null); toast.undo(); }} className="shrink-0 font-semibold text-indigo-300 hover:text-indigo-200">Deshacer</button>
        </div>
      )}
    </div>
  );
}

interface Actions { onToggle: (t: TaskView) => void; onEdit: (t: TaskView, e: TaskEdit) => void; onDelete: (t: TaskView) => void }

// The programme with its dot, and a note.
const Meta = ({ t, note }: { t: TaskView; note?: string }) => (
  <span className="flex flex-wrap gap-x-4 text-sm text-gray-600">
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: programOf(t).color }} />{programOf(t).name}
    </span>
    {note && <span>{note}</span>}
  </span>
);

// The text opens the editor.
const TaskText = ({ t, onClick, className }: { t: TaskView; onClick: () => void; className: string }) => (
  <button onClick={onClick} title="Editar" className={`block w-full break-words text-left leading-snug hover:text-indigo-700 ${t.done ? "text-gray-500 line-through" : "text-gray-900"} ${className}`}>{t.text}</button>
);

function Task({ t, note, ...actions }: { t: TaskView; note?: string } & Actions) {
  const [editing, setEditing] = useState(false);
  if (editing && !t.done) return <div className="border-t border-gray-200 py-3.5"><Editor t={t} onClose={() => setEditing(false)} {...actions} /></div>;
  return (
    <div className="flex items-start gap-3.5 border-t border-gray-200 py-3.5">
      <input type="checkbox" checked={t.done} onChange={() => actions.onToggle(t)} aria-label={`Hecha: ${t.text}`} className="check mt-0.5" />
      <div className="min-w-0 flex-1">
        {t.done ? <p className="break-words leading-snug text-gray-500 line-through">{t.text}</p> : <TaskText t={t} onClick={() => setEditing(true)} className="text-[17px]" />}
        <div className="mt-1"><Meta t={t} note={note} /></div>
      </div>
    </div>
  );
}

// A task without a date, with a way to give it one at once.
function Undated({ t, today, onDate, ...actions }: { t: TaskView; today: string; onDate: (date: string) => void } & Actions) {
  const [editing, setEditing] = useState(false);
  if (editing) return <div className="border-t border-gray-200 py-3.5"><Editor t={t} onClose={() => setEditing(false)} {...actions} /></div>;
  return (
    <div className="flex items-start gap-3 border-t border-gray-200 py-3">
      <input type="checkbox" checked={false} onChange={() => actions.onToggle(t)} aria-label={`Hecha: ${t.text}`} className="check mt-0.5" />
      <div className="min-w-0 flex-1">
        <TaskText t={t} onClick={() => setEditing(true)} className="text-base" />
        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4">
          <Meta t={t} />
          <label className="relative inline-flex min-h-8 cursor-pointer items-center gap-1.5 overflow-hidden rounded text-sm text-indigo-600 focus-within:ring-2 focus-within:ring-indigo-400 hover:text-indigo-800">
            <Icon name="calendar" className="h-4 w-4" />Poner fecha
            <input type="date" min={today} aria-label={`Poner fecha a: ${t.text}`} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* the browser opens it by itself */ } }}
              onChange={(e) => { if (e.target.value >= today) onDate(e.target.value); }} />
          </label>
        </div>
      </div>
    </div>
  );
}

function Editor({ t, onClose, onEdit, onDelete }: { t: TaskView; onClose: () => void } & Actions) {
  const [text, setText] = useState(t.text);
  const [category, setCategory] = useState<TaskCategory>(t.category ?? "OPS");
  const [due, setDue] = useState(t.due_date ?? "");
  const valid = text.trim().length >= 3;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    onEdit(t, { text: text.trim(), category, due_date: due || null });
    onClose();
  }

  return (
    <form onSubmit={submit} onKeyDown={(e) => { if (e.key === "Escape") onClose(); }} className="space-y-2.5">
      <textarea value={text} onChange={(e) => setText(e.target.value.replace(/\n/g, " "))} autoFocus rows={2} maxLength={500} aria-label="Texto de la tarea"
        onKeyDown={(e) => { if (e.key === "Enter") submit(e); }} className="field w-full resize-none" />
      <div className="flex flex-wrap items-center gap-2">
        <select value={category} onChange={(e) => setCategory(e.target.value as TaskCategory)} aria-label="Programa" className="field min-w-0 flex-1 basis-36">
          {Object.values(PROGRAM_OF).map((p) => <option key={p.category} value={p.category}>{p.name}</option>)}
        </select>
        <input type="date" value={due} onChange={(e) => setDue(e.target.value)} aria-label="Fecha" className="field" />
        {due && <button type="button" onClick={() => setDue("")} className="px-1 text-sm text-gray-600 hover:text-gray-900">Quitar fecha</button>}
      </div>
      {t.source === "meeting" && <p className="text-[13px] text-gray-600">De la reunión «{t.meeting_title}», {shortDate(t.meeting_date)}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={!valid} className="btn-primary">Guardar</button>
        <button type="button" onClick={onClose} className="btn">Cancelar</button>
        <button type="button" onClick={() => onDelete(t)} aria-label="Eliminar tarea" title="Eliminar" className="ml-auto p-2 text-gray-500 hover:text-red-600"><Icon name="trash" className="h-5 w-5" /></button>
      </div>
    </form>
  );
}

// Saves without a date, so the task waits in "Sin fecha".
function QuickTask({ category, onSaved }: { category: TaskCategory; onSaved: () => Promise<void> }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (text.trim().length < 3 || saving) return;
    setSaving(true);
    const res = await post("/api/tasks/add", { text: text.trim(), category }).catch(() => null);
    const data = await res?.json().catch(() => null);
    setSaving(false);
    if (!res?.ok) { setNote("No se ha podido guardar."); return; }
    setText("");
    setNote(data?.duplicate ? "Ya la tenías." : "");
    await onSaved();
  }

  return (
    <form onSubmit={save} className="w-full sm:w-72">
      <label className="flex min-h-12 items-center gap-2.5 rounded-full border border-gray-300 px-4 text-gray-600 focus-within:border-indigo-400">
        <Icon name="plus" className="h-5 w-5 shrink-0" />
        <input value={text} onChange={(e) => { setText(e.target.value); setNote(""); }} aria-label="Apunta una tarea" placeholder="Apunta una tarea"
          maxLength={500} enterKeyHint="done" className="min-w-0 flex-1 bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-500" />
      </label>
      {(saving || note) && <p role="status" className="mt-1.5 px-4 text-[13px] text-gray-600">{saving ? "Guardando…" : note}</p>}
    </form>
  );
}
