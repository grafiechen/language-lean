import { card } from "./cardSchema";
import { conjugationSchema } from "./conjugationSchema";
import { memorySettings } from "./memorySettings";
import {
  createEmptyCard,
  fsrs,
  FSRSVersion,
  generatorParameters,
  type Card,
  type Grade,
} from "ts-fsrs";
import { z } from "zod";
export const playbackSpeeds = [0.6, 0.8, 1, 1.2, 1.5, 2, 3] as const;
import { assessmentSchema as stageSchema } from "./assessmentSchema";
import Papa from "papaparse";
import { splitSentence, cloze } from "./puzzle";
import { assessmentSchema } from "./pronunciation";
export const modes = {
  meaning: "词义",
  kana: "假名辨义",
  reading: "读音",
  listening: "听辨",
  recall: "主动表达",
  translate: "日译中",
  compose: "中译日",
  audio: "听句",
  shadow: "影子跟读",
  puzzle: "句子拼接",
  cloze: "句子填空",
};
export type Mode = keyof typeof modes;
export const choices = Object.keys(modes) as Mode[];
/** 产出型专项从首次练习起独立调度，不占常规词句的新学名额。 */
export const exerciseMode = (m: Mode) =>
  m === "puzzle" || m === "cloze" || m === "shadow";
const mode = z.enum(choices),
  difficulty = z.enum(["basic", "standard", "advanced"]),
  id = z.uuid(),
  time = z.iso.datetime(),
  text = z.string().max(4000);
const aiSplit = z
  .object({
    model: text.min(1),
    promptVersion: z.literal("ja-split-1"),
    parts: z
      .array(
        z.object({
          text: text.min(1),
          role: text.min(1),
          difficulty,
          start: z.int().nonnegative(),
          end: z.int().positive(),
        }),
      )
      .min(2)
      .max(40),
  })
  .refine((v) =>
    v.parts.every(
      (p, n) =>
        p.start === (v.parts[n - 1]?.end ?? 0) &&
        p.end === p.start + p.text.length &&
        !p.text.includes("｜"),
    ),
  );
export type AiSplit = z.infer<typeof aiSplit>;
export const item = z
  .object({
    resetHistory: z.array(id).optional(),
    id,
    deck: text.min(1),
    also: z.array(text.min(1)).optional(),
    disabledModes: z.array(mode).optional(),
    kind: z.enum(["word", "sentence"]),
    word: text.trim().min(1),
    reading: text,
    meaning: text.trim(),
    example: text,
    notes: text,
    source: text,
    sourceId: text,
    level: text,
    tags: text,
    archived: z.boolean(),
    segmentation: text.optional(),
    aiSplit: aiSplit.optional(),
    basicSplit: text.optional(),
    advancedSplit: text.optional(),
  })
  .refine((i) => i.kind === "sentence" || !!i.meaning, "单词需要填写释义");
