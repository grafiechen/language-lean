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
/** 每次只导出用户选择的一段，不携带账号、题目和评分。 */
function downloadClip(row: Recording) {
  if (!confirm("这段录音包含个人声音。确认下载到设备文件夹？")) return;
  const mime = row.mime.split(";")[0]!.toLowerCase();
  const extension: Record<string, string> = {
    "audio/webm": "webm",
    "audio/mp4": "m4a",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/ogg": "ogg",
    "audio/mpeg": "mp3",
    "audio/aac": "aac",
    "audio/x-m4a": "m4a",
    "audio/flac": "flac",
  };
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([row.bytes], {
      type: extension[mime] ? mime : "application/octet-stream",
    }),
  );
  link.download =
    "voice-" + row.at.replace(/[:.]/g, "-") + "." + (extension[mime] ?? "bin");
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
/** 文件只进入临时回放区，点击保存后才归入当前题目。 */
function importClip(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = "";
  if (
    !file ||
    saving.value ||
    recording.value ||
    pending.value ||
    savable.value
  )
    return;
  if (
    !file.size ||
    file.size > 16 * 1024 * 1024 ||
    !file.type.startsWith("audio/")
  ) {
    message.value = "请选择不超过 16 MiB 的音频文件";
    return;
  }
  clear();
  emit("quiet");
  local = file;
  url.value = URL.createObjectURL(file);
  savable.value = true;
  message.value = "请回放核对。保存后仅关联当前练习，不计入新跟读次数。";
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
  try {
    if (recorder && recorder.state !== "inactive") recorder.stop();
  } catch {
    message.value = "无法结束录音，请重试";
  } finally {
    release();
  }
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
    // 先协商本机支持的格式，再申请麦克风。旧实现没有探测接口时沿用系统默认格式。
    const mimeType =
      typeof MediaRecorder.isTypeSupported === "function"
        ? [
            "audio/webm;codecs=opus",
            "audio/mp4",
            "audio/ogg;codecs=opus",
            "audio/webm",
          ].find((type) => MediaRecorder.isTypeSupported(type))
        : undefined;
    const source = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (id !== version) {
      source.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = source;
    const r = (recorder = new MediaRecorder(
        source,
        mimeType ? { mimeType } : undefined,
      )),
      chunks: Blob[] = [];
    r.ondataavailable = (e) => {
      if (id === version && e.data.size) chunks.push(e.data);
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
      recorder = undefined;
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
window.addEventListener("pagehide", clear);
void refresh();
onBeforeUnmount(() => {
  emit("capture", false);
  clear();
  document.removeEventListener("visibilitychange", hide);
  window.removeEventListener("pagehide", clear);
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
        <button @click="downloadClip(row)">下载这段录音</button>
        <button @click="removeClip(row)">删除录音</button>
      </div>
    </details>
    <details v-if="!pending && !recording && !savable">
      <summary>补回个人录音</summary>
      <label
        >选择本次跟读的音频<input
          type="file"
          accept="audio/*"
          :disabled="saving"
          @change="importClip"
      /></label>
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
