import { redirect } from "next/navigation";
import { AdminUsersManager } from "@/app/admin/_components/AdminUsersManager";
import { AdminLayout } from "@/components/AdminLayout";
import { CinemaBackground } from "@/components/CinemaBackground";
import { isAdminAuthenticated } from "@/lib/auth";

export default async function AdminProfilePage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");

  return (
    <AdminLayout>
      <CinemaBackground />
      <section className="mb-5">
        <h1 className="text-3xl font-extrabold tracking-[-0.04em] text-foreground">Администраторы</h1>
        <p className="mt-2 text-muted">Активные администраторы могут редактировать и публиковать квизы.</p>
      </section>
      <AdminUsersManager />
    </AdminLayout>
  );
}
