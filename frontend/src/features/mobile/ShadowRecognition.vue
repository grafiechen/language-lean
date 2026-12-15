<script setup lang="ts">
import { ref, onBeforeUnmount } from "vue";
import {
  recognitionEngine,
  recognitionFailure,
  type JapaneseRecognizer,
} from "./shadow";
const props = defineProps<{ ready: boolean; disabled: boolean }>();
const emit = defineEmits<{
  active: [value: boolean];
  play: [];
  quiet: [];
  result: [value: string];
}>();
const live = ref(false),
  interim = ref(""),
  status = ref(""),
  withAudio = ref(false);
let current: JapaneseRecognizer | undefined, timer: number | undefined;
const engine = recognitionEngine();
/** 主动退出时先断开事件归属，防止旧题识别结果串入下一题。 */
function close(abort = true) {
  const r = current;
  current = undefined;
  window.clearTimeout(timer);
  live.value = false;
  interim.value = "";
  emit("active", false);
  if (abort && r) {
    try {
      r.abort();
    } catch {}
  }
  if (r && withAudio.value) emit("quiet");
}
function cancel() {
  if (!current) return;
  close();
  status.value = "已取消识别";
}
function start() {
  if (!engine || current || props.disabled) return;
  if (!navigator.onLine) {
    status.value = "当前离线，请使用本机录音或离线听写";
    return;
  }
  emit("quiet");
  try {
    const r = (current = new engine());
    r.lang = "ja-JP";
    r.continuous = false;
    r.interimResults = true;
    live.value = true;
    emit("active", true);
    status.value = "正在打开麦克风…";
    let final = "";
    r.onstart = () => {
      if (r === current) status.value = "正在听，请说日语…";
    };
    r.onresult = (e) => {
      if (r !== current) return;
      const rows = Array.from(e.results);
      interim.value = rows
        .map((x) => x[0].transcript)
        .join("")
        .slice(0, 4000);
      final = rows
        .filter((x) => x.isFinal)
        .map((x) => x[0].transcript)
        .join("")
        .trim()
        .slice(0, 4000);
    };
    r.onerror = (e) => {
      if (r === current) {
        close();
        status.value = recognitionFailure(e.error);
      }
    };
    r.onend = () => {
      if (r !== current) return;
      close(false);
      if (final) {
        emit("result", final);
        status.value = "已识别，请核对文字后显示答案";
      } else status.value = recognitionFailure("no-speech");
    };
    timer = window.setTimeout(() => {
      if (current === r) {
        cancel();
        status.value = "识别超时，请重试";
      }
    }, 60000);
    r.start();
    if (withAudio.value && r === current) emit("play");
  } catch {
    close();
    status.value = "无法启动日语识别，可使用下方录音或键盘听写";
  }
}
function finish() {
  try {
    current?.stop();
  } catch {
    cancel();
  }
}
function hide() {
  if (document.hidden) cancel();
}
document.addEventListener("visibilitychange", hide);
onBeforeUnmount(() => {
  document.removeEventListener("visibilitychange", hide);
  close();
});
</script>
<template>
  <div class="shadow-reader">
    <template v-if="engine">
      <small
        >浏览器识别可能联网。文字随草稿或评级同步，录音评测另行确认。</small
      >
      <label
        ><input
          type="checkbox"
          v-model="withAudio"
          :disabled="live"
        />同时播放示范</label
      >
      <small v-if="withAudio">请戴耳机，避免麦克风录入示范声。</small>
      <button
        v-if="!live"
        class="primary"
        :disabled="disabled || (withAudio && !ready)"
        @click="start"
      >
        {{ withAudio ? "边听边跟读" : "只识别我的声音" }}
      </button>
      <template v-else
        ><button @click="finish">结束识别</button
        ><button @click="cancel">取消识别</button></template
      >
      <small v-if="status" role="status">{{ status }}</small>
      <p lang="ja" v-if="interim">{{ interim }}</p>
    </template>
    <small v-else>浏览器不支持日语识别，可使用键盘听写或录音回放。</small>
  </div>
</template>
<style scoped>
.shadow-reader {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.shadow-reader button {
  border: 0;
}
.shadow-reader button:disabled {
  opacity: 0.55;
}
.shadow-reader small {
  color: var(--muted);
  line-height: 1.55;
}
.shadow-reader p {
  overflow-wrap: anywhere;
}
</style>
