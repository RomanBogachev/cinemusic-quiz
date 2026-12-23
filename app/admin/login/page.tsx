import { redirect } from "next/navigation";
import { AdminLoginForm } from "@/app/admin/_components/AdminLoginForm";
import "@/components/studio.css";
import { isAdminAuthenticated } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export default async function AdminLoginPage() {
  if ((await isAdminAuthenticated())) redirect("/admin");

  const adminCount = await prisma.adminUser.count();

  return (
    <main className="studio min-h-screen px-5 py-8">
      <AdminLoginForm setupMode={adminCount === 0} />
    </main>
  );
}
