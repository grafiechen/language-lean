<script setup lang="ts">
import { computed } from "vue";
import { compareShadow } from "./shadow";
const props = defineProps<{
  raw: string;
  word: string;
  reading: string;
  answer: string;
  saved?: { contentScore: number | null; difference: string };
}>();
const result = computed(() =>
  compareShadow(props.raw || props.answer, props.word, props.reading),
);
</script>
<template>
  <div class="result">
    <strong v-if="raw && (saved ? saved.contentScore : result.score) !== null"
      >内容匹配 {{ saved ? saved.contentScore : result.score }} / 100</strong
    >
    <small v-if="raw">语音识别原文 · {{ raw }}</small>
    <small v-if="answer !== raw">手动输入 · {{ answer }}</small>
    <p v-if="result.marks.length" lang="ja">
      <span v-for="(m, n) in result.marks" :key="n" :class="m.kind"
        >{{ m.kind === "extra" ? "＋" : m.kind === "missing" ? "漏" : ""
        }}{{ m.value }}{{ m.heard ? "→" + m.heard : "" }}</span
      >
    </p>
    <b>{{
      raw
        ? saved?.difference || result.message
        : result.message.replace("识别内容", "输入内容")
    }}</b>
    <small
      >按文字差异计算，忽略标点及假名书写差异。识别也可能出错，不代表音高或重音水平。</small
    >
  </div>
</template>
<style scoped>
.result {
  display: grid;
  gap: 8px;
  overflow-wrap: anywhere;
}
strong {
  font-size: 17px;
  color: var(--blue);
}
p {
  font-size: 21px;
  line-height: 2;
  margin: 0;
}
.different,
.extra,
.missing {
  border-radius: 5px;
  padding: 3px;
  background: #ffe0df;
  color: #902527;
  font-weight: 700;
}
.extra {
  background: #fff1c6;
  color: #714215;
  text-decoration: line-through;
}
.missing {
  border: 1px dashed currentColor;
}
</style>
