import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GuideView } from "../../../components/guide-view.tsx";
import { audienceFrom } from "../../../lib/audience.ts";
import { LIBRARY } from "../../../lib/library.ts";

const find = (slug: string) => LIBRARY.find((g) => g.slug === slug) ?? notFound();

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const guide = find((await params).slug);
  return { title: guide.app, description: guide.summary };
}

export default async function LibraryGuidePage({ params, searchParams }: PageProps<"/guides/[slug]">) {
  const { composio, ...guide } = find((await params).slug);
  return <GuideView guide={guide} composio={composio} initial={audienceFrom((await searchParams).for)} />;
}
