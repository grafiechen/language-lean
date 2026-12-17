import { active, canActivate, eligible, type Study } from "./study";
import { foundationItems, selection, names } from "./foundation";
import { sentenceBook } from "./commonSentences";
import {
  directions,
  testSchema,
  type Test,
  type Assessment,
  type Question,
  type TestAnswer,
} from "./assessmentSchema";

export const labels = ["我的词库", ...names, sentenceBook];
export const buckets = [
  "不足24小时",
  "1–7天",
  "8–14天",
  "15–30天",
  "超过30天",
  "该方向未学",
];
export function initialPlan(date: string): Assessment {
  return {
    enabled: true,
    start: date,
    weekly: 7,
    full: 28,
    book: 0,
    weeklyCounts: {
      reading: 20,
      kana: 50,
      listening: 30,
      recall: 20,
      audio: 5,
      compose: 5,
    },
    fullCounts: {
      reading: 40,
      kana: 100,
      listening: 60,
      recall: 40,
      audio: 10,
      compose: 10,
    },
    baseline: false,
    through: null,
    snooze: null,
    milestones: [],
    sessions: [],
    focus: [],
    external: [],
  };
}
export const moveDay = (d: string, n: number) =>
  new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
export const distance = (a: string, b: string) =>
  Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export function pool(s: Study, book: number) {
  return (
    book < 0 ? s.items : foundationItems(s, selection([book]).seeds)
  ).filter((i) => !i.archived && i.meaning);
}
export type Slot = Pick<Test, "kind" | "date" | "book">;
/** 每次只取最近一个到期槽位；错过多期时优先保留尚未处理的综合测试。 */
export function upcoming(s: Study, today: string): Slot | null {
  const p = s.assessment;
  if (!p?.enabled) return null;
  if (p.snooze) return { ...p.snooze, date: p.snooze.until };
  if (!p.baseline) return { kind: "基线", book: p.book, date: p.start };
  const age = distance(p.start, today);
  const done = p.through ? Math.max(0, distance(p.start, p.through)) : 0;
  const full = Math.floor(age / p.full) * p.full,
    week = Math.floor(age / p.weekly) * p.weekly;
  if (full > done || week > done)
    return {
      date: moveDay(p.start, full > done ? full : week),
      kind: full > done ? "综合" : "周测",
      book: p.book,
    };
  const learned = new Set(active(s).map((r) => r.wordId));
  for (const n of [0, 1, 2])
    if (!p.milestones.includes(n)) {
      const projected = foundationItems(s, selection([n]).seeds);
      if (
        learned.size >= projected.length &&
        projected.every((i) => learned.has(i.id))
      )
        return { kind: "词单阶段", date: today, book: n };
    }
  const next = (k: number) => (Math.floor(done / k) + 1) * k;
  return {
    date: moveDay(p.start, Math.min(next(p.full), next(p.weekly))),
    kind: next(p.full) <= next(p.weekly) ? "综合" : "周测",
    book: p.book,
  };
}
export function consume(p: Assessment, slot: Slot, date: string) {
  if (slot.kind === "自定义" || slot.kind === "薄弱项") return;
  if (slot.kind === "词单阶段") {
    if (!p.milestones.includes(slot.book)) p.milestones.push(slot.book);
  } else {
    p.baseline = true;
    p.through = date;
  }
  p.snooze = null;
}
function hash(s: string, seed: number) {
  let h = seed | 0;
  for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
export function bucket(last: string | null, now: Date) {
  if (!last) return buckets[5]!;
  const d = Math.floor((+now - Date.parse(last)) / 86400000);
  return buckets[d < 1 ? 0 : d < 8 ? 1 : d < 15 ? 2 : d < 31 ? 3 : 4]!;
}
/** 相同题库和种子能复现题序。按方向和间隔轮询，跨方向只取一个词条。 */
export function generate(
  s: Study,
  slot: Slot,
  scope: Test["scope"],
  counts: Test["requested"],
  now = new Date(),
  seed = crypto.getRandomValues(new Uint32Array(1))[0]!,
): Test {
  if (Object.values(counts).reduce((a, b) => a + b, 0) > 500)
    throw Error("单次测试最多 500 题");
  const history = active(s),
    learned = new Set(history.map((r) => r.wordId)),
    last = new Map(history.map((r) => [r.wordId + ":" + r.mode, r.reviewedAt]));
  const errors = new Map<string, number>();
  for (const r of history)
    if (r.rating === 1) {
      const k = r.wordId + ":" + r.mode;
      errors.set(k, (errors.get(k) ?? 0) + 1);
    }
  const items = pool(s, slot.book);
  if (slot.book >= 0 && slot.book < 7) items.push(...pool(s, 7));
  const candidates = new Map<string, Question[]>();
  const used = new Set<string>(),
    questions: Question[] = [];
  const fixed = s.assessment?.sessions.find(
    (t) => t.kind === "基线" && t.book === slot.book && t.completedAt,
  );
  const reserved = new Map<string, string>();
  for (const mode of directions) {
    if (!counts[mode]) continue;
    const anchors = new Set(
      fixed?.questions
        .filter((q) => q.mode === mode && q.anchor)
        .map((q) => q.entryId),
    );
    const groups = buckets.map(() => [] as Question[]),
      stable: Question[] = [];
    for (const i of items) {
      if (!eligible(i, mode) || !canActivate(i, mode)) continue;
      const key = i.id + ":" + mode,
        at = last.get(key) ?? null;
      if (
        (scope === "已学" && !at) ||
        (slot.kind === "薄弱项" && (errors.get(key) ?? 0) < 2)
      )
        continue;
      const q = {
        id: "",
        entryId: i.id,
        mode,
        word: i.word,
        reading: i.reading,
        meaning: i.meaning,
        lastReviewed: at,
        learned: learned.has(i.id),
        anchor: anchors.has(i.id),
        bucket: bucket(at, now),
      };
      if (q.anchor && stable.length < counts[mode]) {
        stable.push(q);
        reserved.set(q.entryId, mode);
      } else groups[buckets.indexOf(q.bucket)]!.push(q);
    }
    for (const g of groups)
      g.sort(
        (a, b) => hash(b.entryId + mode, seed) - hash(a.entryId + mode, seed),
      );
    const list = stable.slice();
    while (groups.some((g) => g.length))
      for (const g of groups) {
        const q = g.pop();
        if (q) list.push(q);
      }
    candidates.set(mode, list.reverse());
  }
  const taken = { ...counts };
  while (questions.length < 500) {
    const before = questions.length;
    for (const m of directions) {
      const list = candidates.get(m);
      if (!list || !taken[m]) continue;
      while (list.length) {
        const q = list.pop()!;
        if (
          used.has(q.entryId) ||
          (reserved.has(q.entryId) && reserved.get(q.entryId) !== m)
        )
          continue;
        used.add(q.entryId);
        if (slot.kind === "基线")
          q.anchor = counts[m] - taken[m] < Math.floor(counts[m] / 5);
        questions.push({ ...q, id: crypto.randomUUID() });
        taken[m]--;
        break;
      }
    }
    if (before === questions.length) break;
  }
  if (!questions.length)
    throw Error("没有符合条件的题目，请调整方向或测试范围");
  return testSchema.parse({
    ...slot,
    id: crypto.randomUUID(),
    seed,
    scope,
    version: 1,
    requested: counts,
    startedAt: now.toISOString(),
    questions,
    answers: [],
    completedAt: null,
  });
}
export const auditory = (q: Question) =>
  q.mode === "listening" || q.mode === "audio";
export const promptFor = (q: Question) =>
  auditory(q)
    ? "请听日语"
    : q.mode === "kana"
      ? q.reading
      : q.mode === "reading"
        ? q.word
        : q.meaning;
export const expected = (q: Question) =>
  q.mode === "reading"
    ? q.reading
    : ["compose", "recall"].includes(q.mode)
      ? q.word
      : q.meaning;
const normalize = (v: string) =>
  v
    .normalize("NFKC")
    .trim()
    .replace(/[。！？!?]+$/u, "");
const kana = (v: string) =>
  normalize(v).replace(/[ァ-ヶ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 96),
  );
/** 语义等价交给用户复核，读音只规范全半角与平片假名，不忽略促音或长音。 */
export function evaluate(q: Question, input: string): TestAnswer["result"] {
  const v = normalize(input);
  if (!v) return "待人工确认";
  if (q.mode === "reading")
    return kana(input) === kana(q.reading) ? "正确" : "错误";
  const variants = ["listening", "kana", "audio"].includes(q.mode)
    ? [q.meaning, ...q.meaning.split(/[；;、]/)]
    : [q.word];
  return variants.some((x) => normalize(x) === v) ? "正确" : "待人工确认";
}
export function results(rows: TestAnswer[]) {
  const graded = rows.filter((a) => !["待人工确认", "跳过"].includes(a.result));
  const correct = graded.filter((a) => a.result === "正确").length;
  const times = rows
    .filter((a) => a.result !== "跳过")
    .map((a) => a.responseMs)
    .sort((a, b) => a - b);
  const n = times.length;
  return {
    total: rows.length,
    graded: graded.length,
    correct,
    accuracy: graded.length ? correct / graded.length : null,
    mean_ms: n ? Math.round(times.reduce((a, b) => a + b, 0) / n) : null,
    median_ms: n
      ? (times[Math.floor((n - 1) / 2)]! + times[Math.floor(n / 2)]!) / 2
      : null,
    p90_ms: n ? times[Math.ceil(n * 0.9) - 1]! : null,
  };
}
export const percent = (v: number | null) =>
  v === null ? "暂无样本" : Math.round(v * 100) + "%";
