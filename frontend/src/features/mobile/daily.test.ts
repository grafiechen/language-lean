import "fake-indexeddb/auto";
import Dexie from "dexie";
import { expect, it } from "vitest";
import { accountKey, LearningDatabase } from "../../platform/web/database";
import { fresh, begin, preview, rate, undo, day, plan } from "./study";
import {
  dailySummary,
  filteredSummary,
  parsePlan,
  acceptPlan,
  tomorrow,
  calendarRange,
  periodSummary,
} from "./daily";
it("筛选统计只含日期、时长和计数，同一词两次自评分开计数", () => {
  const s = fresh();
  s.items = preview(
    "word,reading,meaning\n許可,きょか,许可",
    s,
    s.decks[0]!,
  ).accepted;
  for (const rating of [1, 3] as const) {
    begin(s, "reading", s.items);
    rate(
      s,
      s.items[0]!.id,
      rating,
      "private",
      500,
      "sensitive",
      new Date(rating === 1 ? "2026-12-13T14:59Z" : "2026-12-13T15:00Z"),
    );
  }
  const data = filteredSummary(s.reviews);
  expect(data).toMatchObject({
    firstReviewDay: "2026-12-13",
    lastReviewDay: "2026-12-14",
    days: 2,
    events: 2,
    items: 1,
    sessions: 2,
    responseMs: 1000,
    byMode: [{ mode: "reading", forgotten: 1, good: 1 }],
  });
  expect(JSON.stringify(data)).not.toMatch(
    /private|sensitive|許可|きょか|我的词书|[0-9a-f]{8}-/,
  );
  expect(filteredSummary([])).toMatchObject({
    events: 0,
    byMode: [],
    firstReviewDay: null,
  });
});
it("东京周一和月初分别划分报告，不泄漏作答", () => {
  const s = fresh();
  s.items = preview(
    "word,reading,meaning\n許可,きょか,许可",
    s,
    s.decks[0]!,
  ).accepted;
  begin(s, "reading", s.items);
  rate(s, s.items[0]!.id, 1, "private", 100, "", new Date("2026-12-13T14:59Z"));
  const now = new Date("2026-12-13T15:00Z");
  expect(periodSummary(s, "week", now)).toMatchObject({
    from: "2026-12-14",
    events: 0,
  });
expect(periodSummary(s,"yesterday",now)).toMatchObject({events:1,to:"2026-12-13"})
expect(periodSummary(s,"today",now).events).toBe(0)
expect(periodSummary(s,"lastWeek",now)).toMatchObject({events:1,from:"2026-12-07",to:"2026-12-13"})
expect(periodSummary(s,"custom",now,{from:"2026-12-01",to:"2026-12-12"}).events).toBe(0)
expect(calendarRange("2024-03-31","lastMonth")).toEqual({from:"2024-02-01",to:"2024-02-29"})
expect(calendarRange("2026-01-01","lastMonth")).toEqual({from:"2025-12-01",to:"2025-12-31"})
const month = periodSummary(s, "month", now);
  expect(month).toMatchObject({ from: "2026-12-01", events: 1 });
  expect(JSON.stringify(month)).not.toMatch(/許可|private/);
  undo(s);
  expect(periodSummary(s, "month", now).events).toBe(0);
});
const proposal = {
  schemaVersion: "daily-plan-1",
  date: day(),
  timezone: "Asia/Tokyo",
  tasks: [{ slot: "morning", mode: "meaning", target: 2 }],
};
it("日报只导出东京当日有效自评，保留撤销计数，分开统计到期与新词", () => {
  const s = fresh();
  s.items = preview(
    "word,reading,meaning\n許可,きょか,许可",
    s,
    s.decks[0]!,
  ).accepted;
  const id = s.items[0]!.id;
  const now = new Date("2026-12-15T15:00:00Z");
  begin(s, "meaning", s.items);
  rate(s, id, 1, "private", 120, "", now);
  const summary = dailySummary(s, now);
  expect(summary.events).toBe(1);
  expect(summary.date).toBe("2026-12-16");
  expect(summary.byMode.find((m) => m.mode === "reading")?.unseen).toBe(1);
  expect(JSON.stringify(summary)).not.toMatch(/許可|许可|private|きょか/);
  expect(JSON.stringify(summary)).not.toContain(id);
  const due = new Date(s.reviews[0]!.after.due);
  expect(plan(s, "meaning", "", new Date(+due - 1)).due).toHaveLength(0);
  expect(plan(s, "meaning", "", due).due).toHaveLength(1);
  expect(
    dailySummary(s, due).byMode.find((m) => m.mode === "meaning")?.due,
  ).toBe(1);
  undo(s);
  expect(dailySummary(s, now).events).toBe(0);
  expect(dailySummary(s).undosToday).toBe(1);
});
it("拒绝未知字段、越期、伪造成绩、非法模式、重复及无效数量", () => {
  const t = proposal.tasks[0]!;
  for (const extra of [
    { userId: "a" },
    { date: tomorrow(tomorrow(day())) },
    { tasks: [t, t] },
    ...[
      { rating: 3 },
      { mode: "admin" },
      { target: 0 },
      { target: 2.5 },
      { target: 501 },
    ].map((x) => ({ tasks: [{ ...t, ...x }] })),
  ]) {
    expect(() =>
      parsePlan(JSON.stringify({ ...proposal, ...extra })),
    ).toThrow();
  }
  expect(
    parsePlan(JSON.stringify({ ...proposal, date: tomorrow(day()) })).date,
  ).toBe(tomorrow(day()));
});
it("v7 升级后保留快照，计划幂等、按账号隔离并拒绝过期覆盖和注销写入", async () => {
  const name = crypto.randomUUID(),
    legacy = new Dexie(name);
  legacy.version(7).stores({ mobile: "accountKey" });
  const old = { accountKey: "old", payload: fresh() };
  await legacy.table("mobile").put(old);
  legacy.close();
  const db = new LearningDatabase(name),
    scope = { serverId: "site", userId: "a" },
    p = parsePlan(JSON.stringify(proposal));
  try {
    expect(await db.mobile.get("old")).toEqual(old);
    expect(await acceptPlan(db, scope, p)).toBe(true);
    expect(await acceptPlan(db, scope, p)).toBe(false);
    expect(await acceptPlan(db, { ...scope, userId: "b" }, p)).toBe(true);
    const changed = structuredClone(p);
    changed.tasks[0]!.target++;
    await expect(acceptPlan(db, scope, changed)).rejects.toThrow("变化");
    expect(await acceptPlan(db, scope, changed, p)).toBe(true);
    expect(await db.mobilePlans.count()).toBe(2);
    await db.syncMeta.put({
      accountKey: accountKey(scope),
      revision: 1,
      retired: true,
    });
    await expect(acceptPlan(db, scope, p, changed)).rejects.toThrow("注销");
  } finally {
    await db.delete();
  }
});
