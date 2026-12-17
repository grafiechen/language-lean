<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { day, type Study } from "./study";
import { diagnose, firstDate, type Diagnosis } from "./diagnosis";
import { exportDiagnostic } from "./diagnosisExport";
import { moveDay, percent } from "./assessment";
import { accountKey } from "../../platform/web/database";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import type { AccountScope } from "../../core/reviews";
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
function range(days: number) {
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
    <div class="line">
      <button v-for="n in [1, 7, 28]" :key="n" @click="range(n)">
        {{ n === 1 ? "今日" : n + " 天" }}{{ quick ? "报告" : "" }}
      </button>
    </div>
    <small v-if="quick">精简版含薄弱项和作答内容。自行检查后再分享。</small>
    <template v-else>
      <div class="grid">
        <button @click="range(0)">完整学习历史</button
        ><button
          :disabled="!state.assessment"
          @click="
            range(1);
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
            @change="report = undefined" /></label
        ><label
          >报告截止<input type="date" v-model="to" @change="report = undefined"
        /></label>
      </div>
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
