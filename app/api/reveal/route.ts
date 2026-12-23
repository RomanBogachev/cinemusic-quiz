import { getCurrentAdminUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
export async function POST(request: Request) {
  if (!(await getCurrentAdminUser())) return new Response(null, { status: 401 });
  const id = (await request.json().catch(() => null))?.id;
  if (typeof id !== "string") return new Response(null, { status: 400 });
  const q = await prisma.question.findFirst({
    where: { id, topicCard: { published: true } },
    select: { answer: true },
  });
  return Response.json(q, { status: q ? 200 : 404, headers: { "Cache-Control": "private, no-store" } });
}
