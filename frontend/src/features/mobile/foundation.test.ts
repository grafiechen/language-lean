import { expect, it } from "vitest";
import {
  addFoundation,
  inBookOrder,
  selection,
  names,
  sizes,
  route,
} from "./foundation";
import { begin, booksOf, fresh, plan, rate, restore } from "./study";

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
  addFoundation(s, all);
  expect(restore(s).items).toHaveLength(rows.length);
  expect(
    names.map(
      (name) => s.items.filter((r) => booksOf(r).includes(name)).length,
    ),
  ).toEqual(sizes);
});
it("重复加入不修改个人数据，复用原评分，生活、假名和混合词单共享同一张卡", () => {
  const s = fresh();
  addFoundation(s, [0]);
  const item = s.items.find((r) => r.word === "パン")!;
  item.meaning = "个人释义";
  item.example = "朝はパンを食べます。";
  begin(s, "listening", [item]);
  const now = new Date();
  rate(s, item.id, 3, "", 500, "", now);
  const before = structuredClone(s.reviews);
  const mixed = addFoundation(s, [0, 3, 4]);
  expect(s.items.filter((i) => i.sourceId === item.sourceId)).toHaveLength(1);
  const previous = structuredClone(s);
  expect(addFoundation(s, [0, 3, 4])).toMatchObject({ added: 0, linked: 0 });
  expect(s).toEqual(previous);
  expect(s.reviews).toEqual(before);
  expect(item.meaning).toBe("个人释义");
  for (const book of [names[0]!, names[3]!, names[4]!, mixed.label]) {
    expect(booksOf(item)).toContain(book);
    expect(
      plan(s, "listening", book, new Date("2099-01-01")).due.map((i) => i.id),
    ).toEqual([item.id]);
  }
});
it("提前选专项不打乱主线新词，按顺序穿插生活词", () => {
  const s = fresh();
  addFoundation(s, [6]);
  const { label } = addFoundation(s, route);
  const rows = selection(route).seeds;
  expect(rows[3]!.groups).toContain(3);
  expect(rows[3]!.level).toBe("");
  const grades = rows.map((r) => r.level).filter(Boolean);
  expect([...new Set(grades)]).toEqual(["N5", "N4", "N3"]);
  expect(grades).toEqual([...grades].sort().reverse());
  expect(
    plan(inBookOrder(s, label), "listening", label).newItems.map(
      (i) => i.sourceId,
    ),
  ).toEqual(rows.slice(0, 20).map((r) => r.sourceId));
});
