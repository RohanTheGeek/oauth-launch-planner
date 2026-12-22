import gmail from "../guides/gmail.json";
import hubspot from "../guides/hubspot.json";
import linear from "../guides/linear.json";
import linkedinPages from "../guides/linkedin-company-pages.json";
import notion from "../guides/notion.json";
import quickbooks from "../guides/quickbooks.json";
import teamleader from "../guides/teamleader-focus.json";
import type { Guide } from "./types.ts";

export type LibraryGuide = Guide & { slug: string };

export const LIBRARY = [
  { slug: "gmail", ...gmail },
  { slug: "hubspot", ...hubspot },
  { slug: "linear", ...linear },
  { slug: "linkedin-company-pages", ...linkedinPages },
  { slug: "notion", ...notion },
  { slug: "quickbooks", ...quickbooks },
  { slug: "teamleader-focus", ...teamleader },
] as LibraryGuide[];
