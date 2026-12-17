import { day, type Study } from "./study";
import { history, part } from "./conjugation";
import { kinds } from "./inflection";
import { defaultConfig, type Attempt } from "./conjugationSchema";
export const incorrect = (e: Attempt) =>
  e.result === "错误" || e.result === "不会";
export function metric(events: Attempt[]) {
  const graded = events.filter((e) => incorrect(e) || e.result === "正确"),
    n = graded.length;
  const correct = graded.filter((e) => e.result === "正确").length;
  const ms = graded.map((e) => e.elapsed_ms).sort((a, b) => a - b);
  return {
    n,
    correct,
    errors: n - correct,
    accuracy: n ? correct / n : null,
    words: new Set(graded.map((e) => e.entry_id)).size,
    mean_ms: n ? Math.round(ms.reduce((a, b) => a + b, 0) / n) : null,
    median_ms: n
      ? (ms[Math.floor(n / 2)]! + ms[Math.floor((n - 1) / 2)]!) / 2
      : null,
  };
}
export function display(m: ReturnType<typeof metric>) {
  return (
    m.correct +
    "/" +
    m.n +
    " · " +
    (m.accuracy === null ? "暂无样本" : Math.round(100 * m.accuracy) + "%") +
    (m.n < 5 || m.words < 2 ? " · 待验证" : "")
  );
}
function group(events: Attempt[], by: (e: Attempt) => string) {
  const groups = new Map<string, Attempt[]>();
  for (const e of events) {
    const key = by(e),
      a = groups.get(key) ?? [];
    a.push(e);
    groups.set(key, a);
  }
  return [...groups]
    .map(([label, a]) => ({ label, ...metric(a) }))
    .sort((a, b) => b.errors - a.errors);
}
export function stats(events: Attempt[]) {
  return {
    all: metric(events),
    first: metric(events.filter((e) => e.first_independent)),
    retest: metric(events.filter((e) => e.retest && !e.hint_used)),
    transfer: metric(events.filter((e) => e.transfer && !e.hint_used)),
    practiced: metric(events.filter((e) => e.seen_word)),
    unseen: metric(events.filter((e) => !e.seen_word)),
    pos: group(events, (e) => part(e.kind)),
    kinds: group(events, (e) => kinds[e.kind]),
    forms: group(events, (e) => e.title),
    rules: group(events, (e) => e.rule_id),
  };
}
/** 未交卷的事件保存在私有快照中，避免通过诊断报告提前看到答案。 */
export function trainingReport(
  s: Study,
  inside: (at: string) => boolean,
  compact = false,
) {
  const c = s.conjugation,
    tests = c?.tests ?? [],
    ids = new Set(tests.map((t) => t.id));
  const historyRows = (c?.events ?? []).filter(
    (e) => !e.assessment_id || ids.has(e.assessment_id),
  );
  const events = historyRows.filter((e) => inside(e.practiced_at)),
    h = history(historyRows);
  const summary = stats(events);
  const results = tests.map((t) => ({
    ...t,
    ...stats(historyRows.filter((e) => e.assessment_id === t.id)),
  }));
  const daily = group(events, (e) => day(e.practiced_at, s.timezone)).map(
    (m) => {
      const rows = events.filter(
        (e) => day(e.practiced_at, s.timezone) === m.label,
      );
      return {
        ...m,
        count: rows.length,
        ms: rows.reduce((a, b) => a + b.elapsed_ms, 0),
      };
    },
  );
  return {
    conjugation_settings: c?.settings ?? defaultConfig,
    conjugation_daily: daily,
    conjugation_statistics: summary,
    conjugation_practice_events: compact ? null : events,
    conjugation_rule_statistics: summary.rules,
    conjugation_rules: [...h.rules.values()].map((e) => ({
      rule_id: e.rule_id,
      next_due_at: e.rule_due,
      step: e.step,
    })),
    conjugation_review_states: [...h.cards.values()].map((e) => ({
      question_id: e.question_id,
      entry_id: e.entry_id,
      after: e.after,
      next_due_at: e.next_due_at,
    })),
    conjugation_weak_items: events.filter(incorrect).slice(compact ? -20 : 0),
    conjugation_assessments: results.flatMap((t, i) => {
      if (!inside(t.finished_at)) return [];
      const prior = results
        .slice(0, i)
        .reverse()
        .find(
          (p) =>
            p.mode === t.mode &&
            p.count === t.count &&
            JSON.stringify(p.settings) === JSON.stringify(t.settings),
        );
      return [
        {
          ...t,
          prior_id: prior?.id ?? null,
          delta:
            prior?.all.accuracy != null && t.all.accuracy !== null
              ? t.all.accuracy - prior.all.accuracy
              : null,
        },
      ];
    }),
  };
}
export function trainingLines(r: ReturnType<typeof trainingReport>) {
  return [
    "## 日语活用训练",
    "首次独立 " +
      display(r.conjugation_statistics.first) +
      " · 原题复测 " +
      display(r.conjugation_statistics.retest) +
      " · 换词迁移 " +
      display(r.conjugation_statistics.transfer),
    ...r.conjugation_daily.map(
      (x) =>
        x.label +
        " · " +
        x.count +
        " 题 · " +
        display(x) +
        " · " +
        Math.round(x.ms / 1000) +
        " 秒",
    ),
    ...r.conjugation_weak_items.map(
      (e) =>
        "- " +
        e.word +
        " · " +
        e.title +
        " · " +
        e.result +
        " · 输入 " +
        (e.user_answer || "未填写") +
        " · 参考 " +
        e.answers.join(" / ") +
        " · " +
        e.rule_id,
    ),
    ...r.conjugation_rules.map(
      (e) => "规则复测 " + e.rule_id + " · " + e.next_due_at,
    ),
    ...r.conjugation_review_states.map(
      (e) => "错题复习 " + e.question_id + " · " + e.next_due_at,
    ),
    ...r.conjugation_rule_statistics
      .filter((x) => x.errors >= 2)
      .map((x) => "反复错误 " + x.label + " · " + display(x)),
    ...r.conjugation_assessments.map(
      (t) =>
        t.finished_at +
        " · " +
        t.mode +
        " · " +
        display(t.all) +
        " · 已练 " +
        display(t.practiced) +
        " · 未练 " +
        display(t.unseen) +
        " · " +
        (t.delta === null
          ? "无可比测试"
          : "较上次变化 " + (t.delta * 100).toFixed(1) + " 个百分点"),
    ),
  ];
}
