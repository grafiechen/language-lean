import { it, expect } from "vitest";
import { compareShadow, recognitionFailure } from "./shadow";
const shadowFeedback = (...args: Parameters<typeof compareShadow>) =>
  compareShadow(...args).message;
it("按识别原文标注内容差异，空结果不给分", () => {
  const r = compareShadow("学校行く", "学校へ行く");
  expect(r.score).toBe(80);
  expect(r.marks[2]).toEqual({ kind: "missing", value: "へ" });
  expect(compareShadow("", "学校").score).toBeNull();
});
it("原文和完整读音都可对照，忽略全半角及标点", () => {
  expect(shadowFeedback("アメ デス", "雨です。", "あめです。")).toContain(
    "一致",
  );
  expect(shadowFeedback("雨です！", "雨です。")).toContain("一致");
  expect(shadowFeedback("…", "雨です")).toContain("没有识别");
});
it("定位漏读、多读、错字，不捏造音准评分", () => {
  expect(shadowFeedback("学校行く", "学校へ行く")).toContain("漏读「へ」");
  expect(shadowFeedback("雨がが降る", "雨が降る")).toContain("多读「が」");
  expect(shadowFeedback("私が行く", "私は行く")).toContain("「は」听成「が」");
  expect(shadowFeedback("あ".repeat(501), "雨")).toContain("对照");
});
it("区分权限、网络以及无声音", () => {
  expect(recognitionFailure("not-allowed")).toContain("权限");
  expect(recognitionFailure("network")).toContain("连接失败");
  expect(recognitionFailure("no-speech")).toContain("没有听清");
});