export type Item = z.infer<typeof item>;
const bookRef = z.object({
  key: z.string().min(1).max(4010),
  name: text.min(1),
});
const shadowAttempt = z.object({
  transcript: text,
  corrected: text,
  reading: text,
  contentScore: z.int().min(0).max(100).nullable(),
  difference: text,
  speed: z.number(),
  pronunciation: assessmentSchema.optional(),
  source: z.enum(["browser", "input", "self"]),
  at: time,
});
export type ShadowAttempt = z.infer<typeof shadowAttempt>;
/** 只记录页面确实观察到的动作。旧评分和旧草稿不补计数。 */
export const observation = z.object({
  presentedAt: time,
  firstInputAt: time.nullable(),
  firstInputMs: z.int().nonnegative().nullable(),
  revealedAt: time.nullable(),
  revealMs: z.int().nonnegative().nullable(),
  audioStarts: z.int().nonnegative(),
  audioEnds: z.int().nonnegative(),
  audioMs: z.int().nonnegative(),
  lastAudioEndMs: z.int().nonnegative().nullable(),
  exampleStarts: z.int().nonnegative(),
  interrupted: z.boolean(),
  paused: z.boolean(),
  previewed: z.boolean(),
  hintCount: z.int().nonnegative(),
});
export type Observation = z.infer<typeof observation>;
export function newObservation(): Observation {
  return {
    presentedAt: new Date().toISOString(),
    firstInputAt: null,
    firstInputMs: null,
    revealedAt: null,
    revealMs: null,
    audioStarts: 0,
    audioEnds: 0,
    audioMs: 0,
    lastAudioEndMs: null,
    exampleStarts: 0,
    interrupted: false,
    paused: false,
    previewed: false,
    hintCount: 0,
  };
}
export const zones = [
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Taipei",
  "Asia/Hong_Kong",
  "Asia/Seoul",
  "UTC",
] as const;
export const zoneSchema = z.enum(zones);
const log = z.object({
  observation: observation.optional(),
  shadowAttempts: z.array(shadowAttempt).optional(),
  booksAtReview: z.array(bookRef).optional(),
  progressEpoch: id.optional(),
  retraining: z.literal(true).optional(),
  eventId: id,
  sessionId: id,
  wordId: id,
  mode,
  reviewedAt: time,
  rating: z.int().min(1).max(4),
  response: text.nullable(),
  correctAnswer: text,
  errorType: text,
  assembly: z
    .object({
      source: z.enum(["manual", "intl", "ai"]),
      aiSplit: aiSplit.optional(),
      presented: z.array(z.int().nonnegative()).optional(),
      exact: z.boolean().optional(),
      version: z.literal(1),
      difficulty: difficulty.optional(),
      parts: z.array(text),
      order: z.array(z.int()),
      hints: z.int().nonnegative(),
    })
    .optional(),
  durationMs: z.int().nonnegative(),
  before: card.nullable(),
  after: card,
  algorithm: text,
  retention: z.number().min(0.7).max(0.97),
});
const schema = z.object({
  conjugation: conjugationSchema.optional(),
  assessment: stageSchema.optional(),
  schemaVersion: z.literal("mobile-1"),
  timezone: zoneSchema,
  decks: z.array(text.min(1)),
  bookRefs: z.array(bookRef).optional(),
  items: z.array(item),
  reviews: z.array(log),
  // 旧教材事件只作原样备份和同步，不再产生任务或修改 FSRS。
  materials: z.array(z.looseObject({ eventId: id })).optional(),
  undos: z.array(
    z.object({ eventId: id, target: id, at: time, resetId: id.optional() }),
  ),
  // 旧快照保留原字段供旧客户端读取。新版只按四项独立额度排队。
  limit: z.int().min(0).max(500),
  lookup: z.object({ key: text.min(1), auto: z.boolean() }).optional(),
  memory: memorySettings.optional(),
  backlog: z.enum(["normal", "half", "pause"]).optional(),
  quotas: z
    .object({
      words: z.int().min(0).max(500),
      wordCards: z.int().min(0).max(500),
      sentences: z.int().min(0).max(500),
      sentenceCards: z.int().min(0).max(500),
    })
    .default(() => ({ ...defaultQuotas })),
  retention: z.number().min(0.7).max(0.97),
  speed: z.literal(playbackSpeeds),
  session: z
    .object({
      retraining: z.literal(true).optional(),
      id,
      mode,
      queue: z.array(id),
      queuedModes: z.array(mode).optional(),
      recommended: z.literal(true).optional(),
      total: z.int().nonnegative(),
      skipped: z.int().nonnegative(),
      difficulty: difficulty.optional(),
      paused: z
        .object({
          itemId: id,
          original: text,
          observation: observation.optional(),
          shown: z.boolean(),
          response: text,
          recognized: text.optional(),
          shadowAttempts: z.array(shadowAttempt).optional(),
          pronunciation: assessmentSchema.optional(),
          errorType: text,
          picked: z.array(z.int().nonnegative()).max(4000),
          hints: z.int().nonnegative(),
          elapsed: z.int().nonnegative(),
          preview: z.boolean(),
          prepared: z.boolean(),
          split: text.optional(),
        })
        .optional(),
    })
    .nullable(),
});
export const defaultQuotas = {
  words: 30,
  wordCards: 60,
  sentences: 5,
  sentenceCards: 10,
};
export type Study = z.infer<typeof schema>;
export function fresh(): Study {
  return {
    schemaVersion: "mobile-1",
    timezone: "Asia/Tokyo",
    decks: ["我的词书"],
    items: [],
    reviews: [],
    undos: [],
    session: null,
    limit: 20,
    quotas: { ...defaultQuotas },
    retention: 0.9,
    speed: 1,
  };
}
/** 当前支持的地区均按固定 UTC 偏移处理现代学习日期。 */
export const day = (
  at: string | Date = new Date(),
  zone: string = "Asia/Tokyo",
) => {
  const hours =
    zone === "UTC" ? 0 : zone === "Asia/Tokyo" || zone === "Asia/Seoul" ? 9 : 8;
  return new Date(+new Date(at) + hours * 3600000).toISOString().slice(0, 10);
};
export const wordModes: readonly Mode[] = [
  "kana",
  "meaning",
  "reading",
  "listening",
  "recall",
];
/** 按东京日期统计当前有效的四档自评及未来到期的模式卡，不估算未来新增评分。 */
export function studyTrend(s: Study, now = new Date()) {
  const logs = active(s),
    today = day(now, s.timezone);
  const latest = new Map(logs.map((r) => [r.wordId + ":" + r.mode, r]));
  const items = new Map(s.items.map((i) => [i.id, i]));
  const future = new Map<string, number>();
  for (const r of latest.values()) {
    const i = items.get(r.wordId);
    if (!i || !eligible(i, r.mode)) continue;
    const date = day(r.after.due, s.timezone);
    const key = date < today ? today : date;
    future.set(key, (future.get(key) ?? 0) + 1);
  }
  return Array.from({ length: 7 }, (_, n) => {
    const past = day(new Date(+now - n * 86400000), s.timezone),
      next = day(new Date(+now + n * 86400000), s.timezone);
    const rows = logs.filter((r) => day(r.reviewedAt, s.timezone) === past);
    return {
      past,
      next,
      count: rows.length,
      remembered: rows.filter((r) => r.rating >= 3).length,
      due: future.get(next) ?? 0,
    };
  });
}
/** 同一词条只增加词书引用，保留原 ID 和评分。 */
export const booksOf = (i: Item) => [...new Set([i.deck, ...(i.also ?? [])])];
/** 旧书使用可重现的键，确保两台离线设备首次升级时识别同一本书。 */
export function bookIdentity(s: Study, name: string) {
  return (
    s.bookRefs?.find((b) => b.name === name) ?? { name, key: "legacy/" + name }
  );
}
/** 沿用旧书身份，改名保留键；同名重新创建使用新 UUID。 */
export function updateBookRefs(
  s: Study,
  previous: Study,
  rename?: { from: string; to: string },
) {
  const existing = new Map(
    previous.decks.map((d) => [d, bookIdentity(previous, d).key]),
  );
  s.bookRefs = s.decks.map((name) => {
    const original = rename?.to === name ? rename.from : name;
    return { name, key: existing.get(original) ?? crypto.randomUUID() };
  });
}
export function remapBook(
  i: Item,
  from: string,
  to: string | undefined,
  fallback: string,
) {
  const names = booksOf(i).flatMap((d) =>
    d === from ? (to ? [to] : []) : [d],
  );
  i.deck = names[0] ?? fallback;
  i.also = [...new Set(names)].filter((d) => d !== i.deck);
}
export const eligible = (i: Item, m: Mode) =>
  !!i.meaning &&
  !i.archived &&
  !i.disabledModes?.includes(m) &&
  (i.kind === "word") === wordModes.includes(m) &&
  (m !== "cloze" || !!cloze(i.word, i.segmentation)) &&
  (m !== "reading" || !!i.reading.trim()) &&
  (m !== "kana" || /^[ぁ-ゖァ-ヺー・\s]+$/u.test(i.reading.trim()));
