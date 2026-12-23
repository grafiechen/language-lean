<script setup lang="ts">
import { computed, ref, shallowRef, watch } from "vue";
import { modes, day, type Study } from "./study";
import { diagnose, firstDate, type Diagnosis } from "./diagnosis";
import { exportDiagnostic } from "./diagnosisExport";
import { moveDay, percent } from "./assessment";
import { accountKey } from "../../platform/web/database";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import type { AccountScope } from "../../core/reviews";
import { calendarRange, periods, periodSummary } from "./daily";
const emit = defineEmits<{
  summary: [data: ReturnType<typeof periodSummary>, name: string];
}>();
const props = defineProps<{
  state: Study;
  today: string;
  quick?: boolean;
  scope: AccountScope;
}>();
const format = ref<"md" | "csv" | "json">("md"),
  compact = ref(false),
  from = ref(moveDay(props.today, -6)),
  to = ref(props.today),
  test = ref(""),
  warning = ref("");
const history = computed(
  () =>
    props.state.assessment?.sessions
      .filter((t) => t.completedAt)
      .slice()
      .reverse() ?? [],
);
const report = shallowRef<Diagnosis>();
const peak = computed(() =>
  Math.max(
    1,
    ...(report.value?.daily_statistics ?? []).flatMap((d) => [
      d.new_word_cards + d.new_sentence_cards,
      d.overdue,
    ]),
  ),
);

