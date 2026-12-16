<script setup lang="ts">
import type { Assessment } from "./pronunciation";
defineProps<{ result: Assessment }>();
const labels: Record<string, string> = {
  Omission: "漏读",
  Insertion: "多读",
  Mispronunciation: "发音需练习",
};
</script>
<template>
  <strong>发音 {{ result.score }} / 100</strong>
  <p>
    准确 {{ result.accuracy }} · 流利 {{ result.fluency }} · 完整
    {{ result.completeness }}
  </p>
  <div class="words">
    <span
      v-for="(w, i) in result.words"
      :key="i"
      :class="{
        weak: w.error !== 'None' || (w.score !== null && w.score < 80),
      }"
    >
      <b lang="ja">{{ w.word }}</b> {{ w.score ?? "—" }}
      {{
        labels[w.error] ??
        (w.error !== "None"
          ? "请复听"
          : w.score !== null && w.score < 80
            ? "建议复练"
            : "")
      }}
    </span>
  </div>
  <p>
    Azure 评测 · 标出识别异常或低于 80 分的词供复听。仅作练习参考，不自动评级。
  </p>
</template>
<style scoped>
strong {
  font-weight: 700;
  color: var(--blue);
  font-size: 16px;
}
.words {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
span {
  border: 1px solid currentColor;
  padding: 6px;
  border-radius: 8px;
}
.weak {
  background: #ffe0df;
  color: #902527;
}
</style>
