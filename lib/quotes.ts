export type QuoteCheck =
  | { ok: true }
  | { ok: false; reason: "quote_too_short" | "quote_not_on_page" }
  | { ok: false; reason: "number_not_in_quote"; numbers: string[] };

const MIN_QUOTE_LENGTH = 20;

const NUMBER_WORDS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6",
  seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12",
};

/** Removes differences that do not change the words: spacing, case, curly quotes, dash style, invisible characters. */
export function tidy(text: string): string {
  return text
    .normalize("NFKC")
    .replace(/[\u00AD\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

const normalize = (text: string) => tidy(text).toLowerCase();

const isWordCharacter = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(c);

/** True if `quote` appears in `text` without starting or ending in the middle of a word or number. */
function containsWhole(text: string, quote: string): boolean {
  for (let at = text.indexOf(quote); at !== -1; at = text.indexOf(quote, at + 1)) {
    const end = at + quote.length;
    const cutsStart = isWordCharacter(quote[0]) && isWordCharacter(text[at - 1]);
    const cutsEnd = isWordCharacter(quote.at(-1)) && isWordCharacter(text[end]);
    if (!cutsStart && !cutsEnd) return true;
  }
  return false;
}

function numbersIn(text: string): Set<string> {
  const digits = text.match(/\d+(?:[.,]\d+)*/g) ?? [];
  const words = (text.match(/[a-z]+/g) ?? []).flatMap((w) => NUMBER_WORDS[w] ?? []);
  return new Set([...digits.map((d) => d.replace(/,(?=\d{3})/g, "")), ...words]);
}

/**
 * Checks that a claim's quote really is on the page, and that the claim adds no number of its own.
 * This cannot tell whether the claim interprets the quote correctly.
 */
export function checkQuote(statement: string, quote: string, pageText: string): QuoteCheck {
  const wanted = normalize(quote);
  if (wanted.length < MIN_QUOTE_LENGTH) return { ok: false, reason: "quote_too_short" };
  if (!containsWhole(normalize(pageText), wanted)) return { ok: false, reason: "quote_not_on_page" };

  const quoted = numbersIn(wanted);
  // "one" is usually a pronoun in a statement, so only the digit form counts there.
  const claimed = numbersIn(normalize(statement).replace(/\bone\b/g, ""));
  const numbers = [...claimed].filter((n) => !quoted.has(n));
  return numbers.length > 0 ? { ok: false, reason: "number_not_in_quote", numbers } : { ok: true };
}
