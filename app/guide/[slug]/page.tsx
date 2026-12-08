import type { Metadata } from "next";
import { getGuide } from "@/lib/guideStore";
import { catalogEntry } from "@/lib/pipeline";
import { GuideView } from "@/components/GuideView";
import { MissingGuide } from "@/components/MissingGuide";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/guide/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const guide = await getGuide(slug);
  if (!guide) return { title: "Guide not found" };
  return {
    title: `${guide.app_name} OAuth setup`,
    description: guide.next_action,
  };
}

export default async function GuidePage({ params }: PageProps<"/guide/[slug]">) {
  const { slug } = await params;
  const guide = await getGuide(slug);
  if (!guide) {
    const entry = catalogEntry(slug);
    return <MissingGuide slug={slug} name={entry?.name ?? slug.replace(/-/g, " ")} />;
  }
  return <GuideView guide={guide} />;
}
