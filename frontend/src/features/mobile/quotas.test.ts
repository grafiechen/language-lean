import { expect, it } from "vitest";
import {
  active,
  advance,
  begin,
  beginMixed,
  dailyUsage,
  day,
  eligible,
  fresh,
  plan,
  rate,
  recommendedWords,
  restore,
  undo,
  type Item,
  type Mode,
  type Study,
} from "./study";
import { dailySummary } from "./daily";

it("纯假名不发读音新卡，逾期减半或暂停仍保留复习", () => {
  const s = fixture();
  s.items[1]!.word = "コップ";
  expect(plan(s, "reading").newItems).not.toContain(s.items[1]);
  grade(s, 0, "reading", new Date(+now - 3 * 86400000), 1);
  s.backlog = "half";
  expect(plan(s, "reading").newItems).toHaveLength(15);
  s.backlog = "pause";
  expect(plan(s, "reading").newItems).toHaveLength(0);
  expect(plan(s, "reading").due).toEqual([s.items[0]]);
  expect(day("2026-12-17T15:30Z", "Asia/Shanghai")).toBe("2026-12-17");
});

function fixture() {
  const s = fresh();
  s.decks = ["A", "B"];
  s.items = Array.from({ length: 48 }, (_, i): Item => ({
    id: crypto.randomUUID(),
    word: i === 0 ? "牛肉" : "語" + i,
    reading: "ぎゅうにく",
    meaning: "牛肉",
    kind: i < 40 ? "word" : "sentence",
    deck: "A",
    also: ["B"],
    tags: "",
    example: "",
    notes: "",
    level: "",
    source: "",
    sourceId: "",
    archived: false,
  }));
  return s;
}
const now = new Date(),
  tomorrow = new Date(+now + 86400000);
function grade(s: Study, n: number, m: Mode, t = now, r: 1 | 2 | 3 | 4 = 4) {
  const item = s.items[n]!;
  begin(s, m, [item]);
  rate(s, item.id, r, "", 1000, "", t);
}
it("30词60卡与5句10卡独立，到期、同日重学不占额度", () => {
  const s = fixture();
  expect(s.retention).toBe(0.9);
  for (let n = 0; n < 30; n++) grade(s, n, "listening", now, 1);
  expect(plan(s, "listening", "B", now).newItems).toHaveLength(0);
  expect(plan(s, "kana", "B", now).newItems).toHaveLength(30);
  for (let n = 0; n < 30; n++) grade(s, n, "kana");
  expect(plan(s, "recall", "A", now).newItems).toHaveLength(0);
  expect(() => begin(s, "reading", [s.items[0]!])).toThrow(/上限/);
  for (let n = 40; n < 45; n++) grade(s, n, "audio");
  expect(plan(s, "audio").newItems).toHaveLength(0);
  expect(plan(s, "compose").newItems).toHaveLength(5);
  for (let n = 40; n < 45; n++) grade(s, n, "compose");
  expect(plan(s, "translate").newItems).toHaveLength(0);
  expect(plan(s, "listening", "B", new Date(+now + 3600000)).due).toHaveLength(
    30,
  );
  grade(s, 0, "listening");
  const summary = dailySummary(s, now);
  expect(summary).toMatchObject({
    newCounts: { words: 30, wordCards: 60, sentences: 5, sentenceCards: 10 },
    uniqueItems: 35,
    uniqueCards: 70,
    events: 71,
    reviewCount: 1,
    recordedResponseMs: 71000,
    recallRate: 41 / 71,
  });
});
it("首日同词四方向只占一个词，次日追加方向不重新算词，东京零点重置", () => {
  const s = fixture();
  const t = new Date("2026-12-17T14:59:59Z"),
    next = new Date(+t + 1000);
  for (const m of ["reading", "kana", "listening", "recall"] as const)
    grade(s, 0, m, t);
  expect(s.reviews.every((r) => !r.before)).toBe(true);
  expect(dailyUsage(active(s), t).used).toMatchObject({
    words: 1,
    wordCards: 4,
  });
  expect(day(next)).toBe("2026-12-18");
  s.quotas.words = 0;
  expect(plan(s, "meaning", "B", next).newItems).toEqual([s.items[0]]);
  grade(s, 0, "meaning", next);
  expect(dailyUsage(active(s), next).used).toMatchObject({
    words: 0,
    wordCards: 1,
  });
});
it("混合排队同时预留两种名额，跳过不消费，撤销释放，恢复旧队列后再校验", () => {
  const s = fixture(),
    [a, b] = s.items;
  s.quotas.words = 1;
  s.quotas.wordCards = 2;
  beginMixed(s, [
    { item: a!, mode: "listening" },
    { item: b!, mode: "kana" },
    { item: a!, mode: "kana" },
    { item: a!, mode: "recall" },
  ]);
  expect(s.session?.queuedModes).toEqual(["listening", "kana"]);
  advance(s.session!);
  expect(dailyUsage(active(s)).used.words).toBe(0);
  rate(s, a!.id, 3, "", 500);
  undo(s);
  expect(dailyUsage(active(s)).used.words).toBe(0);
  s.quotas.wordCards = 0;
  expect(() => rate(s, a!.id, 3, "", 500)).toThrow(/上限/);
  expect(active(s)).toHaveLength(0);
});
it("旧快照保留历史和自定义记忆率，合并的重复首评算一张卡", () => {
  const s = fixture();
  s.retention = 0.87;
  grade(s, 0, "reading");
  const { quotas, ...legacy } = s;
  const restored = restore(legacy);
  expect(restored.quotas).toEqual(quotas);
  expect(restored.reviews).toEqual(s.reviews);
  expect(restored.retention).toBe(0.87);
  restored.reviews.push({ ...s.reviews[0]!, eventId: crypto.randomUUID() });
  expect(dailyUsage(active(restored)).used.wordCards).toBe(1);
  expect(() => restore({ ...s, quotas: { ...quotas, words: 1.2 } })).toThrow();
});
it("推荐优先听音、假名，逐步激活最早学过的其他方向，单独禁用时不安排", () => {
  const s = fixture(),
    first = s.items[0]!;
  expect(eligible({ ...first, reading: "牛肉" }, "kana")).toBe(false);
  expect(eligible({ ...first, disabledModes: ["kana"] }, "kana")).toBe(false);
  const recommend = (t: Date) => recommendedWords(s, s.items, active(s), t, 10);
  expect(recommend(now)[0]!.mode).toBe("listening");
  grade(s, 0, "listening");
  expect(recommend(now)[0]).toEqual({ item: first, mode: "kana" });
  grade(s, 0, "kana");
  expect(recommend(now).every((t) => t.item !== first)).toBe(true);
  expect(recommend(tomorrow)[4]).toEqual({ item: first, mode: "recall" });
  s.quotas.wordCards = 0;
  expect(recommend(now)).toHaveLength(0);
});

