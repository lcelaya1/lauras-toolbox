"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { Empty, Heading, post, Row } from "@/components/Lists";
import type { BlockLink } from "@/lib/block-links";
import { PROGRAMS, programStatus, type BlockId } from "@/lib/blocks";
import type { TaskView } from "@/lib/meetings-tasks";

interface BlockData {
  upcoming: { title: string; start: string }[];
  saved: { id: string; title: string; date: string }[];
  links: BlockLink[];
}

const INTRO: Record<BlockId, [string, string]> = {
  cuarto: ["4º", "Evaluaciones, liquidaciones y TCT"],
  incubacion: ["Incubación y aceleración", "COP y SUP, Future Game, los Fundamentals y operaciones"],
};

// "2027-01-08" and ISO moments, both as "8 ene"
const shortDate = (s: string) => new Date(s.length === 10 ? `${s}T12:00:00Z` : s)
  .toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" });

const dueLabel = (t: TaskView) =>
  !t.due_date ? "Sin fecha" : t.is_overdue ? `Venció el ${shortDate(t.due_date)}` : t.days_until_due === 0 ? "Hoy" : shortDate(t.due_date);

export default function BlockPage({ block }: { block: BlockId }) {
  const [tasks, setTasks] = useState<TaskView[] | null>(null);
  const [data, setData] = useState<BlockData | null>(null);
  const [failed, setFailed] = useState({ tasks: false, data: false });
  const [checked, setChecked] = useState<Set<string>>(new Set()); // ticked on this page, still shown crossed out

  const load = useCallback(async () => {
    const get = (url: string) => fetch(url, { cache: "no-store" }).catch(() => null);
    const [t, d] = await Promise.all([get("/api/tasks/list"), get(`/api/blocks/${block}`)]);
    if (t?.status === 401) { window.location.reload(); return; } // session expired: sign in again
    if (t?.ok) { setTasks((await t.json()).open ?? []); setChecked(new Set()); }
    if (d?.ok) setData(await d.json());
    setFailed({ tasks: !t?.ok, data: !d?.ok });
  }, [block]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  async function toggle(t: TaskView) {
    const done = !checked.has(t.task_id);
    const mark = (on: boolean) => setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(t.task_id); else next.delete(t.task_id);
      return next;
    });
    mark(done);
    const res = await post("/api/tasks/toggle", { taskId: t.task_id, done }).catch(() => null);
    if (!res?.ok) { mark(!done); alert("No se ha podido guardar. Vuelve a intentarlo."); }
  }

  const programs = PROGRAMS[block].map((p) => ({
    ...p,
    tasks: (tasks ?? []).filter((t) => (t.category ?? "OPS") === p.category)
      .sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999") || b.age_days - a.age_days),
  }));
  const withTasks = programs.filter((p) => p.tasks.length);
  const idle = programs.filter((p) => p.always && !p.tasks.length);
  const row = (t: TaskView) => (
    <Row key={t.task_id} t={t} done={checked.has(t.task_id)} onToggle={toggle} late={t.is_overdue} meta={dueLabel(t)} />
  );

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <h1 className="font-serif text-[32px] leading-[1.12] tracking-tight text-gray-900 md:text-[44px]">{INTRO[block][0]}</h1>
      <p className="mb-9 mt-1.5 text-base text-gray-600">{INTRO[block][1]}</p>
      {block === "incubacion" && <Year />}

      <div className="grid gap-x-13 gap-y-9 lg:grid-cols-[1.3fr_1fr]">
        <section className="min-w-0">
          <Heading title="Pendiente" />
          {tasks === null ? <Empty>{failed.tasks ? "No se ha podido cargar." : "Cargando…"}</Empty>
            : withTasks.length === 0 ? <Empty>Nada pendiente.</Empty>
            : block === "cuarto" ? withTasks.flatMap((p) => p.tasks).map(row)
            : (
              <>
                {withTasks.map((p) => (
                  <div key={p.category} className="pb-3">
                    <h3 className="flex items-center gap-2.5 py-2.5 text-[15px] font-medium text-gray-900">
                      <Dot color={p.color} />{p.name}
                    </h3>
                    {p.tasks.map(row)}
                  </div>
                ))}
                {idle.length > 0 && <Empty>Sin nada pendiente: {idle.map((p) => p.name).join(", ")}.</Empty>}
              </>
            )}
        </section>

        <div className="flex min-w-0 flex-col gap-8">
          <section>
            <Heading title="Reuniones" />
            {!data ? <Empty>{failed.data ? "No se ha podido cargar." : "Cargando…"}</Empty>
              : data.upcoming.length + data.saved.length === 0 ? <Empty>Ninguna guardada.</Empty> : (
                <>
                  {data.upcoming.map((m) => (
                    <div key={m.title} className={ITEM}>
                      <Icon name="calendar" className="h-[18px] w-[18px] shrink-0 text-indigo-600" />
                      <span className="min-w-0 flex-1 break-words text-gray-900">{m.title}</span>
                      <span className="shrink-0 text-[13px] text-gray-600">Próxima, {shortDate(m.start)}</span>
                    </div>
                  ))}
                  {data.saved.map((m) => (
                    <Link key={m.id} href="/meetings" onClick={() => localStorage.setItem("meetings_selected_id", m.id)} className={`group ${ITEM}`}>
                      <Icon name="calendar" className="h-[18px] w-[18px] shrink-0 text-indigo-600" />
                      <span className="min-w-0 flex-1 break-words text-gray-900 group-hover:text-indigo-600">{m.title}</span>
                      <span className="shrink-0 text-[13px] text-gray-600">{shortDate(m.date)}</span>
                    </Link>
                  ))}
                </>
              )}
          </section>
          {data && <Links block={block} links={data.links} onChange={(links) => setData({ ...data, links })} />}
        </div>
      </div>
    </div>
  );
}

