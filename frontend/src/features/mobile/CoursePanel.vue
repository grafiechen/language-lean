<script setup lang="ts">
import { ref, computed } from "vue";
import {
  grammar,
  grammarExercise,
  verbs,
  numbers,
  forms,
  type Exercise,
} from "./courses";
type Target =
  "recall" | "meaning" | "listening" | "shadow" | "puzzle" | "compose";
const emit = defineEmits<{
  podcast: [];
  practice: [name: string, items: Exercise[], target: Target];
}>();
const topic = ref("语法"),
  number = ref(8300),
  blank = ref(true);
const form = ref(""),
  category = ref(""),
  count = ref(10),
  target = ref<Target | "gap" | "rule" | "write">("recall");
const categories = [
  ...new Set(verbs.map((v) => v.prompt.split(" → ")[0]!.split(" · ")[1]!)),
];
/** 标准例句作为独立句子练习，原语法卡的进度不变。 */
function practice(set: Exercise[], mode = target.value) {
  if (!set.length) return;
  if (
    mode === "shadow" ||
    mode === "puzzle" ||
    mode === "compose" ||
    mode === "write"
  ) {
    emit(
      "practice",
      "语法例句",
      set.map((row) =>
        grammarExercise(row, mode === "write" ? "write" : "sentence"),
      ),
      mode === "write" ? "compose" : mode,
    );
  } else if (mode === "gap" || mode === "rule") {
    emit(
      "practice",
      mode === "gap" ? "语法填空" : "语法接续",
      set.map((row) => grammarExercise(row, mode)),
      "recall",
    );
  } else
    emit(
      "practice",
      topic.value,
      topic.value === "语法"
        ? set.map((row) => grammarExercise(row, "base"))
        : set,
      mode,
    );
}
const rows = computed(() =>
  topic.value === "语法"
    ? grammar
    : topic.value === "动词"
      ? verbs.filter(
          (row) =>
            (!form.value || row.prompt.endsWith(" → " + form.value)) &&
            (!category.value ||
              row.prompt.includes(" · " + category.value + " → ")),
        )
      : Number.isInteger(number.value) &&
          number.value >= 0 &&
          number.value <= 9999
        ? numbers(number.value)
        : [],
);
function random() {
  const set = [...rows.value];
  for (let i = set.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [set[i], set[j]] = [set[j]!, set[i]!];
  }
  if (Number.isInteger(count.value) && count.value >= 1 && count.value <= 10)
    practice(set.slice(0, count.value));
}
</script>
<template>
  <div class="course">
    <div class="pieces">
      <button
        v-for="t in ['语法', '动词', '数字', 'Podcast']"
        :key="t"
        :aria-pressed="topic === t"
        @click="
          if (t === 'Podcast') {
            emit('podcast');
          } else {
            topic = t;
            target = 'recall';
            blank = true;
          }
        "
      >
        {{ t }}
      </button>
    </div>
    <template v-if="topic !== 'Podcast'"
      ><label v-if="topic === '数字'"
        >整数 0–9999<input
          type="number"
          min="0"
          max="9999"
          v-model.number="number"
      /></label>
      <small v-if="topic === '数字'"
        >1–12 可练月份，1–31 可练日期，0–23 可练小时，0–59 可练分钟，0–99
        可练人数和本数。</small
      >
      <div v-if="topic === '动词'" class="grid">
        <label
          >动词分类<select v-model="category">
            <option value="">全部分类</option>
            <option v-for="c in categories" :key="c">{{ c }}</option>
          </select></label
        >
        <label
          >指定活用<select v-model="form">
            <option value="">全部形式</option>
            <option v-for="f in forms" :key="f">{{ f }}</option>
          </select></label
        >
      </div>
      <div class="training-options">
        <label
          >训练模式<select v-model="target">
            <option value="recall">主动表达</option>
            <option value="listening">听辨</option>
            <template v-if="topic === '语法'">
              <option value="meaning">辨义</option>
              <option value="rule">接续回忆</option>
              <option value="gap">例句填空</option>
              <option value="write">主动造句</option>
              <option value="compose">例句中译日</option>
              <option value="puzzle">例句拼接</option>
              <option value="shadow">例句影子跟读</option>
            </template>
          </select></label
        >
        <label
          >本轮题数<input type="number" min="1" max="10" v-model.number="count"
        /></label>
      </div>
      <small>练习会加入私人词书，按所选模式独立复习，不占每日新学额度。</small>
      <small
        v-if="!Number.isInteger(count) || count < 1 || count > 10"
        role="alert"
        >本轮请输入 1 到 10 的整数。</small
      >
      <small v-if="!rows.length" role="alert">请输入 0 到 9999 的整数。</small>
      <div class="grid">
        <button
          class="primary"
          :disabled="
            !rows.length || !Number.isInteger(count) || count < 1 || count > 10
          "
          @click="random"
        >
          随机练习
          {{
            rows.length && Number.isInteger(count) && count > 0 && count <= 10
              ? Math.min(rows.length, count) + " 题"
              : ""
          }}
        </button>
        <button @click="blank = !blank">
          {{ blank ? "查看完整表" : "切换空白表" }}
        </button>
      </div>
      <button
        class="row"
        v-for="row in rows"
        :key="row.prompt"
        @click="practice([row])"
      >
        <b>{{ row.prompt }}</b> <small v-if="blank">单题练习</small
        ><template v-else
          ><span
            >{{ row.answer }}　{{
              row.reading === row.answer ? "" : row.reading
            }}</span
          ><small v-if="row.example">{{ row.example }}</small
          ><small v-if="row.notes">{{ row.notes }}</small></template
        >
      </button>
    </template>
  </div>
</template>
<style scoped>
.course {
  display: grid;
  gap: 14px;
  min-width: 0;
}
.course label {
  color: var(--ink);
  min-width: 0;
}
.training-options {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 84px;
  gap: 8px;
}
.course .grid button {
  padding-inline: 6px;
}
.course small {
  white-space: pre-line;
}
</style>
