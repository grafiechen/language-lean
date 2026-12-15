<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import type { AccountScope } from "../../core/reviews";
import PronunciationScore from "./PronunciationScore.vue";
import type { Assessment } from "./pronunciation";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import {
  discardRecording,
  historyFor,
  keepRecording,
  type Recording,
} from "./recordings";
const props = defineProps<{
  scope: AccountScope;
  subject: string;
  recognizing?: boolean;
  reference?: string;
}>();
const replay = ref<HTMLAudioElement>();
watch(
  () => props.recognizing,
  (value) => {
    if (value) replay.value?.pause();
  },
);
const history = ref<Recording[]>([]),
  saving = ref(false),
  savable = ref(false);
let local: Blob | undefined;
let loadedId = "";
async function refresh() {
  try {
    history.value = await historyFor(db, props.scope, props.subject);
  } catch {
    message.value = "无法读取本机录音";
  }
}
async function saveClip() {
  if (!local || saving.value || !savable.value) return;
  const clip = local;
  saving.value = true;
  try {
    await keepRecording(db, props.scope, props.subject, clip);
    if (local === clip) {
      savable.value = false;
      message.value = "已保存在本机";
    }
    await refresh();
  } catch {
    message.value = "保存失败，请检查本机空间";
  } finally {
    saving.value = false;
  }
}
function listen(row: Recording) {
  clear();
  emit("quiet");
  loadedId = row.eventId;
  local = new Blob([row.bytes], { type: row.mime });
  url.value = URL.createObjectURL(local);
  message.value = "已载入录音，请点击播放";
}
async function removeClip(row: Recording) {
  if (!confirm("删除这段本机录音？")) return;
  try {
    await discardRecording(db, props.scope, row.eventId);
    if (loadedId === row.eventId) clear();
    await refresh();
  } catch {
    message.value = "删除失败";
  }
}
const emit = defineEmits<{
  quiet: [];
  recorded: [];
  capture: [value: boolean];
  scored: [value: Assessment | undefined];
}>();
const url = ref(""),
  message = ref(""),
  pending = ref(false),
  recording = ref(false);
let recorder: MediaRecorder | undefined,
  stream: MediaStream | undefined,
  version = 0,
  timer: number | undefined;
watch([pending, recording], () =>
  emit("capture", pending.value || recording.value),
);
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
  emit("scored", undefined);
  version++;
  pending.value = false;
  finish();
  if (url.value) URL.revokeObjectURL(url.value);
  url.value = "";
  local = undefined;
  loadedId = "";
  savable.value = false;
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
        local = new Blob(chunks, { type: r.mimeType || chunks[0]!.type });
        url.value = URL.createObjectURL(local);
        savable.value = true;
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
void refresh();
onBeforeUnmount(() => {
  emit("capture", false);
  clear();
  document.removeEventListener("visibilitychange", hide);
});
</script>
<template>
  <div class="voice" v-show="!recognizing">
    <small
      >跟读 · 最长 60
      秒。未保存的录音离开即释放，保存后仅本机当前账号可用。</small
    >
    <button v-if="recording" @click="finish">停止录音</button>
    <button v-else :disabled="pending" @click="record">
      {{ pending ? "等待权限…" : url ? "重新录音" : "开始录音" }}
    </button>
    <button v-if="pending || recording || url" @click="clear">取消录音</button>
    <audio ref="replay" v-if="url" :src="url" controls @play="emit('quiet')" />
    <PronunciationScore
      v-if="url && local && reference && !recognizing"
      :key="url"
      :clip="local"
      :user-id="scope.userId"
      :reference="reference"
      @scored="emit('scored', $event)"
    />
    <button v-if="savable" :disabled="saving" @click="saveClip">
      保存到本机
    </button>
    <details v-if="history.length">
      <summary>本机录音 · {{ history.length }} 段</summary>
      <div v-for="row in history" :key="row.eventId">
        <button
          :disabled="pending || recording || savable"
          @click="listen(row)"
        >
          {{ new Date(row.at).toLocaleString() }} · 回放
        </button>
        <button @click="removeClip(row)">删除录音</button>
      </div>
    </details>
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
