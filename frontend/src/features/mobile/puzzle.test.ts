import { it, expect } from "vitest";
import { splitSentence, shuffle, compareText, suggest } from "./puzzle";
it("三级建议保留日文原形和标点，基础不会比高级更碎", () => {
  const text = "改修範囲を確認したいです。";
  const levels = (["basic", "standard", "advanced"] as const).map((level) =>
    suggest(text, level),
  );
  for (const pieces of levels) expect(pieces.join("")).toBe(text);
  expect(levels[0]!.length).toBeLessThan(levels[2]!.length);
});
import {
  fresh,
  begin,
  plan,
  rate,
  preview,
  remapBook,
  booksOf,
  restore,
} from "./study";
it("保留重复词、空格、区间及标点，拒绝改动原句", () => {
  const raw = "まだまだ です。",
    parts = splitSentence(raw, "まだ｜まだ｜ です。");
  expect(parts.map((p) => raw.slice(p.from, p.end)).join("")).toBe(raw);
  expect(
    shuffle(parts)
      .map((p) => p.value)
      .join(""),
  ).not.toBe(raw);
  expect(splitSentence(raw, "まだ｜です")).toEqual([]);
  expect(compareText("キョウ。", "きょう")).toContain("一致");
  expect(compareText("ビル", "ビール")).toContain("不同");
});
it("多书共享拼接进度，移除主书后保留事件，中译日仍独立", () => {
  const s = fresh();
  s.decks.push("B");
  s.items = preview(
    "kind,word,meaning\nsentence,見てください。,请看",
    s,
    s.decks[0]!,
  ).accepted;
  const i = s.items[0]!;
  i.also = ["B"];
  i.disabledModes = ["shadow"];
  expect(plan(s, "shadow").newItems).toHaveLength(0);
  begin(s, "puzzle", plan(s, "puzzle", "B").newItems);
  rate(s, i.id, 3, i.word, 333);
  expect(plan(s, "puzzle", i.deck).newItems).toHaveLength(0);
  expect(plan(s, "compose", "B").newItems).toHaveLength(1);
  remapBook(i, i.deck, undefined, "B");
  expect(booksOf(i)).toEqual(["B"]);
  expect(restore(s).reviews).toHaveLength(1);
});
