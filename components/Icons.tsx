// Thin outline icons, all drawn on the same 24px grid.
const PATHS = {
  mic: "M12 3.5a3 3 0 0 1 3 3V12a3 3 0 0 1-6 0V6.5a3 3 0 0 1 3-3ZM5.5 11.5V12a6.5 6.5 0 0 0 13 0v-.5M12 18.5v2.5",
  calendar: "M4 9.5h16M8 3.5v3M16 3.5v3M6.5 5h11A2.5 2.5 0 0 1 20 7.5v10a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5v-10A2.5 2.5 0 0 1 6.5 5Z",
  check: "M8.5 12.2l2.4 2.4 4.6-5M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z",
  tick: "M5.5 12.5l4.2 4.2 8.8-9.4",
  mail: "M4 7.5l8 5.5 8-5.5M6 5.5h12a2.5 2.5 0 0 1 2.5 2.5v8a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 16V8A2.5 2.5 0 0 1 6 5.5Z",
  refresh: "M19.5 12a7.5 7.5 0 0 1-13.2 4.9M4.5 12a7.5 7.5 0 0 1 13.2-4.9M17.9 3.6v3.7h-3.7M6.1 20.4v-3.7h3.7",
  plus: "M12 5.5v13M5.5 12h13",
  upload: "M12 15.5V4.5M7.8 8.5L12 4.3l4.2 4.2M4.5 15.5v1.8a2.2 2.2 0 0 0 2.2 2.2h10.6a2.2 2.2 0 0 0 2.2-2.2v-1.8",
  bell: "M12 7.5V12l3 1.8M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17Z",
  trash: "M4.5 7h15M9.5 7V5.5a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5V7M6.5 7l.8 11a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-11M10.3 11v5M13.7 11v5",
  pencil: "M4.5 19.5l.9-4L16 4.9a1.9 1.9 0 0 1 2.7 0l.4.4a1.9 1.9 0 0 1 0 2.7L8.5 18.6l-4 .9ZM14.3 6.6l3.1 3.1",
  back: "M14.5 5.5L8 12l6.5 6.5",
  chevron: "M9.5 5.5L16 12l-6.5 6.5",
} as const;

export type IconName = keyof typeof PATHS;

export default function Icon({ name, className = "w-5 h-5" }: { name: IconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
      aria-hidden="true" className={className}>
      <path d={PATHS[name]} />
    </svg>
  );
}
