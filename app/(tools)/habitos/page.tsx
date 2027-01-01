"use client";

import { useCallback, useEffect, useState } from "react";
import Icon from "@/components/Icons";
import { Empty, Heading, post } from "@/components/Lists";
import type { Habit } from "@/lib/habits";

const MONTHS = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
const ROW = "grid grid-cols-[minmax(96px,196px)_repeat(31,minmax(0,1fr))] items-center gap-1"; // a name and 31 days

const two = (n: number) => String(n).padStart(2, "0");
const daysIn = (year: number, month: number) => new Date(Date.UTC(year, month, 0)).getUTCDate(); // month: 1-12
const inWords = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });

export default function HabitsPage() {
  const [today, setToday] = useState<string | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [failed, setFailed] = useState(false);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null); // the habit of "Tu año"

  const show = useCallback(async (res: Response | null) => {
    if (res?.status === 401) { window.location.reload(); return false; } // session expired: sign in again
    if (!res?.ok) return false;
    const data = await res.json();
    setToday(data.today);
    setHabits(data.habits);
    return true;
  }, []);

  const load = useCallback(async () => setFailed(!(await show(await fetch("/api/habits", { cache: "no-store" }).catch(() => null)))), [show]);

  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === "visible") load(); };
    onVisible();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const change = (id: string, method: string, body?: unknown) =>
    fetch(`/api/habits/${id}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);

  async function flip(h: Habit, day: string) {
    const done = !h.days.includes(day);
    const mark = (on: boolean) => setHabits((all) => all.map((x) => (x.id !== h.id ? x
      : { ...x, days: on ? [...x.days.filter((d) => d !== day), day] : x.days.filter((d) => d !== day) })));
    mark(done);
    if (!(await change(h.id, "PATCH", { day, done }))?.ok) { mark(!done); alert("No se ha podido guardar. Vuelve a intentarlo."); }
  }

  async function add(name: string) {
    if (await show(await post("/api/habits", { name }).catch(() => null))) setAdding(false);
    else alert("No se ha podido guardar. Vuelve a intentarlo.");
  }

  async function rename(h: Habit, name: string) {
    if (!(await change(h.id, "PATCH", { name }))?.ok) { alert("No se ha podido guardar. Vuelve a intentarlo."); return; }
    setHabits((all) => all.map((x) => (x.id === h.id ? { ...x, name } : x)));
    setEditing(null);
  }

  async function remove(h: Habit) {
    if (!confirm(`¿Quitar «${h.name}»? Lo que ya has marcado se guarda: si lo vuelves a añadir con el mismo nombre, reaparece.`)) return;
    if (!(await change(h.id, "DELETE"))?.ok) { alert("No se ha podido quitar. Vuelve a intentarlo."); return; }
    setHabits((all) => all.filter((x) => x.id !== h.id));
    setEditing(null);
  }

  const year = Number(today?.slice(0, 4)), month = Number(today?.slice(5, 7));
  const left = habits.filter((h) => !h.days.includes(today ?? "")).length;
  const chosen = habits.find((h) => h.id === picked) ?? habits[0];
  const cell = (h: Habit, m: number, d: number, label?: boolean) => {
    if (d > daysIn(year, m)) return <span key={`${m}-${d}`} />;
    const day = `${year}-${two(m)}-${two(d)}`;
    return <Cell key={day} h={h} day={day} today={today!} onFlip={flip} label={label ? d : undefined} />;
  };

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-10 md:py-11">
      <p className="mb-1.5 min-h-6 text-[15px] text-gray-600 first-letter:uppercase">{today && inWords(today, { weekday: "long", day: "numeric", month: "long" })}</p>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h1 className="font-serif text-[32px] leading-[1.12] tracking-tight text-gray-900 md:text-[46px]">Hábitos</h1>
        {today && !adding && (
          <button onClick={() => setAdding(true)} className="flex min-h-11 items-center gap-2 rounded-full border border-gray-300 pl-3.5 pr-4.5 text-[15px] text-gray-700 hover:bg-gray-50">
            <Icon name="plus" className="h-[18px] w-[18px]" />Añadir hábito
          </button>
        )}
      </div>
      {adding && <div className="mb-6"><NameForm label="Nombre del hábito" onSave={add} onCancel={() => setAdding(false)} /></div>}

      {!today ? <Empty>{failed ? "No se ha podido cargar." : "Cargando…"}</Empty>
        : !chosen ? <Empty>Todavía no tienes ninguno. Añade el primero, por ejemplo, algo que quieras hacer cada día.</Empty> : (
          <>
            <div className="mb-10 grid grid-cols-[repeat(auto-fill,minmax(min(100%,200px),1fr))] gap-3">
              {habits.map((h) => {
                const done = h.days.includes(today);
                return (
                  <button key={h.id} onClick={() => flip(h, today)} aria-pressed={done}
                    className="flex min-h-15 items-center gap-3 rounded-2xl border border-gray-200 px-4 py-2 text-left text-[15px] leading-snug text-gray-900 hover:bg-gray-50">
                    <span aria-hidden="true" className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px]" style={{ background: done ? h.color : undefined, boxShadow: `inset 0 0 0 1.5px ${h.color}` }}>
                      {done && <Icon name="tick" className="h-3.5 w-3.5 text-white" />}
                    </span>
                    <span className="min-w-0 break-words">{h.name}</span>
                  </button>
                );
              })}
            </div>

            <section className="mb-10">
              <Heading title={MONTHS[month - 1]} note={left ? `Hoy te ${left === 1 ? "queda" : "quedan"} ${left}` : "Hoy, todo hecho"} />
              <div className="border-t border-gray-200 pt-3.5">
                <div aria-hidden="true" className={`mb-1 hidden lg:grid ${ROW}`}>
                  <span />{DAYS.map((d) => <span key={d} className="text-center text-[11px] text-gray-500">{d <= daysIn(year, month) && d}</span>)}
                </div>
                {habits.map((h) => editing === h.id ? (
                  <div key={h.id} className="py-2">
                    <NameForm label="Nombre del hábito" name={h.name} onSave={(name) => rename(h, name)} onCancel={() => setEditing(null)} onRemove={() => remove(h)} />
                  </div>
                ) : (
                  // On a phone, the name goes above and the days in three rows, with their numbers
                  <div key={h.id} className="mb-5 lg:mb-1">
                    <div className={`hidden lg:grid ${ROW}`}>
                      <Name h={h} onEdit={setEditing} />{DAYS.map((d) => cell(h, month, d))}
                    </div>
                    <div className="lg:hidden">
                      <Name h={h} onEdit={setEditing} />
                      <div className="mt-1 grid grid-cols-11 gap-1 sm:grid-cols-16">{DAYS.map((d) => cell(h, month, d, true))}</div>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <Heading title="Tu año" note={`${chosen.days.length} ${chosen.days.length === 1 ? "día" : "días"} en ${year}`} />
              <div className="border-t border-gray-200 pt-3.5">
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {habits.map((h) => (
                    <button key={h.id} onClick={() => setPicked(h.id)} aria-pressed={h === chosen}
                      className={`flex min-h-10 items-center gap-2 rounded-full px-3.5 text-left text-sm text-gray-900 ${h === chosen ? "bg-gray-100" : "hover:bg-gray-50"}`}>
                      <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded" style={{ background: h.color }} />{h.name}
                    </button>
                  ))}
                </div>
                <div className="hidden lg:block">
                  {MONTHS.map((name, i) => (
                    <div key={name} className={`mb-1 ${ROW}`}><span className="text-[15px] text-gray-700">{name}</span>{DAYS.map((d) => cell(chosen, i + 1, d))}</div>
                  ))}
                </div>
                {/* On a phone, a column for each month and a row for each day */}
                <div className="grid grid-cols-[18px_repeat(12,minmax(0,1fr))] items-center gap-1 text-center text-[11px] text-gray-500 lg:hidden">
                  <span />{MONTHS.map((name) => <abbr key={name} title={name} className="no-underline">{name[0]}</abbr>)}
                  {DAYS.flatMap((d) => [<span key={d}>{d}</span>, ...MONTHS.map((_, i) => cell(chosen, i + 1, d))])}
                </div>
              </div>
            </section>
          </>
        )}
    </div>
  );
}

function Cell({ h, day, today, label, onFlip }: { h: Habit; day: string; today: string; label?: number; onFlip: (h: Habit, day: string) => void }) {
  const done = h.days.includes(day), future = day > today;
  const text = `${h.name}, ${inWords(day, { day: "numeric", month: "long" })}`;
  return (
    <button disabled={future} onClick={() => onFlip(h, day)} aria-pressed={done} aria-label={text} title={text}
      style={done ? { background: h.color } : undefined}
      className={`aspect-square min-w-0 rounded-[5px] text-[11px] ${done ? "text-gray-900" : future ? "bg-gray-50 text-gray-400" : "bg-gray-200 text-gray-600 hover:bg-gray-300"} ${day === today ? "ring-[1.5px] ring-gray-900" : ""}`}>
      {label}
    </button>
  );
}

const Name = ({ h, onEdit }: { h: Habit; onEdit: (id: string) => void }) => (
  <button onClick={() => onEdit(h.id)} title="Cambiar o quitar" aria-label={`Cambiar o quitar ${h.name}`}
    className="group flex min-w-0 max-w-full items-center gap-2 pr-2 text-left text-[15px] text-gray-700 hover:text-gray-900">
    <span className="min-w-0 truncate">{h.name}</span>
    <Icon name="pencil" className="h-3.5 w-3.5 shrink-0 text-gray-400 group-hover:text-gray-700 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-visible:opacity-100" />
  </button>
);

interface NameFormProps { label: string; name?: string; onSave: (name: string) => Promise<void>; onCancel: () => void; onRemove?: () => void }

function NameForm({ label, name = "", onSave, onCancel, onRemove }: NameFormProps) {
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!value.trim() || saving) return;
    setSaving(true);
    await onSave(value.trim());
    setSaving(false);
  }
  return (
    <form onSubmit={save} onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }} className="flex flex-wrap items-center gap-2">
      <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} maxLength={60} aria-label={label} placeholder={label} className="field min-w-0 flex-[1_1_16rem] text-base sm:max-w-sm" />
      <button disabled={saving} className="btn-primary">{saving ? "Guardando…" : "Guardar"}</button>
      <button type="button" onClick={onCancel} className="btn py-2">Cancelar</button>
      {onRemove && <button type="button" onClick={onRemove} className="btn py-2"><Icon name="trash" className="h-4 w-4" />Quitar</button>}
    </form>
  );
}
