import { it, expect } from "vitest";
import { fsrs, FSRSVersion, type Card } from "ts-fsrs";
import { fresh, begin, rate, restore, beginMixed, active } from "./study";
import { snapshot, recovery, risk, labels, estimate, paired } from "./memory";
import { defaults } from "./memorySettings";
import { diagnose } from "./diagnosis";
import { markdown, csv } from "./diagnosisExport";
const DAY = 86400000,
  at = new Date("2026-09-01T14:59:59Z");
function fixture() {
  const s = fresh();
  const i = {
    id: crypto.randomUUID(),
    word: "牛肉",
    reading: "ぎゅうにく",
    meaning: "牛肉",
    deck: s.decks[0]!,
    kind: "word" as const,
    tags: "重点",
    example: "",
    notes: "",
    level: "N5",
    source: "",
    sourceId: "",
    archived: false,
  };
  s.items.push(i);
  begin(s, "kana", [i]);
  rate(s, i.id, 1, "", 6000, "", at);
  return s;
}
it("风险分界含下限，校验配置并兼容旧快照", () => {
  expect([0.9, 0.7, 0.5, 0.3, 0.29, null].map((x) => risk(x))).toEqual(
    labels.slice(0, 6),
  );
  const s = fixture();
  expect(restore(s).memory).toBeUndefined();
  expect(() =>
    restore({
      ...s,
      memory: { ...defaults, thresholds: [0.8, 0.8, 0.4, 0.3] },
    }),
  ).toThrow();
  expect(restore({ ...s, memory: defaults }).memory).toEqual(defaults);
});
it("动态值直接核对库函数，缺参、新卡及版本不匹配不估算", () => {
  const s = fixture(),
    e = s.reviews[0]!,
    now = new Date(+at + 30 * DAY);
  const v = snapshot(s, now),
    c = v.cards.find((c) => c.direction === "kana")!;
  const expected = fsrs().get_retrievability(
    { ...e.after, due: new Date(e.after.due), last_review: at } as Card,
    now,
    false,
  );
  expect(c.retrievability).toBe(expected);
  expect(c).toMatchObject({
    elapsed_days: 30,
    long_unreviewed: true,
    last_failed: true,
    historical_again_count: 1,
    fsrs_lapses: 0,
  });
  expect(v.cards.find((c) => c.direction === "listening")).toMatchObject({
    risk: "未学习",
    retrievability: null,
    last_failed: null,
    due: false,
  });
  for (const patch of [
    { state: 0 as const },
    { stability: 0 },
    { last_review: undefined },
  ])
    expect(estimate({ ...e.after, ...patch }, now, FSRSVersion)).toBeNull();
  expect(estimate(e.after, now, "old")).toBeNull();
  expect(snapshot(s, new Date(+now - 1)).summary.long_count).toBe(0);
});
it("东京到期日跨日、预算与恢复队列不改历史，实际评分才重调度", () => {
  const s = fixture(),
    i = s.items[0]!;
  s.reviews[0]!.after.due = at.toISOString();
  expect(snapshot(s, at).summary).toMatchObject({ due: 1, overdue: 0 });
  const now = new Date(+at + 1000);
  expect(snapshot(s, now).summary.overdue).toBe(1);
  s.memory = { ...defaults, minutes: 1, batch: 1 };
  s.backlog = "pause";
  s.reviews[0]!.durationMs = 60000;
  expect(recovery(s, snapshot(s, at), s.items).tasks).toHaveLength(0);
  const before = JSON.stringify(s);
  const batch = recovery(s, snapshot(s, now), s.items);
  expect(JSON.stringify(s)).toBe(before);
  beginMixed(s, batch.tasks);
  expect(s.reviews.length).toBe(1);
  rate(s, i.id, 2, "", 8000, "", now);
  expect(paired(active(s))).toMatchObject({ n: 1, recalled: 1 });
  expect(s.reviews.length).toBe(2);
});
it("历史报告另列当前风险，三种导出一致，精简版省略卡片表", () => {
  const s = fixture(),
    d = "2026-09-01",
    now = new Date(+at + 91 * DAY),
    before = JSON.stringify(s);
  const report = diagnose(s, d, d, false, "", now);
  expect(report.memory_summary?.long_count).toBe(1);
  expect(report.long_unreviewed?.[0]?.calculated_at).toBe(now.toISOString());
  expect(report.memory_cards?.filter((c) => c.due)).toHaveLength(1);
  expect(csv(report)).toContain("historical_again_count");
  expect(markdown(report)).toContain("导出时的记忆风险");
  expect(diagnose(s, d, d, true, "", now).memory_cards).toBeNull();
  expect(JSON.stringify(s)).toBe(before);
});
it("保留最旧卡，之后同等条件按重点排序，排除未到期及未学习方向", () => {
  const s = fixture(),
    now = new Date(+at + 15 * DAY);
  s.items[0]!.tags = "";
  for (const tags of ["", "重点", "重要"]) {
    const item = { ...s.items[0]!, id: crypto.randomUUID(), tags };
    s.items.push(item);
    begin(s, "kana", [item]);
    rate(s, item.id, 1, "", 6000, "", new Date(+at + 1000));
  }
  s.reviews[3]!.after.due = new Date(+now + DAY).toISOString();
  const view = snapshot(s, now);
  expect(view.summary.overdue_distribution["14–29"]).toBe(3);
  expect(
    Object.values(view.summary.retrievability_distribution).reduce(
      (a, b) => a + b,
      0,
    ),
  ).toBe(4);
  expect(recovery(s, view, s.items).tasks.map((t) => t.item.id)).toEqual(
    [0, 2, 1].map((n) => s.items[n]!.id),
  );
});
