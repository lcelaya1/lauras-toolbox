"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Icon from "@/components/Icons";
import { Heading } from "@/components/Lists";
import { addDays, mealsOf, purchase, SECTIONS, shopping, SWEET, type Meal, type MenuData, type Recipe, type Section } from "@/lib/menu";

const SHORT = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const DAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MEALS = { c: "para comer", n: "para cenar" } as const;
const CELL = "min-w-0 rounded-xl bg-indigo-50 text-left text-sm leading-snug text-gray-900 hover:bg-indigo-100";
const ROUND = "flex h-11 items-center justify-center rounded-full border border-gray-300 text-[15px] text-gray-900 hover:bg-gray-50";
// The list goes in four columns under the week.
const COLUMNS: Section[][] = [["veg"], ["meat", "fridge"], ["pantry"], ["have"]];

const date = (day: string, o: Intl.DateTimeFormatOptions) => new Date(`${day}T00:00:00Z`).toLocaleDateString("es-ES", { ...o, timeZone: "UTC" });
function span(week: string) {
  const end = addDays(week, 6), month = { day: "numeric", month: "long" } as const;
  return `del ${week.slice(0, 7) === end.slice(0, 7) ? date(week, { day: "numeric" }) : date(week, month)} al ${date(end, month)}`;
}

/** What Claude needs to fill the cart. It never places the order. */
function cartPrompt(data: MenuData) {
  const { menu, dishes, buy, maybe_at_home: home } = purchase(data);
  const amounts = (i: (typeof buy)[number]) => i.for.map((f) => f.amount && `${f.amount} para ${f.dish}`).filter(Boolean).join(", ");
  return `Llena mi carrito de Mercadona con la compra de mi menú ${span(data.week)} (menú ${menu}).

1. Mira la compra en Laura's Toolbox, con get_weekly_menu y week ${data.week}. Si no tienes esa herramienta, usa la lista de abajo.
2. Abre https://tienda.mercadona.es en mi Chrome y comprueba que arriba pone «Hola Laura». Si hay otra cuenta, para y avísame.
3. Si el carrito ya tiene algo, pregúntame antes de vaciarlo.
4. Busca los productos de uno en uno con el buscador de la tienda. Elige Hacendado si hay, y calcula las unidades según las raciones de cada plato.
5. No añadas lo de «Quizá ya lo tengo»: recuérdamelo al final.
6. Al acabar, recarga la página y comprueba que el carrito se ha guardado. Dime el total y lo que no hayas encontrado.

No pulses «Tramitar pedido»: el pedido y el pago los hago yo.

Platos: ${dishes.map((d) => `${d.name} (${d.portions} ${d.portions === 1 ? "ración" : "raciones"})`).join(", ")}.

Comprar:
${buy.map((i) => `- ${i.name}${amounts(i) && `: ${amounts(i)}`}`).join("\n")}

Quizá ya lo tengo: ${home.join(", ")}.`;
}

const change = (body: unknown) =>
  fetch("/api/menu", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);

export default function MenuPage() {
  return <Suspense><WeeklyMenu /></Suspense>;
}

