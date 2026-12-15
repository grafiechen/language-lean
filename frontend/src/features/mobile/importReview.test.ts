import { it, expect } from "vitest";
import template from "./import-template.json";
import {
  fresh,
  plan,
  preview,
  begin,
  rate,
  undo,
  restore,
  report,
  mergeReport,
} from "./study";
import { dailySummary } from "./daily";
it("模板只导入学习内容，语法只按主动回忆的 FSRS 时间进入复习", () => {
  const s = fresh();
  const input = preview(JSON.stringify(template), s, "default");
  expect(input.errors).toEqual([]);
  s.items = input.accepted;
  s.decks = [...new Set(s.items.map((i) => i.deck))];
  expect(s.reviews).toHaveLength(0);
  expect(plan(s, "meaning", "语法").newItems).toHaveLength(0);
  const rows = plan(s, "recall", "语法").newItems;
  expect(rows).toHaveLength(1);
  begin(s, "recall", rows);
  rate(s, rows[0]!.id, 3, "", 500);
  const due = s.reviews[0]!.after.due;
  const before = plan(s, "recall", "语法", new Date(Date.parse(due) - 1));
  expect(before.due).toHaveLength(0);
  expect(before.nextDue).toBe(due);
  expect(plan(s, "recall", "语法", new Date(due)).due).toEqual(rows);
  undo(s);
  expect(plan(s, "recall", "语法").newItems).toEqual(rows);
});
it("导入拒绝不匹配的模式、无效拆分、缺少假名和重复条目", () => {
  const good = template[0]!;
  const result = preview(
    JSON.stringify([
      good,
      good,
      { ...good, word: "甲", modes: ["compose"] },
      { ...good, reading: "" },
      { ...good, modes: [] },
      { ...template[1], segmentation: "不｜对" },
    ]),
    fresh(),
    "A",
  );
  expect(result.accepted).toHaveLength(1);
  expect(result.errors).toHaveLength(5);
});
it("旧教材只作归档，备份往返保留，报告和调度不再使用", () => {
  const materials = [
    {
      eventId: crypto.randomUUID(),
      type: "manual",
      minutes: 15,
      completed: true,
      date: "2025-01-01",
    },
  ];
  const s = restore({ ...fresh(), materials });
  expect(restore(JSON.parse(JSON.stringify(s))).materials).toEqual(materials);
  const exported = report(s, "", "9999");
  expect(exported).not.toHaveProperty("materials");
  expect(mergeReport(fresh(), { ...exported, materials }).materials).toEqual(
    materials,
  );
  expect(dailySummary(s)).not.toHaveProperty("manualMinutes");
  expect(plan(s, "meaning").due).toHaveLength(0);
});
