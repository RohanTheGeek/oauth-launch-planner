import { AUDIENCES, type Audience } from "./questions.ts";

/** Reads the `for` value of a page address. Anything unexpected shows the fullest route. */
export const audienceFrom = (value: string | string[] | undefined): Audience => AUDIENCES.find((a) => a === value) ?? "anyone";
