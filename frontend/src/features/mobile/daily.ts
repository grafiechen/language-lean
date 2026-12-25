import { z } from "zod";
import { externalMinutes } from "./bridgeInbox";
import {
  dailyUsage,
  zoneSchema,
  canActivate,
  defaultQuotas,
  active,
  choices,
  day,
  eligible,
  modes,
  type Study,
} from "./study";
import type { AccountScope } from "../../core/reviews";
import {
  accountKey,
  requireLiveCache,
  type LearningDatabase,
} from "../../platform/web/database";

export const slots = {
  morning: "早上",
  noon: "中午",
  commute: "通勤",
  evening: "晚间",
};
const task = z.strictObject({
  slot: z.enum(["morning", "noon", "commute", "evening"]),
  mode: z.enum(choices),
  target: z.int().min(1).max(500),
});
const proposal = z.strictObject({
  schemaVersion: z.literal("daily-plan-1"),
  date: z.iso.date(),
  timezone: zoneSchema,
  tasks: z.array(task).min(1).max(choices.length),
});
export type DailyPlan = z.infer<typeof proposal>;
export const tomorrow = (date: string) =>
  new Date(Date.parse(date + "T00:00:00Z") + 86400000)
    .toISOString()
    .slice(0, 10);

/** 只接收日期、固定模式与数量。模型不能指定用户、成绩、词条内容或可执行操作。 */
export function parsePlan(raw: string, today = day()) {
  if (new TextEncoder().encode(raw).length > 16384)
    throw Error("计划超过 16 KB");
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error("请只粘贴 JSON，不含说明和代码围栏");
  }
  const result = proposal.safeParse(value);
  if (!result.success)
    throw Error(
      "格式不符合 daily-plan-1，请使用导出模板；目标需为 1–500 的整数，不能带额外字段",
    );
  const p = result.data;
  if (p.date !== today && p.date !== tomorrow(today))
    throw Error("只允许导入当前时区今天或明天的计划");
  if (new Set(p.tasks.map((t) => t.mode)).size !== p.tasks.length)
    throw Error("同一天每种模式只能安排一次，避免重复计数");
  return p;
}
/** 同日提案只有人工确认才落盘；拒绝覆盖别的标签刚修改的计划。 */
export async function acceptPlan(
  db: LearningDatabase,
  scope: AccountScope,
  input: DailyPlan,
  previous?: DailyPlan,
) {
  const value = parsePlan(
      JSON.stringify(input),
      day(new Date(), input.timezone),
    ),
    key = accountKey(scope);
  return db.transaction("rw", db.mobilePlans, db.syncMeta, async () => {
    await requireLiveCache(db, scope);
    const old = await db.mobilePlans.get([key, value.date]);
    if (JSON.stringify(old?.plan) === JSON.stringify(value)) return false;
    if (JSON.stringify(old?.plan) !== JSON.stringify(previous))
      throw Error("计划已变化，请刷新后重新预览");
    await db.mobilePlans.put({
      accountKey: key,
      date: value.date,
      plan: value,
    });
    return true;
  });
}
/** 对当前筛选的有效评分做白名单汇总。只分享日期和计数，不复制词书、逐词反馈和个人原话。 */
export function filteredSummary(
  rows: Study["reviews"],
  timezone = "Asia/Tokyo",
) {
  const dates = [
    ...new Set(rows.map((r) => day(r.reviewedAt, timezone))),
  ].sort();
  return {
    schemaVersion: "study-filtered-1",
    timezone,
    firstReviewDay: dates[0] ?? null,
    lastReviewDay: dates.at(-1) ?? null,
    days: dates.length,
    events: rows.length,
    items: new Set(rows.map((r) => r.wordId)).size,
    sessions: new Set(rows.map((r) => r.sessionId)).size,
    responseMs: rows.reduce((n, r) => n + r.durationMs, 0),
    byMode: choices.flatMap((mode) => {
      const group = rows.filter((r) => r.mode === mode);
      if (!group.length) return [];
      const count = (rating: number) =>
        group.filter((r) => r.rating === rating).length;
      return [
        {
          mode,
          label: modes[mode],
          reviews: group.length,
          items: new Set(group.map((r) => r.wordId)).size,
          forgotten: count(1),
          difficult: count(2),
          good: count(3),
          easy: count(4),
          shadowAttempts: group.reduce(
            (n, r) => n + (r.shadowAttempts?.length ?? 0),
            0,
          ),
        },
      ];
    }),
  };
}

