import { FSRSVersion } from "ts-fsrs";
import extra from "./conjugation-extra.json?raw";
import raw from "./conjugation-pos.json?raw";
import { active, booksOf, day, schedule, type Study } from "./study";
import { rows, names } from "./foundation";
import { initialPlan, upcoming } from "./assessment";
import {
  classify,
  exception,
  isVerb,
  normalize,
  table,
  type Base,
  type Form,
  type Kind,
} from "./inflection";
import {
  initial,
  type Training,
  type Config,
  type Q,
  type Attempt,
  type TrainingState,
} from "./conjugationSchema";
export const pos: Record<string, string[]> = JSON.parse(raw);
export const sources = [
  ...rows,
  ...(JSON.parse(extra) as Pick<
    (typeof rows)[number],
    "word" | "reading" | "meaning" | "id" | "sourceId" | "level" | "groups"
  >[]),
];
export type Entry = Base & {
  id: string;
  sourceId: string;
  level: string;
  meaning: string;
  books: string[];
  learned: boolean;
};
export const part = (k: Kind) =>
  isVerb(k) ? "动词" : k === "n" ? "名词" : "形容词";
export const formal = (m: Training) =>
  ["基线", "周测", "综合", "自定义测试"].includes(m);
export function catalog(s: Study) {
  const learned = new Set(active(s).map((r) => r.wordId));
  const privateWords = s.items.filter((i) => i.kind === "word" && !i.archived);
  const signature = (i: { word: string; reading: string; meaning: string }) =>
    JSON.stringify([i.word, i.reading, i.meaning]);
  const personal = new Map(
    privateWords.map((i) => [i.sourceId || signature(i), i]),
  );
  const entries: Entry[] = [];
  function add(
    id: string,
    sourceId: string,
    word: string,
    reading: string,
    meaning: string,
    level: string,
    books: string[],
    studied: boolean,
  ) {
    const tags = pos[sourceId] ?? [];
    const kind = s.conjugation?.overrides[id] ?? classify(tags, word);
    if (!kind || !reading) return;
    if (kind === "s" && !word.endsWith("する")) {
      word += "する";
      reading += "する";
    }
    entries.push({
      id,
      sourceId,
      word,
      reading,
      meaning,
      level,
      kind,
      books,
      learned: studied,
    });
  }
  for (const seed of sources) {
    const linked = personal.get(seed.sourceId) ?? personal.get(signature(seed));
    if (linked) personal.delete(linked.sourceId || signature(linked));
    add(
      seed.id,
      seed.sourceId,
      seed.word,
      seed.reading,
      seed.meaning,
      seed.level,
      [
        ...seed.groups.map((g) => names[g]!),
        ...(linked ? booksOf(linked) : []),
      ],
      learned.has(linked?.id ?? seed.id),
    );
  }
  for (const i of personal.values())
    add(
      i.id,
      i.sourceId,
      i.word,
      i.reading,
      i.meaning,
      i.level,
      booksOf(i),
      learned.has(i.id),
    );
  return entries;
}
export function scope(entries: Entry[], c: Config) {
  return entries.filter(
    (i) =>
      (!c.kind || c.kind === i.kind) &&
      (!c.pos || part(i.kind) === c.pos) &&
      (!c.level || c.level === i.level) &&
      (!c.book || i.books.includes(c.book)) &&
      (!c.learned || i.learned) &&
      (!c.tail || (i.kind === "g" && i.reading.endsWith(c.tail))) &&
      (!c.exception || exception(i)),
  );
}
export function nextSlot(s: Study, today: string) {
  const c = s.conjugation;
  const p = initialPlan(s.assessment?.start ?? c?.start ?? today);
  if (s.assessment) {
    p.enabled = s.assessment.enabled;
    p.weekly = s.assessment.weekly;
    p.full = s.assessment.full;
  }
  p.baseline = !!c?.through;
  p.through = c?.through ?? null;
  p.milestones = [0, 1, 2];
  return upcoming({ ...s, assessment: p }, today);
}
export function history(events: Attempt[]) {
  const cards = new Map<string, Attempt>(),
    rules = new Map<string, Attempt>(),
    seen = new Set<string>(),
    wrong = new Set<string>(),
    weak = new Set<string>(),
    tried = new Set<string>(),
    independent = new Set<string>();
  for (const e of events) {
    if (e.result === "跳过" || e.result === "待确认") continue;
    seen.add(e.entry_id);
    tried.add(e.question_id);
    if (!e.hint_used) independent.add(e.question_id);
    if (e.result !== "正确") {
      wrong.add(e.question_id);
      weak.add(e.rule_id);
    }
    if (e.after) cards.set(e.question_id, e);
    if (e.rule_due) rules.set(e.rule_id, e);
  }
  return { cards, rules, seen, wrong, weak, tried, independent };
}
export function todayWork(s: Study, now: Date) {
  const d = day(now, s.timezone),
    events = s.conjugation?.events ?? [],
    h = history(events);
  const today = events.filter(
    (e) => !e.assessment_id && day(e.practiced_at, s.timezone) === d,
  );
  return {
    count: today.length,
    ms: today.reduce((a, b) => a + b.elapsed_ms, 0),
    due: [...h.cards.values()].filter(
      (e) => e.next_due_at! <= now.toISOString(),
    ).length,
    rules: [...h.rules.values()].filter((e) => e.rule_due! <= now.toISOString())
      .length,
  };
}
const sentences: Record<string, [string, string]> = {
  行く: ["た形", "昨日、友達と映画館に（　）。"],
  食べる: ["ませんでした形", "昨日は朝ご飯を（　）。"],
  書く: ["て形", "ここに名前を（　）ください。"],
  読む: ["て形", "この本を（　）みてください。"],
  来る: ["ない形", "明日は学校に（　）でください。"],
  飲む: ["た形", "朝、コーヒーを（　）。"],
  静か: ["副词", "図書館では（　）してください。"],
  高い: ["过去", "昨日の気温は（　）。"],
  学生: ["礼貌过去", "去年まで私は（　）。"],
  いい: ["过去", "昨日は天気が（　）。"],
};
function make(
  i: Entry,
  f: Form,
  h: ReturnType<typeof history>,
  prompt: string,
): Q {
  const question_id = [i.id, f.rule, prompt ? "sentence" : "input"].join(":");
  return {
    entry_id: i.id,
    source_id: i.sourceId,
    word: i.word,
    reading: i.reading,
    kind: i.kind,
    meaning: i.meaning,
    rule_id: f.rule,
    category: f.category,
    level: i.level,
    title: f.title,
    question_id,
    answers: f.answers,
    short: f.short,
    note: f.note,
    prompt,
    seen_word: h.seen.has(i.id),
    transfer: h.weak.has(f.rule) && !h.seen.has(i.id),
  };
}
function shuffled<T>(rows: T[]) {
  const a = rows.slice();
  for (let n = a.length - 1; n > 0; n--) {
    const j = Math.floor(Math.random() * (n + 1));
    [a[j], a[n]] = [a[n]!, a[j]!];
  }
  return a;
}
/** 以规则（含类别、词尾、目标形式）分层，轮换已练与未练词。 */
export function generateRound(
  s: Study,
  mode: Training,
  cfg: Config,
  now: Date,
) {
  const c = s.conjugation ?? initial(),
    h = history(c.events),
    work = todayWork(s, now);
  let limit = mode === "周测" ? 20 : mode === "综合" ? 30 : cfg.count;
  if (mode === "每日") {
    limit -= work.count;
    if (limit <= 0 || work.ms >= cfg.minutes * 60000)
      throw Error("今日活用任务已完成，可选择专项练习。");
  }
  const candidates = scope(catalog(s), cfg);
  const groups = new Map<string, Q[]>(),
    urgent: Q[] = [],
    at = now.toISOString();
  for (const i of shuffled(candidates)) {
    const sentence = sentences[i.word];
    if (mode === "句子" && !sentence) continue;
    for (const f of table(i)) {
      if (
        (cfg.title && cfg.title !== f.title) ||
        (mode === "句子" && sentence?.[0] !== f.title) ||
        (cfg.weak && !h.weak.has(f.rule))
      )
        continue;
      const q = make(i, f, h, mode === "句子" ? sentence![1] : "");
      if (mode === "迁移" && !q.transfer) continue;
      const prior = h.cards.get(q.question_id);
      const r = h.rules.get(f.rule);
      if (
        mode === "错题" &&
        !prior &&
        !q.transfer &&
        !h.wrong.has(q.question_id)
      )
        continue;
      if (
        (prior && prior.next_due_at! <= at) ||
        (r && r.rule_due! <= at && (q.transfer || h.wrong.has(q.question_id)))
      )
        urgent.push(q);
      const list = groups.get(f.rule) ?? [];
      list.push(q);
      groups.set(f.rule, list);
    }
  }
  // 句子题沿用原语境复测，不能变成另一个输入题。
  if (mode === "错题" || mode === "每日") {
    for (const i of candidates) {
      const pair = sentences[i.word];
      if (!pair || (cfg.title && cfg.title !== pair[0])) continue;
      const f = table(i).find((f) => f.title === pair[0]);
      if (!f) continue;
      const q = make(i, f, h, pair[1]),
        old = h.cards.get(q.question_id);
      if (old && (old.next_due_at! <= at || mode === "错题")) urgent.push(q);
    }
  }
  const result: Q[] = [],
    used = new Set<string>(),
    ids = new Set<string>();
  function take(q: Q) {
    if (
      result.length >= limit ||
      used.has(q.question_id) ||
      (formal(mode) && ids.has(q.entry_id))
    )
      return;
    result.push(q);
    used.add(q.question_id);
    ids.add(q.entry_id);
  }
  if (formal(mode) && limit > 1) {
    // 有可比样本时，先保留同一规则的一对旧词与新词。
    const pair = shuffled([...groups.values()]).find(
      (a) => a.some((x) => x.seen_word) && a.some((x) => !x.seen_word),
    );
    if (pair) {
      take(pair.find((x) => x.seen_word)!);
      take(pair.find((x) => !x.seen_word)!);
    }
  }
  if (mode === "每日" || mode === "错题") {
    const due = (q: Q) =>
      h.cards.get(q.question_id)?.next_due_at ??
      h.rules.get(q.rule_id)?.rule_due ??
      "";
    const misses = new Map<string, number>();
    for (const e of c.events)
      if (e.result === "错误" || e.result === "不会")
        misses.set(e.question_id, (misses.get(e.question_id) ?? 0) + 1);
    const rank = (q: Q) =>
      Date.parse(due(q)) -
      Math.min(7, misses.get(q.question_id) ?? 0) * 3600000;
    urgent.sort(
      (a, b) => Number(a.transfer) - Number(b.transfer) || rank(a) - rank(b),
    );
    const paired = new Set<string>();
    for (const q of urgent) {
      if (mode === "每日" && result.length >= Math.ceil(limit * 0.8)) break;
      if (q.transfer && paired.has(q.rule_id)) continue;
      take(q);
      paired.add(q.rule_id);
      const other = groups
        .get(q.rule_id)
        ?.find((x) => x.transfer && !ids.has(x.entry_id));
      if (other && !q.transfer) take(other);
    }
    if (mode === "错题") {
      const old = [...h.cards.values()].sort((a, b) =>
        a.next_due_at!.localeCompare(b.next_due_at!),
      );
      for (const e of old) {
        const q = groups
          .get(e.rule_id)
          ?.find((x) => x.question_id === e.question_id);
        if (q) take(q);
      }
    }
  }
  const layers = shuffled([...groups.values()]);
  // 随机轮换词类，避免派生形式多的类别占满一套卷。
  const strata = new Map<Kind, Q[][]>();
  for (const layer of layers) {
    const k = layer[0]!.kind,
      list = strata.get(k) ?? [];
    list.push(layer);
    strata.set(k, list);
  }
  const ordered: Q[][] = [];
  for (
    let n = 0;
    n < Math.max(...[...strata.values()].map((v) => v.length));
    n++
  )
    for (const a of strata.values()) if (a[n]) ordered.push(a[n]!);
  for (let pass = 0; pass < limit && result.length < limit; pass++) {
    const before = result.length;
    for (const layer of ordered) {
      if (result.length >= limit) break;
      const valid = (q: Q) =>
        !used.has(q.question_id) && (!formal(mode) || !ids.has(q.entry_id));
      const q =
        layer.find(
          (x) =>
            valid(x) &&
            x.seen_word === (result.length % 2 === 0) &&
            !ids.has(x.entry_id),
        ) ??
        layer.find((x) => valid(x) && !ids.has(x.entry_id)) ??
        layer.find(valid);
      if (q) take(q);
    }
    if (before === result.length) break;
  }
  if (!result.length)
    throw Error("当前范围没有可用题目，请放宽筛选或先练习其他词。");
  if (formal(mode) && result.length > 2) return shuffled(result);
  return result;
}
export function start(s: Study, mode: Training, cfg: Config, now = new Date()) {
  const c = (s.conjugation ??= initial());
  if (c.session) throw Error("请先完成本轮");
  const questions = generateRound(s, mode, cfg, now);
  c.start ??= day(now, s.timezone);
  if (mode === "每日") c.settings = { ...cfg };
  c.session = {
    id: crypto.randomUUID(),
    started_at: now.toISOString(),
    mode,
    settings: { ...cfg },
    questions,
    index: 0,
    hint: false,
    feedback: false,
    elapsed: 0,
  };
}
export function grade(q: Q, input: string) {
  const a = normalize(input);
  return q.answers.some((x) => normalize(x) === a)
    ? "标准"
    : q.short.some((x) => normalize(x) === a)
      ? "口语缩约"
      : "";
}
export function advance(c: TrainingState) {
  const t = c.session!;
  t.index++;
  t.feedback = false;
  t.hint = false;
  t.elapsed = 0;
  if (t.index >= t.questions.length) c.session = null;
}
/** 真实错题独立使用原排程器。规则仅按到期的独立正确复测晋级。 */
export function submit(
  s: Study,
  input: string,
  action: "提交" | "不会" | "跳过" | "待确认",
  elapsed: number,
  now = new Date(),
) {
  const c = s.conjugation!,
    t = c.session!;
  if (t.feedback) throw Error("已回答");
  const q = t.questions[t.index]!,
    variant = grade(q, input);
  if (action === "提交" && !input.trim()) throw Error("请填写答案");
  const result = action === "提交" ? (variant ? "正确" : "错误") : action;
  const h = history(c.events),
    before = h.cards.get(q.question_id)?.after ?? null,
    prev = h.rules.get(q.rule_id);
  const scored = result !== "跳过" && result !== "待确认",
    failed = result === "错误" || result === "不会";
  const after =
    scored && (failed || before) && (!t.hint || failed)
      ? JSON.parse(
          JSON.stringify(
            schedule(before, s.retention, now)[failed ? 1 : 3].card,
          ),
        )
      : null;
  let step = prev?.step ?? 0,
    rule_due: string | null = null;
  if (failed) {
    step = 0;
    rule_due = now.toISOString();
  } else if (scored && !t.hint && prev && prev.rule_due! <= now.toISOString()) {
    step = Math.min(4, step + 1);
    rule_due = new Date(
      +now + [0, 1, 3, 7, 14][step]! * 86400000,
    ).toISOString();
  }
  const test = formal(t.mode);
  const event: Attempt = {
    ...q,
    event_id: crypto.randomUUID(),
    session_id: t.id,
    assessment_id: test ? t.id : null,
    mode: t.mode,
    user_answer: input,
    result,
    elapsed_ms: Math.round(elapsed + t.elapsed),
    hint_used: t.hint,
    first_independent: scored && !t.hint && !h.independent.has(q.question_id),
    retest: h.wrong.has(q.question_id),
    transfer: q.transfer && !h.seen.has(q.entry_id),
    practiced_at: now.toISOString(),
    next_due_at: after?.due ?? before?.due ?? null,
    after,
    rule_due,
    step,
    variant,
    algorithm: after ? FSRSVersion : null,
    retention: after ? s.retention : null,
  };
  c.events.push(event);
  if (test) {
    if (t.index + 1 === t.questions.length) {
      c.tests.push({
        id: t.id,
        mode: t.mode,
        settings: t.settings,
        started_at: t.started_at,
        finished_at: now.toISOString(),
        count: t.questions.length,
      });
      if (t.mode !== "自定义测试") c.through = day(now, s.timezone);
    }
    advance(c);
  } else {
    t.feedback = true;
    if (t.mode === "每日" && todayWork(s, now).ms >= t.settings.minutes * 60000)
      t.questions.length = t.index + 1;
  }
  return event;
}
