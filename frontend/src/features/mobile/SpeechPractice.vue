<script setup lang="ts">
import { onBeforeUnmount, ref } from "vue";
const emit = defineEmits<{ quiet: []; recorded: [] }>();
const url = ref(""),
  message = ref(""),
  pending = ref(false),
  recording = ref(false);
let recorder: MediaRecorder | undefined,
  stream: MediaStream | undefined,
  version = 0,
  timer: number | undefined;
function release() {
  window.clearTimeout(timer);
  stream?.getTracks().forEach((t) => t.stop());
  stream = undefined;
  recording.value = false;
}
function finish() {
  if (recorder?.state === "recording") recorder.stop();
  release();
}
function clear() {
  version++;
  pending.value = false;
  finish();
  if (url.value) URL.revokeObjectURL(url.value);
  url.value = "";
  message.value = "";
}
async function record() {
  clear();
  emit("quiet");
  const id = version;
  pending.value = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
      throw Error();
    const source = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (id !== version) {
      source.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = source;
    const r = (recorder = new MediaRecorder(source)),
      chunks: Blob[] = [];
    r.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    r.onerror = () => {
      if (id === version) {
        clear();
        message.value = "录音中断，可手动输入";
      }
    };
    r.onstop = () => {
      if (id !== version) return;
      release();
      if (chunks.length) {
        url.value = URL.createObjectURL(
          new Blob(chunks, { type: r.mimeType || chunks[0]!.type }),
        );
        emit("recorded");
      } else message.value = "未收到声音数据，请重试";
    };
    r.start();
    recording.value = true;
    timer = window.setTimeout(finish, 60000);
  } catch {
    if (id === version) {
      release();
      message.value = "无法使用麦克风，可使用键盘听写或手动输入";
    }
  } finally {
    if (id === version) pending.value = false;
  }
}
function hide() {
  if (document.hidden) clear();
}
document.addEventListener("visibilitychange", hide);
onBeforeUnmount(() => {
  clear();
  document.removeEventListener("visibilitychange", hide);
});
</script>
<template>
  <div class="voice">
    <small>跟读 · 最长 60 秒，录音仅供本次回放，离开即释放</small>
    <button v-if="recording" @click="finish">停止录音</button>
    <button v-else :disabled="pending" @click="record">
      {{ pending ? "等待权限…" : url ? "重新录音" : "开始录音" }}
    </button>
    <button v-if="pending || recording || url" @click="clear">取消录音</button>
    <audio v-if="url" :src="url" controls @play="emit('quiet')" />
    <small role="status">{{ message }}</small>
  </div>
</template>
<style scoped>
.voice {
  display: grid;
  gap: 8px;
  grid-template-columns: minmax(0, 1fr);
}
button {
  background: var(--soft);
  color: var(--blue);
  border: 0;
  border-radius: 16px;
  min-height: 48px;
}
audio {
  width: 100%;
}
small {
  color: var(--muted);
  line-height: 1.5;
}
</style>
