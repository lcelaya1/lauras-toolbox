import type { TaskCategory } from "./meetings-store";

// The two parts of Laura's work, each with its own page: "4º" and "Incubación y aceleración".

export type BlockId = "cuarto" | "incubacion";
export const isBlock = (s: string): s is BlockId => s === "cuarto" || s === "incubacion";

interface Program {
  category: TaskCategory;
  name: string;
  color: string;
  soft?: string;               // behind text
  always?: boolean;            // named at the end of the page when it has nothing pending
  months?: [number, number];   // first and last month of the year, 1-12
}

export const PROGRAMS: Record<BlockId, Program[]> = {
  cuarto: [
    { category: "4o", name: "4º", color: "#d9b93a" },
    { category: "PFGs", name: "PFGs", color: "#d9b93a" },
  ],
  incubacion: [
    { category: "COPSUP", name: "COP y SUP", color: "#a08fc8", soft: "#c3b0e6", always: true, months: [9, 12] },
    { category: "FG", name: "Future Game", color: "#e39a5f", soft: "#f6bd8e", always: true, months: [1, 4] },
    { category: "WF", name: "Workshop Fundamentals", color: "#d09aa6", always: true },
    { category: "CF", name: "Cashflow Fundamentals", color: "#8fb3a3", always: true },
    { category: "VEN", name: "Ventures", color: "#b9a08c" },
    { category: "TiB", name: "Tech in Biz", color: "#8fb0b5" },
    { category: "OPS", name: "Operaciones", color: "#9db7cf", always: true },
  ],
};

/** Every programme by its task category, with its name and colour. */
export const PROGRAM_OF = Object.fromEntries(Object.values(PROGRAMS).flat().map((p) => [p.category, p])) as Record<TaskCategory, Program>;

// Months in school-year order, September first.
const schoolMonth = (month: number) => (month + 3) % 12;

export function programStatus([from, to]: [number, number], month: number): "before" | "now" | "done" {
  const m = schoolMonth(month);
  return m < schoolMonth(from) ? "before" : m > schoolMonth(to) ? "done" : "now";
}

const CUARTO = /\b4o\b|\bcuarto\b|\btct\b|\bpfgs?\b/;
const INCUBACION = /\bcop\b|\bsup\b|\bi ?& ?a\b|\bfg\b|future game|workshop fundamentals|cash ?flow fundamentals|demo ?day|incuba|acelera|equipo operaciones|tech in biz|\btib\b/;

/** The block a meeting belongs to, by its title. Null when the title doesn't say, or names both. */
export function blockOfMeeting(title: string): BlockId | null {
  const t = title.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase(); // "4º" becomes "4o"
  const cuarto = CUARTO.test(t), incubacion = INCUBACION.test(t);
  return cuarto === incubacion ? null : cuarto ? "cuarto" : "incubacion";
}
