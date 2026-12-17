import { it, expect } from "vitest";
import {
  fresh,
  restore,
  bookIdentity,
  active,
  begin,
  rate,
  booksOf,
} from "./study";
import {
  available,
  localMatches,
  destination,
  collect,
  configureLookup,
  undoAddition,
  focusQuestions,
  matchLines,
  mergeFocus,
} from "./wordLookup";
import { promptFor } from "./assessment";
import { reverseIds, lemmaIds } from "./lookupIndex";
it("扩展辞书按词性核对完整变形，不能靠相同的る判断", () => {
  const lines = [
    "見積もる\tみつもる\tv5r\t1",
    "取り締まる\tとりしまる\tv5r\t2",
    "洗濯\tせんたく\tvs\t3",
    "着る\tきる\tv1\t4",
    "切る\tきる\tv5r\t5",
  ];
  expect(lemmaIds(lines, "見積もらなかった")).toEqual(["1"]);
  expect(lemmaIds(lines, "とりしまって")).toEqual(["2"]);
  expect(lemmaIds(lines, "洗濯しました")).toEqual(["3"]);
  expect(lemmaIds(lines, "きった")).toEqual(["5"]);
  expect(lemmaIds(lines, "きて")).toEqual(["4"]);
});
it("按表记、读音、活用和简中译文排序，查询不入单", () => {
  const s = fresh();
  for (const [q, w] of Object.entries({
    牛肉: "牛肉",
    ギュウニク: "牛肉",
    食べられなかった: "食べる",
    たべられなかった: "食べる",
    膝盖: "膝",
    行った: "行く",
  }))
    expect(localMatches(s, q)[0]?.i.word, q).toBe(w);
  expect(localMatches(s, "きる").map((r) => r.i.word)).toEqual(
    expect.arrayContaining(["着る", "切る"]),
  );
  expect(s.items).toHaveLength(0);
  expect(
    reverseIds(
      "AAAAAAAAAAAAAAAAAAAAAA\t牛肉面\nAQEBAQEBAQEBAQEBAQEBAQ\t牛肉",
      "牛肉",
    )[0],
  ).toBe("01010101-0101-0101-0101-010101010101");
});
it("自动收藏仅增加义项归属，撤销保留原卡和复习记录", () => {
  const s = fresh(),
    i = localMatches(s, "牛肉")[0]!.i;
  s.decks.push("不会的单词");
  configureLookup(s, "不会的单词", true);
  expect(destination(restore(s))).toBe("不会的单词");
  expect(s.lookup?.key).toBe(bookIdentity(s, "不会的单词").key);
  collect(s, i, s.decks[0]!);
  begin(s, "kana", [s.items[0]!]);
  rate(s, i.id, 3, "", 1500);
  const logs = structuredClone(active(s));
  const r = collect(
    s,
    { ...i, id: crypto.randomUUID(), meaning: "另一种翻译" },
    "不会的单词",
  )!;
  expect(collect(s, i, "不会的单词")).toBeNull();
  expect(s.items).toHaveLength(1);
  expect(booksOf(s.items[0]!)).toEqual(s.decks);
  undoAddition(s, r);
  expect(booksOf(s.items[0]!)).toEqual(["我的词书"]);
  expect(active(restore(s))).toEqual(logs);
});
it("辞书新义项只创建一次；撤销最后归属保留条目；不合并同音异义", () => {
  const s = fresh(),
    a = localMatches(s, "きる").filter((x) => x.i.reading === "きる");
  const r = collect(s, a[0]!.i, s.decks[0]!)!;
  undoAddition(s, r);
  expect(s.items[0]!.deck).toBe("未分类");
  collect(s, a[1]!.i, s.decks[0]!);
  expect(available(s).filter((x) => x.reading === "きる")).toHaveLength(2);
  expect(restore(s).reviews).toEqual([]);
});
it("外部错词按条目和方向去重，歧义、缺失、禁用不自动选择", () => {
  const s = fresh(),
    text = "まないた\nなべ\nひざ\nひざ\n膝\nきる\n見つからない語彙";
  const lines = matchLines(s, text, "kana");
  expect(lines.find((x) => x.text === "きる")?.selected).toBe("");
  const qs = focusQuestions(s, lines, "kana");
  expect(qs.map(promptFor)).toEqual(["まないた", "なべ", "ひざ"]);
  mergeFocus(qs, focusQuestions(s, lines, "kana"));
  expect(qs.length).toBe(3);
  mergeFocus(qs, focusQuestions(s, lines, "listening"));
  expect(qs.length).toBe(6);
  expect(s.items).toEqual([]);
  const i = localMatches(s, "膝")[0]!.i;
  s.items.push({ ...i, deck: s.decks[0]!, disabledModes: ["kana"] });
  expect(matchLines(s, "ひざ", "kana")[0]?.unsupported).toBe(true);
});
