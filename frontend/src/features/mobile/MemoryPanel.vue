<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { choices, modes, type Mode, type Item, type Study } from "./study";
import { defaults, memorySettings } from "./memorySettings";
import { snapshot, labels, recovery } from "./memory";
import { percent } from "./assessment";
const props = defineProps<{
  state: Study;
  now: number;
  items: Item[];
  busy: boolean;
  save: (fn: (s: Study) => void) => Promise<boolean>;
}>();
defineEmits<{ start: [tasks: { item: Item; mode: Mode }[]] }>();
const view = computed(() =>
    snapshot(props.state, new Date(props.now), props.items),
  ),
  summary = computed(() => view.value.summary),
  batch = computed(() => recovery(props.state, view.value, props.items));
const form = ref(structuredClone(defaults)),
  policy = ref<NonNullable<Study["backlog"]>>("normal"),
  message = ref("");
watch(
  () => props.state,
  (s) => {
    form.value = memorySettings.parse(s.memory ?? defaults);
    policy.value = s.backlog ?? "normal";
    message.value = "";
  },
  { immediate: true },
);
async function apply() {
  const result = memorySettings.safeParse(form.value);
  if (!result.success) {
    message.value =
      "分界值须在 0 与 1 之间并严格递减。天数、分钟和张数请填写范围内的整数。";
    return;
  }
  message.value = (await props.save((s) => {
    s.memory = result.data;
    s.backlog = policy.value;
  }))
    ? "已保存"
    : "保存失败，请重试";
}
const days = ref(0),
  level = ref(""),
  direction = ref(""),
  status = ref("已学习"),
  limit = ref(12);
