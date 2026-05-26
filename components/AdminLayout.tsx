import Link from "next/link";
import { Clapperboard } from "lucide-react";
import { AdminNav } from "@/app/admin/_components/AdminNav";

export function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-screen px-5 py-6 md:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="apple-glass sticky top-4 z-40 mb-8 flex flex-col justify-between gap-4 rounded-[28px] p-4 shadow-soft md:flex-row md:items-center md:p-5">
          <Link href="/admin" className="flex min-w-0 items-center gap-3 text-xl font-bold text-foreground transition hover:text-primary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary">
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