// The address says what is on screen (week, view and dish), so that the phone's back button works.
function WeeklyMenu() {
  const router = useRouter(), params = useSearchParams();
  const asked = params.get("semana") ?? "", view = params.get("ver"), dish = params.get("plato");
  const [data, setData] = useState<MenuData | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "empty" | "error">("loading");
  const latest = useRef(asked);

  const load = useCallback(async () => {
    latest.current = asked;
    const res = await fetch(`/api/menu${asked ? `?week=${asked}` : ""}`, { cache: "no-store" }).catch(() => null);
    if (latest.current !== asked) return; // already on another week
    if (res?.status === 401) { window.location.reload(); return; } // session expired: sign in again
    if (!res?.ok) { setState((s) => (s === "ready" ? s : "error")); return; }
    const next: MenuData | null = (await res.json()).data;
    setData(next);
    setState(next ? "ready" : "empty");
  }, [asked]);
  useEffect(() => { load(); }, [load]);

  const go = (to: { semana?: string; ver?: string; plato?: string }) => {
    const q = new URLSearchParams(Object.entries({ semana: asked, ...to }).filter(([, v]) => v) as [string, string][]).toString();
    router.push(q ? `/menu?${q}` : "/menu", { scroll: !("semana" in to) });
  };

  if (!data || state !== "ready") {
    return (
      <div className="mx-auto max-w-5xl px-5 py-8 md:px-11 md:py-12">
        <h1 className="page-title">Menú</h1>
        <p className="mt-2 text-gray-600">{state === "error" ? "No se ha podido cargar. Vuelve a abrir la página." : state === "empty" ? "Todavía no hay recetas." : "Cargando…"}</p>
      </div>
    );
  }

  const { week, current, today, plan, out, recipes, ratings, photos } = data;
  const past = week < current, ahead = week > today;
  const meals = mealsOf(plan, out, recipes);

  async function save(body: object, apply: (d: MenuData) => MenuData) {
    const before = data;
    setData((d) => d && apply(d));
    if (!(await change(body))?.ok) { setData(before); alert("No se ha podido guardar. Vuelve a intentarlo."); return false; }
    return true;
  }

  const slot = dish && (dish === SWEET ? { slot: SWEET, recipe: plan.sweet } : meals.find((m) => m.slot === dish));
  if (slot && recipes[slot.recipe]) {
    const skipped = out.includes(slot.slot);
    return <RecipeView r={recipes[slot.recipe]} photo={photos.includes(slot.recipe)} slot={slot.slot} meals={meals} skipped={skipped} past={past} stars={ratings[slot.recipe] ?? 0}
      onBack={() => go({})}
      onRate={(stars) => save({ recipe: slot.recipe, stars }, (d) => ({ ...d, ratings: { ...d.ratings, [slot.recipe]: stars } }))}
      onSkip={() => save({ week, slot: slot.slot, out: !skipped }, (d) => ({ ...d, out: skipped ? d.out.filter((s) => s !== slot.slot) : [...d.out, slot.slot] }))} />;
  }

  const choosing = ahead && view === "menus"; // only a week that hasn't started can change its menu
  const when = week === current ? (ahead ? "Primera semana" : "Esta semana") : ahead ? "Semana que viene" : week === addDays(current, -7) ? "Semana pasada" : "Semana";

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 md:px-11 md:py-12">
      <p className="mb-1.5 text-[15px] text-gray-600">{when === "Semana" ? `Semana ${span(week)}` : `${when}, ${span(week)}`}</p>
      <header className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4 md:mb-8">
        <h1 className="font-serif text-[34px] leading-tight tracking-tight text-gray-900 md:text-[44px]">Menú</h1>
        <div className="flex gap-2">
          <Arrow to={data.prev} icon="back" label="Semana anterior" go={go} />
          <button onClick={() => go({ semana: "", ver: "" })} aria-pressed={week === current} className={`${ROUND} px-4 ${week === current ? "bg-indigo-100" : "bg-white"}`}>Esta semana</button>
          <Arrow to={data.next} icon="chevron" label="Semana siguiente" go={go} />
        </div>
      </header>

      {choosing ? (
        <section>
          <Heading title="¿Qué menú quieres?" />
          <div className="flex flex-col gap-2">
            {data.choices.map((c) => {
              const on = c.id === plan.menu;
              const names = c.plan.recipes.slice(0, 3).map((id, i) => { const n = recipes[id].name; return i ? n[0].toLowerCase() + n.slice(1) : n; });
              return (
                <button key={c.id} aria-pressed={on} className={`${CELL} flex min-h-16 items-center gap-4 px-3.5 py-2.5 ${on ? "bg-indigo-100" : ""}`}
                  onClick={async () => { if (on || (await save({ week, menu: c.id }, (d) => ({ ...d, plan: c.plan, out: [] })))) router.back(); }}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px]">{names.join(", ")}</span>
                    <span className="text-[13px] text-gray-600">Menú {c.id}, unos {c.price}</span>
                  </span>
                  <span className="shrink-0 text-[15px] text-indigo-600">{on ? "Elegido" : "Elegir"}</span>
                </button>
              );
            })}
          </div>
        </section>
      ) : (
        <>
          {!past && (
            <div className="-mt-3 mb-3 flex gap-5 text-[15px] text-gray-900 md:-mt-5">
              {ahead && <button onClick={() => go({ ver: "menus" })} className="min-h-11 underline underline-offset-4 hover:text-indigo-600">Cambiar el menú</button>}
              <a href="#compra" className="flex min-h-11 items-center underline underline-offset-4 hover:text-indigo-600 lg:hidden">Ir a la compra</a>
            </div>
          )}
          {/* On the phone, one day under another; from lg on, one day in each column. */}
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-7">
            <span className={LABEL}>Comida</span>
            <span className={`${LABEL} lg:row-start-4`}>Cena</span>
            {DAYS.map((name, day) => {
              const at = addDays(week, day), isToday = at === today;
              return (
                <div key={name} className="contents" style={{ "--day": day + 1 } as React.CSSProperties}>
                  <p aria-current={isToday ? "date" : undefined} className="col-span-2 mt-2 flex min-h-8 items-center gap-1.5 text-sm text-gray-700 lg:col-span-1 lg:col-start-(--day) lg:row-start-1 lg:mt-0 lg:pl-3">
                    <span className="lg:hidden">{name}</span><span className="hidden lg:inline">{SHORT[day]}</span>
                    <span className={`flex h-7 min-w-7 items-center justify-center rounded-full tabular-nums ${isToday ? "bg-indigo-600 text-white" : ""}`}>{Number(at.slice(8))}</span>
                  </p>
                  {meals.filter((m) => m.day === day).map((m) => (
                    <Dish key={m.slot} m={m} r={recipes[m.recipe]} past={past} stars={ratings[m.recipe] ?? 0} open={() => go({ plato: m.slot })}
                      place={m.slot.endsWith("c") ? "lg:col-start-(--day) lg:row-start-3" : "lg:col-start-(--day) lg:row-start-5"} />
                  ))}
                </div>
              );
            })}
            <span className="col-span-full mt-2 text-[13px] text-gray-600">Dulce</span>
            <Dish m={{ slot: SWEET, day: 0, recipe: plan.sweet, cook: true, out: out.includes(SWEET), frozen: false }} r={recipes[plan.sweet]} past={past} stars={ratings[plan.sweet] ?? 0} open={() => go({ plato: SWEET })} />
          </div>
          {!past && <Shopping key={week} data={data} setData={setData} />}
        </>
      )}
    </div>
  );
}

