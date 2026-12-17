import { fsrs, FSRSVersion, type Card } from "ts-fsrs";
import {
  active,
  canActivate,
  choices,
  day,
  eligible,
  type Item,
  type Study,
  type Mode,
} from "./study";
import { defaults } from "./memorySettings";

type Event = Study["reviews"][number];
const engine = fsrs({ enable_fuzz: false }),
  DAY = 86400000;
/** 使用与调度相同的库。新卡、时钟倒置或不兼容快照不参与估计。 */
export function estimate(card: Event["before"], at: Date, version: string) {
  if (
    version !== FSRSVersion ||
    !card?.state ||
    !card.last_review ||
    !(card.stability > 0) ||
    !Number.isFinite(card.stability) ||
    !Number.isFinite(Date.parse(card.due)) ||
    !(Date.parse(card.last_review) <= +at)
  )
    return null;
  const r = engine.get_retrievability(
    {
      ...card,
      due: new Date(card.due),
      last_review: new Date(card.last_review),
    } as Card,
    at,
    false,
  );
  return Number.isFinite(r) && r >= 0 && r <= 1 ? r : null;
}
export function prediction(r: Event) {
  return estimate(r.before, new Date(r.reviewedAt), r.algorithm);
}
export const labels = [
  "相对稳定",
  "记忆衰减",
  "高遗忘风险",
  "严重衰减",
  "极高遗忘风险",
  "无法计算",
  "未学习",
] as const;
export function risk(r: number | null, limits = defaults.thresholds) {
  if (r === null) return labels[5];
  const index = limits.findIndex((t) => r >= t);
  return labels[index] ?? labels[4];
}
const buckets = ["1–6", "7–13", "14–29", "30–59", "60–89", "90+"];
/** 只读投影。未激活方向只用组合键展示，不创建卡片。 */
export function snapshot(s: Study, now: Date, items = s.items) {
  const cfg = s.memory ?? defaults,
    today = day(now, s.timezone),
    calculated_at = now.toISOString();
  const latest = new Map<string, Event>(),
    again = new Map<string, number>();
  const history = active(s).filter((e) => Date.parse(e.reviewedAt) <= +now);
  let spent = 0;
  for (const e of history) {
    const key = e.wordId + ":" + e.mode;
    latest.set(key, e);
    if (e.rating === 1) again.set(key, (again.get(key) ?? 0) + 1);
    if (day(e.reviewedAt, s.timezone) === today) spent += e.durationMs;
  }
  const cards = items.flatMap((i) =>
    choices.flatMap((direction) => {
      const card_id = i.id + ":" + direction,
        e = latest.get(card_id);
      if (!eligible(i, direction) || (!e && !canActivate(i, direction)))
        return [];
      const next = e?.after.due,
        due = !!next && Date.parse(next) <= +now;
      const overdue_days = next
        ? Math.max(
            0,
            (Date.parse(today) - Date.parse(day(next, s.timezone))) / DAY,
          )
        : null;
      const elapsed_days = e ? (+now - Date.parse(e.reviewedAt)) / DAY : null;
      const retrievability = e ? estimate(e.after, now, e.algorithm) : null;
      return [
        {
          card_id,
          entry_id: i.id,
          word: i.word,
          direction,
          important: /重点|重要/.test(i.tags),
          last_reviewed_at: e?.reviewedAt ?? null,
          next_due_at: next ?? null,
          elapsed_days,
          due,
          overdue_days,
          overdue: !!overdue_days,
          long_unreviewed:
            elapsed_days !== null && elapsed_days >= cfg.longDays,
          calculated_at,
          retrievability,
          risk: e ? risk(retrievability, cfg.thresholds) : labels[6],
          historical_again_count: e ? (again.get(card_id) ?? 0) : null,
          fsrs_lapses: e?.after.lapses ?? null,
          last_failed: e ? e.rating === 1 : null,
        },
      ];
    }),
  );
  const distribution = (rows: typeof cards) =>
    Object.fromEntries(
      labels.map((l) => [l, rows.filter((c) => c.risk === l).length]),
    );
  // 固定 10% 桶用于跨期比较，独立于用户可调整的风险分界。
  const bins = Array<number>(10).fill(0);
  for (const c of cards)
    if (c.retrievability !== null) {
      const index = Math.min(9, Math.floor(c.retrievability * 10));
      bins[index] = bins[index]! + 1;
    }
  const directions = choices.flatMap((direction) => {
    const group = cards.filter((c) => c.direction === direction),
      values = group.flatMap((c) =>
        c.retrievability === null ? [] : [c.retrievability],
      );
    return group.length
      ? [
          {
            direction,
            distribution: distribution(group),
            n: values.length,
            mean: values.length
              ? values.reduce((a, b) => a + b, 0) / values.length
              : null,
          },
        ]
      : [];
  });
  const overdue_distribution = Object.fromEntries(
    buckets.map((b, n) => [
      b,
      cards.filter(
        (c) =>
          c.overdue &&
          [7, 14, 30, 60, 90, Infinity].findIndex(
            (t) => c.overdue_days! < t,
          ) === n,
      ).length,
    ]),
  );
  return {
    cards,
    spent,
    summary: {
      calculated_at,
      algorithm: FSRSVersion,
      settings: cfg,
      retrievability_distribution: Object.fromEntries(
        bins.map((n, i) => [i * 10 + "–" + (i + 1) * 10 + "%", n]),
      ),
      distribution: distribution(cards),
      directions,
      overdue_distribution,
      due: cards.filter((c) => c.due).length,
      overdue: cards.filter((c) => c.overdue).length,
      long_count: cards.filter((c) => c.long_unreviewed).length,
      again_count: cards.reduce(
        (n, c) => n + (c.historical_again_count ?? 0),
        0,
      ),
      lapses: cards.reduce((n, c) => n + (c.fsrs_lapses ?? 0), 0),
    },
  };
}
/** 仅使用有复习前预测值的同一组真实事件。Hard 也成功回忆。 */
export function paired(events: Event[]) {
  let n = 0,
    total = 0,
    success = 0;
  for (const e of events) {
    const p = prediction(e);
    if (p === null) continue;
    n++;
    total += p;
    if (e.rating !== 1) success++;
  }
  return {
    n,
    predicted: n ? total / n : null,
    recalled: n ? success / n : null,
  };
}
type Row = ReturnType<typeof snapshot>["cards"][number];
/** 每批保留最早到期卡，其他加权项有上限，避免长期挤占。 */
function priority(c: Row) {
  return (
    c.overdue_days! +
    4 * (1 - (c.retrievability ?? 1)) +
    Math.min(3, c.historical_again_count ?? 0) +
    (c.important ? 2 : 0) +
    (["kana", "listening", "audio"].includes(c.direction) ? 1 : 0)
  );
}
export function recovery(
  s: Study,
  view: ReturnType<typeof snapshot>,
  items: Item[],
) {
  const cfg = s.memory ?? defaults,
    remaining = Math.max(0, cfg.minutes * 60000 - view.spent);
  const queue = view.cards
    .filter((c) => c.due)
    .sort((a, b) => Date.parse(a.next_due_at!) - Date.parse(b.next_due_at!));
  const oldest = queue.shift();
  queue.sort(
    (a, b) =>
      Number(b.overdue) - Number(a.overdue) || priority(b) - priority(a),
  );
  if (oldest) queue.unshift(oldest);
  const lookup = new Map(items.map((i) => [i.id, i])),
    history = active(s);
  const cost = new Map(
    choices.map((m) => {
      const times = history
        .filter((r) => r.mode === m && r.durationMs > 0)
        .slice(-30)
        .map((r) => r.durationMs)
        .sort((a, b) => a - b);
      const mid = Math.floor(times.length / 2);
      const median = !times.length
        ? 15000
        : times.length % 2
          ? times[mid]!
          : (times[mid - 1]! + times[mid]!) / 2;
      return [m, Math.max(3000, median)];
    }),
  );
  let estimated = 0;
  const tasks: { item: Item; mode: Mode }[] = [];
  for (const c of queue) {
    const ms = cost.get(c.direction)!;
    if (tasks.length >= cfg.batch) break;
    if (estimated + ms > remaining) continue;
    tasks.push({ item: lookup.get(c.entry_id)!, mode: c.direction });
    estimated += ms;
  }
  return { tasks, estimated, remaining };
}
