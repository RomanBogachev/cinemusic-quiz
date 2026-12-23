import { ImportQuiz } from "@/app/admin/_components/ScenarioActions";
import { Catalog } from "@/app/admin/_components/Catalog";
import { Plus } from "lucide-react";
import { AdminLayout } from "@/components/AdminLayout";
import { isAdminAuthenticated } from "@/lib/auth";
import { ensureCategories } from "@/lib/ensureCategories";
import { getAdminCatalog } from "@/lib/adminCatalog";
import Link from "next/link";
import { redirect } from "next/navigation";

export default async function AdminTopicsPage({
  searchParams,
}: {
  searchParams: { import?: string };
}) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  await ensureCategories();
  const topics = await getAdminCatalog();
  return (
    <AdminLayout>
      <div className="studio-heading">
        <h1>Квизы</h1>
        <Link className="btn btn-primary" href="/admin/topics/new">
          <Plus size={17} />
          Создать квиз
        </Link>
      </div>
      <ImportQuiz
        key={searchParams.import}
        open={searchParams.import === "1"}
      />
      <Catalog topics={topics} />
    </AdminLayout>
  );
}