const LABEL = "text-[13px] text-gray-600 lg:col-span-full lg:row-start-2 lg:mt-2";

function Arrow({ to, icon, label, go }: { to: string | null; icon: "back" | "chevron"; label: string; go: (to: { semana: string; ver: string }) => void }) {
  return (
    <button onClick={() => to && go({ semana: to, ver: "" })} disabled={!to} aria-label={label} className={`${ROUND} w-11 bg-white disabled:text-gray-300 disabled:hover:bg-white`}>
      <Icon name={icon} className="h-4 w-4" />
    </button>
  );
}

const Stars = ({ n }: { n: number }) => (
  <span role="img" aria-label={`${n} de 5 estrellas`} className="flex shrink-0 gap-0.5 text-indigo-400">
    {[1, 2, 3, 4, 5].map((i) => <Icon key={i} name={i <= n ? "starFull" : "star"} className="h-3.5 w-3.5" />)}
  </span>
);

function Dish({ m, r, past, stars, open, place = "" }: { m: Meal; r: Recipe; past: boolean; stars: number; open: () => void; place?: string }) {
  const sweet = m.slot === SWEET, lunch = m.slot.endsWith("c");
  const name = !m.out ? r.name : sweet ? "Sin dulce" : past ? (lunch ? "Comiste fuera" : "Cenaste fuera") : lunch ? "Comes fuera" : "Cenas fuera";
  return (
    <button onClick={open} className={`${CELL} flex justify-between gap-2 p-3 ${sweet ? "col-span-full min-h-13 items-center" : "min-h-24 flex-col lg:min-h-28"} ${place}`}>
      <span className={`max-w-full break-words ${m.out ? "text-gray-600" : ""}`}>{name}</span>
      {!m.out && (past ? (stars > 0 && <Stars n={stars} />) : (
        <span className={`flex min-h-6 items-center justify-between gap-2 text-xs text-gray-600 ${sweet ? "shrink-0" : "w-full"}`}>
          {m.cook ? `${r.minutes} min` : m.frozen ? "En el congelador" : "Ya está hecho"}
          {m.cook && <span role="img" aria-label="Toca cocinar" className="text-[17px]">🍳</span>}
        </span>
      ))}
    </button>
  );
}

const AGAIN = ["", "No volverá a salir", "No volverá a salir", "Saldrá de vez en cuando", "Volverá a salir", "Volverá a salir"];

