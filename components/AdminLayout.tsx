import { AdminNav } from "@/app/admin/_components/AdminNav";
import { getCurrentAdminUser } from "@/lib/auth";
import "./studio.css";

export async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentAdminUser();
  return (
    <div className="studio studio-shell">
      <AdminNav username={user?.name || user?.username || "Администратор"} />
      <main className="studio-main" id="admin-content">
        {children}
      </main>
    </div>
  );
}
