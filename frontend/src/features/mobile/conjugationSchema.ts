import { z } from "zod";
import { card } from "./cardSchema";
import { kinds } from "./inflection";
const str = z.string().max(4000),
  kind = z.enum(kindsKeys()),
  date = z.iso.datetime(),
  id = z.uuid();
function kindsKeys() {
  return Object.keys(kinds) as (keyof typeof kinds)[];
}
export const settingsSchema = z.object({
  minutes: z.int().min(1).max(120),
  count: z.int().min(1).max(100),
  book: str,
  level: str,
  kind: str,
  tail: str,
  title: str,
  exception: z.boolean(),
  weak: z.boolean(),
  learned: z.boolean(),
  pos: str,
});
export type Config = z.infer<typeof settingsSchema>;
export const defaultConfig: Config = {
  minutes: 10,
  count: 18,
  book: "",
  level: "",
  kind: "",
  tail: "",
  title: "",
  exception: false,
  weak: false,
  learned: false,
  pos: "",
};
const question = z.object({
  entry_id: id,
  source_id: str,
  word: str,
  reading: str,
  meaning: str,
  kind,
  rule_id: str,
  category: str,
  level: str,
  title: str,
  question_id: str,
  answers: z.array(str).min(1),
  short: z.array(str),
  note: str,
  prompt: str,
  transfer: z.boolean(),
  seen_word: z.boolean(),
});
export type Q = z.infer<typeof question>;
export const modes = [
  "每日",
  "专项",
  "混合",
  "错题",
  "迁移",
  "句子",
  "基线",
  "周测",
  "综合",
  "自定义测试",
] as const;
const mode = z.enum(modes);
export type Training = z.infer<typeof mode>;
const event = question.extend({
  event_id: id,
  session_id: id,
  assessment_id: id.nullable(),
  mode,
  result: z.enum(["正确", "错误", "不会", "跳过", "待确认"]),
  user_answer: str,
  elapsed_ms: z.int().nonnegative(),
  hint_used: z.boolean(),
  first_independent: z.boolean(),
  retest: z.boolean(),
  practiced_at: date,
  next_due_at: date.nullable(),
  after: card.nullable(),
  rule_due: date.nullable(),
  step: z.int().nonnegative(),
  variant: str,
  algorithm: str.nullable(),
  retention: z.number().nullable(),
});
export type Attempt = z.infer<typeof event>;
const session = z.object({
  id,
  mode,
  started_at: date,
  settings: settingsSchema,
  questions: z.array(question).min(1).max(100),
  index: z.int().nonnegative(),
  feedback: z.boolean(),
  hint: z.boolean(),
  elapsed: z.int().nonnegative(),
});
export const conjugationSchema = z
  .object({
    settings: settingsSchema,
    overrides: z.record(id, kind),
    events: z.array(event),
    session: session.nullable(),
    tests: z.array(
      z.object({
        id,
        mode,
        started_at: date,
        finished_at: date,
        settings: settingsSchema,
        count: z.int(),
      }),
    ),
    start: z.iso.date().optional(),
    through: z.iso.date().optional(),
  })
  .refine(
    (c) =>
      new Set(c.events.map((e) => e.event_id)).size === c.events.length &&
      (!c.session || c.session.index < c.session.questions.length),
  );
export type TrainingState = z.infer<typeof conjugationSchema>;
export function initial(): TrainingState {
  return {
    settings: { ...defaultConfig },
    overrides: {},
    events: [],
    session: null,
    tests: [],
  };
}
