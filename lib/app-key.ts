/** True for anything written like a web address, with or without https. */
export const isAddress = (input: string) => /^(?:https?:\/\/|[^\s/]+\.[a-z]{2,}(?:[/?#]|$))/.test(input.normalize("NFKC").trim().toLowerCase());

/** One key for every way of writing the same app. A web address keeps its path, because google.com/gmail and google.com/calendar are different products. */
export function appKey(input: string): string {
  const text = input.normalize("NFKC").trim().toLowerCase();
  const name = isAddress(text) ? text.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[?#].*$/, "") : text;
  return name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}
