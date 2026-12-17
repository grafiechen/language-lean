<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref } from "vue";
const props = defineProps<{ blocked: boolean; details: boolean }>();
type Release = { version: string; builtAt: string };
const current: Release = import.meta.env.VITE_STUDY_RELEASE ?? {
  version: "开发版",
  builtAt: "",
};
const latest = ref<Release>(),
  checking = ref(false),
  ready = ref(false),
  message = ref("");
const workers = navigator.serviceWorker;
let interval: number | undefined,
  alive = true,
  last = 0;

// 只有接管本页的离线控制器确认新构建后才允许刷新，避免刷新回旧版。
async function prepared(target: Release) {
  const controller = workers?.controller;
  if (!controller) return true;
  const channel = new MessageChannel();
  try {
    return await new Promise<boolean>((resolve) => {
      const timer = window.setTimeout(() => resolve(false), 1800);
      channel.port1.onmessage = (e) => {
        window.clearTimeout(timer);
        resolve(e.data === target.builtAt);
      };
      controller.postMessage({ type: "study-release" }, [channel.port2]);
    });
  } finally {
    channel.port1.close();
  }
}
async function check(manual = false) {
  if (checking.value || !alive) return;
  if (!current.builtAt) {
    message.value = "开发环境不检查线上更新";
    return;
  }
  if (!navigator.onLine) {
    message.value = "离线中，联网后可检查更新";
    return;
  }
  checking.value = true;
  last = Date.now();
  message.value = "";
  const stop = new AbortController();
  const timer = window.setTimeout(() => stop.abort(), 12000);
  try {
    const response = await fetch("/version.json?t=" + last, {
      credentials: "omit",
      cache: "no-store",
      signal: stop.signal,
    });
    if (!response.ok) throw Error();
    const info: Release = await response.json();
    if (
      typeof info.version !== "string" ||
      !Number.isFinite(Date.parse(info.builtAt))
    )
      throw Error();
    latest.value = info.builtAt === current.builtAt ? undefined : info;
    ready.value = false;
    if (!latest.value) {
      if (manual || props.details) message.value = "已是最新版本";
      return;
    }
    if (workers?.controller) {
      const reg = await workers.getRegistration();
      if (reg && !(await prepared(info)) && !reg.installing) await reg.update();
    }
    ready.value = await prepared(info);
    if (!ready.value) message.value = "新版资源准备中，可稍后重试";
  } catch {
    message.value = "暂时无法检查更新，请联网重试";
  } finally {
    checking.value = false;
    window.clearTimeout(timer);
  }
}
function refresh() {
  if (ready.value && !props.blocked && !checking.value)
    window.location.reload();
}
function visible() {
  if (!document.hidden && Date.now() - last > 60000) void check();
}
function changed() {
  if (!latest.value) {
    void check();
    return;
  }
  const target = latest.value;
  void prepared(target).then((ok) => {
    if (ok && latest.value === target) {
      ready.value = true;
      message.value = "";
    }
  });
}
onMounted(() => {
  void check();
  interval = window.setInterval(visible, 15 * 60000);
  document.addEventListener("visibilitychange", visible);
  window.addEventListener("online", changed);
  workers?.addEventListener("controllerchange", changed);
});
onBeforeUnmount(() => {
  alive = false;
  window.clearInterval(interval);
  document.removeEventListener("visibilitychange", visible);
  window.removeEventListener("online", changed);
  workers?.removeEventListener("controllerchange", changed);
});
</script>
<template>
  <div class="release" aria-label="版本更新">
    <div class="release-line">
      <span
        >当前版本 <b>{{ current.version }}</b></span
      >
      <button :disabled="checking" @click="check(true)">
        {{ checking ? "检查中…" : "检查更新" }}
      </button>
    </div>
    <small v-if="details && current.builtAt"
      >构建于
      {{
        new Date(current.builtAt).toLocaleString("zh-CN", { hour12: false })
      }}</small
    >
    <div role="status">
      <template v-if="latest">
        <strong>发现新版本 {{ latest.version }}</strong>
        <small v-if="blocked">请等待学习进度同步完成后再刷新。</small>
        <button
          v-if="ready"
          class="primary"
          :disabled="blocked || checking"
          @click="refresh"
        >
          立即更新并刷新
        </button>
      </template>
      <small v-if="message">{{ message }}</small>
    </div>
  </div>
</template>
<style scoped>
.release {
  font-size: 14px;
  overflow-wrap: anywhere;
}
.release-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.release .release-line button {
  width: auto;
  min-height: 40px;
  font-size: 14px;
  padding: 6px 12px;
  border-radius: 12px;
}
.release small,
.release strong {
  display: block;
  margin-block: 5px;
}
.release strong {
  color: var(--blue);
}
</style>
