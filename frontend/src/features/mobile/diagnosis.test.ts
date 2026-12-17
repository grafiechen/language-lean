import { expect, it } from "vitest";
import { fresh, begin, rate, undo, restore, newObservation } from "./study";
import { initialPlan, generate } from "./assessment";
import { diagnose } from "./diagnosis";
import { markdown, csv } from "./diagnosisExport";
import Papa from "papaparse";
import { cloze } from "./puzzle";
import { answer, plan } from "./study";
it("填空保留标点，填空评分不激活中译日", () => {
  const s = example(),
    item = s.items[0]!;
  item.id = crypto.randomUUID();
  item.kind = "sentence";
  item.word = "明日学校へ行く。";
  item.segmentation = "明日｜学校｜へ｜行く。";
  const blank = cloze(item.word, item.segmentation)!;
  expect(blank.prompt.replace("（　　）", blank.answer)).toBe(item.word);
  expect(answer(item, "cloze")).toBe(blank.answer);
  begin(s, "cloze", [item]);
  rate(s, item.id, 3, "", 240);
  expect(plan(s, "compose").newItems).toHaveLength(1);
  expect(plan(s, "cloze").newItems).toHaveLength(0);
  expect(cloze("はい。")).toBeNull();
});
const d = "2026-12-17",
  at = new Date(d + "T03:00Z");
function example() {
  const s = fresh(),
    i = {
      id: crypto.randomUUID(),
      kind: "word" as const,
      word: "牛肉",
      reading: "ぎゅうにく",
      meaning: "牛肉",
      notes: "private-notes",
      source: "private-source",
      deck: s.decks[0]!,
      level: "N5",
      tags: "",
      example: "",
      sourceId: "",
      archived: false,
    };
  s.items.push(i);
  for (const [n, r] of ([1, 1, 3] as const).entries()) {
    begin(s, "listening", [i]);
    rate(
      s,
      i.id,
      r,
      n === 1 ? "=1+1" : "",
      100 * (n + 1),
      "",
      new Date(+at + n * 3600000),
    );
  }
  s.reviews[2]!.observation = newObservation();
  return s;
}
it("明细与当日复习按事件、词条、方向分别核对，缺失不计为零", () => {
  const s = example();
  const serial = JSON.stringify(s);
  const report = diagnose(s, d, d, false, "", new Date(+at + 3 * 3600000));
  expect(report.totals).toMatchObject({
    new_words: 1,
    new_word_cards: 1,
    reviews: 2,
    reviewed_entries: 1,
    reviewed_cards: 1,
    events: 3,
    first_review_recall: 0,
    response_ms: 600,
    median_ms: 200,
    p90_ms: 300,
  });
  expect(
    report.direction_statistics.find((i) => i.mode === "listening")
      ?.prediction_samples,
  ).toBe(2);
  expect(report.review_events?.map((x) => x.audio_play_count)).toEqual([
    null,
    null,
    0,
  ]);
  expect(report.weak_items[0]?.wrong_answer).toBe("=1+1");
  // 两次忘记后评 Good，FSRS 当天再次到期。不能既算完成又算剩余。
  expect(report.daily_statistics[0]).toMatchObject({
    due_distinct: 1,
    due_completed: 0,
    due_remaining: 1,
  });
  expect(
    diagnose(s, d, d, false, "", new Date(+at + 2 * 3600000))
      .daily_statistics[0]?.due_completed,
  ).toBe(1);
  expect(report.comparison_metrics.test_accuracy).toBeNull();
  expect(markdown(report)).toContain("ぎゅうにく");
  const rows = Papa.parse(csv(report), { header: true }).data as Record<
    string,
    string
  >[];
  expect(rows.filter((r) => r.type === "review")).toHaveLength(3);
  expect(rows.filter((r) => r.type === "review")[1]?.user_answer).toBe("'=1+1");
  expect(JSON.stringify(report)).not.toContain("private-");
  expect(JSON.stringify(s)).toBe(serial);
  expect(restore(s).reviews).toEqual(s.reviews);
  undo(s);
  const after = diagnose(s, d, d, false, "", new Date(+at + 3 * 3600000));
  expect(after.totals.events).toBe(2);
  expect(after.review_events?.at(-1)?.invalidated).toBe(true);
});
it("未完成测试不能从诊断报告提前得到答案，精简隐藏事件，空样本不造分", () => {
  const s = fresh(),
    p = (s.assessment = initialPlan(d));
  p.sessions.push(
    generate(s, { date: d, kind: "基线", book: 0 }, "摸底", p.weeklyCounts, at),
  );
  const report = diagnose(s, d, d, true, "", at);
  expect(report.assessment_answers).toHaveLength(0);
  expect(report.assessment_sessions).toHaveLength(0);
  expect(report.review_events).toBeNull();
  expect(report.totals.recall).toBeNull();
  expect(() => diagnose(s, d, d, false, p.sessions[0]!.id, at)).toThrow();
});
