<script setup lang="ts">
import { ref, computed, onBeforeUnmount } from "vue";
import { grammar, verbs, numbers, type Exercise } from "./courses";
import SpeechPractice from "./SpeechPractice.vue";
const emit = defineEmits<{ practice: [name: string, items: Exercise[]] }>();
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
const url = ref(""),
  player = ref<HTMLAudioElement>(),
  a = ref(0),
  b = ref(0),
  loop = ref(false),
  error = ref(""),
  transcript = ref("");
function reset() {
  player.value?.pause();
  if (url.value) URL.revokeObjectURL(url.value);
  url.value = "";
  loop.value = false;
  a.value = b.value = 0;
  error.value = "";
  transcript.value = "";
}
function open(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  reset();
  url.value = URL.createObjectURL(file);
}
function repeat() {
  const p = player.value;
  if (!p) return;
  if (
    !loop.value &&
    !(a.value >= 0 && a.value < b.value && b.value <= p.duration)
  ) {
    error.value = "请先标记起点，再标记更晚的终点";
    return;
  }
  error.value = "";
  loop.value = !loop.value;
  if (loop.value) {
    p.currentTime = a.value;
    void p.play().catch(() => {
      error.value = "请手动播放";
    });
  }
}
function tick() {
  if (loop.value && player.value && player.value.currentTime >= b.value)
    player.value.currentTime = a.value;
}
onBeforeUnmount(reset);
</script>
<template>
  <div class="course">
    <div class="pieces">
      <button
        v-for="t in ['语法', '动词', '数字', 'Podcast']"
        :key="t"
        :aria-pressed="topic === t"
        @click="
          reset();
          topic = t;
          blank = true;
        "
      >
        {{ t }}
      </button>
    </div>
    <template v-if="topic === 'Podcast'">
      <section>
        <h2>本机精听</h2>
        <small>选择有使用权的音频。仅本次播放，不上传、不计复习成绩。</small
        ><input type="file" accept="audio/*" @change="open" />
        <template v-if="url"
          ><audio
            ref="player"
            :src="url"
            controls
            @timeupdate="tick"
            @error="error = '音频无法解码，请改用其他文件'" />
          <div class="pieces">
            <button
              @click="
                loop = false;
                a = player?.currentTime ?? 0;
              "
            >
              A {{ a.toFixed(1) }}</button
            ><button
              @click="
                loop = false;
                b = player?.currentTime ?? 0;
              "
            >
              B {{ b.toFixed(1) }}</button
            ><button @click="repeat">
              {{ loop ? "关闭循环" : "区间循环" }}
            </button>
          </div>
          <details>
            <summary>复听 · 原文</summary>
            <textarea v-model="transcript" placeholder="粘贴原文，收起后盲听" />
          </details>
          <SpeechPractice @quiet="player?.pause()"
        /></template>
        <p role="status">{{ error }}</p>
      </section>
    </template>
    <template v-else>
      <label v-if="topic === '数字'"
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
