<script setup lang="ts">
import { ref, onUnmounted } from "vue";
import { postJson } from "../../shared/api";

const props = defineProps<{ owner: string }>();
const busy = ref(false);
const inbox = ref(false);
const message = ref("");
const code = ref("");
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
onUnmounted(() => {
  disposed = true;
  clearTimeout(timer);
});

async function manage(action: "status" | "code" | "revoke") {
  if (busy.value) return;
  if (action === "code" && !confirm("生成新码将取消已有授权。允许 Bridge 查询词书名称、进度和学习统计" + (inbox.value ? "，并向收件箱投递学习内容吗？" : "吗？"))) return;
  busy.value = true;
  code.value = "";
  message.value = "";
  clearTimeout(timer);
  try {
    const data = await postJson<{ code?: string; expiresAt?: string; pending?: boolean; inbox?: boolean }>(
      "/api/v1/bridge/" + action + (action === "code" && inbox.value ? "?inbox=true" : ""), undefined, { "X-Learning-Account": props.owner },
    );
    if (disposed) return;
    if (data.code) {
      code.value = data.code;
      timer = setTimeout(() => {
        code.value = "";
        message.value = "绑定码已隐藏，请查询授权状态。";
      }, 300000);
    }
    message.value = data.expiresAt
      ? ((data.code ? inbox.value : data.inbox) ? "可投递 · " : "只读 · ") + (data.code || data.pending ? "待绑定，绑定码有效至 " : "已授权，有效至 ") + new Date(data.expiresAt).toLocaleString()
      : "当前没有有效授权或绑定码。";
  } catch {
    message.value = "无法确认授权状态，请检查网络和登录账号后重试。";
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <details @toggle="code = ''">
    <summary>Language Learn Bridge · 授权管理</summary>
    <small>仅共享已同步的个人词书名称、学习进度与统计。一次只能绑定一个账号。授权最长 30 天，服务重启后需重绑。</small>
    <button :disabled="busy" @click="manage('status')">查询授权状态</button>
    <label>新绑定码权限<select v-model="inbox" :disabled="busy" @change="code = ''">
      <option :value="false">只读</option>
      <option :value="true">只读 + 投递到 AI 学习收件箱</option>
    </select></label>
    <button :disabled="busy" @click="manage('code')">生成一次性绑定码</button>
    <template v-if="code">
      <small>5 分钟内复制到 Bridge 的绑定页面。不要发到聊天中。折叠后隐藏。</small>
      <input aria-label="一次性绑定码" readonly autocomplete="off" :value="code"
        @click="($event.target as HTMLInputElement).select()" />
    </template>
    <small role="status">{{ message }}</small>
    <button :disabled="busy" @click="manage('revoke')">撤销授权和绑定码</button>
  </details>
</template>

<style scoped>
input { -webkit-touch-callout: default; -webkit-user-select: text; user-select: text; }
</style>
