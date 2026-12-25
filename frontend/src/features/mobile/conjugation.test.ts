import { it, expect } from "vitest";
import { fresh, restore, active, day } from "./study";
import {
  start,
  submit,
  advance,
  grade,
  catalog,
  nextSlot,
  generateRound,
  todayWork,
} from "./conjugation";
import { defaultConfig } from "./conjugationSchema";
import { diagnose } from "./diagnosis";
import { markdown } from "./diagnosisExport";
import { formLabel, registerFeedback, table } from "./inflection";
it("区分判断句的简体和礼貌体，保留历史题目名称和判分", () => {
  const q = { kind: "na" as const, word: "正確", reading: "せいかく", title: "肯定", result: "错误", user_answer: "正確です" };
  expect(formLabel(q.title)).toBe("肯定 · 简体（普通体）");
  expect(formLabel("礼貌肯定")).toBe("肯定 · 礼貌体");
  expect(table(q).find(f => f.title === q.title)?.answers).toEqual(["正確だ","せいかくだ"]);
  expect(registerFeedback(q)).toBe("你写的是礼貌体，本题要求简体。");
  expect(registerFeedback({...q, title: "礼貌肯定", user_answer: "せいかくだ"})).toBe("你写的是简体，本题要求礼貌体。");
  expect(registerFeedback({...q, user_answer: "正確でした"})).toBe("");
  expect(registerFeedback({...q, result: "待确认"})).toBe("");
});
it("派生、动词和形容词按目标语体提示，连接形式不强加语体", () => {
  expect(formLabel("使役被动形礼貌过去否定")).toBe("使役被动形 · 过去否定 · 礼貌体");
  expect(formLabel("可能形")).toContain("简体");
  expect(formLabel("ませんでした形")).toContain("礼貌体");
  for(const title of ["て形","条件","名词修饰","动词分类"]) expect(formLabel(title)).toBe(title);
  expect(registerFeedback({kind:"g",word:"書く",reading:"かく",title:"た形",user_answer:"書きました",result:"错误"})).toContain("本题要求简体");
  expect(registerFeedback({kind:"i",word:"高い",reading:"たかい",title:"礼貌否定",user_answer:"高くない",result:"错误"})).toContain("本题要求礼貌体");
});
const t = new Date("2026-12-17T02:00:00Z"),
  d = day(t),
  cfg = { ...defaultConfig, kind: "g", tail: "む", title: "て形", count: 1 };
it("JMdict 义项分类，近音与例外，正表及未分类不猜测", () => {
  const a = catalog(fresh());
  expect(a.every((x) => table(x).length > 0)).toBe(true);
  for (const [word, kind] of Object.entries({
    入る: "g",
    帰る: "g",
    走る: "g",
    切る: "g",
    着る: "v",
    食べる: "v",
    来る: "k",
    する: "s",
    勉強する: "s",
    きれい: "na",
    いい: "i",
    学生: "n",
  }))
    expect(a.find((x) => x.word === word)?.kind, word).toBe(kind);
  expect(new Set(a.map((i) => i.id)).size).toBe(a.length);
});
it("错题独立调度，及时复测与同规则迁移，不覆盖原学习数据", () => {
  const s = fresh(),
    old = structuredClone(s);
  start(s, "专项", cfg, t);
  const bad = submit(s, " みす ", "提交", 2100, t);
  expect(bad.after?.reps).toBe(1);
  expect(bad.rule_due).toBe(t.toISOString());
  advance(s.conjugation!);
  const later = new Date(+t + 3600000);
  const a = restore(s);
  expect(todayWork(a, later).due).toBe(1);
  start(a, "错题", { ...cfg, count: 2 }, later);
  const [q, v] = a.conjugation!.session!.questions;
  expect(q?.question_id).toBe(bad.question_id);
  expect(v?.entry_id).not.toBe(bad.entry_id);
  expect(v?.rule_id).toBe(bad.rule_id);
  expect(v?.transfer).toBe(true);
  expect(grade(q!, q!.answers[0]! + "です")).toBe("");
  const ok = submit(a, q!.answers[0]!, "提交", 2300, later);
  expect(ok.after?.reps).toBe(2);
  expect(ok.rule_due).toBe(new Date(+later + 86400000).toISOString());
  advance(a.conjugation!);
  submit(a, v!.answers.at(-1)!, "提交", 2500, later);
  advance(a.conjugation!);
  const report = diagnose(a, d, d, false, "", later);
  expect(report.conjugation_statistics.transfer.correct).toBe(1);
  expect(report.conjugation_statistics.retest.correct).toBe(1);
  expect(report.conjugation_daily[0]?.ms).toBe(6900);
  expect(markdown(report)).toContain("みす");
  expect(active(a)).toEqual([]);
  expect({ ...a, conjugation: undefined }).toEqual({
    ...old,
    conjugation: undefined,
  });
  expect(restore(a).conjugation?.events[0]?.user_answer).toBe(" みす ");
});
it("基线暂停、报告不泄露、周测与综合分层、周期不互相消费", () => {
  const s = fresh();
  expect(nextSlot(s, d)?.kind).toBe("基线");
  start(s, "基线", { ...cfg, count: 2 }, t);
  submit(s, "", "不会", 1000, t);
  expect(
    diagnose(s, d, d, false, "", t).conjugation_practice_events,
  ).toHaveLength(0);
  const a = restore(s);
  submit(a, "", "跳过", 0, t);
  expect(a.assessment).toBeUndefined();
  expect(nextSlot(a, "2026-12-24")?.kind).toBe("周测");
  expect(nextSlot(a, "2027-01-14")?.kind).toBe("综合");
  for (const m of ["周测", "综合"] as const) {
    const qs = generateRound(a, m, defaultConfig, t);
    expect(qs.length).toBe(m === "周测" ? 20 : 30);
    expect(new Set(qs.map((q) => q.entry_id)).size).toBe(qs.length);
    expect(qs.some((q) => q.seen_word)).toBe(true);
    expect(qs.some((q) => !q.seen_word)).toBe(true);
  }
  expect(todayWork(a, t).count).toBe(0);
});
it("每日时长与跳过、提示、句子练习", () => {
  const s = fresh();
  start(s, "每日", { ...defaultConfig, minutes: 1 }, t);
  s.conjugation!.session!.hint = true;
  expect(submit(s, "こたえ", "待确认", 61000, t).after).toBeNull();
  advance(s.conjugation!);
  expect(s.conjugation!.session).toBeNull();
  expect(() =>
    generateRound(s, "每日", { ...defaultConfig, minutes: 1 }, t),
  ).toThrow();
  const sentences = generateRound(s, "句子", defaultConfig, t);
  expect(sentences.every((q) => q.prompt.includes("（　）"))).toBe(true);
  expect(sentences.length).toBeGreaterThan(5);
});
