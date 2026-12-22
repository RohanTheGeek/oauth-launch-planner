import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { GuideView } from "../../../components/guide-view.tsx";
import { getStore } from "../../../lib/store.ts";

const find = cache(async (id: string) => (await getStore()?.get(id)) ?? notFound());

export async function generateMetadata({ params }: PageProps<"/g/[id]">): Promise<Metadata> {
  const guide = await find((await params).id);
  // Generated guides are shared by link. They stay out of search engines because nobody has reviewed them.
  return { title: guide.app, description: guide.summary, robots: { index: false } };
}

export default async function GeneratedGuidePage({ params }: PageProps<"/g/[id]">) {
  // The chosen audience is in the address, so the page is rendered for each request.
  await connection();
  return <GuideView guide={await find((await params).id)} />;
}
