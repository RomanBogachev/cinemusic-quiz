import { AdminLayout } from "@/components/AdminLayout";
import { isAdminAuthenticated } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Workspace } from "./Workspace";
import "./host.css";

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: { session?: string };
}) {
  if (!(await isAdminAuthenticated())) redirect("/admin");
  const sessionId =
    typeof searchParams.session === "string" ? searchParams.session : "";
  return (
    <AdminLayout>
      <Workspace key={sessionId} sessionId={sessionId} />
    </AdminLayout>
  );
}
