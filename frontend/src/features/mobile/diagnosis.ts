import { trainingReport } from "./conjugationReport";
import { prediction, paired, snapshot } from "./memory";
import { FSRSVersion } from "ts-fsrs";
import {
  active,
  booksOf,
  canActivate,
  choices,
  day,
  defaultQuotas,
  eligible,
  modes,
  wordModes,
  type Study,
} from "./study";
import {
  labels,
  pool,
  moveDay,
  distance,
  buckets,
  results,
  expected,
  promptFor,
  auditory,
} from "./assessment";
import { directions, type Test } from "./assessmentSchema";
import type { DailyPlan } from "./daily";
type Event = Study["reviews"][number];
const key = (r: Event) => r.wordId + ":" + r.mode;
const distinct = (values: string[]) => new Set(values).size;
const ratio = (n: number, d: number) => (d ? n / d : null);
const avg = (nums: number[]) =>
  ratio(
    nums.reduce((a, b) => a + b, 0),
    nums.length,
  );
function performance(rows: Event[]) {
  const times = rows.map((r) => r.durationMs).sort((a, b) => a - b),
    n = times.length;
  const reviews = rows.filter((r) => r.before);
  const first = new Map<string, Event>();
  for (const r of reviews) if (!first.has(key(r))) first.set(key(r), r);
  const success = (a: Event[]) =>
    ratio(a.filter((r) => r.rating >= 3).length, a.length);
  const ratings = [1, 2, 3, 4].map((grade) => {
    const count = rows.filter((r) => r.rating === grade).length;
    return { grade, count, ratio: ratio(count, n) };
  });
  const predictions = reviews
    .map(prediction)
    .filter((v): v is number => v !== null);
  return {
    events: n,
    distinct_entries: distinct(rows.map((r) => r.wordId)),
    distinct_cards: distinct(rows.map(key)),
    reviews: reviews.length,
    reviewed_entries: distinct(reviews.map((r) => r.wordId)),
    reviewed_cards: first.size,
    relearning: reviews.filter((r) => r.before?.state === 3).length,
    ratings,
    recall: success(rows),
    review_recall: success(reviews),
    first_review_recall: success([...first.values()]),
    predicted: avg(predictions),
    prediction_samples: predictions.length,
    response_ms: times.reduce((a, b) => a + b, 0),
    mean_ms: avg(times),
    median_ms: n
      ? (times[Math.floor(n / 2)]! + times[Math.floor((n - 1) / 2)]!) / 2
      : null,
    p90_ms: n ? times[Math.ceil(n * 0.9) - 1]! : null,
  };
}
/** 比较必须同规则、同范围和同方向配置；摸底和已学不直接相减。 */
function sessionStats(t: Test, prior: Test[]) {
  const compare = (x: Test) =>
    x.book === t.book &&
    x.version === t.version &&
    x.scope === t.scope &&
    directions.every((m) => x.requested[m] === t.requested[m]) &&
    x.kind !== "薄弱项" &&
    t.kind !== "薄弱项";
  const all = prior.filter(compare);
  const counts = results(t.answers);
  function diff(p?: Test) {
    if (!p) return null;
    const base = results(p.answers);
    if (
      base.accuracy === null ||
      counts.accuracy === null ||
      Math.min(counts.graded, base.graded) < 10
    )
      return null;
    return { id: p.id, change: counts.accuracy - base.accuracy };
  }
  return {
    id: t.id,
    kind: t.kind,
    scope: t.scope,
    book: labels[t.book + 1],
    seed: t.seed,
    rule_version: t.version,
    scheduled_date: t.date,
    started_at: t.startedAt,
    completed_at: t.completedAt,
    requested: t.requested,
    ...counts,
    baseline: diff(all.find((x) => x.kind === "基线")),
    previous: diff(all.at(-1)),
    directions: directions.map((m) => ({
      mode: m,
      ...results(t.answers.filter((_, n) => t.questions[n]?.mode === m)),
    })),
    strata: [...buckets, "重点复测"].map((bucket) => ({
      bucket,
      ...results(t.answers.filter((_, n) => t.questions[n]?.bucket === bucket)),
    })),
  };
}
export function firstDate(s: Study, now = new Date()) {
  return [
    day(now, s.timezone),
    ...s.reviews.map((r) => day(r.reviewedAt, s.timezone)),
    ...(s.conjugation?.events ?? []).map((e) =>
      day(e.practiced_at, s.timezone),
    ),
    ...(s.assessment?.sessions ?? []).map((t) => day(t.startedAt, s.timezone)),
    s.assessment?.start ?? "9999-12-31",
  ].sort()[0]!;
}
/** 诊断是只读投影。只导出学习字段，不展开账号、来源、私有配置、备份或原始录音。 */
export function diagnose(
  s: Study,
  from: string,
  to: string,
  compact = false,
  testId = "",
  now = new Date(),
  plans?: DailyPlan[],
) {
  const zone = s.timezone,
    date = (at: string) => day(at, zone);
  const a = s.assessment,
    completed = a?.sessions.filter((t) => t.completedAt) ?? [];
  if (testId) {
    const chosen = completed.find((t) => t.id === testId);
    if (!chosen) throw Error("请先完成测试");
    from = to = date(chosen.completedAt!);
  }
  if (
    !from ||
    !to ||
    from > to ||
    to > day(now, zone) ||
    !Number.isFinite(distance(from, to)) ||
    distance(from, to) > 36525
  )
    throw Error("请检查报告日期范围");
  const inside = (at: string) => date(at) >= from && date(at) <= to;
  const rows = active(s).filter(
    (r) => date(r.reviewedAt) <= to && Date.parse(r.reviewedAt) <= +now,
  );
  const events = testId ? [] : rows.filter((r) => inside(r.reviewedAt));
  const selected = completed.filter((t) =>
    testId ? t.id === testId : inside(t.completedAt!),
  );
  const items = new Map(s.items.map((i) => [i.id, i]));
  const known = new Set<string>(),
    latest = new Map<string, Event>(),
    daily = [];
  const activeCard = (r: Event) => {
    const item = items.get(r.wordId);
    return !!item && eligible(item, r.mode);
  };
  let pos = 0,
    streak = 0,
    longest = 0;
  const cutoff = (d: string) =>
    Math.min(
      +now,
      Date.parse(moveDay(d, 1)) -
        (zone === "UTC"
          ? 0
          : ["Asia/Tokyo", "Asia/Seoul"].includes(zone)
            ? 9
            : 8) *
          3600000 -
        1,
    );
  while (rows[pos] && date(rows[pos]!.reviewedAt) < from) {
    const r = rows[pos++]!;
    known.add(r.wordId);
    latest.set(key(r), r);
  }
  if (!testId)
    for (let d = from; d <= to; d = moveDay(d, 1)) {
      const start = pos,
        done = new Set<string>();
      let new_words = 0,
        new_word_cards = 0,
        new_sentences = 0,
        new_sentence_cards = 0;
      while (rows[pos] && date(rows[pos]!.reviewedAt) === d) {
        const r = rows[pos++]!,
          k = key(r),
          word = wordModes.includes(r.mode);
        if (!latest.has(k) && !r.before && !r.retraining) {
          if (word) new_word_cards++;
          else new_sentence_cards++;
          if (!known.has(r.wordId)) {
            if (word) new_words++;
            else new_sentences++;
          }
        }
        if (r.before && Date.parse(r.before.due) <= Date.parse(r.reviewedAt))
          done.add(k);
        known.add(r.wordId);
        latest.set(k, r);
      }
      const end = cutoff(d),
        remaining = new Set<string>();
      let overdue = 0;
      for (const [k, r] of latest)
        if (activeCard(r) && Date.parse(r.after.due) <= end) {
          remaining.add(k);
          if (date(r.after.due) < d) overdue++;
        }
      const dayRows = rows.slice(start, pos);
      streak = dayRows.length ? streak + 1 : 0;
      longest = Math.max(longest, streak);
      daily.push({
        date: d,
        new_words,
        new_word_cards,
        new_sentences,
        new_sentence_cards,
        practice_events: dayRows.filter((r) => r.retraining).length,
        ...performance(dayRows),
        due_distinct: new Set([...done, ...remaining]).size,
        due_completed: [...done].filter((k) => !remaining.has(k)).length,
        due_remaining: remaining.size,
        overdue,
        by_direction: choices.flatMap((m) => {
          const subset = dayRows.filter((r) => r.mode === m);
          return subset.length ? [{ mode: m, ...performance(subset) }] : [];
        }),
      });
    }
  const sets = testId
    ? []
    : labels.slice(1).map((book, n) => ({ book, items: pool(s, n) }));
  if (!testId)
    for (const deck of s.decks) {
      const entries = s.items.filter(
        (i) => !i.archived && i.meaning && booksOf(i).includes(deck),
      );
      if (entries.length) sets.push({ book: "个人 · " + deck, items: entries });
    }
  const membership = new Map<string, string[]>();
  const deck_progress = sets.map(({ book, items: entries }) => {
    for (const i of entries)
      membership.set(i.id, [...(membership.get(i.id) ?? []), book]);
    const covered = entries.filter((i) => known.has(i.id)).length;
    return {
      book,
      total: entries.length,
      covered,
      coverage: ratio(covered, entries.length),
      directions: choices.flatMap((mode) => {
        const allowed = entries.filter(
          (i) => eligible(i, mode) && canActivate(i, mode),
        );
        if (!allowed.length) return [];
        const activated = allowed.filter((i) =>
          latest.has(i.id + ":" + mode),
        ).length;
        return [
          {
            mode,
            activated,
            eligible: allowed.length,
            coverage: ratio(activated, allowed.length),
          },
        ];
      }),
    };
  });
  const included = new Set(
    s.reviews
      .filter((r) => !testId && inside(r.reviewedAt))
      .map((r) => r.wordId),
  );
  const entries = s.items
    .filter((i) => included.has(i.id))
    .map((i) => ({
      id: i.id,
      word: i.word,
      reading: i.reading || null,
      meaning: i.meaning || null,
      level: i.level || null,
      books: [...new Set([...booksOf(i), ...(membership.get(i.id) ?? [])])],
    }));
  const details = new Map(entries.map((i) => [i.id, i]));
  const byCard = new Map<string, Event[]>();
  for (const r of rows) {
    const k = key(r);
    if (!byCard.has(k)) byCard.set(k, []);
    byCard.get(k)!.push(r);
  }
  const weak = new Map<string, Event>();
  for (const r of events) if (r.rating <= 2) weak.set(key(r), r);
  const weak_items = [...weak]
    .map(([k, r]) => {
      const history = byCard.get(k)!,
        last = history.at(-1)!;
      return {
        ...details.get(r.wordId),
        entry_id: r.wordId,
        card_id: k,
        direction: r.mode,
        kind: items.get(r.wordId)?.kind,
        wrong_answer: r.response,
        error_time: r.reviewedAt,
        last_reviewed_at: last.reviewedAt,
        total_events: history.length,
        total_reviews: history.filter((e) => e.before).length,
        again_count: history.filter((e) => e.rating === 1).length,
        latest_rating: last.rating,
        fsrs_state: last.after,
        next_due_at: last.after.due,
      };
    })
    .sort((x, y) => y.again_count - x.again_count);
  const sessions = selected.map((t) =>
    sessionStats(t, completed.slice(0, completed.indexOf(t))),
  );
  const answers = selected.flatMap((t) =>
    t.answers.map((r, n) => {
      const q = t.questions[n]!,
        audio = auditory(q);
      return {
        assessment_id: t.id,
        question_id: q.id,
        entry_id: q.entryId,
        card_direction: q.mode,
        question_content: audio
          ? q.mode === "audio"
            ? q.word
            : q.reading || q.word
          : promptFor(q),
        expected_answers: [expected(q)],
        user_answer: r.input,
        result: r.result,
        score: {
          正确: 1,
          部分正确: 0.5,
          错误: 0,
          不会: 0,
          跳过: null,
          待人工确认: null,
        }[r.result],
        response_time_ms: r.responseMs,
        presented_at: r.presentedAt,
        first_input_at: r.firstInputAt,
        submitted_at: r.submittedAt,
        first_input_ms: r.firstInputMs,
        audio_play_count: audio ? r.audioStarts : null,
        replayed: audio ? r.audioStarts > 1 : null,
        audio_ms:
          audio && r.audioEnds && r.audioStarts === r.audioEnds
            ? r.audioMs
            : null,
        post_audio_ms:
          audio &&
          r.audioStarts === r.audioEnds &&
          r.firstInputMs !== null &&
          r.lastAudioEndMs !== null &&
          r.firstInputMs >= r.lastAudioEndMs
            ? r.firstInputMs - r.lastAudioEndMs
            : null,
        interrupted: r.interrupted,
        hint_used: r.hintUsed,
        anchor: q.anchor,
        bucket: q.bucket,
        last_reviewed_at: q.lastReviewed,
        elapsed_since_last_review_ms: q.lastReviewed
          ? Date.parse(r.presentedAt) - Date.parse(q.lastReviewed)
          : null,
        learning_status_at_test: q.lastReviewed
          ? "已练此方向"
          : q.learned
            ? "已学其他方向"
            : "未学",
        grading_method: r.method,
      };
    }),
  );
  const summary = performance(events);
  const targets =
    testId || !plans
      ? null
      : plans
          .filter((p) => p.date >= from && p.date <= to && p.timezone === zone)
          .map((p) => ({
            date: p.date,
            tasks: p.tasks.map(({ mode, slot, target }) => ({
              mode,
              slot,
              target,
              actual: events.filter(
                (r) => date(r.reviewedAt) === p.date && r.mode === mode,
              ).length,
            })),
          }));
  const allGrades = selected.flatMap((t) => t.answers);
  const tests = results(allGrades);
  const days = daily.filter((d) => d.events).length;
  const memory = testId ? null : snapshot(s, now);
  const raw = testId ? [] : s.reviews.filter((r) => inside(r.reviewedAt));
  const removed = new Set(s.undos.map((u) => u.target));
  return {
    schema_version: "diagnosis-1",
    ...trainingReport(
      testId ? { ...s, conjugation: undefined } : s,
      inside,
      compact,
    ),
    export_id: crypto.randomUUID(),
    exported_at: now.toISOString(),
    timezone: zone,
    report_period: { from, to },
    compact,
    learning_plan: a
      ? { start: a.start, book: labels[a.book + 1], enabled: a.enabled }
      : null,
    settings: {
      limits: s.quotas ?? defaultQuotas,
      backlog: s.backlog ?? "normal",
    },
    fsrs_configuration: { version: FSRSVersion, retention: s.retention },
    totals: {
      ...summary,
      calendar_days: daily.length,
      study_days: days,
      current_streak: streak,
      longest_streak: longest,
      average_ms_per_day: ratio(summary.response_ms, daily.length),
      planned_days: targets ? distinct(targets.map((t) => t.date)) : null,
      new_words: daily.reduce((n, d) => n + d.new_words, 0),
      new_word_cards: daily.reduce((n, d) => n + d.new_word_cards, 0),
      new_sentences: daily.reduce((n, d) => n + d.new_sentences, 0),
      new_sentence_cards: daily.reduce((n, d) => n + d.new_sentence_cards, 0),
    },
    scheduled_tasks: targets,
    daily_statistics: daily,
    deck_progress,
    direction_statistics: choices.map((mode) => ({
      mode,
      label: modes[mode],
      ...performance(events.filter((r) => r.mode === mode)),
    })),
    vocabulary_entries: compact
      ? null
      : entries.filter((i) => items.get(i.id)?.kind === "word"),
    sentence_entries: compact
      ? null
      : entries.filter((i) => items.get(i.id)?.kind === "sentence"),
    card_states: compact
      ? null
      : [...latest]
          .filter(([, r]) => included.has(r.wordId))
          .map(([id, r]) => ({
            card_id: id,
            entry_id: r.wordId,
            mode: r.mode,
            state: r.after,
          })),
    review_events: compact
      ? null
      : raw.map((r) => ({
          event_id: r.eventId,
          session_id: r.sessionId,
          entry_id: r.wordId,
          card_id: key(r),
          card_direction: r.mode,
          reviewed_at: r.reviewedAt,
          rating: r.rating,
          practice: r.retraining === true,
          user_answer: r.response,
          answer_result: r.assembly?.exact ?? null,
          reference: r.correctAnswer,
          invalidated: removed.has(r.eventId),
          response_time_ms: r.durationMs,
          audio_play_count: r.observation?.audioStarts ?? null,
          observation: r.observation ?? null,
          hint_count: r.assembly?.hints ?? r.observation?.hintCount ?? null,
          scheduled_due_at: r.before?.due ?? null,
          actual_elapsed_days: r.before?.last_review
            ? (Date.parse(r.reviewedAt) - Date.parse(r.before.last_review)) /
              86400000
            : null,
          fsrs_state_before: r.before,
          fsrs_state_after: r.after,
          next_due_at: r.after.due,
          fsrs_version: r.algorithm,
          target: r.retention,
        })),
    assessment_plans: a
      ? {
          weekly: a.weekly,
          comprehensive: a.full,
          weeklyCounts: a.weeklyCounts,
          fullCounts: a.fullCounts,
          snooze: a.snooze,
        }
      : null,
    assessment_sessions: sessions,
    assessment_answers: compact
      ? answers.filter((a) => a.result !== "正确").slice(0, 30)
      : answers,
    external_results: testId
      ? []
      : (a?.external.filter((r) => r.date >= from && r.date <= to) ?? []),
    weak_items: compact ? weak_items.slice(0, 20) : weak_items,
    memory_summary: memory
      ? {
          ...memory.summary,
          directions: memory.summary.directions.map((x) => ({
            ...x,
            period_pairs: paired(events.filter((r) => r.mode === x.direction)),
          })),
          period_pairs: paired(events),
          period_again: events.filter((e) => e.rating === 1).length,
        }
      : null,
    memory_cards: compact ? null : (memory?.cards ?? null),
    long_unreviewed:
      memory?.cards
        .filter((c) => c.long_unreviewed)
        .slice(0, compact ? 20 : undefined) ?? null,
    comparison_metrics: {
      predicted: summary.predicted,
      review_recall: summary.review_recall,
      test_accuracy: tests.accuracy,
      test_samples: tests.graded,
    },
    data_quality: [
      "仅含本机可见历史。撤销和重置的评分不进汇总。旧事件缺字段为 null，口头作答不推断正误。",
      "到期按每天截止时刻重建，含逾期，使用当前归档和方向配置。复习成功取记得、简单。预测取当前算法版本复习前状态。",
      "测试跳过和待核不计分母，部分正确单列。输入含打字时间。比较仅同范围、题量配置和版本且至少10份已判答案。",
      "计划天数只统计本机当前时区已导入任务的日期。上限不是任务，覆盖率不等于掌握率。",
      ...(compact
        ? ["精简版不含原始学习事件和卡片，最多20个薄弱项和30个非正确测试答案。"]
        : []),
    ],
  };
}
export type Diagnosis = ReturnType<typeof diagnose>;
