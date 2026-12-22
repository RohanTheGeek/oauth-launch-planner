import attempts from "../guides/attempts.json";
import gmail from "../guides/gmail.json";
import hubspot from "../guides/hubspot.json";
import linear from "../guides/linear.json";
import linkedinPages from "../guides/linkedin-company-pages.json";
import notion from "../guides/notion.json";
import quickbooks from "../guides/quickbooks.json";
import teamleader from "../guides/teamleader-focus.json";
import type { Guide } from "./types.ts";

/** Whether Composio runs a shared OAuth app for this toolkit, read from its toolkit page on 22 December 2026. */
export type ComposioApp = { managed: boolean; toolkit: string; note?: string };
export type LibraryGuide = Guide & { slug: string; aliases: string[]; composio: ComposioApp };

export const LIBRARY = [
  { slug: "gmail", aliases: ["gmail.com", "mail.google.com", "Google Mail"], composio: { managed: true, toolkit: "gmail" }, ...gmail, attempt: attempts.gmail },
  { slug: "hubspot", aliases: ["hubspot.com", "app.hubspot.com", "developers.hubspot.com"], composio: { managed: true, toolkit: "hubspot", note: "HubSpot has not approved that app yet, so your users see a “Connecting an unverified app” warning and have to accept it. Composio gives no date for the approval, and suggests your own app if the warning blocks your rollout." }, ...hubspot, attempt: attempts.hubspot },
  { slug: "linear", aliases: ["linear.app"], composio: { managed: true, toolkit: "linear" }, ...linear, attempt: attempts.linear },
  { slug: "linkedin-company-pages", aliases: ["LinkedIn pages", "LinkedIn Community Management API"], composio: { managed: true, toolkit: "linkedin", note: "By default it asks for a member's profile, email and posting rights. It does not ask for company page permissions, so company pages still need your own app. Composio also advises your own LinkedIn app for production, because the shared one has strict rate limits." }, ...linkedinPages },
  { slug: "notion", aliases: ["notion.so", "notion.com"], composio: { managed: true, toolkit: "notion" }, ...notion },
  { slug: "quickbooks", aliases: ["QuickBooks", "Intuit QuickBooks", "quickbooks.intuit.com", "quickbooks.com"], composio: { managed: true, toolkit: "quickbooks" }, ...quickbooks },
  { slug: "teamleader-focus", aliases: ["Teamleader", "teamleader.eu", "focus.teamleader.eu"], composio: { managed: false, toolkit: "teamleader" }, ...teamleader },
] as LibraryGuide[];
