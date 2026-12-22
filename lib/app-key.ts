/** True for anything written like a web address, with or without https. */
export const isAddress = (input: string) => /^(?:https?:\/\/|[^\s/]+\.[a-z]{2,}(?:[/?#]|$))/.test(input.normalize("NFKC").trim().toLowerCase());

/** One key for every way of writing the same app. A web address keeps its path, because google.com/gmail and google.com/calendar are different products. */
export function appKey(input: string): string {
  const text = input.normalize("NFKC").trim().toLowerCase();
  const name = isAddress(text) ? text.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[?#].*$/, "") : text;
  return name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}

/**
 * Every key a finished guide answers to. "Calendly" and "calendly.com" share one guide, but only when the name and the
 * address match and the visitor typed one of them. Without that rule, a run on one site could take over another app's name.
 */
export function guideKeys(typed: string, app: string, officialDomains: string[]): string[] {
  const key = appKey(typed);
  const name = appKey(app);
  const own = `${name}-com`;
  if (key === name && officialDomains.some((d) => appKey(d) === own)) return [key, own];
  if (key === own) return [key, name];
  return [key];
}
