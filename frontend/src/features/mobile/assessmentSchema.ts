import { z } from "zod";
/** 独立于四档自评。题目快照保留当时的译文，复核不再依赖后续词库编辑。 */
export const directions = [
  "reading",
  "kana",
  "listening",
  "recall",
  "audio",
  "compose",
] as const;
export type Direction = (typeof directions)[number];
export const verdicts = [
  "正确",
  "部分正确",
  "错误",
  "不会",
  "跳过",
  "待人工确认",
] as const;
export const kinds = [
  "基线",
  "周测",
  "综合",
  "词单阶段",
  "自定义",
  "薄弱项",
] as const;
const count = z.int().min(0).max(500);
const sizes = z.object({
  reading: count,
  kana: count,
  listening: count,
  recall: count,
  audio: count,
  compose: count,
});
const ms = z.int().nonnegative(),
  time = z.iso.datetime(),
  text = z.string().max(4000);
export const answerSchema = z.object({
  questionId: z.uuid(),
  presentedAt: time,
  firstInputAt: time.nullable(),
  firstInputMs: ms.nullable(),
  submittedAt: time,
  responseMs: ms,
  audioStarts: ms,
  audioEnds: ms,
  audioMs: ms,
  lastAudioEndMs: ms.nullable(),
  interrupted: z.boolean(),
  hintUsed: z.boolean(),
  input: text.nullable(),
  result: z.enum(verdicts),
  method: z.enum(["匹配", "人工", "自报", "待核"]),
});
export type TestAnswer = z.infer<typeof answerSchema>;
const question = z.object({
  id: z.uuid(),
  entryId: z.uuid(),
  mode: z.enum(directions),
  word: text,
  reading: text,
  meaning: text,
  lastReviewed: time.nullable(),
  learned: z.boolean(),
  anchor: z.boolean(),
  bucket: z.string().max(32),
});
export type Question = z.infer<typeof question>;
export const testSchema = z
  .object({
    id: z.uuid(),
    kind: z.enum(kinds),
    date: z.iso.date(),
    startedAt: time,
    completedAt: time.nullable(),
    seed: z.int(),
    version: z.literal(1),
    scope: z.enum(["已学", "摸底"]),
    book: z.int().min(-1).max(7),
    requested: sizes,
    questions: z.array(question).min(1).max(500),
    answers: z.array(answerSchema).max(500),
    paused: answerSchema
      .omit({ submittedAt: true, result: true, method: true })
      .optional(),
  })
  .refine(
    (t) =>
      t.answers.length <= t.questions.length &&
      (!t.paused ||
        t.questions[t.answers.length]?.id === t.paused.questionId) &&
      t.answers.every((a, n) => a.questionId === t.questions[n]?.id) &&
      !!t.completedAt === (t.answers.length === t.questions.length) &&
      new Set(t.questions.map((q) => q.entryId)).size === t.questions.length,
  );
export type Test = z.infer<typeof testSchema>;
export const assessmentSchema = z
  .object({
    enabled: z.boolean(),
    start: z.iso.date(),
    weekly: z.int().min(1).max(365),
    full: z.int().min(1).max(365),
    book: z.int().min(-1).max(6),
    weeklyCounts: sizes,
    fullCounts: sizes,
    baseline: z.boolean(),
    through: z.iso.date().nullable(),
    snooze: z
      .object({
        date: z.iso.date(),
        until: z.iso.date(),
        kind: z.enum(kinds),
        book: z.int().min(-1).max(6),
      })
      .nullable(),
    milestones: z.array(z.number()),
    sessions: z.array(testSchema),
    focus: z.array(question),
    external: z.array(
      z.object({
        id: z.uuid(),
        date: z.iso.date(),
        label: z.string().min(1).max(100),
        percent: z.number().min(0).max(100),
      }),
    ),
  })
  .refine((p) => p.sessions.filter((t) => !t.completedAt).length <= 1);
export type Assessment = z.infer<typeof assessmentSchema>;
