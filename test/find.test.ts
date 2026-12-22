import { test } from "node:test";
import assert from "node:assert/strict";
import { findInLibrary } from "../lib/find.ts";
import { appKey } from "../lib/store.ts";

const library = [
  { slug: "linear", app: "Linear", aliases: ["linear.app"] },
  { slug: "linkedin-company-pages", app: "LinkedIn company pages", aliases: [] },
];

test("treats the forms of one web address as the same app", () => {
  for (const form of ["https://www.linear.app/", "linear.app", "http://LINEAR.app?ref=x"]) assert.equal(appKey(form), "linear-app");
});
test("keeps products that share a domain apart", () => {
  assert.notEqual(appKey("https://google.com/gmail"), appKey("https://google.com/calendar"));
});
test("opens a library guide by name or website", () => {
  assert.equal(findInLibrary("linear", library).exact?.slug, "linear");
  assert.equal(findInLibrary("https://linear.app/", library).exact?.slug, "linear");
});
test("offers a narrower guide instead of opening it", () => {
  const found = findInLibrary("LinkedIn", library);
  assert.equal(found.exact, undefined);
  assert.deepEqual(found.near.map((g) => g.slug), ["linkedin-company-pages"]);
});
test("does not offer a guide because of part of a word", () => {
  assert.deepEqual(findInLibrary("Line", library).near, []);
  assert.deepEqual(findInLibrary("Asana", library).near, []);
});
test("offers a guide for a small typing mistake, and never opens it", () => {
  for (const [typed, slug] of [["Linaer", "linear"], ["Liner", "linear"], ["Lineaar", "linear"], ["linkdin", "linkedin-company-pages"]]) {
    const found = findInLibrary(typed!, library);
    assert.deepEqual([found.exact, found.near.map((g) => g.slug)], [undefined, [slug]], typed);
  }
  for (const other of ["Lineup", "linaer.app", "Linaer Calendar"]) assert.deepEqual(findInLibrary(other, library).near, [], other);
});