/** 每次重置划分新的学习周期。旧记录只保留在历史中，迟到的离线记录也不复活。 */
export function resetProgress(s: Study, ids: Set<string>) {
  if (s.session?.queue.some((k) => ids.has(k))) throw Error("请先结束相关练习");
  const token = crypto.randomUUID();
  for (const i of s.items)
    if (ids.has(i.id)) (i.resetHistory ??= []).push(token);
  if (s.session && !s.session.queue.length) s.session = null;
  retireOldReviews(s);
}
function retireOldReviews(s: Study) {
  const epochs = new Map(s.items.map((i) => [i.id, i.resetHistory?.at(-1)]));
  const removed = new Set(s.undos.map((u) => u.target));
  const at = new Date().toISOString();
  for (const r of s.reviews) {
    const resetId = epochs.get(r.wordId);
    if (resetId && resetId !== r.progressEpoch && !removed.has(r.eventId))
      s.undos.push({
        eventId: crypto.randomUUID(),
        target: r.eventId,
        at,
        resetId,
      });
  }
}
/** 按实际答题时间排序，保留原始事件顺序用于服务端追加校验。 */
export function active(s: Study) {
  const removed = new Set(s.undos.map((u) => u.target));
  return s.reviews
    .filter((r) => !removed.has(r.eventId))
    .sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt));
}
/** 只读有效事件，按实际答题时间去重。跨设备重复首评仍只算一个方向。 */
export function dailyUsage(
  history: Study["reviews"],
  now = new Date(),
  zone: string = "Asia/Tokyo",
) {
  const date = day(now, zone);
  const first = new Map<string, string>(),
    cards = new Set<string>();
  const used = { words: 0, wordCards: 0, sentences: 0, sentenceCards: 0 };
  const exercises = new Map<Mode, { ids: Set<string>; attempts: number }>();
  let reviews = 0,
    success = 0,
    events = 0,
    responseMs = 0;
  for (const r of history) {
    const key = r.wordId + ":" + r.mode;
    const isNew = !cards.has(key) && !r.before;
    const word = wordModes.includes(r.mode);
    if (day(r.reviewedAt, zone) === date) {
      events++;
      if (exerciseMode(r.mode)) {
        const group = exercises.get(r.mode) ?? { ids: new Set<string>(), attempts: 0 };
        group.ids.add(r.wordId);
        group.attempts++;
        exercises.set(r.mode, group);
      }
      responseMs += r.durationMs;
      if (r.rating >= 3) success++;
      if (isNew && !r.retraining) {
        if (!first.has(r.wordId)) used[word ? "words" : "sentences"]++;
        used[word ? "wordCards" : "sentenceCards"]++;
      } else if (!isNew) reviews++;
    }
    if (!first.has(r.wordId)) first.set(r.wordId, r.reviewedAt);
    cards.add(key);
  }
  return {
    first,
    cards,
    used,
    exercises: Array.from(exercises, ([mode, group]) => ({
      mode,
      sentences: group.ids.size,
      attempts: group.attempts,
    })),
    reviews,
    events,
    responseMs,
    success,
    date,
    now,
  };
}
/** 每次排队单独预留额度，跳过不记账。已激活方向始终允许复习。 */
export function canActivate(i: Item, m: Mode) {
  return m !== "reading" || !/^[ぁ-ゖァ-ヺー・\s]+$/u.test(i.word.trim());
}
/** 积压定义为有效卡片的到期日早于今天。仅限新卡，按原始全库判断。 */
export function overdue(s: Study, history: Study["reviews"], now: Date) {
  const items = new Map(s.items.map((i) => [i.id, i]));
  const latest = new Map(history.map((r) => [r.wordId + ":" + r.mode, r]));
  const date = day(now, s.timezone);
  return [...latest.values()].filter((r) => {
    const i = items.get(r.wordId);
    return i && eligible(i, r.mode) && day(r.after.due, s.timezone) < date;
  }).length;
}
function admission(s: Study, usage: ReturnType<typeof dailyUsage>, global = s) {
  const limits = s.quotas ?? defaultQuotas,
    used = { ...usage.used };
  const factor =
    s.backlog &&
    s.backlog !== "normal" &&
    overdue(global, active(global), usage.now)
      ? s.backlog === "pause"
        ? 0
        : 0.5
      : 1;
  const pending = new Set<string>(),
    directions = new Set<string>();
  return (id: string, m: Mode) => {
    if (exerciseMode(m)) return true;
    const key = id + ":" + m;
    if (usage.cards.has(key) || directions.has(key)) return true;
    const word = wordModes.includes(m),
      items = word ? "words" : "sentences",
      cards = word ? "wordCards" : "sentenceCards";
    const fresh = !usage.first.has(id) && !pending.has(id);
    if (
      used[cards] >= Math.floor(limits[cards] * factor) ||
      (fresh && used[items] >= Math.floor(limits[items] * factor))
    )
      return false;
    if (fresh) {
      pending.add(id);
      used[items]++;
    }
    directions.add(key);
    used[cards]++;
    return true;
  };
}

