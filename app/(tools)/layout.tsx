import Sidebar from "@/components/Sidebar";

export default function ToolsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="shell flex h-dvh flex-col overflow-hidden md:flex-row">
      <Sidebar />
      <main className="min-h-0 flex-1 overflow-y-auto rounded-b-3xl bg-white md:my-3 md:mr-3 md:rounded-3xl md:shadow-[0_1px_2px_rgb(0_0_0/0.04),0_8px_32px_rgb(0_0_0/0.05)]">
        {children}
      </main>
    </div>
  );
}
