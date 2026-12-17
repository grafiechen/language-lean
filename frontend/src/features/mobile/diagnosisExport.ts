import { trainingLines } from "./conjugationReport";
import Papa from "papaparse";
import { percent } from "./assessment";
import { modes } from "./study";
import type { Diagnosis } from "./diagnosis";
const fmt = (v: number | null) =>
  v === null ? "未记录" : Math.round(v) + " ms";
const value = (v: unknown) => v ?? "未记录";
function clean(v: string) {
  return v.replace(
    /(?:Bearer\s+[\w.\-]+|sk-[\w-]{10,}|(?:api[_-]?key|password|token|密码|密钥)\s*[:=：]\s*[^\s,;"，]+)/gi,
    "[已隐藏]",
  );
}
export function markdown(d: Diagnosis) {
  const p = d.report_period,
    x = d.totals,
    q = d.settings.limits,
    c = d.comparison_metrics;
  const lines = [
    "# 日语学习诊断 · " + p.from + " 至 " + p.to,
    "生成于 " + d.exported_at + " · " + d.timezone + " · " + d.export_id,
    "周期起点 " +
      (d.learning_plan?.start ?? "未设置") +
      " · " +
      (d.learning_plan?.book ?? "未指定词单"),
    "每日上限（词 / 词卡 / 句 / 句卡） " +
      [q.words, q.wordCards, q.sentences, q.sentenceCards].join(" / ") +
      " · FSRS " +
      d.fsrs_configuration.version +
      " · 目标 " +
      percent(d.fsrs_configuration.retention),
  ];
  if (d.daily_statistics.length) {
    const last = d.daily_statistics.at(-1)!;
    lines.push(
      "## 学习执行",
      "已导入计划天数 " +
        value(x.planned_days) +
        "，实际 " +
        x.study_days +
        " / " +
        x.calendar_days +
        " 天 · 最长连续 " +
        x.longest_streak +
        " 天 · 日均 " +
        fmt(x.average_ms_per_day),
      "新词 " +
        x.new_words +
        " 个 / " +
        x.new_word_cards +
        " 张，新句 " +
        x.new_sentences +
        " 句 / " +
        x.new_sentence_cards +
        " 张。",
      "复习 " +
        x.reviewed_entries +
        " 项 / " +
        x.reviewed_cards +
        " 卡 / " +
        x.reviews +
        " 次 · 重学 " +
        x.relearning +
        " 次 · 有效答题 " +
        Math.round(x.response_ms / 1000) +
        " 秒",
      "截至期末待复习 " +
        last.due_remaining +
        " 张，逾期 " +
        last.overdue +
        " 张。",
      "FSRS 预测 " +
        percent(c.predicted) +
        "（" +
        x.prediction_samples +
        "） · 复习自评成功 " +
        percent(c.review_recall) +
        " · 测试正确 " +
        percent(c.test_accuracy) +
        "（" +
        c.test_samples +
        "）",
      "## 方向表现",
      "|方向|评分|首次复习成功|Again|平均|中位|P90|",
      "|---|---:|---:|---:|---:|---:|---:|",
    );
    for (const row of d.direction_statistics)
      lines.push(
        "|" +
          [
            row.label,
            row.events,
            percent(row.first_review_recall),
            percent(row.ratings[0]!.ratio),
            fmt(row.mean_ms),
            fmt(row.median_ms),
            fmt(row.p90_ms),
          ].join("|") +
          "|",
      );
    lines.push(
      "## 词单覆盖",
      ...d.deck_progress.map(
        (b) =>
          "- " +
          b.book +
          " " +
          b.covered +
          "/" +
          b.total +
          " · " +
          percent(b.coverage),
      ),
    );
    lines.push(
      "## 每日趋势",
      "|日期|新增词/句|新增词卡/句卡|完成到期/总到期|逾期|复习次数|答题秒|",
      "|---|---|---|---|---|---|---|",
    );
    for (const r of d.daily_statistics)
      lines.push(
        "|" +
          [
            r.date,
            r.new_words + "/" + r.new_sentences,
            r.new_word_cards + "/" + r.new_sentence_cards,
            r.due_completed + "/" + r.due_distinct,
            r.overdue,
            r.reviews,
            Math.round(r.response_ms / 1000),
          ].join("|") +
          "|",
      );
    for (const kind of ["word", "sentence"]) {
      lines.push(kind === "word" ? "## 薄弱词汇" : "## 薄弱句子");
      for (const i of d.weak_items.filter((i) => i.kind === kind))
        lines.push(
          "- " +
            [
              i.entry_id,
              i.word,
              i.reading,
              i.meaning,
              i.books?.join(" / "),
              i.level,
              modes[i.direction],
              "作答 " + value(i.wrong_answer),
              "最近 " + i.last_reviewed_at,
              "累计复习 " + i.total_reviews,
              "忘记 " + i.again_count,
              "最近评级 " + i.latest_rating,
              "到期 " + i.next_due_at,
              JSON.stringify(i.fsrs_state),
            ]
              .map(value)
              .join(" · "),
        );
    }
    const m = d.memory_summary;
    if (m) {
      const pairs = m.period_pairs;
      const counts = (o: Record<string, number>) =>
        Object.entries(o)
          .map(([k, v]) => k + " " + v)
          .join(" · ");
      lines.push(
        "## 导出时的记忆风险 · " + m.calculated_at,
        "当前 R 分布（含下界，最后一组含 100%） " +
          counts(m.retrievability_distribution),
        "风险分界 " +
          m.settings.thresholds.join(" / ") +
          " · " +
          counts(m.distribution),
        "到期 " +
          m.due +
          "（含逾期 " +
          m.overdue +
          "）· 逾期天数 " +
          counts(m.overdue_distribution),
        "当前卡累计 Again " +
          m.again_count +
          " · FSRS lapses " +
          m.lapses +
          " · 报告期 Again " +
          m.period_again,
        "同期可配对复习 " +
          pairs.n +
          " 次 · 复习前预测 " +
          percent(pairs.predicted) +
          " · 实际非 Again " +
          percent(pairs.recalled),
        ...m.directions.map(
          (x) =>
            "- " +
            modes[x.direction] +
            " 平均 R " +
            percent(x.mean) +
            "（" +
            x.n +
            " 张） · " +
            counts(x.distribution) +
            " · 同期配对 " +
            x.period_pairs.n +
            " 次，预测 " +
            percent(x.period_pairs.predicted) +
            "，实际非 Again " +
            percent(x.period_pairs.recalled),
        ),
        "## 至少 " +
          m.settings.longDays +
          " 天未复习 · " +
          m.long_count +
          " 张" +
          (d.compact ? "（最多展示 20 张）" : ""),
        ...(d.long_unreviewed ?? []).map(
          (r) =>
            "- " +
            r.card_id +
            " " +
            r.word +
            " " +
            r.last_reviewed_at +
            " · " +
            r.risk +
            " · R " +
            percent(r.retrievability),
        ),
      );
    }
  }
  lines.push("## 阶段测试");
  if (!d.assessment_sessions.length) lines.push("尚无已完成测试。");
  for (const t of d.assessment_sessions) {
    const diff = (v: typeof t.previous) =>
      v ? (v.change * 100).toFixed(1) + " 个百分点" : "样本不足或不可比";
    lines.push(
      "### " + [t.completed_at, t.kind, t.scope, t.book].join(" · "),
      t.graded +
        " 题已判 · " +
        percent(t.accuracy) +
        " · 相对基线 " +
        diff(t.baseline) +
        " · 相对上次 " +
        diff(t.previous),
    );
    for (const m of t.directions.filter((m) => m.total))
      lines.push(
        "- " +
          modes[m.mode] +
          " " +
          m.total +
          " 题 · " +
          percent(m.accuracy) +
          " · 均值 / 中位 / P90 " +
          [m.mean_ms, m.median_ms, m.p90_ms].map(fmt).join(" / "),
      );
    for (const b of t.strata.filter((b) => b.total))
      lines.push(
        "- " + b.bucket + " " + b.total + " 题 · " + percent(b.accuracy),
      );
    for (const a of d.assessment_answers.filter(
      (a) => a.assessment_id === t.id && a.result !== "正确",
    ))
      lines.push(
        "- " +
          [
            a.result,
            a.question_content,
            "作答 " + value(a.user_answer),
            "参考 " + a.expected_answers.join(" / "),
          ].join(" · "),
      );
  }
  for (const r of d.external_results)
    lines.push("- 外部测评 " + r.date + " " + r.label + " " + r.percent + "%");
  if (d.memory_summary) lines.push(...trainingLines(d));
  return clean(lines.concat("## 数据说明", ...d.data_quality).join("\n\n"));
}
export function csv(d: Diagnosis) {
  const data = [
    ...(d.vocabulary_entries ?? []).map((row) => ({ type: "word", ...row })),
    ...(d.sentence_entries ?? []).map((row) => ({ type: "sentence", ...row })),
    ...d.assessment_sessions.map((row) => ({ type: "test", ...row })),
    ...(d.memory_summary
      ? [{ type: "memory_summary", ...d.memory_summary }]
      : []),
    ...(d.memory_cards ?? []).map((row) => ({ type: "memory", ...row })),
    ...(d.review_events ?? []).map((row) => ({ type: "review", ...row })),
    ...d.assessment_answers.map((row) => ({ type: "assessment", ...row })),
    ...d.daily_statistics.map((row) => ({ type: "day", ...row })),
    ...d.external_results.map((row) => ({ type: "external", ...row })),
  ];
  const fields = [
    ...new Set([
      "type",
      "export_id",
      ...data.flatMap((row) => Object.keys(row)),
    ]),
  ];
  return (
    "\ufeff" +
    Papa.unparse(
      {
        fields,
        data: data.map((row) => {
          const record: Record<string, unknown> = {
            ...row,
            export_id: d.export_id,
          };
          return fields.map((k) => {
            const v = record[k];
            return v === undefined
              ? ""
              : v === null
                ? "null"
                : typeof v === "object"
                  ? clean(JSON.stringify(v))
                  : typeof v === "string"
                    ? clean(v)
                    : v;
          });
        }),
      },
      { escapeFormulae: true },
    )
  );
}
export function exportDiagnostic(d: Diagnosis, format: "md" | "csv" | "json") {
  const payload =
    format === "md"
      ? markdown(d)
      : format === "csv"
        ? csv(d)
        : JSON.stringify(
            d,
            (_, v) => (typeof v === "string" ? clean(v) : v),
            2,
          );
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([payload], {
      type:
        { md: "text/markdown", csv: "text/csv", json: "application/json" }[
          format
        ] + ";charset=utf-8",
    }),
  );
  link.download =
    "diagnosis-" +
    d.report_period.from +
    "-" +
    d.report_period.to +
    "-" +
    d.export_id.slice(0, 8) +
    "." +
    format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
