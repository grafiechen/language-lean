import { expect, it } from "vitest";
import { fresh, plan } from "./study";
import { verbs, exerciseItems, numberReading } from "./courses";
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
  expect(s.items).toHaveLength(56);
  expect(plan(s, "meaning").newItems).toHaveLength(0);
  expect(s.reviews).toHaveLength(0);
});
