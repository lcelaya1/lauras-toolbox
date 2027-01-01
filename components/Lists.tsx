import Link from "next/link";
import type { TaskView } from "@/lib/meetings-tasks";

// Pieces shared by "Hoy" and the block pages.

export function post(url: string, body: unknown) {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function Heading({ title, note }: { title: string; note?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-3">
      <h2 className="font-serif text-[22px] leading-tight text-gray-900">{title}</h2>
      {note && <span className="text-[13px] text-gray-500">{note}</span>}
    </div>
  );
}

export const Empty = ({ children }: { children: React.ReactNode }) => (
  <p className="border-t border-gray-200 py-3 text-[15px] text-gray-500">{children}</p>
);

export const More = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <Link href={href} className="block border-t border-gray-200 py-3 text-sm font-medium text-indigo-600 hover:text-indigo-800">{children}</Link>
);

export function Row({ t, done, late, meta, onToggle }: { t: TaskView; done: boolean; late?: boolean; meta: string; onToggle: (t: TaskView) => void }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 border-t border-gray-200 py-2.5 text-[15px]">
      <input type="checkbox" checked={done} onChange={() => onToggle(t)} className="check mt-[3px]" />
      <span className={`min-w-0 flex-1 break-words ${done ? "text-gray-500 line-through" : "text-gray-900"}`}>{t.text}</span>
      <span className={`shrink-0 pt-0.5 text-[13px] ${late && !done ? "text-[#9a4a22]" : "text-gray-600"}`}>{done ? "Hecha" : meta}</span>
    </label>
  );
}
