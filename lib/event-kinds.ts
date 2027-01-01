import { blockOfMeeting } from "./blocks";

// What each calendar event is about, with Laura's colours (the ones of her Google Calendar, softer). The dot is the same colour, stronger.

export const KINDS = {
  cuarto: { name: "4º", color: "#f4e08f", dot: "#d9b93a" },
  fg: { name: "Future Game", color: "#f6bd8e", dot: "#e0935a" },
  cop: { name: "COP", color: "#c3b0e6", dot: "#a08fc8" },
  sup: { name: "SUP", color: "#c0dca6", dot: "#8db36c" },
  incubacion: { name: "Incubación y aceleración", color: "#bcd8ef", dot: "#6fa3cc" },
  otros: { name: "Otros", color: "#dedee1", dot: "#b3b4b9" },
  personal: { name: "Personal", color: "#f09d98", dot: "#d9716b" },
};
export type Kind = keyof typeof KINDS;
export const isKind = (s: string): s is Kind => Object.hasOwn(KINDS, s);

export const kindStyle = (kind: Kind) => ({ background: KINDS[kind].color });

/** The kind of a work event, by its title. One that names two programmes is Incubación in general. */
export function kindOfMeeting(title: string): Kind {
  const block = blockOfMeeting(title);
  if (block !== "incubacion") return block ?? "otros";
  const named = ([["fg", /\bfg\b|future game/i], ["cop", /\bcop\b/i], ["sup", /\bsup\b/i]] as const).filter(([, re]) => re.test(title));
  return named.length === 1 ? named[0][0] : "incubacion";
}
