import { it, expect } from "vitest";
import { recordMaterial, progress, stamp } from "./textbook";
import { fresh, mergeReport, report, restore } from "./study";
import { dailySummary } from "./daily";
it("跨年复测仅由实际完成触发，不复用旧题，不虚构 FSRS 或泄露教材内容", () => {
  const s = fresh(),
    chapterId = crypto.randomUUID();
  const base = {
    ...stamp(),
    at: "2025-12-29T15:00:00.000Z",
    eventId: chapterId,
  };
  recordMaterial(s, {
    ...base,
    type: "chapter",
    book: "私有教材",
    title: "第1课",
    point: "接续",
    level: "N4",
    printed: null,
    pdf: 9,
    example: "",
  });
  const log = {
    ...stamp(),
    type: "manual" as const,
    chapterId,
    minutes: 10,
    date: "2025-12-30",
    completed: false,
    at: base.at,
  };
  recordMaterial(s, log);
  expect(progress(s.materials!, chapterId).tests[0]?.due).toBe("");
  recordMaterial(s, { ...log, eventId: crypto.randomUUID(), completed: true });
  const q = {
    ...stamp(),
    type: "question" as const,
    chapterId,
    prompt: "新题1",
    reference: "答案",
    at: base.at,
  };
  recordMaterial(s, q);
  expect(progress(s.materials!, chapterId).tests.map((t) => t.due)).toEqual([
    "2026-01-06",
    "2026-01-27",
  ]);
  const check = {
    ...stamp(),
    type: "check" as const,
    stage: 7 as const,
    response: "我的作答",
    rating: 2,
    questionId: q.eventId,
    chapterId,
    at: base.at,
  };
  expect(() => recordMaterial(s, check)).toThrow();
  recordMaterial(s, { ...check, at: "2026-01-05T15:00:00.000Z" });
  expect(() =>
    recordMaterial(s, {
      ...check,
      eventId: crypto.randomUUID(),
      stage: 28,
      at: "2026-01-28T00:00:00.000Z",
    }),
  ).toThrow();
  expect(() =>
    recordMaterial(s, { ...q, eventId: crypto.randomUUID() }),
  ).toThrow();
  const data = report(s, "2026-01-06", "2026-01-06");
  const copy = mergeReport(fresh(), data);
  expect(mergeReport(copy, data)).toEqual(copy);
  expect(copy.materials).toHaveLength(4);
  expect(mergeReport(fresh(), report(s, "", "9999"))).toEqual(restore(s));
  const summary = dailySummary(s, new Date(base.at));
  expect(summary.manualMinutes).toBe(20);
  expect(summary.events).toBe(0);
  expect(JSON.stringify(summary)).not.toMatch(/私有教材|我的作答/);
});