watch([days, level, direction, status], () => (limit.value = 12));
const rows = computed(() =>
  view.value.cards
    .filter(
      (c) =>
        (!days.value || (c.elapsed_days ?? -1) >= days.value) &&
        (!level.value || level.value === c.risk) &&
        (!direction.value || direction.value === c.direction) &&
        (status.value === "全部" ||
          (status.value === "已学习"
            ? !!c.last_reviewed_at
            : status.value === "到期"
              ? c.due
              : status.value === "逾期"
                ? c.overdue
                : status.value === "长期未复习"
                  ? c.long_unreviewed
                  : status.value === "最近一次忘记"
                    ? c.last_failed
                    : !!c.last_reviewed_at && !c.due)),
    )
    .sort((a, b) => (b.elapsed_days ?? -1) - (a.elapsed_days ?? -1)),
);
</script>
<template>
  <section class="memory">
    <strong>记忆风险与积压恢复</strong>
    <p>
      到期 {{ summary.due }} 张（含逾期 {{ summary.overdue }}） ·
      {{ summary.settings.longDays }} 天以上未复习 {{ summary.long_count }} 张
    </p>
    <small
      >今天已学 {{ Math.floor(view.spent / 60000) }} 分钟 · 恢复预算剩余
      {{ Math.floor(batch.remaining / 60000) }} 分
      {{ Math.floor(batch.remaining / 1000) % 60 }} 秒</small
    >
    <button
      :disabled="busy || !batch.tasks.length"
      @click="$emit('start', batch.tasks)"
    >
      分批恢复 · {{ batch.tasks.length }} 张 · 约
      {{ Math.ceil(batch.estimated / 1000) }} 秒
    </button>
    <small
      >按当前词单选到期卡，最早到期优先，再结合逾期天数、预测、忘记次数、重点或重要标签及方向排序。下方筛选只影响明细。</small
    >
    <small v-if="summary.due && !batch.tasks.length"
      >预算不足，可调整分钟数或使用普通复习。</small
    >
    <details>
      <summary>风险与恢复设置</summary>
      <label
        >全库有逾期时<select v-model="policy">
          <option value="normal">正常新学</option>
          <option value="half">新学减半</option>
          <option value="pause">暂停新学</option>
        </select></label
      >
      <label
        >每日预算（1–1440 分钟）<input
          type="number"
          v-model.number="form.minutes"
          min="1"
          max="1440"
      /></label>
      <label
        >每批上限（1–100 张）<input
          type="number"
          v-model.number="form.batch"
          min="1"
          max="100"
      /></label>
      <small
        >扣除全库今日评分耗时，按各方向最近 30 次有效耗时的中位数估算，每张至少
        3 秒，无记录按 15 秒。普通复习不限时。</small
      >
      <label
        >长期未复习（1–3650 天）<input
          type="number"
          v-model.number="form.longDays"
          min="1"
          max="3650"
      /></label>
      <label v-for="(_, i) in form.thresholds" :key="i"
        >{{ labels[i] }}下限<input
          type="number"
          v-model.number="form.thresholds[i]"
          min="0"
          max="1"
          step="0.01"
      /></label>
      <small
        >低于最后一个分界值为极高遗忘风险。仅供参考，预测不会产生评分。</small
      >
      <button :disabled="busy" @click="apply">保存恢复设置</button>
      <p role="status">{{ message }}</p>
    </details>
    <details>
      <summary>
        查看风险明细 · 极高风险 {{ summary.distribution[labels[4]] }} 张
      </summary>
      <small
        >R 是当前预测记忆率。FSRS 按上次评分后经过的完整 24
        小时计算，同一天内预测可能保持不变。上次忘记和到期时间单独显示。</small
      >
      <label
        >记录<select v-model="status">
          <option
            v-for="x in [
              '全部',
              '已学习',
              '到期',
              '逾期',
              '未到期',
              '长期未复习',
              '最近一次忘记',
            ]"
            :key="x"
          >
            {{ x }}
          </option>
        </select></label
      >
      <label
        >距离上次学习<select v-model="days">
          <option :value="0">不限时间</option>
          <option v-for="n in [7, 14, 30, 60, 90]" :key="n" :value="n">
            {{ n }} 天以上
          </option>
        </select></label
      >
      <label
        >预测记忆率<select
          v-model="level"
          @change="
            if (level === '未学习') {
              status = '全部';
              days = 0;
            }
          "
        >
          <option value="">全部风险</option>
          <option v-for="x in labels" :key="x" :value="x">
            {{ x }} · {{ summary.distribution[x] }}
          </option>
        </select></label
      >
      <label
        >学习方向<select v-model="direction">
          <option value="">全部方向</option>
          <option v-for="m in choices" :key="m" :value="m">
            {{ modes[m] }}
          </option>
        </select></label
      >
      <small
        >共 {{ rows.length }} 张 ·
        逾期从到期日的次日算起，未学习按可激活方向统计。</small
      >
      <p v-for="c in rows.slice(0, limit)" :key="c.card_id">
        <b>{{ c.word }}</b> · {{ modes[c.direction] }}<br />{{ c.risk }}
        {{ c.retrievability === null ? "" : percent(c.retrievability) }}
        <small v-if="c.elapsed_days !== null"
          >间隔 {{ Math.floor(c.elapsed_days) }} 天 ·
          {{
            c.overdue
              ? "逾期 " + c.overdue_days + " 天"
              : c.due
                ? "已到期"
                : "未到期"
          }}
          · 忘记 {{ c.historical_again_count }} 次{{
            c.last_failed ? " · 上次忘记" : ""
          }}</small
        >
      </p>
      <button v-if="rows.length > limit" @click="limit += 20">显示更多</button>
    </details>
  </section>
</template>
<style scoped>
.memory {
  overflow-wrap: anywhere;
}
.memory details,
.memory label,
.memory small {
  display: block;
  margin-block: 0.65rem;
}
.memory summary {
  cursor: pointer;
  padding-block: 0.4rem;
  font-weight: 600;
}
.memory select,
.memory input {
  width: 100%;
  min-width: 0;
}
</style>