/** 推荐轮优先到期，再补听辨和假名。约每五张给较早学过的词补一个其他方向。 */
export function recommendedWords(
  s: Study,
  ordered: Item[],
  history: Study["reviews"],
  now: Date,
  size: number,
) {
  const usage = dailyUsage(history, now, s.timezone),
    take = admission(s, usage);
  const items = ordered.filter((i) => i.kind === "word" && !i.archived);
  const byId = new Map(items.map((i) => [i.id, i]));
  const latest = new Map(history.map((r) => [r.wordId + ":" + r.mode, r]));
  const tasks: { item: Item; mode: Mode }[] = [];
  for (const r of [...latest.values()]
    .filter((r) => Date.parse(r.after.due) <= +now)
    .sort((a, b) => a.after.due.localeCompare(b.after.due))) {
    const item = byId.get(r.wordId);
    if (item && eligible(item, r.mode)) tasks.push({ item, mode: r.mode });
    if (tasks.length >= size) return tasks;
  }
  const done = new Set(tasks.map((t) => t.item.id));
  const known = items
    .filter((i) => usage.first.has(i.id))
    .sort((a, b) =>
      usage.first.get(a.id)!.localeCompare(usage.first.get(b.id)!),
    );
  const remaining = (i: Item, m: Mode) =>
    eligible(i, m) && canActivate(i, m) && !usage.cards.has(i.id + ":" + m);
  const priority: Mode[] = ["listening", "kana"],
    later: Mode[] = ["recall", "reading", "meaning"];
  const primary = [...known, ...items.filter((i) => !usage.first.has(i.id))];
  const delayed = known.filter(
    (i) =>
      day(usage.first.get(i.id)!, s.timezone) < usage.date &&
      !priority.some((m) => remaining(i, m)),
  );
  function* stream(list: Item[], modes: Mode[]) {
    for (const item of list) {
      const mode = modes.find((m) => remaining(item, m));
      if (mode) yield { item, mode };
    }
  }
  const main = stream(primary, priority),
    supplement = stream(delayed, later);
  let n = usage.used.wordCards;
  while (tasks.length < size) {
    const preferExtra =
      (n + 1) % 5 === 0 ||
      ((s.quotas ?? defaultQuotas).wordCards < 5 &&
        Math.floor(Date.parse(usage.date) / 86400000) % 5 === 0);
    const next = preferExtra ? supplement.next() : main.next();
    const candidate = next.done
      ? preferExtra
        ? main.next()
        : supplement.next()
      : next;
    if (candidate.done) break;
    const { item, mode } = candidate.value;
    if (done.has(item.id) || !take(item.id, mode)) continue;
    tasks.push({ item, mode });
    done.add(item.id);
    n++;
  }
  return tasks;
}
/** 每个知识点按模式独立调度。只为实际评分的卡片保存状态。 */
export function plan(
  s: Study,
  m: Mode,
  deck = "",
  now = new Date(),
  history = active(s),
  usage = dailyUsage(history, now, s.timezone),
  global = s,
) {
  const last = new Map(
    history.filter((r) => r.mode === m).map((r) => [r.wordId, r]),
  );
  const items = s.items.filter(
    (i) =>
      eligible(i, m) &&
      (last.has(i.id) || canActivate(i, m)) &&
      (!deck || booksOf(i).includes(deck)),
  );
  const due = items
    .filter(
      (i) => last.has(i.id) && Date.parse(last.get(i.id)!.after.due) <= +now,
    )
    .sort((a, b) =>
      last.get(a.id)!.after.due.localeCompare(last.get(b.id)!.after.due),
    );
  // 最近一次有效评分决定是否需要强化，按上次练习时间先后轮换。
  const weak = (rating: number) =>
    items
      .filter((i) => last.get(i.id)?.rating === rating)
      .sort((a, b) =>
        last.get(a.id)!.reviewedAt.localeCompare(last.get(b.id)!.reviewedAt),
      );
  const take = admission(s, usage, global);
  let nextDue: string | undefined;
  for (const i of items) {
    const at = last.get(i.id)?.after.due;
    if (at && Date.parse(at) > +now && (!nextDue || at < nextDue)) nextDue = at;
  }
  return {
    due,
    practiceItems: items,
    forgotten: weak(1),
    difficult: weak(2),
    nextDue,
    unseen: items.filter((i) => !last.has(i.id)).length,
    newItems: items.filter((i) => !last.has(i.id) && take(i.id, m)),
  };
}
export function begin(s: Study, m: Mode, items: Item[], retraining = false) {
  const take = admission(s, dailyUsage(active(s), new Date(), s.timezone));
  const allowed = items.filter(
    (i) =>
      (canActivate(i, m) ||
        s.reviews.some((r) => r.wordId === i.id && r.mode === m)) &&
      (retraining || take(i.id, m)),
  );
  if (items.length && !allowed.length)
    throw Error("已达今日新学上限，仍可复习已学卡片");
  openSession(s, m, allowed);
  if (retraining) s.session!.retraining = true;
}
function openSession(s: Study, m: Mode, items: Item[]) {
  if (s.session?.queue.length) throw Error("请先继续或结束上轮学习");
  s.session = {
    id: crypto.randomUUID(),
    mode: m,
    total: items.length,
    queue: items.map((i) => i.id),
    skipped: 0,
  };
}
/** 固定本轮范围，同一词条在不同模式下各有独立的进度。 */
export function beginMixed(
  s: Study,
  tasks: { item: Item; mode: Mode }[],
  retraining = false,
) {
  if (!tasks.length) throw Error("当前没有可复习的内容");
  const take = admission(s, dailyUsage(active(s), new Date(), s.timezone));
  const seen = new Set(active(s).map((r) => r.wordId + ":" + r.mode));
  tasks = tasks.filter(
    (t) =>
      (canActivate(t.item, t.mode) || seen.has(t.item.id + ":" + t.mode)) &&
      (retraining || take(t.item.id, t.mode)),
  );
  if (!tasks.length) throw Error("已达今日新学上限，仍可复习已学卡片");
  openSession(
    s,
    tasks[0]!.mode,
    tasks.map((t) => t.item),
  );
  s.session!.queuedModes = tasks.map((t) => t.mode);
  if (retraining) s.session!.retraining = true;
}
/** 评分和跳过共用同一队列推进逻辑。 */
export function advance(session: NonNullable<Study["session"]>) {
  session.queue.shift();
  session.queuedModes?.shift();
  session.mode = session.queuedModes?.[0] ?? session.mode;
  delete session.paused;
}
/** 预览和正式评分共用参数，预览不创建学习事件。 */
export function schedule(
  before: Study["reviews"][number]["before"],
  retention: number,
  now: Date,
) {
  const input: Card = before
    ? {
        ...before,
        due: new Date(before.due),
        last_review: before.last_review
          ? new Date(before.last_review)
          : undefined,
      }
    : createEmptyCard(now);
  return fsrs({ request_retention: retention, enable_fuzz: false }).repeat(
    input,
    now,
  );
}
export function forecast(s: Study, now = new Date()) {
  const session = s.session;
  if (!session?.queue.length) return [];
  const before =
    active(s)
      .reverse()
      .find((r) => r.mode === session.mode && r.wordId === session.queue[0])
      ?.after ?? null;
  const results = schedule(before, s.retention, now);
  return ([1, 2, 3, 4] as const).map((g) => results[g].card.due);
}
/** 保存前核对题目，避免双击跨题。口头自评不伪造转录。 */
export function rate(
  s: Study,
  wordId: string,
  grade: Grade,
  response: string,
  durationMs: number,
  errorType = "",
  now = new Date(),
  eventId = crypto.randomUUID(),
) {
  if (s.reviews.some((r) => r.eventId === eventId)) return;
  const session = s.session,
    i = s.items.find((i) => i.id === wordId);
  if (
    !session ||
    session.queue[0] !== wordId ||
    !i ||
    !eligible(i, session.mode)
  )
    throw Error("题目已变动，请刷新");
  const m = session.mode,
    before =
      active(s)
        .reverse()
        .find((r) => r.wordId === wordId && r.mode === m)?.after ?? null;
  // 恢复旧队列、跨日和其他设备合并后，提交时仍以实际答题日为准。
  if (
    !before &&
    !session.retraining &&
    !admission(s, dailyUsage(active(s), now, s.timezone))(wordId, m)
  )
    throw Error("已达今日新学上限，可跳过此卡或结束本轮继续复习");
  const result = schedule(before, s.retention, now)[grade];
  s.reviews.push(
    log.parse({
      eventId,
      sessionId: session.id,
      booksAtReview: booksOf(i).map((name) => bookIdentity(s, name)),
      ...(i.resetHistory?.length
        ? { progressEpoch: i.resetHistory.at(-1) }
        : {}),
      ...(session.retraining || exerciseMode(m) ? { retraining: true } : {}),
      wordId,
      mode: m,
      reviewedAt: now.toISOString(),
      rating: grade,
      response: response.trim() || null,
      correctAnswer: answer(i, m),
      durationMs,
      errorType,
      before,
      after: JSON.parse(JSON.stringify(result.card)),
      algorithm: FSRSVersion,
      retention: s.retention,
    }),
  );
  advance(session);
}
export function answer(i: Item, m: Mode) {
  if (m === "cloze") return cloze(i.word, i.segmentation)?.answer ?? i.word;
  if (
    m === "recall" &&
    i.tags === "语法接续" &&
    i.source === "内置专项练习" &&
    i.notes
  )
    return i.notes.split("\n")[0]!;
  return m === "reading"
    ? i.reading
    : ["compose", "recall", "shadow", "puzzle"].includes(m)
      ? i.word
      : i.meaning;
}
export function undo(s: Study) {
  const last = active(s)
    .filter((r) => r.sessionId === s.session?.id)
    .at(-1);
  if (!last || !s.session) return;
  if (!s.items.some((i) => i.id === last.wordId && eligible(i, last.mode)))
    throw Error("请先恢复关联词句或补全读音");
  s.undos.push({
    eventId: crypto.randomUUID(),
    target: last.eventId,
    at: new Date().toISOString(),
  });
  s.session.queue.unshift(last.wordId);
  s.session.queuedModes?.unshift(last.mode);
  s.session.mode = last.mode;
  delete s.session.paused;
}
/** 预览期间只创建候选项，不能改动现有 UUID、义项和历史。 */
export function preview(raw: string, s: Study, deck: string) {
  let rows: unknown[];
  if (raw.trim().startsWith("[")) rows = JSON.parse(raw);
  else {
    const csv = Papa.parse(raw.trim(), {
      header: true,
      skipEmptyLines: "greedy",
    });
    if (csv.errors.length)
      throw Error("CSV 格式错误：" + csv.errors[0]!.message);
    rows = csv.data;
  }
  const accepted: Item[] = [],
    errors: string[] = [];
  const key = (i: Item) =>
    JSON.stringify(
      [i.kind, i.word, i.reading, i.meaning].map((v) =>
        v.normalize("NFKC").trim(),
      ),
    );
  const ids = new Map(s.items.map((i) => [i.id, key(i)])),
    keys = new Set(s.items.map(key));
  for (const [n, row] of rows.entries()) {
    const r = row as Partial<Item> & { modes?: unknown };
    const result = item.safeParse({
      kind: "word",
      meaning: "",
      deck,
      reading: "",
      example: "",
      notes: "",
      source: "个人导入",
      sourceId: "",
      level: "",
      tags: "",
      ...r,
      id: r?.id || crypto.randomUUID(),
      archived: false,
    });
    if (!result.success || r.resetHistory !== undefined) {
      errors.push("第 " + (n + 1) + " 条无效，请检查 UUID、word 和 meaning");
      continue;
    }
    const i = result.data;
    if (r.modes !== undefined) {
      const requested = z.array(mode).nonempty().safeParse(r.modes);
      if (
        !requested.success ||
        r.disabledModes !== undefined ||
        requested.data.some(
          (m) => !eligible({ ...i, meaning: i.meaning || "待补" }, m),
        )
      ) {
        errors.push(
          "第 " + (n + 1) + " 条模式无效，请核对 kind、modes 和假名读音",
        );
        continue;
      }
      i.disabledModes = choices.filter((m) => !requested.data.includes(m));
    }
    if (i.meaning && !choices.some((m) => eligible(i, m))) {
      errors.push("第 " + (n + 1) + " 条没有可用练习模式");
      continue;
    }
    if (
      [i.segmentation, i.basicSplit, i.advancedSplit].some(
        (s) => s && !splitSentence(i.word, s).length,
      )
    ) {
      errors.push("第 " + (n + 1) + " 条词块无法还原原句");
      continue;
    }
    if (ids.has(i.id) && ids.get(i.id) !== key(i)) {
      errors.push("第 " + (n + 1) + " 条 UUID 冲突，未覆盖原词句");
      continue;
    }
    if (ids.has(i.id) || keys.has(key(i))) {
      errors.push("第 " + (n + 1) + " 条已存在：" + i.word);
      continue;
    }
    ids.set(i.id, key(i));
    keys.add(key(i));
    accepted.push(i);
  }
  return { accepted, errors };
}
/** 校验引用和事件唯一性，拒绝混用其他版本备份。 */
export function restore(value: unknown) {
  const s = schema.parse(value),
    ids = new Set(s.items.map((i) => i.id)),
    events = new Set(s.reviews.map((r) => r.eventId));
  const legacyIds = (s.materials ?? []).map((e) => e.eventId);
  if (
    new Set(s.decks).size !== s.decks.length ||
    (s.bookRefs &&
      (new Set(s.bookRefs.map((b) => b.key)).size !== s.bookRefs.length ||
        new Set(s.bookRefs.map((b) => b.name)).size !== s.bookRefs.length ||
        s.bookRefs.some((b) => !s.decks.includes(b.name))))
  )
    throw Error("词书身份重复或引用不存在");
  const epochs = new Map(s.items.map((i) => [i.id, i.resetHistory?.at(-1)]));
  const invalidated = new Set(s.undos.map((u) => u.target));
  if (
    s.items.some(
      (i) =>
        i.resetHistory &&
        new Set(i.resetHistory).size !== i.resetHistory.length,
    ) ||
    s.reviews.some(
      (r) =>
        !invalidated.has(r.eventId) && epochs.get(r.wordId) !== r.progressEpoch,
    ) ||
    new Set([...legacyIds, ...events, ...s.undos.map((u) => u.eventId)])
      .size !==
      legacyIds.length + s.reviews.length + s.undos.length ||
    !s.decks.length ||
    ids.size !== s.items.length ||
    s.items.some((i) => booksOf(i).some((d) => !s.decks.includes(d))) ||
    events.size !== s.reviews.length ||
    new Set([...events, ...s.undos.map((u) => u.eventId)]).size !==
      events.size + s.undos.length ||
    s.reviews.some((r) => !ids.has(r.wordId)) ||
    s.undos.some((u) => !events.has(u.target)) ||
    (s.session?.queuedModes &&
      (s.session.queuedModes.length !== s.session.queue.length ||
        (s.session.queue.length &&
          s.session.queuedModes[0] !== s.session.mode))) ||
    s.session?.queue.some(
      (k, n) =>
        !s.items.some(
          (i) =>
            i.id === k &&
            eligible(i, s.session!.queuedModes?.[n] ?? s.session!.mode),
        ),
    )
  )
    throw Error("备份存在重复或缺失引用");
  return s;
}
/** 完整备份覆盖前保留所有已知的重置边界，包括尚未评分的新词。 */
export function preservesEpochs(current: Study, next: Study) {
  const histories = new Map(next.items.map((i) => [i.id, i.resetHistory]));
  return current.items.every(
    (i) =>
      !i.resetHistory ||
      i.resetHistory.every((v, n) => histories.get(i.id)?.[n] === v),
  );
}
/** 只统计本次导出范围内的有效评分，保留撤销事件供增量恢复。 */
function sessionStats(reviews: Study["reviews"], removed: Set<string>) {
  const groups = new Map<string, Study["reviews"]>();
  for (const review of reviews) {
    if (removed.has(review.eventId)) continue;
    const group = groups.get(review.sessionId) ?? [];
    group.push(review);
    groups.set(review.sessionId, group);
  }
  return Array.from(groups, ([sessionId, rows]) => ({
    sessionId,
    modes: [...new Set(rows.map((r) => r.mode))],
    events: rows.length,
    items: new Set(rows.map((r) => r.wordId)).size,
    forgotten: rows.filter((r) => r.rating === 1).length,
    difficult: rows.filter((r) => r.rating === 2).length,
    responseMs: rows.reduce((sum, r) => sum + r.durationMs, 0),
    shadowAttempts: rows.reduce(
      (sum, r) => sum + (r.shadowAttempts?.length ?? 0),
      0,
    ),
  }));
}