export const periods = {
  today: "今天",
  yesterday: "昨天",
  week: "本周",
  lastWeek: "上周",
  month: "本月",
  lastMonth: "上月",
  seven: "近 7 天",
  fourWeeks: "近 28 天",
  custom: "自定义日期",
};
type Period = keyof typeof periods;
/** 日期已转换到学习时区。按自然日计算，周一为首日。 */
export function calendarRange(
  today: string,
  period: Exclude<Period, "custom">,
) {
  const shift = (d: string, n: number) =>
    new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
  const monday = shift(today, -((new Date(today).getUTCDay() + 6) % 7));
  const first = today.slice(0, 8) + "01";
  let from = today,
    to = today;
  switch (period) {
    case "yesterday":
      from = to = shift(today, -1);
      break;
    case "week":
      from = monday;
      break;
    case "lastWeek":
      from = shift(monday, -7);
      to = shift(monday, -1);
      break;
    case "month":
      from = first;
      break;
    case "lastMonth":
      to = shift(first, -1);
      from = to.slice(0, 8) + "01";
      break;
    case "seven":
      from = shift(today, -6);
      break;
    case "fourWeeks":
      from = shift(today, -27);
      break;
  }
  return { from, to };
}
export function periodSummary(
  s: Study,
  period: Period,
  now = new Date(),
  custom?: { from: string; to: string },
) {
  const today = day(now, s.timezone);
  const dates = period === "custom" ? custom : calendarRange(today, period);
  if (
    !dates ||
    !z.iso.date().safeParse(dates.from).success ||
    !z.iso.date().safeParse(dates.to).success ||
    dates.from > dates.to ||
    dates.to > today
  )
    throw Error("请检查报告日期");
  const { from, to } = dates;
  const rows = active(s).filter((r) => {
    const date = day(r.reviewedAt, s.timezone);
    return date >= from && date <= to && Date.parse(r.reviewedAt) <= +now;
  });
  const byMode = choices
    .map((mode) => {
      const records = rows.filter((r) => r.mode === mode);
      return {
        mode,
        label: modes[mode],
        reviews: records.length,
        forgotten: records.filter((r) => r.rating === 1).length,
        difficult: records.filter((r) => r.rating === 2).length,
      };
    })
    .filter((r) => r.reviews)
    .sort((a, b) => b.forgotten - a.forgotten || b.difficult - a.difficult);
  return {
    schemaVersion: "study-period-1",
    externalPodcastMinutes: externalMinutes(s, from, to),
    timezone: s.timezone,
    period,
    from,
    to,
    days: new Set(rows.map((r) => day(r.reviewedAt, s.timezone))).size,
    events: rows.length,
    items: new Set(rows.map((r) => r.wordId)).size,
    responseMs: rows.reduce((n, r) => n + r.durationMs, 0),
    byMode,
  };
}
/** 严格按白名单构造分享文件，不复制账户信息、词条、输入、错误备注、来源、事件 ID 或密钥。 */
export function dailySummary(
  s: Study,
  now = new Date(),
  todayPlan?: DailyPlan,
) {
  const date = day(now, s.timezone),
    all = active(s),
    usage = dailyUsage(all, now, s.timezone),
    reviews = all.filter((r) => day(r.reviewedAt, s.timezone) === date);
  const byMode = choices.map((mode) => {
    const events = reviews.filter((r) => r.mode === mode);
    const cards = new Map(
      all.filter((r) => r.mode === mode).map((r) => [r.wordId, r.after.due]),
    );
    let due = 0,
      unseen = 0;
    for (const item of s.items)
      if (eligible(item, mode)) {
        const next = cards.get(item.id);
        if (!next) {
          if (canActivate(item, mode)) unseen++;
        } else if (Date.parse(next) <= +now) due++;
      }
    const goal =
      todayPlan?.date === date
        ? todayPlan.tasks.find((t) => t.mode === mode)
        : undefined;
    return {
      mode,
      label: modes[mode],
      target: goal?.target ?? null,
      events: events.length,
      uniqueItems: new Set(events.map((r) => r.wordId)).size,
      selfRatings: {
        again: events.filter((r) => r.rating === 1).length,
        hard: events.filter((r) => r.rating === 2).length,
        good: events.filter((r) => r.rating === 3).length,
        easy: events.filter((r) => r.rating === 4).length,
      },
      due,
      unseen,
    };
  });
  return {
    schemaVersion: "daily-summary-1",
    timezone: s.timezone,
    date,
    asOf: now.toISOString(),
    source: "mobile-self-review",
    events: reviews.length,
    uniqueItems: new Set(reviews.map((r) => r.wordId)).size,
    undosToday: s.undos.filter(
      (u) => !u.resetId && day(u.at, s.timezone) === date,
    ).length,
    recordedResponseMs: reviews.reduce((n, r) => n + r.durationMs, 0),
    dailyLimits: s.quotas ?? defaultQuotas,
    newCounts: usage.used,
    exercises: usage.exercises,
    reviewCount: usage.reviews,
    uniqueCards: new Set(reviews.map((r) => r.wordId + ":" + r.mode)).size,
    recallRate: usage.events ? usage.success / usage.events : null,
    byMode,
    request:
      "请根据上述自评安排明天的学习。只返回符合 planTemplate 的 JSON，示例目标可改。slot 仅 morning、noon、commute、evening。mode 使用 byMode 中的标识，每种至多一次。target 为全天目标评分次数，整数 1–500。未启用的模式先征询意愿，不推断正确率或掌握度。没有可学内容时建议先添加，不能编造完成记录。",
    planTemplate: {
      schemaVersion: "daily-plan-1",
      date: tomorrow(date),
      timezone: s.timezone,
      tasks: [{ slot: "commute", mode: "meaning", target: 10 }],
    },
  };
}
