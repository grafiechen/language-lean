<script setup lang="ts">
import { ref, onBeforeUnmount } from "vue";
import { ApiError, getJson, postJson } from "../../shared/api";
import { encodeClip, assessmentSchema, type Assessment } from "./pronunciation";
const props = defineProps<{ clip: Blob; reference: string; userId: string }>();
const emit = defineEmits<{ scored: [value: Assessment] }>();
const labels: Record<string, string> = {
  Omission: "漏读",
  Insertion: "多读",
  Mispronunciation: "发音需练习",
};
const path = "/api/v1/pronunciation";
const ready = ref(false),
  busy = ref(false),
  consent = ref(false),
  notice = ref(""),
  result = ref<Assessment>();
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
});
/** 展开仅查询可用性。每段录音单独确认后才能发出。 */
async function check(event: Event) {
  if (!(event.target as HTMLDetailsElement).open || busy.value || result.value)
    return;
  consent.value = ready.value = false;
  if (props.reference.length > 300) {
    notice.value = "请选用 300 字以内的短句。";
    return;
  }
  busy.value = true;
  notice.value = "正在检查可用性…";
  try {
    ready.value =
      navigator.onLine && (await getJson<{ enabled: boolean }>(path)).enabled;
    notice.value = ready.value
      ? ""
      : navigator.onLine
        ? "此账号未开通发音评测，可继续使用识别对照和录音自评。"
        : "离线时可回放录音并自评。";
  } catch {
    notice.value = "无法检查服务，请联网并登录后重新展开。";
  } finally {
    busy.value = false;
  }
}
async function assess() {
  if (!ready.value || !consent.value || busy.value || result.value) return;
  busy.value = true;
  consent.value = false;
  notice.value = "正在处理录音…";
  let sent = false;
  try {
    const wav = await encodeClip(props.clip);
    if (disposed) return;
    if (!navigator.onLine) {
      notice.value = "当前离线，未发送录音。";
      return;
    }
    sent = true;
    const score = assessmentSchema.parse(
      await postJson<Assessment>(path, {
        userId: props.userId,
        requestId: crypto.randomUUID(),
        confirmed: true,
        reference: props.reference,
        wav,
      }),
    );
    if (disposed) return;
    result.value = score;
    emit("scored", score);
    notice.value = "";
  } catch (e) {
    notice.value = !sent
      ? "无法解码，请重新录制 0.1 至 60 秒的短句。"
      : e instanceof ApiError && e.status === 429
        ? "今天的评测次数已用完。"
        : "未获得有效评分，本次可能已计费。可回放后自评。";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details @toggle="check">
    <summary>发音评分 · 逐词检查</summary>
    <p v-if="notice" role="status">{{ notice }}</p>
    <template v-if="result">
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
        Azure 评测 · 标出识别异常或低于 80
        分的词供复听。仅作练习参考，不自动评级。
      </p>
    </template>
    <template v-else-if="ready">
      <p lang="ja">{{ reference }}</p>
      <label
        ><input type="checkbox" v-model="consent" :disabled="busy" />
        同意本次将录音和原句通过本站发送到 Microsoft Azure
        评测，可能产生费用。</label
      >
      <button class="primary" :disabled="!consent || busy" @click="assess">
        提交本次录音
      </button>
    </template>
  </details>
</template>
<style scoped>
details {
  background: var(--card);
  border-radius: 16px;
  overflow-wrap: anywhere;
  font-size: 14px;
  line-height: 1.6;
}
details[open] summary {
  margin-bottom: 12px;
}
summary,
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
button {
  width: 100%;
  margin-top: 12px;
  border: 0;
}
button:disabled {
  opacity: 0.55;
}
</style>