export function report(
  s: Study,
  from: string,
  to: string,
  sessionId?: string,
  selected?: Set<string>,
) {
  const reviews = s.reviews.filter(
    (r) =>
      (!selected || selected.has(r.eventId)) &&
      (!from || day(r.reviewedAt, s.timezone) >= from) &&
      (!to || day(r.reviewedAt, s.timezone) <= to) &&
      (!sessionId || r.sessionId === sessionId),
  );
  const ids = new Set(reviews.map((r) => r.wordId));
  const eventIds = new Set(reviews.map((r) => r.eventId));
  const undos = s.undos.filter(
    (u) =>
      eventIds.has(u.target) ||
      (!selected &&
        !sessionId &&
        day(u.at, s.timezone) >= from &&
        day(u.at, s.timezone) <= to),
  );
  return {
    schemaVersion: "report-1",
    timezone: s.timezone,
    sessionStats: sessionStats(reviews, new Set(undos.map((u) => u.target))),
    parameters: generatorParameters({
      request_retention: s.retention,
      enable_fuzz: false,
    }),
    items: s.items.filter((i) => ids.has(i.id)),
    reviews,
    undos,
  };
}

/** 增量导入只追加从未出现过的事件。同 ID 不同内容时拒绝整批，防止覆写原历史。 */
export function mergeReport(current: Study, value: unknown) {
  const input = z
    .object({
      schemaVersion: z.literal("report-1"),
      timezone: zoneSchema,
      items: schema.shape.items,
      reviews: schema.shape.reviews,
      materials: schema.shape.materials,
      undos: schema.shape.undos,
    })
    .parse(value);
  // 合并期间新周期已就位，旧评分要等追加失效记录后再做引用校验。
  const s = schema.parse(current);
  const existing = new Map(s.items.map((i) => [i.id, i]));
  for (const i of input.items) {
    const old = existing.get(i.id);
    if (
      old &&
      (i.kind !== old.kind ||
        i.word !== old.word ||
        i.reading !== old.reading ||
        i.meaning !== old.meaning)
    )
      throw Error("同一 UUID 对应不同词句");
    if (old && i.resetHistory?.length) {
      const prior = old.resetHistory ?? [];
      if (i.resetHistory.some((v, n) => n < prior.length && prior[n] !== v))
        throw Error("重置版本冲突");
      if (i.resetHistory.length > prior.length) {
        if (s.session?.queue.includes(i.id)) throw Error("请先结束关联的练习");
        old.resetHistory = i.resetHistory;
      }
    }
    if (!old) {
      s.items.push(i);
      existing.set(i.id, i);
      for (const d of booksOf(i)) if (!s.decks.includes(d)) s.decks.push(d);
    }
  }
  function append<T extends { eventId: string }>(target: T[], rows: T[]) {
    const seen = new Map(target.map((r) => [r.eventId, r]));
    for (const r of rows) {
      const old = seen.get(r.eventId);
      if (old && JSON.stringify(old) !== JSON.stringify(r))
        throw Error("事件 ID 冲突");
      if (!old) {
        target.push(r);
        seen.set(r.eventId, r);
      }
    }
  }
  append(s.reviews, input.reviews);
  append(s.undos, input.undos);
  if (input.materials?.length) append((s.materials ??= []), input.materials);
  retireOldReviews(s);
  return restore(s);
}

