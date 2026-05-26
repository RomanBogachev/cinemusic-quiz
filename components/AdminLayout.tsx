import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { AdminNav } from "@/app/admin/_components/AdminNav";

export function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top_left,rgba(0,122,255,0.12),transparent_32%),radial-gradient(circle_at_top_right,rgba(16,185,129,0.10),transparent_30%),#f5f5f7] px-5 py-6 md:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="sticky top-4 z-40 mb-8 flex flex-col justify-between gap-4 rounded-[30px] border border-white/70 bg-white/[0.82] p-3 shadow-[0_22px_70px_rgba(15,23,42,0.12),inset_0_1px_0_rgba(255,255,255,0.85)] backdrop-blur-2xl md:flex-row md:items-center md:p-4">
          <Link href="/admin" className="flex min-w-0 items-center gap-3 rounded-[22px] px-2 py-1.5 text-xl font-extrabold tracking-[-0.04em] text-foreground transition duration-200 hover:text-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white shadow-[0_12px_30px_rgba(15,23,42,0.20)]">
              <Clapperboard size={24} />
            </span>
            <span className="truncate">Админка квиза</span>
          </Link>
          <AdminNav />
        </header>
        {children}
      </div>
    </main>
  );
}
