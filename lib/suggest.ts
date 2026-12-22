import { appKey } from "./app-key.ts";

type Entry = { slug: string; app: string; aliases: string[] };
export type Suggestion = { app: string; ready: boolean };

/** Well-known apps with no guide yet. They only save typing: any other name or website is researched the same way. */
const OTHERS = [
  "Airtable", "Asana", "Basecamp", "Box", "Cal.com", "Calendly", "ClickUp", "Discord", "DocuSign", "Dropbox", "Figma", "Freshdesk", "GitHub", "GitLab",
  "Google Calendar", "Google Drive", "Google Sheets", "Intercom", "Jira", "Klaviyo", "Mailchimp", "Microsoft Outlook", "Microsoft Teams", "Miro", "Monday.com",
  "Pipedrive", "Reddit", "Salesforce", "Shopify", "Slack", "Spotify", "Square", "Stripe", "Todoist", "Trello", "Typeform", "Webflow", "Xero", "Zendesk", "Zoho CRM", "Zoom",
];
const MOST = 6;

const starts = (name: string, typed: string) => { const key = appKey(name); return key.startsWith(typed) || key.includes(`-${typed}`); };

/** Apps that fit what has been typed so far. Ready guides come first, and nothing typed lists all of them. */
export function suggest(typed: string, library: Entry[], live: boolean): Suggestion[] {
  const key = appKey(typed);
  const ready = library.filter((g) => !key || [g.app, ...g.aliases].some((name) => starts(name, key))).map((g) => ({ app: g.app, ready: true }));
  if (!key) return ready;
  const others = live ? OTHERS.filter((name) => starts(name, key)).map((app) => ({ app, ready: false })) : [];
  return [...ready, ...others].slice(0, MOST);
}
