/** True for anything written like a web address, with or without https. */
export const isAddress = (input: string) => /^(?:https?:\/\/|[^\s/]+\.[a-z]{2,}(?:[/?#]|$))/.test(input.normalize("NFKC").trim().toLowerCase());

/** One key for every way of writing the same app. A web address keeps its path, because google.com/gmail and google.com/calendar are different products. */
export function appKey(input: string): string {
  const text = input.normalize("NFKC").trim().toLowerCase();
  const name = isAddress(text) ? text.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[?#].*$/, "") : text;
  return name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}

/**
 * Every key a finished guide answers to. "Calendly" and "calendly.com" share one guide when the provider really owns that
 * address. The keys come from what the visitor typed and never from the guide's title, so a run on one site cannot take
 * over another app's name.
 */
export function guideKeys(typed: string, officialDomains: string[]): string[] {
  const key = appKey(typed);
  const name = isAddress(typed) ? key.replace(/-com$/, "") : key;
  const site = `${name}.com`;
  const owned = officialDomains.some((d) => { const host = d.trim().toLowerCase(); return host === site || host.endsWith(`.${site}`); });
  if (!owned || (isAddress(typed) && key !== `${name}-com`)) return [key];
  return [key, key === name ? `${name}-com` : name];
}
