"use client";

import { useEffect, useState } from "react";

interface Me { email: string | null; name: string | null; picture: string | null }
let request: Promise<Me | null> | undefined; // one for the whole visit

/** Who is signed in. The name and picture come from Google, since the last time they signed in. */
export function useMe() {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => {
    request ??= fetch("/api/auth/me", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    request.then(setMe);
  }, []);
  return me;
}

export function Avatar({ me }: { me: Me | null }) {
  const [broken, setBroken] = useState(false);
  const shape = "h-8 w-8 shrink-0 rounded-full";
  if (me?.picture && !broken) return <img src={me.picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} className={`${shape} object-cover`} />;
  return <span aria-hidden="true" className={`flex select-none items-center justify-center bg-indigo-600 font-serif text-sm text-white ${shape}`}>{me?.name?.[0] ?? "L"}</span>;
}
