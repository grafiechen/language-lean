import { expect, it } from "vitest";
import { fresh, plan } from "./study";
import {
  verbs,
  exerciseItems,
  numberReading,
  numbers,
  grammar,
  grammarExercise,
} from "./courses";
it("每道语法填空都可以还原例句，动词例句包含正确形式和翻译", () => {
  for (const g of grammar) {
    const gap = grammarExercise(g, "gap");
    expect(gap.prompt.replace("＿＿", gap.answer)).toBe(gap.example);
    expect(gap.prompt).toContain("＿＿");
    const row = grammarExercise(g, "sentence");
    expect(row.sentence).toBe(true);
    expect(row.answer).not.toContain("＋");
  }
  for (const v of verbs) {
    expect(v.example).toContain(v.answer);
    expect(v.example).toContain(" · ");
    expect(v.example).not.toContain("undefined");
  }
});
it("活用例外、数字音变和同题复用", () => {
  expect(verbs.find((x) => x.prompt === "行く · 五段特例 → て")?.answer).toBe(
    "行って",
  );
  expect(numberReading(8300)).toBe("はっせんさんびゃく");
  expect(numberReading(600)).toBe("ろっぴゃく");
  expect(() => numberReading(-1)).toThrow();
  const s = fresh();
  exerciseItems(s, "动词", verbs);
  exerciseItems(s, "动词", verbs);
  expect(s.items).toHaveLength(84);
  expect(plan(s, "meaning").newItems).toHaveLength(0);
  expect(s.reviews).toHaveLength(0);
});
it("日期、小时、人数、本数与分钟按输入变化", () => {
  const read = (n: number, unit: string) =>
    numbers(n).find((r) => r.prompt === n + unit + " 的读音")?.reading;
  expect(read(20, "日")).toBe("はつか");
  expect(read(24, "日")).toBe("にじゅうよっか");
  expect(read(32, "日")).toBeUndefined();
  expect(read(9, "月")).toBe("くがつ");
  expect(read(14, "時")).toBe("じゅうよじ");
  expect(read(24, "人")).toBe("にじゅうよにん");
  expect(read(21, "本")).toBe("にじゅういっぽん");
  expect(read(40, "分")).toBe("よんじゅっぷん");
  expect(read(59, "分")).toBe("ごじゅうきゅうふん");
});
it("专项同题复用并按需启用独立模式", () => {
  const s = fresh();
  expect(grammar).toHaveLength(10);
  for (const row of grammar)
    expect(row.example?.split("\n")[1]).toContain(" · ");
  exerciseItems(s, "语法", grammar, "meaning");
  exerciseItems(s, "语法", grammar, "listening");
  expect(s.items).toHaveLength(10);
  expect(plan(s, "meaning").newItems).toHaveLength(10);
  expect(plan(s, "listening").newItems).toHaveLength(10);
  expect(plan(s, "recall").newItems).toHaveLength(0);
});