const ITEM = "flex min-h-11 items-center gap-3 border-t border-gray-200 py-2.5 text-[15px]";

const Dot = ({ color }: { color: string }) => (
  <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
);

// ── September to April, with the programme of each half ─────────────────────

const MONTHS = ["Sep", "Oct", "Nov", "Dic", "Ene", "Feb", "Mar", "Abr"];

function Year() {
  const [month, setMonth] = useState<number | null>(null); // 1-12, known once in the browser
  useEffect(() => {
    setMonth(Number(new Intl.DateTimeFormat("en", { timeZone: "Europe/Madrid", month: "numeric" }).format(new Date())));
  }, []);
  return (
    <div className="mb-10">
      <div className="mb-2 grid grid-cols-8 text-[13px]">
        {MONTHS.map((m, i) => (
          <span key={m} className={month === ((i + 8) % 12) + 1 ? "font-semibold text-gray-900" : "text-gray-600"}>{m}</span>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {PROGRAMS.incubacion.filter((p) => p.months).map((p) => {
          const status = month && programStatus(p.months!, month);
          return (
            <div key={p.category} style={status === "now" ? { background: p.soft } : undefined}
              className={`rounded-xl px-4 py-3 text-[15px] ${status === "now" ? "text-gray-900" : "bg-gray-100 text-gray-600"}`}>
              <p className={status === "now" ? "font-medium" : ""}>{p.name}</p>
              <p className="min-h-5 text-sm">
                {status === "now" ? "Ahora" : status === "done" ? "Terminado" : status === "before" ? `Empieza en ${p.months![0] === 1 ? "enero" : "septiembre"}` : ""}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ── Dónde está cada cosa ────────────────────────────────────────────────────

function placeOf(url: string): string {
  const { hostname, pathname } = new URL(url);
  if (hostname === "docs.google.com") return pathname.startsWith("/spreadsheets") ? "Sheets" : pathname.startsWith("/presentation") ? "Slides" : "Docs";
  if (hostname === "drive.google.com") return "Drive";
  if (hostname === "calendar.google.com") return "Calendar";
  return hostname.replace(/^www\./, "");
}

function Links({ block, links, onChange }: { block: BlockId; links: BlockLink[]; onChange: (links: BlockLink[]) => void }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [saving, setSaving] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const res = await post(`/api/blocks/${block}`, { title, url: url.trim() }).catch(() => null);
    setSaving(false);
    if (!res?.ok) { alert("No se ha podido guardar. El enlace tiene que empezar por https://"); return; }
    onChange([...links, await res.json()]);
    setTitle(""); setUrl(""); setAdding(false);
  }

  async function remove(l: BlockLink) {
    if (!confirm(`¿Quitar «${l.title}» de esta lista?`)) return;
    const res = await fetch(`/api/blocks/${block}?link=${encodeURIComponent(l.id)}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) onChange(links.filter((x) => x.id !== l.id));
    else alert("No se ha podido quitar. Vuelve a intentarlo.");
  }

  return (
    <section>
      <Heading title="Dónde está cada cosa" />
      {links.map((l) => (
        <div key={l.id} className={ITEM}>
          <Icon name="link" className="h-[18px] w-[18px] shrink-0 text-indigo-600" />
          <a href={l.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 break-words text-gray-900 hover:text-indigo-600">{l.title}</a>
          <span className="max-w-32 shrink-0 truncate text-[13px] text-gray-600">{placeOf(l.url)}</span>
          <button onClick={() => remove(l)} aria-label={`Quitar ${l.title}`} className="-mr-2 shrink-0 p-2 text-gray-400 hover:text-gray-700">
            <Icon name="trash" className="h-4 w-4" />
          </button>
        </div>
      ))}
      {adding ? (
        <form onSubmit={add} className="flex flex-col gap-2.5 border-t border-gray-200 pt-3">
          <input autoFocus required value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Nombre" aria-label="Nombre" className="field text-base" />
          <input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Pega aquí el enlace" aria-label="Enlace" className="field text-base" />
          <div className="flex gap-2">
            <button disabled={saving} className="btn-primary">{saving ? "Guardando…" : "Guardar"}</button>
            <button type="button" onClick={() => setAdding(false)} className="btn">Cancelar</button>
          </div>
        </form>
      ) : (
        <button onClick={() => setAdding(true)} className="flex min-h-11 w-full items-center gap-3 border-t border-gray-200 text-left text-sm font-medium text-indigo-600 hover:text-indigo-800">
          <Icon name="plus" className="h-[18px] w-[18px]" />Añadir un enlace
        </button>
      )}
    </section>
  );
}