it("今日十句拼接可从历史回算，重练只增加次数，撤销和跨日不多算", () => {
  const s = fixture();
  for (let n = 38; n < 48; n++) {
    const item = s.items[n]!;
    item.kind = "sentence";
    item.word = "明日学校へ行く。";
    item.segmentation = "明日｜学校｜へ｜行く。";
    grade(s, n, "puzzle");
  }
  const usage = (at = now) => dailyUsage(active(s), at, s.timezone);
  expect(usage().exercises).toEqual([{ mode: "puzzle", sentences: 10, attempts: 10 }]);
  expect(usage().used.sentences).toBe(0);
  grade(s, 38, "puzzle");
  expect(usage().exercises[0]?.attempts).toBe(11);
  expect(usage().exercises[0]?.sentences).toBe(10);
  undo(s);
  expect(usage().exercises[0]?.attempts).toBe(10);
  expect(usage(tomorrow).exercises).toEqual([]);
});

it("新句上限10但卡额度为零时，专项与自由练习仍可评分，正常新学保留限制", () => {
  const s = fixture();
  s.quotas = { words: 0, wordCards: 0, sentences: 10, sentenceCards: 0 };
  const i = s.items[40]!;
  i.word = "明日学校へ行く。";
  i.segmentation = "明日｜学校｜へ｜行く。";
  expect(plan(s, "compose").newItems).toHaveLength(0);
  for (const m of ["puzzle", "cloze", "shadow"] as const) {
    expect(plan(s, m).newItems).toContain(i);
    grade(s, 40, m);
  }
  for (const m of [
    "translate",
    "audio",
    "compose",
    "kana",
    "listening",
  ] as const) {
    const item = m === "kana" || m === "listening" ? s.items[0]! : i;
    begin(s, m, [item], true);
    rate(s, item.id, 3, "", 1000);
  }
  expect(active(s)).toHaveLength(8);
  expect(active(s).every((r) => r.retraining)).toBe(true);
  expect(dailyUsage(active(s), now, s.timezone).used).toEqual({
    words: 0,
    wordCards: 0,
    sentences: 0,
    sentenceCards: 0,
  });
  expect(plan(s, "translate").newItems).toHaveLength(0);
});
