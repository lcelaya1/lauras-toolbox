// What Claude writes about a meeting when saving it: the main points and what others have to do.

export interface Digest {
  points: string[];                          // 3 to 5 sentences
  others: { who: string; tasks: string[] }[];
}

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

/** The digest in an untrusted value, or null when it isn't a valid one. */
export function asDigest(value: unknown): Digest | null {
  const v = value as Partial<Digest> | null;
  if (!v || !Array.isArray(v.points) || !Array.isArray(v.others ?? [])) return null;
  const points = v.points.map((p) => text(p, 400));
  const others = (v.others ?? []).map((o) => {
    const who = text(o?.who, 120), tasks = Array.isArray(o?.tasks) ? o.tasks.map((t) => text(t, 400)) : [];
    return who && tasks.length && tasks.every((t) => t !== null) ? { who, tasks: tasks as string[] } : null;
  });
  if (!points.length || points.length > 6 || points.includes(null) || others.length > 20 || others.includes(null)) return null;
  return { points: points as string[], others: others as Digest["others"] };
}

export function parseDigest(json: string): Digest | null {
  try { return json ? asDigest(JSON.parse(json)) : null; } catch { return null; }
}

/** Minutes live in Google Docs; no other address is accepted as a link. */
export const isActaUrl = (v: unknown): v is string => typeof v === "string" && v.length < 300 && /^https:\/\/docs\.google\.com\/document\/d\/[\w-]+\//.test(v);

/** A TCT session of 4º: the ones that have minutes. */
export const isTct = (title: string) => /\btct\b/i.test(title) && /\b4\s*[ºo°]/i.test(title);
