import { expect, it } from "vitest";
import { commonSentences, sample } from "./commonSentences";
import { examples } from "./clips";
import {
  foundationItems,
  keepRound,
  selection,
  names,
  sizes,
  route,
} from "./foundation";
import { begin, fresh, plan, rate, restore } from "./study";

it("共用词单全量双语例句，旧卡无需重建且个人例句优先", () => {
  const items = foundationItems(
    fresh(),
    selection(names.map((_, n) => n)).seeds,
  );
  for (const i of items) {
    const e = sample(i)!;
    expect(e.zh).toMatch(/[一-鿿]/);
    expect(examples(i)).toEqual([e.ja]);
    expect(e.ja.trim()).toBeTruthy();
  }
  const old = { ...items[0]!, example: "こんにちは。 · 你好。" };
  expect(sample(old)).toBeUndefined();
  expect(examples(old)).toEqual(["こんにちは。"]);
});
it("常用句有独立进度，按原句复用个人卡，重载后保持状态", () => {
  const s = fresh(),
    seeds = selection([7]).seeds;
  expect(new Set(commonSentences.map((i) => i.word)).size).toBe(140);
  for (const i of commonSentences)
    expect(i.reading).toMatch(/^[ぁ-ヿ、。？！ー]+$/);
  const first = {
    ...commonSentences[0]!,
    id: crypto.randomUUID(),
    sourceId: "",
    meaning: "我的翻译",
  };
  keepRound(s, [first]);
  const scope = { ...s, items: foundationItems(s, seeds) };
  expect(scope.items[0]).toEqual(first);
  expect(plan(scope, "meaning").newItems).toHaveLength(0);
  begin(s, "compose", [first]);
  rate(s, first.id, 3, "", 500, "", new Date());
  const restored = restore(s);
  expect(
    plan(
      { ...restored, items: foundationItems(restored, seeds) },
      "compose",
      "",
      new Date("2099-01-01"),
    ).due.map((i) => i.id),
  ).toEqual([first.id]);
  expect(restored.items).toHaveLength(1);
});

it("七份词单都来自稳定辞典义项，纯假名没有汉字，同音词分开", () => {
  const s = fresh();
  const all = names.map((_, i) => i);
  const rows = selection(all).seeds;
  expect(rows.length).toBe(new Set(rows.map((r) => r.sourceId)).size);
  for (const r of rows) {
    expect(r.sourceId).toMatch(/^[a-f0-9-]{36}\/[a-f0-9-]{36}$/);
    expect(r.reading).toMatch(/^[ぁ-ゖァ-ヺー・]+$/);
    expect(r.meaning).toBeTruthy();
    if (r.groups.includes(4)) expect(r.word).toMatch(/^[ぁ-ゖァ-ヺー]+$/);
  }
  const n5 = selection([0]).seeds;
  for (const [w, meaning] of [
    ["コップ", "杯"],
    ["ボタン", "纽扣"],
    ["これ", "这"],
    ["だんだん", "逐渐"],
    ["一日", "一天"],
  ])
    expect(n5.some((r) => r.word === w && r.meaning.includes(meaning!))).toBe(
      true,
    );
  expect(
    n5
      .filter((r) => r.reading === "あめ")
      .map((r) => r.word)
      .sort(),
  ).toEqual(["雨", "飴"]);
  expect(
    n5
      .filter((r) => r.word === "一日")
      .map((r) => r.reading)
      .sort(),
  ).toEqual(["いちにち", "ついたち"]);
  expect(
    names.map((_, n) => foundationItems(s, selection([n]).seeds).length),
  ).toEqual(sizes);
  expect(s).toEqual(fresh());
});
it("共用范围复用旧卡和个人修改，账号之间隔离", () => {
  const s = fresh();
  const item = foundationItems(s, selection([0]).seeds).find(
    (i) => i.word === "パン",
  )!;
  item.deck = names[0]!;
  keepRound(s, [item]);
  const card = s.items[0]!;
  card.meaning = "个人释义";
  card.example = "朝はパンを食べます。";
  begin(s, "listening", [item]);
  const now = new Date();
  rate(s, item.id, 3, "", 500, "", now);
  const before = structuredClone(s.reviews);
  for (const group of [[0], [3], [4], [0, 3, 4]]) {
    const items = foundationItems(s, selection(group).seeds);
    const same = items.find((i) => i.id === item.id)!;
    expect(same.meaning).toBe("个人释义");
    keepRound(s, [same]);
    expect(
      plan({ ...s, items }, "listening", "", new Date("2099-01-01")).due.map(
        (i) => i.id,
      ),
    ).toEqual([item.id]);
  }
  expect(restore(s).items).toHaveLength(1);
  expect(s.reviews).toEqual(before);
  expect(
    foundationItems(fresh(), selection([0]).seeds).find((i) => i.id === item.id)
      ?.meaning,
  ).toBe(item.meaning);
});
it("提前选专项不打乱主线新词，按顺序穿插生活词", () => {
  const s = fresh();
  keepRound(s, foundationItems(s, selection([6]).seeds).slice(0, 2));

  const rows = selection(route).seeds;
  expect(rows[3]!.groups).toContain(3);
  expect(rows[3]!.level).toBe("");
  const grades = rows.map((r) => r.level).filter(Boolean);
  expect([...new Set(grades)]).toEqual(["N5", "N4", "N3"]);
  expect(grades).toEqual([...grades].sort().reverse());
  expect(
    plan(
      { ...s, items: foundationItems(s, rows) },
      "listening",
      "",
    ).newItems.map((i) => i.sourceId),
  ).toEqual(rows.slice(0, s.quotas.words).map((r) => r.sourceId));
});
