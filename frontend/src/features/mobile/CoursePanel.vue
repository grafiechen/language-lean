<script setup lang="ts">
import { ref, computed } from "vue";
import { grammar, verbs, numbers, type Exercise } from "./courses";
const emit = defineEmits<{
  podcast: [];
  practice: [name: string, items: Exercise[]];
}>();
const topic = ref("语法"),
  number = ref(8300),
  blank = ref(true);
const rows = computed(() =>
  topic.value === "语法"
    ? grammar
    : topic.value === "动词"
      ? verbs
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
  emit("practice", topic.value, set.slice(0, 10));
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
      <small
        >开始会将所选题加入私人专项词书。每题独立按主动表达自评，随机训练也会更新进度。</small
      >
      <button class="primary" :disabled="!rows.length" @click="random">
        随机练习 · 最多 10 题
      </button>
      <button @click="blank = !blank">
        {{ blank ? "查看完整表" : "切换空白表" }}
      </button>
      <button
        class="row"
        v-for="row in rows"
        :key="row.prompt"
        @click="emit('practice', topic, [row])"
      >
        <b>{{ row.prompt }}</b> <small v-if="blank">单题练习</small
        ><template v-else
          ><span
            >{{ row.answer }}　{{
              row.reading === row.answer ? "" : row.reading
            }}</span
          ><small>{{ row.example }}</small></template
        >
      </button>
    </template>
  </div>
</template>
