import { getGuide } from "@/lib/guideStore";

export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = await getGuide(slug);
  if (!guide) return Response.json({ error: `No guide for "${slug}"` }, { status: 404 });
  return Response.json(guide, { headers: { "cache-control": "no-store" } });
}