/** 以服务端历史为前缀，仅合并相同词库的独立作答。不同重置分支不能猜测先后。 */
export function reconcile(remote: Study, local: Study) {
  const server = restore(remote),
    device = restore(local);
  const config = (s: Study) => [
    s.decks,
    s.decks.map((name) => bookIdentity(s, name).key),
    s.limit,
    s.quotas,
    s.assessment,
    s.conjugation,
    s.timezone,
    s.backlog ?? "normal",
    s.lookup ?? null,
    s.memory ?? null,
    s.retention,
    s.speed,
    s.items.map(({ resetHistory, ...rest }) => rest),
  ];
  if (JSON.stringify(config(server)) !== JSON.stringify(config(device)))
    throw Error("词库或设置冲突，请先导出本机备份");
  for (const [n, i] of server.items.entries()) {
    const a = i.resetHistory ?? [],
      b = device.items[n]!.resetHistory ?? [];
    if (a.some((v, k) => k < b.length && v !== b[k]))
      throw Error("重置版本冲突，请先导出备份");
    if (b.length > a.length) i.resetHistory = b;
    if (a.length > b.length && device.session?.queue.includes(i.id))
      throw Error("词条已在其他设备重置，请结束本轮后同步");
  }
  if (server.session?.queue.length && server.session.id !== device.session?.id)
    throw Error("其他设备有进行中的练习，请在该设备结束后再同步");
  server.session = device.session;
  return mergeReport(server, { ...device, schemaVersion: "report-1" });
}
