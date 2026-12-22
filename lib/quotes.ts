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

const UNITS = "minutes?|hours?|days?|weeks?|months?|quarters?|years?|dollars?|euros?|pounds?|percent|users?|customers?|accounts?|installs?|installations?|workspaces?|companies|people|seats?";
const COUNTED = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).filter((w) => w !== "one").join("|")})(?=(?:[ -][a-z]+){0,2}[ -](?:${UNITS})\\b)`, "g");

/**
 * Numbers in the model's own wording that none of the quotes contain.
 * Digits always count. A number word counts only before a unit such as weeks or customers, because "two reviews" is usually a tally of the steps.
 */
export function unsupportedNumbers(text: string, quotes: string[], names: string[] = []): string[] {
  let own = normalize(text);
  for (const name of names) if (name) own = own.replaceAll(normalize(name), " ");
  own = own.replace(/\boauth ?2(?:\.\d)?\b/g, " ").replace(/\b(?:2|two)-(?:step|factor)\b/g, " ");
  const digits = (own.match(/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)*/gu) ?? []).map((d) => d.replace(/,(?=\d{3})/g, ""));
  const words = [...own.matchAll(COUNTED)].map((m) => NUMBER_WORDS[m[1]!]!);
  const quoted = new Set(quotes.flatMap((q) => [...numbersIn(normalize(q))]));
  return [...new Set([...digits, ...words])].filter((n) => !quoted.has(n));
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
