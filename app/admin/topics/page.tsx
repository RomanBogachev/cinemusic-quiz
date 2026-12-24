import { ImportQuiz } from "@/app/admin/_components/ScenarioActions";
import { Catalog } from "@/app/admin/_components/Catalog";
import { Plus } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { getAdminCatalog } from "@/lib/adminCatalog";
import Link from "next/link";
import { redirect } from "next/navigation";

export default async function AdminTopicsPage() {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  await ensureCategories();
  const topics = await getAdminCatalog();
  return (
    <AdminLayout>
      <div className="studio-heading">
        <h1>Квизы</h1>
        <div className="flex flex-wrap gap-2">
          <ImportQuiz />
          <Link className="btn btn-primary" href="/admin/topics/new">
            <Plus size={17} />
            Создать квиз
          </Link>
        </div>
      </div>
      <Catalog topics={topics} />
    </AdminLayout>
  );
}
