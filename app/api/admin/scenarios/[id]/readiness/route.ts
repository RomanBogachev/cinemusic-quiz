import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { inspectQuiz } from "@/lib/readiness";
export async function GET(_: Request, { params }: { params: { id: string } }) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const report = await inspectQuiz(prisma, params.id);
  return Response.json(report ?? { error: "Квиз не найден" }, {
    status: report ? 200 : 404,
    headers: { "Cache-Control": "private, no-store" },
  });
}
