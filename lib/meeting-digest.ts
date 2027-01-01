// What Claude writes about a meeting when saving it: the main points.

export interface Digest { points: string[] } // 3 to 5 sentences

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

/** The digest in an untrusted value, or null when it isn't a valid one. */
export function asDigest(value: unknown): Digest | null {
  const v = value as Partial<Digest> | null;
  if (!v || !Array.isArray(v.points)) return null;
  const points = v.points.map((p) => text(p, 400));
  if (!points.length || points.length > 6 || points.includes(null)) return null;
  return { points: points as string[] };
}

export function parseDigest(json: string): Digest | null {
  try { return json ? asDigest(JSON.parse(json)) : null; } catch { return null; }
}

/** Minutes live in Google Docs; no other address is accepted as a link. */
export const isActaUrl = (v: unknown): v is string => typeof v === "string" && v.length < 300 && /^https:\/\/docs\.google\.com\/document\/d\/[\w-]+\//.test(v);

/** A TCT session of 4º: the ones that have minutes. */
export const isTct = (title: string) => /\btct\b/i.test(title) && /\b4\s*[ºo°]/i.test(title);