function RecipeView({ r, photo, slot, meals, skipped, past, stars, onBack, onRate, onSkip }: {
  r: Recipe; photo: boolean; slot: string; meals: Meal[]; skipped: boolean; past: boolean; stars: number; onBack: () => void; onRate: (n: number) => void; onSkip: () => void;
}) {
  const sweet = slot === SWEET;
  const mine = meals.filter((m) => m.recipe === r.id && !m.out);
  const times = mine.map((m, i) => `${i ? DAYS[m.day].toLowerCase() : DAYS[m.day]} ${MEALS[m.slot[1] as "c" | "n"]}`).join(" y ");
  const frozen = mine.find((m) => m.frozen);
  const day = sweet ? "" : DAYS[Number(slot[0])].toLowerCase(), dinner = slot.endsWith("n");
  const skip = sweet ? (skipped ? "Volver a poner el dulce" : "Esta semana, sin dulce")
    : skipped ? `Volver a ponerlo el ${day}` : `El ${day} ${past ? (dinner ? "cené" : "comí") : dinner ? "ceno" : "como"} fuera`;
  // As wide as the picture below.
  const days = !sweet && times && (
    <div role="img" aria-label={times} className="flex w-[13.25rem] justify-between md:w-60">
      {DAYS.map((name, d) => {
        const m = mine.find((x) => x.day === d);
        return (
          <span key={name} className="relative flex w-7 justify-center md:w-8">
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] md:h-8 md:w-8 ${m ? "bg-indigo-600 text-white" : "bg-indigo-50 text-gray-500"}`}>{"LMXJVSD"[d]}</span>
            {m && <span className="absolute top-full mt-0.5 text-[11px] leading-4 text-gray-600">{m.slot.endsWith("c") ? "Comida" : "Cena"}</span>}
          </span>
        );
      })}
    </div>
  );
  return (
    <div className="mx-auto max-w-5xl px-5 py-8 md:px-11 md:py-12">
      <div className="mb-9 flex items-center justify-between">
        <button onClick={onBack} className="-ml-2 flex shrink-0 min-h-11 items-center gap-1.5 rounded-full px-2 text-[15px] text-gray-900 hover:bg-gray-50"><Icon name="back" className="h-4 w-4" />La semana</button>
        {days}
      </div>
      <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between md:gap-12">
        <div className="min-w-0">
          <h1 className="text-balance font-serif text-[34px] leading-tight tracking-tight text-gray-900 md:text-[44px]">{r.name}</h1>
          {r.about && <p className="mt-2 max-w-xl text-pretty text-[17px] leading-relaxed text-gray-600">{r.about}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3 text-[15px] text-gray-900">
            <span className="flex items-center gap-1.5"><Icon name="bell" className="h-4 w-4 text-gray-600" />{r.minutes} min</span>
            <span className="flex items-center gap-1.5"><Icon name="bowl" className="h-4 w-4 text-gray-600" />{r.serves} {String(r.serves) === "1" ? "ración" : "raciones"}</span>
          </div>
          {r.tags && (
            <ul aria-label="Etiquetas" className="mt-4 flex flex-wrap gap-2">
              {r.tags.map((t) => <li key={t} className="rounded-full border border-gray-300 px-3 py-1 text-sm text-gray-600">{t}</li>)}
            </ul>
          )}
        </div>
        {photo && (
          <img src={`/api/menu/photo?id=${encodeURIComponent(r.id)}`} alt="" width={640} height={640} className="aspect-square w-full shrink-0 rounded-2xl bg-gray-50 object-cover md:w-60" />
        )}
      </div>
      <div className="mt-9 grid gap-x-12 gap-y-9 md:grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]">
        <section>
          <Heading title="Qué lleva" />
          <ul className="border-t border-gray-200 pt-2.5 text-[15px]">
            {r.items.map((i) => <li key={i.name} className="flex justify-between gap-4 py-1.5"><span className="text-gray-900">{i.name}</span>{i.amount && <span className="text-right text-gray-600">{i.amount}</span>}</li>)}
          </ul>
        </section>
        <section>
          <Heading title="Cómo se hace" />
          <ol className="border-t border-gray-200 pt-2.5 text-[15px]">
            {r.steps.map((s, i) => <li key={i} className="flex gap-4 py-2 leading-normal"><span className="w-4 shrink-0 tabular-nums text-indigo-500">{i + 1}</span><span className="text-gray-900">{s}</span></li>)}
          </ol>
          {(frozen || r.tip) && (
            <p className="mt-3 rounded-xl bg-indigo-50 px-4 py-3 text-[15px] text-gray-900">{[frozen && `Congela la otra ración para el ${DAYS[frozen.day].toLowerCase()}.`, r.tip].filter((x) => x && (frozen || !/^Cong[eé]la(lo)? s/.test(x))).join(" ")}</p>
          )}
          {/(maraolmoss|instagram)\.com\//.test(r.link) && <a href={r.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block py-2 text-[15px] text-gray-900 underline underline-offset-4 hover:text-indigo-600">{r.link.includes("instagram.com/") ? "Ver el vídeo de la receta de Mara" : "Ver la receta entera en la web de Mara"}</a>}
        </section>
      </div>
      <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-gray-200 pt-5">
        <h2 id="stars" className="font-serif text-[22px] leading-tight text-gray-900">¿La repetirías?</h2>
        <div role="group" aria-labelledby="stars" className="-mx-2 flex">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} onClick={() => onRate(n === stars ? 0 : n)} aria-pressed={n === stars} aria-label={n === 1 ? "1 estrella" : `${n} estrellas`} className="flex h-11 w-11 items-center justify-center text-indigo-400">
              <Icon name={n <= stars ? "starFull" : "star"} className="h-6 w-6" />
            </button>
          ))}
        </div>
        <span className="text-[15px] text-gray-600" aria-live="polite">{AGAIN[stars]}</span>
        <button onClick={onSkip} className="min-h-11 rounded-full border border-gray-300 bg-white px-4 text-[15px] text-gray-900 hover:bg-gray-50 md:ml-auto">{skip}</button>
      </div>
    </div>
  );
}

// Used in the supermarket, where the signal comes and goes: each tick shows at once and is sent
// when it can be, one after another.
function Shopping({ data, setData }: { data: MenuData; setData: React.Dispatch<React.SetStateAction<MenuData | null>> }) {
  const { week, plan, out, recipes, checked } = data;
  const pending = useRef(new Map<string, boolean>()), busy = useRef(false);
  const [offline, setOffline] = useState(false);
  const [sent, setSent] = useState(false);

  const send = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    for (let next = pending.current.entries().next().value; next; next = pending.current.entries().next().value) {
      const [item, bought] = next;
      const ok = !!(await change({ week, item, bought }))?.ok;
      setOffline(!ok);
      if (!ok) break;
      if (pending.current.get(item) === bought) pending.current.delete(item); // not changed again meanwhile
    }
    busy.current = false;
  }, [week]);

  useEffect(() => {
    const retry = () => { if (pending.current.size) send(); };
    const timer = setInterval(retry, 8000);
    window.addEventListener("online", retry);
    return () => { clearInterval(timer); window.removeEventListener("online", retry); };
  }, [send]);

  function tick(item: string) {
    const bought = !checked.includes(item);
    setData((d) => d && { ...d, checked: bought ? [...d.checked, item] : d.checked.filter((x) => x !== item) });
    pending.current.set(item, bought);
    send();
  }

  const list = shopping(plan, out, recipes), prompt = cartPrompt(data);
  return (
    <section id="compra" className="mt-11 scroll-mt-6">
      <div className="flex items-start justify-between gap-6">
        <Heading title="La compra" />
        {/* Claude fills the cart in the browser of the computer, so the phone doesn't offer it. */}
        <div className="hidden items-center gap-4 lg:-mt-2 lg:mb-3 lg:flex">
          <span role="status" className="text-sm text-gray-600">{sent && "Texto copiado. Si no se abre Claude, pégalo en un chat nuevo."}</span>
          <a href={`claude://cowork/new?q=${encodeURIComponent(prompt)}`} onClick={() => { navigator.clipboard?.writeText(prompt).then(() => setSent(true), () => {}); }} className={`${ROUND} shrink-0 bg-white px-4`}>Mandar a Mercadona</a>
        </div>
      </div>
      {offline && <p role="status" className="sticky top-2 z-10 mb-4 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">Sin conexión. Sigue marcando y no cierres la página: se guardará cuando vuelva.</p>}
      <div className="grid gap-x-8 border-t border-gray-200 pt-4 sm:grid-cols-2 lg:grid-cols-4">
        {COLUMNS.map((column) => (
          <div key={column[0]}>
            {column.filter((s) => list[s].length).map((s) => (
              <section key={s} className="mb-6">
                <h3 className="mb-1 text-[13px] text-gray-600">{SECTIONS[s]}</h3>
                {list[s].map((name) => {
                  const on = checked.includes(name);
                  return (
                    <label key={name} className="flex min-h-12 cursor-pointer items-center gap-3 text-base lg:min-h-10 lg:text-[15px]">
                      <input type="checkbox" checked={on} onChange={() => tick(name)} className="check !h-[22px] !w-[22px] !rounded-md lg:!h-[18px] lg:!w-[18px]" />
                      <span className={`min-w-0 flex-1 ${on ? "text-gray-500 line-through" : "text-gray-900"}`}>{name}</span>
                    </label>
                  );
                })}
              </section>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
