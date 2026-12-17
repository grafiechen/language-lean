<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { AccountScope } from "../../core/reviews";
import { accountKey } from "../../platform/web/database";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import { active, day, modes, type Mode, type Study } from "./study";
import {
  slots,
  acceptPlan,
  dailySummary,
  parsePlan,
  tomorrow,
  type DailyPlan,
} from "./daily";
const props = defineProps<{
  state: Study;
  today: string;
  scope: AccountScope;
}>();
const emit = defineEmits<{
  download: [value: unknown, name: string];
  choose: [mode: Mode, count: number];
}>();
const plans = ref<DailyPlan[]>([]),
  raw = ref(""),
  preview = ref<DailyPlan>(),
  message = ref(""),
  busy = ref(false),
  loaded = ref(false);
const current = computed(() => plans.value.find((p) => p.date === props.today));
const tasks = computed(
  () =>
    current.value?.tasks.map((t) => ({
      ...t,
      done: ratings.value.filter((r) => r.mode === t.mode).length,
    })) ?? [],
);
const ratings = computed(() =>
  active(props.state).filter(
    (r) => day(r.reviewedAt, props.state.timezone) === props.today,
  ),
);
watch(
  () => [accountKey(props.scope), props.today] as const,
  async ([key, date], _, cleanup) => {
    let stale = false;
    cleanup(() => {
      stale = true;
    });
    raw.value = "";
    preview.value = undefined;
    plans.value = [];
    loaded.value = false;
    message.value = "";
    try {
      const rows = await db.mobilePlans.bulkGet([
        [key, date],
        [key, tomorrow(date)],
      ]);
      if (!stale) {
        plans.value = rows.flatMap((r) => (r ? [r.plan] : []));
        loaded.value = true;
      }
    } catch {
      if (!stale) message.value = "无法读取本机计划，请刷新重试";
    }
  },
  { immediate: true },
);
function inspect() {
  preview.value = undefined;
  message.value = "";
  try {
    const parsed = parsePlan(raw.value, props.today);
    if (parsed.timezone !== props.state.timezone)
      throw Error("请使用当前学习时区的计划");
    preview.value = parsed;
  } catch (e) {
    message.value = (e as Error).message;
  }
}
async function confirm() {
  const p = preview.value;
  if (!p || busy.value) return;
  busy.value = true;
  try {
    const changed = await acceptPlan(
      db,
      props.scope,
      p,
      plans.value.find((a) => a.date === p.date),
    );
    if (preview.value !== p) return;
    plans.value = [...plans.value.filter((a) => a.date !== p.date), p];
    message.value = changed ? "已保存到本机" : "与已有计划相同";
    preview.value = undefined;
    raw.value = "";
  } catch (e) {
    message.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section>
    <h2>今日任务</h2>
    <small v-if="!tasks.length">自由学习 · 按学习时区统计</small>
    <button
      v-for="t in tasks"
      :key="t.mode"
      :disabled="t.done >= t.target"
      @click="emit('choose', t.mode, t.target - t.done)"
    >
      {{ slots[t.slot] }} · {{ modes[t.mode] }} {{ t.done }} / {{ t.target }}
      {{ t.done >= t.target ? "已完成" : "去学习" }}
    </button>
    <details>
      <summary>与 ChatGPT 交换计划</summary>
      <p>
        手动上传日报给 ChatGPT，再粘贴它返回的
        JSON。日报只含汇总、目标和模板，不含账号、原文或作答。任务仅保存在此设备，不随学习备份同步。
      </p>
      <button
        :disabled="!loaded"
        @click="
          emit('download', dailySummary(state, new Date(), current), 'chatgpt')
        "
      >
        导出脱敏日报
      </button>
      <div v-for="p in plans" :key="p.date">
        {{ p.date }} ·
        {{
          p.tasks
            .map((t) => slots[t.slot] + modes[t.mode] + t.target + "次")
            .join("、")
        }}
        <button @click="emit('download', p, 'plan-' + p.date)">导出计划</button>
      </div>
      <textarea
        v-model="raw"
        rows="3"
        maxlength="16384"
        aria-label="任务 JSON"
        placeholder="粘贴今天或明天的任务 JSON"
        :disabled="busy"
        @input="
          preview = undefined;
          message = '';
        "
      />
      <button :disabled="!loaded || !raw || busy" @click="inspect">
        预览任务
      </button>
      <div v-if="preview">
        {{ preview.date }} ·
        {{
          plans.some((p) => p.date === preview?.date)
            ? "将替换该日计划"
            : "新增计划"
        }}
        <p v-for="t in preview.tasks" :key="t.mode">
          {{ slots[t.slot] }} · {{ modes[t.mode] }} {{ t.target }} 次
        </p>
        <button :disabled="busy" @click="confirm">确认保存任务</button>
      </div>
    </details>
    <p role="status">{{ message }}</p>
  </section>
</template>
<style scoped>
section {
  gap: 6px;
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 16px;
  background: var(--card);
  overflow-wrap: anywhere;
}
h2 {
  font-size: 18px;
  margin: 0;
}
section details {
  padding: 0;
  margin-top: 4px;
}
button,
summary,
textarea {
  font: inherit;
  min-height: 44px;
  width: 100%;
  color: inherit;
  box-sizing: border-box;
  padding: 10px 6px;
}
button,
textarea {
  background: var(--soft);
  border: 1px solid var(--line);
  border-radius: 10px;
  margin: 4px 0;
}
textarea {
  font-size: 16px;
  resize: vertical;
}
summary {
  cursor: pointer;
}
p:empty {
  display: none;
}
</style>