const period = ref<keyof typeof periods>("seven");
function selectPeriod() {
  test.value = "";
  warning.value = "";
  report.value = undefined;
  if (period.value === "custom") return;
  const dates = calendarRange(props.today, period.value);
  from.value = dates.from;
  to.value = dates.to;
}
watch(
  () => props.today,
  () => {
    if (!test.value) selectPeriod();
  },
);
watch([from, to, test], () => {
  warning.value = "";
  report.value = undefined;
});
const summary = computed(() => {
  if (test.value || props.quick) return;
  try {
    return periodSummary(props.state, period.value, new Date(), {
      from: from.value,
      to: to.value,
    });
  } catch {
    return;
  }
});
function range(days: number) {
  period.value =
    days === 1
      ? "today"
      : days === 7
        ? "seven"
        : days === 28
          ? "fourWeeks"
          : "custom";
  test.value = "";
  from.value = days ? moveDay(props.today, 1 - days) : firstDate(props.state);
  to.value = props.today;
  report.value = undefined;
  if (props.quick) {
    compact.value = true;
    make(true);
  }
}
async function make(download: boolean) {
  warning.value = "";
  try {
    const owner = accountKey(props.scope);
    const plans = await db.mobilePlans
      .where("accountKey")
      .equals(owner)
      .toArray();
    if (owner !== accountKey(props.scope)) return;
    const data = diagnose(
      props.state,
      from.value,
      to.value,
      compact.value && format.value !== "csv",
      test.value,
      new Date(),
      plans.map((v) => v.plan),
    );
    report.value = data;
    if (download) exportDiagnostic(data, format.value);
  } catch (e) {
    warning.value = (e as Error).message;
  }
}
</script>
<template>
  <section>
    <h2>{{ quick ? "学习报告 · Markdown" : "阶段分析与导出" }}</h2>
    <div v-if="quick" class="line">
      <button v-for="n in [1, 7, 28]" :key="n" @click="range(n)">
        {{ n === 1 ? "今日" : n + " 天" }}{{ quick ? "报告" : "" }}
      </button>
    </div>
    <small v-if="quick">精简版含薄弱项和作答内容。自行检查后再分享。</small>
    <template v-else
      ><label
        >学习报告<select aria-label="学习报告" v-model="period" @change="selectPeriod">
          <option v-for="(label, key) in periods" :key="key" :value="key">
            {{ label }}
          </option>
        </select></label
      >
      <div class="grid">
        <button @click="range(0)">完整学习历史</button
        ><button
          :disabled="!state.assessment"
          @click="
            range(1);
            period = 'custom';
            from = state.assessment?.start ?? today;
          "
        >
          整个周期
        </button>
      </div>
      <label
        >单次测试<select v-model="test" @change="report = undefined">
          <option value="">按学习日期</option>
          <option v-for="t in history" :value="t.id" :key="t.id">
            {{ day(t.completedAt!, state.timezone) }} · {{ t.kind }} ·
            {{ t.id.slice(0, 6) }}
          </option>
        </select></label
      >
      <div v-if="!test" class="grid">
        <label
          >报告起日<input
            type="date"
            v-model="from"
            :max="today"
            @input="period = 'custom'" /></label
        ><label
          >报告截止<input
            type="date"
            v-model="to"
            :max="today"
            @input="period = 'custom'"
        /></label>
      </div>
      <template v-if="summary">
        <small
          >{{ summary.from }} 至 {{ summary.to }} · {{ state.timezone }}</small
        >
        <p>
          学习 {{ summary.days }} 天 · {{ summary.items }} 个词句 ·
          {{ summary.events }} 次评分 · 答题
          {{ Math.round(summary.responseMs / 1000) }} 秒
          <small>外部 Podcast 听力 {{ summary.externalPodcastMinutes }} 分钟</small>
        </p>
        <details v-if="summary.events">
          <summary>分方向自评</summary>
          <p v-for="row in summary.byMode" :key="row.mode">
            {{ row.label }} · {{ row.reviews }} 次 · 忘记 {{ row.forgotten }} ·
            困难 {{ row.difficult }}
          </p>
        </details>
        <button
          @click="
            emit('summary', summary, 'study-' + summary.from + '-' + summary.to)
          "
        >
          导出脱敏{{
            period === "month" || period === "lastMonth"
              ? "月报"
              : period === "week" || period === "lastWeek"
                ? "周报"
                : "摘要"
          }}
        </button> </template
      ><small v-else-if="!test" role="alert"
        >请检查起止日期，截止日不能晚于今天。</small
      >
      <label
        >报告格式<select v-model="format">
          <option value="md">Markdown</option>
          <option value="json">JSON</option>
          <option value="csv">CSV 明细</option>
        </select></label
      >
      <label v-if="format !== 'csv'"
        ><input
          type="checkbox"
          v-model="compact"
        />精简报告（省略原始复习事件，限制错题明细）</label
      >
      <small
        >仅在本机生成。报告包含词句与实际答案，分享前请检查个人输入。</small
      >
      <div class="grid">
        <button @click="make(false)">查看分析</button
        ><button class="primary" @click="make(true)">导出诊断报告</button>
      </div>
      <template v-if="report">
        <details v-if="report.memory_summary">
          <summary>
            生成报告时的记忆风险 · 到期
            {{ report.memory_summary.due }} 张，含逾期
            {{ report.memory_summary.overdue }} 张
          </summary>
          <template v-for="m in [report.memory_summary]" :key="m.calculated_at">
            <details>
              <summary>当前 R 分布（含下界，最后一组含 100%）</summary>
              <span v-for="(n, k) in m.retrievability_distribution" :key="k"
                >{{ k }} {{ n }} 张　</span
              >
            </details>
            <p>
              {{ m.calculated_at }} · {{ m.settings.longDays }} 天以上未复习
              {{ m.long_count }} 张
            </p>
            <p>
              <span v-for="(n, k) in m.distribution" :key="k"
                >{{ k }} {{ n }}　</span
              >
            </p>
            <p>
              逾期天数 ·
              <span v-for="(n, k) in m.overdue_distribution" :key="k"
                >{{ k }} 天 {{ n }} 张　</span
              >
            </p>
            <p>
              报告期 Again {{ m.period_again }} 次 · 当前卡累计 Again
              {{ m.again_count }} 次 · FSRS 遗忘 {{ m.lapses }} 次
            </p>
            <p>
              同期有预测的复习 {{ m.period_pairs.n }} 次 · 答题前预测
              {{ percent(m.period_pairs.predicted) }} · 实际回忆成功（含困难）
              {{ percent(m.period_pairs.recalled) }}
            </p>
            <details v-for="x in m.directions" :key="x.direction">
              <summary>
                {{ modes[x.direction] }} · 平均 R {{ percent(x.mean) }} ·
                {{ x.n }} 张可计算
              </summary>
              <p>
                同期配对 {{ x.period_pairs.n }} 次 · 预测
                {{ percent(x.period_pairs.predicted) }} · 实际非 Again
                {{ percent(x.period_pairs.recalled) }}
              </p>
              <span v-for="(n, k) in x.distribution" :key="k"
                >{{ k }} {{ n }}　</span
              >
            </details>
            <p
              v-for="c in report.long_unreviewed?.slice(0, 10)"
              :key="c.card_id"
            >
              {{ c.word }} · {{ modes[c.direction] }} · {{ c.risk }} ·
              {{ Math.floor(c.elapsed_days!) }} 天
            </p>
            <small>这里列出前 10 张，完整明细可导出 JSON 或 CSV。</small>
          </template>
        </details>
        <p>{{ report.report_period.from }} 至 {{ report.report_period.to }}</p>
        <template v-if="!test">
          <p>
            学习 {{ report.totals.study_days }} 天 · 最长连续
            {{ report.totals.longest_streak }} 天 · 日均
            {{ Math.round((report.totals.average_ms_per_day ?? 0) / 1000) }} 秒
          </p>
          <p>
            复习 {{ report.totals.reviewed_entries }} 项 ·
            {{ report.totals.reviewed_cards }} 卡 ·
            {{ report.totals.reviews }} 次
          </p>
          <small
            >FSRS 预测 {{ percent(report.comparison_metrics.predicted) }} ·
            复习自评 {{ percent(report.comparison_metrics.review_recall) }} ·
            阶段测试
            {{ percent(report.comparison_metrics.test_accuracy) }}</small
          >
          <details>
            <summary>学习与积压趋势</summary>
            <small
              >近 28 个报告日 · 蓝色为新卡，橙色为逾期。两行使用相同刻度，上限
              {{ peak }} 张。</small
            >
            <div
              class="bars"
              v-for="d in report.daily_statistics.slice(-28)"
              :key="'bar' + d.date"
            >
              <span>{{ d.date.slice(5) }}</span>
              <div>
                <i
                  :style="{
                    width:
                      (100 * (d.new_word_cards + d.new_sentence_cards)) / peak +
                      '%',
                  }"
                ></i
                ><i :style="{ width: (100 * d.overdue) / peak + '%' }"></i>
              </div>
              <small
                >{{ d.new_word_cards + d.new_sentence_cards }} /
                {{ d.overdue }}</small
              >
            </div>
            <p v-for="d in report.daily_statistics" :key="d.date">
              {{ d.date }} · 新词 {{ d.new_words }} · 新句
              {{ d.new_sentences }} · 到期完成 {{ d.due_completed }} /
              {{ d.due_distinct }} · 逾期 {{ d.overdue }} · 作答中位
              {{ d.median_ms ?? "—" }} ms
            </p>
          </details>
          <details>
            <summary>词单覆盖与方向表现</summary>
            <p v-for="b in report.deck_progress" :key="b.book">
              {{ b.book }} · {{ b.covered }} / {{ b.total }}
            </p>
            <p v-for="r in report.direction_statistics" :key="r.mode">
              {{ r.label }} · {{ r.events }} 次 · 首次复习
              {{ percent(r.first_review_recall) }} · 中位
              {{ r.median_ms ?? "—" }} ms
            </p>
          </details>
          <details>
            <summary>薄弱项 · {{ report.weak_items.length }}</summary>
            <p v-for="i in report.weak_items" :key="i.card_id">
              {{ i.word }} · {{ i.reading }} · {{ i.meaning }} · 忘记
              {{ i.again_count }} 次
            </p>
          </details></template
        >
        <p v-for="t in report.assessment_sessions" :key="t.id">
          {{ t.completed_at ? day(t.completed_at, state.timezone) : "—" }} ·
          {{ t.kind }} · {{ t.graded }} 题已判 · {{ percent(t.accuracy) }} · P90
          {{ t.p90_ms ?? "—" }} ms
          <progress
            v-if="t.accuracy !== null"
            max="1"
            :value="t.accuracy"
            aria-label="阶段测试正确率"
          />
        </p>
        <small
          >评分不是客观考试成绩，覆盖率不代表掌握率。仅统计本机已知记录。</small
        >
      </template>
    </template>
    <p role="alert" v-if="warning">{{ warning }}</p>
  </section>
</template>
<style scoped>
.bars {
  display: grid;
  grid-template-columns: auto 1fr auto;
  gap: 0.6rem;
  align-items: center;
  font-size: 0.82rem;
}
.bars i {
  display: block;
  height: 6px;
  background: #417eda;
  border-radius: 4px;
  margin: 3px 0;
}
.bars i + i {
  background: #da8435;
}
progress {
  display: block;
  width: 100%;
  accent-color: #417eda;
}
</style>
