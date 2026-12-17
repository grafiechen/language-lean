import { it, expect } from "vitest";
import { active, fresh, restore } from "./study";
import {
  generate,
  initialPlan,
  upcoming,
  consume,
  evaluate,
  results,
  bucket,
} from "./assessment";
const start = "2026-12-01";
it("学习周期由起点锚定，重合只取综合，延期不重复积压", () => {
  const s = fresh(),
    p = (s.assessment = initialPlan(start));
  expect(upcoming(s, start)?.kind).toBe("基线");
  consume(p, upcoming(s, start)!, start);
  expect(upcoming(s, start)?.date).toBe("2026-12-08");
  const full = upcoming(s, "2026-12-29")!;
  expect(full.kind).toBe("综合");
  p.snooze = { ...full, until: "2027-01-02" };
  expect(upcoming(s, "2026-12-30")?.date).toBe("2027-01-02");
  consume(p, full, "2027-01-02");
  expect(upcoming(s, "2027-01-02")?.date).toBe("2027-01-05");
  p.enabled = false;
  expect(upcoming(s, start)).toBeNull();
});
it("摸底不会创建学习卡片，种子可复现，未学不混入已学测试", () => {
  const s = fresh(),
    p = (s.assessment = initialPlan(start)),
    slot = upcoming(s, start)!;
  const test = () => generate(s, slot, "摸底", p.weeklyCounts, new Date(), 7);
  const t = test();
  expect(t.questions).toHaveLength(130);
  expect(t.questions.map((q) => q.entryId)).toEqual(
    test().questions.map((q) => q.entryId),
  );
  expect(new Set(t.questions.map((q) => q.entryId)).size).toBe(130);
  expect(() => generate(s, slot, "已学", p.weeklyCounts)).toThrow();
  p.sessions.push(t);
  expect(restore(s).assessment).toEqual(p);
  expect(active(s)).toEqual([]);
  expect(s.items).toEqual([]);
  const q = { ...t.questions[0]!, mode: "reading" as const, reading: "きって" };
  expect(evaluate(q, "ｷｯﾃ")).toBe("正确");
  expect(evaluate(q, "きて")).toBe("错误");
  expect(evaluate({ ...q, mode: "compose" }, "其他说法")).toBe("待人工确认");
  expect(results([]).accuracy).toBeNull();
});
it("分层遵循实际经过时长", () => {
  const t = new Date();
  expect(
    [0, 1, 7, 8, 14, 15, 30, 31].map((n) =>
      bucket(new Date(+t - n * 86400000).toISOString(), t),
    ),
  ).toEqual([
    "不足24小时",
    "1–7天",
    "1–7天",
    "8–14天",
    "8–14天",
    "15–30天",
    "15–30天",
    "超过30天",
  ]);
});
