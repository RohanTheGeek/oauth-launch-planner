/** One key for every way of writing the same app. A web address keeps its path, because google.com/gmail and google.com/calendar are different products. */
export function appKey(input: string): string {
  const text = input.normalize("NFKC").trim().toLowerCase();
  const isAddress = /^https?:\/\//.test(text) || /^[^\s/]+\.[a-z]{2,}(?:[/?#]|$)/.test(text);
  const name = isAddress ? text.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/[?#].*$/, "") : text;
  return name.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
}
