import { z } from "zod";
import type { Study } from "./study";
const label = z.string().trim().min(1).max(160);
const text = z.string().trim().min(1).max(1500);
const page = z.int().positive().max(100000).nullable();
const base = { eventId: z.uuid(), at: z.iso.datetime() };
export const chapter = z.object({
  ...base,
  type: z.literal("chapter"),
  book: label,
  title: label,
  point: label,
  printed: page,
  pdf: page,
  example: z.string().max(1500),
  level: z.enum(["N5", "N4", "N3", "N2", "N1"]),
});
const related = { ...base, chapterId: z.uuid() };
export const materialEvent = z.discriminatedUnion("type", [
  chapter,
  z.object({
    ...related,
    type: z.literal("manual"),
    date: z.iso.date(),
    minutes: z.int().min(1).max(1440),
    completed: z.boolean(),
  }),
  z.object({
    ...related,
    type: z.literal("question"),
    prompt: text,
    reference: text,
  }),
  z.object({
    ...related,
    type: z.literal("check"),
    stage: z.union([z.literal(7), z.literal(28)]),
    questionId: z.uuid(),
    response: text,
    rating: z.int().min(1).max(4),
  }),
]);
export type MaterialEvent = z.infer<typeof materialEvent>;
export type Chapter = z.infer<typeof chapter>;
export const tokyo = (date: Date | string = new Date()) =>
  new Date(+new Date(date) + 32400000).toISOString().slice(0, 10);
export const stamp = () => ({
  eventId: crypto.randomUUID(),
  at: new Date().toISOString(),
});
/** 只以第一次实际完成为基准，复测不会自动算作 FSRS 评分。 */
export function progress(events: MaterialEvent[], id: string) {
  const rows = events.filter((e) => e.type !== "chapter" && e.chapterId === id);
  const manual = rows.filter((e) => e.type === "manual");
  const first = manual.find((e) => e.completed)?.date;
  const checks = rows.filter((e) => e.type === "check");
  const questions = rows.filter((e) => e.type === "question");
  const unused = questions.filter(
    (q) => !checks.some((c) => c.questionId === q.eventId),
  );
  const tests = ([7, 28] as const).map((stage) => ({
    stage,
    due: first
      ? new Date(Date.parse(first) + stage * 86400000)
          .toISOString()
          .slice(0, 10)
      : "",
    result: checks.find((c) => c.stage === stage),
  }));
  return {
    manual,
    tests,
    questions,
    unused,
    first,
    minutes: manual.reduce((n, e) => n + e.minutes, 0),
  };
}
/** 备份、增量和正常录入共用同一套引用与复测约束。 */
export function validateMaterials(events: MaterialEvent[]) {
  const groups = new Map<string, MaterialEvent[]>(),
    ids = new Set<string>();
  for (const e of events) {
    if (ids.has(e.eventId)) throw Error("教材记录 ID 重复");
    ids.add(e.eventId);
    if (e.type === "chapter") {
      groups.set(e.eventId, []);
      continue;
    }
    const prior = groups.get(e.chapterId);
    if (!prior) throw Error("教材章节缺失");
    if (e.type === "manual" && e.date > tokyo(e.at))
      throw Error("不能记录未来的学习");
    if (
      e.type === "question" &&
      prior.some(
        (x) =>
          x.type === "question" &&
          x.prompt.normalize("NFKC") === e.prompt.normalize("NFKC"),
      )
    )
      throw Error("请使用不同的新题");
    if (e.type === "check") {
      const p = progress(prior, e.chapterId);
      const task = p.tests.find((t) => t.stage === e.stage)!;
      if (
        !task.due ||
        task.due > tokyo(e.at) ||
        task.result ||
        !p.unused.some((q) => q.eventId === e.questionId)
      )
        throw Error("未到复测日期、已作答或题目已用过");
    }
    prior.push(e);
  }
}
export function recordMaterial(s: Study, event: MaterialEvent) {
  const row = materialEvent.parse(event);
  const events = [...(s.materials ?? []), row];
  validateMaterials(events);
  s.materials = events;
}
/** 带上所选日期内事件所需的章节历史，使报告可在空库恢复。 */
export function materialReport(
  events: MaterialEvent[],
  from: string,
  to: string,
) {
  const selected = new Set<string>(),
    completed = new Map<string, string>();
  for (const e of events) {
    if (e.type === "manual" && e.completed && !completed.has(e.chapterId))
      completed.set(e.chapterId, e.eventId);
    const d = e.type === "manual" ? e.date : tokyo(e.at);
    if (d < from || d > to) continue;
    selected.add(e.eventId);
    if (e.type !== "chapter") selected.add(e.chapterId);
    if (e.type === "check") {
      selected.add(e.questionId);
      const basis = completed.get(e.chapterId);
      if (basis) selected.add(basis);
    }
  }
  return events.filter((e) => selected.has(e.eventId));
}
