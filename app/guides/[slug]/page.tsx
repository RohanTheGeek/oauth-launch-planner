import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { GuideView } from "../../../components/guide-view.tsx";
import { LIBRARY } from "../../../lib/library.ts";

const find = (slug: string) => LIBRARY.find((g) => g.slug === slug) ?? notFound();

export async function generateMetadata({ params }: PageProps<"/guides/[slug]">): Promise<Metadata> {
  const guide = find((await params).slug);
  return { title: guide.app, description: guide.summary };
}

export default async function LibraryGuidePage({ params }: PageProps<"/guides/[slug]">) {
  // The chosen audience is in the address, so the page is rendered for each request.
  await connection();
  const { composio, ...guide } = find((await params).slug);
  return <GuideView guide={guide} composio={composio} />;
}
