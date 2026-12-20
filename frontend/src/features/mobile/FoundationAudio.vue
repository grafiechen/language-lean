<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  audioLevels,
  cachedCount,
  downloadAudio,
  savedBlocks,
} from "./foundationAudio";
const saved = ref(new Set<string>());
const active = ref("");
const message = ref("");
async function refresh() {
  try {
    saved.value = await savedBlocks();
  } catch {
    message.value = "此浏览器未开放离线存储，可尝试普通浏览窗口。";
  }
}
onMounted(refresh);
async function prepare(level: (typeof audioLevels)[number]) {
  if (active.value) return;
  active.value = level.label;
  message.value = "正在检查已缓存的音频…";
  try {
    await downloadAudio(
      level.parts,
      (n) =>
        (message.value = "正在校验 " + n + " / " + level.parts.length + " 包"),
    );
    message.value = level.label + (level.label==="基础常用句"?" 已缓存，可离线播放。":" 单词与例句已缓存，可离线播放。");
  } catch (e) {
    message.value = e instanceof Error ? e.message : "下载中断，可稍后继续";
  } finally {
    active.value = "";
    await refresh();
  }
}
</script>
<template>
  <section>
    <h2>微软日语 · Nanami</h2>
    <small
      >学习时自动加载单词和例句。通勤前可用 Wi-Fi
      整级下载，下载时请保持页面打开。中断后可继续。</small
    >
    <button
      v-for="level in audioLevels"
      :key="level.label"
      :disabled="!!active"
      @click="prepare(level)"
    >
      {{
        cachedCount(level.parts, saved) === level.parts.length ? "校验" : "缓存"
      }}
      {{ level.label }} 音频 · {{ level.mb }} MB
      <small
        >{{ cachedCount(level.parts, saved) }} /
        {{ level.parts.length }} 包</small
      >
    </button>
    <small v-if="message" role="status">{{ message }}</small>
  </section>
</template>
