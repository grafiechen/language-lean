<script setup lang="ts">
import { ref } from "vue";
import ShadowResult from "./ShadowResult.vue";
import PronunciationResult from "./PronunciationResult.vue";
import type { ShadowAttempt } from "./study";
defineProps<{ attempts: ShadowAttempt[]; word: string }>();
// 展开单条历史后才计算对齐结果，避免进入统计页时同时比对几十组句子。
const open = ref(false);
function toggle(event: Event) {
  open.value = (event.currentTarget as HTMLDetailsElement).open;
}
</script>
<template>
  <details @toggle="toggle">
    <summary>跟读对照 · {{ attempts.length }} 次</summary>
    <template v-if="open"
      ><div v-for="(a, n) in attempts" :key="n">
        <b>第 {{ n + 1 }} 次 · {{ a.speed }}×</b>
        <ShadowResult
          v-if="a.transcript || a.corrected"
          :raw="a.transcript"
          :answer="a.corrected"
          :word="word"
          :reading="a.reading"
          :saved="a"
        />
        <p v-else-if="!a.pronunciation">口头自评 · 无识别文本</p>
        <PronunciationResult
          v-if="a.pronunciation"
          :result="a.pronunciation"
        /></div
    ></template>
  </details>
</template>
<style scoped>
div {
  margin-top: 12px;
  overflow-wrap: anywhere;
}
</style>
