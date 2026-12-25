<script setup lang="ts">
import { ref, watch } from "vue";
import { postJson } from "../../shared/api";

type Connection = {
  id: string;
  name: string;
  scopes: string;
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string;
};
const props = defineProps<{ owner: string }>();
const connections = ref<Connection[]>([]);
const busy = ref(false);
const message = ref("");
const date = (v: string) => new Date(v).toLocaleString();
const verdicts = {
  MATCH: "读音一致",
  MISMATCH: "与参考读音不同",
  PENDING: "待回答",
  SKIPPED: "已跳过",
  EXCLUDED: "已排除",
};
type PracticeSession = {
  sessionId: string;
  version: number;
  closed: boolean;
  updatedAt: string;
  attempts: { attemptId: string; prompt: string; verdict: keyof typeof verdicts }[];
};
const sessions = ref<PracticeSession[]>([]);
const practiceBusy = ref(false);
const practiceMessage = ref("");
watch(() => props.owner, () => {
  sessions.value = [];
  connections.value = [];
  practiceMessage.value = message.value = "";
});

async function history(session?: PracticeSession, attemptId?: string) {
  if (practiceBusy.value) return;
  if (session && !confirm(attemptId
    ? "将本题标记为已排除？今后查询时会忽略这次比对结果。"
    : "删除整次 AI 练习和回执？此操作无法撤销，正式复习记录将保留。")) return;
  const owner = props.owner;
  const headers = { "X-Learning-Account": owner };
  const path = "/api/v1/oauth/practice";
  practiceBusy.value = true;
  practiceMessage.value = "";
  try {
    if (session) {
      const action = attemptId ? "/exclude/" + encodeURIComponent(attemptId) : "/delete";
      await postJson(path + "/" + encodeURIComponent(session.sessionId) +
        action + "?version=" + session.version, undefined, headers);
    }
    const rows = await postJson<PracticeSession[]>(path, undefined, headers);
    if (props.owner !== owner) return;
    sessions.value = rows;
    if (!rows.length) practiceMessage.value = "还没有插件练习记录。";
  } catch {
    if (props.owner !== owner) return;
    sessions.value = [];
    practiceMessage.value = "操作未确认，请刷新查看最新记录。";
  } finally {
    practiceBusy.value = false;
  }
}

async function load(revoke?: Connection) {
  if (busy.value) return;
  if (revoke && !confirm("断开 " + revoke.name + "？已保存的学习记录将保留。")) return;
  busy.value = true;
  message.value = "";
  const path = "/api/v1/oauth/connections";
  const owner = props.owner;
  const headers = { "X-Learning-Account": owner };
  try {
    if (revoke) await postJson(path + "/" + encodeURIComponent(revoke.id) + "/revoke", undefined, headers);
    const rows = await postJson<Connection[]>(path, undefined, headers);
    if (props.owner !== owner) return;
    connections.value = rows;
    if (!connections.value.length) message.value = "暂无已连接的 AI 应用。";
  } catch {
    connections.value = [];
    message.value = "暂时无法确认授权状态，请检查连接并刷新。";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details @toggle="($event.target as HTMLDetailsElement).open && load()">
    <summary>已连接的 AI 应用</summary>
    <p>在 AI 客户端发起连接或重新授权。断开连接不会删除学习记录。</p>
    <button :disabled="busy" @click="load()">刷新授权状态</button>
    <p role="status">{{ busy ? "正在查询…" : message }}</p>
    <section v-for="item in connections" :key="item.id">
      <b>{{ item.name }}</b>
      <p>授权范围 · {{ item.scopes }}</p>
      <small>授权于 {{ date(item.createdAt) }} · 到期 {{ date(item.expiresAt) }}</small>
      <p>最近访问 · {{ item.lastUsedAt ? date(item.lastUsedAt) : "暂无记录" }}</p>
      <button :disabled="busy" @click="load(item)">断开连接</button>
    </section>
  </details>
  <details @toggle="($event.target as HTMLDetailsElement).open && history()">
    <summary>插件练习记录</summary>
    <p>最近 20 次汉字读音练习。只保存题目、参考读音和比对结果，不保存原答，不影响正式复习。</p>
    <button :disabled="practiceBusy" @click="history()">刷新练习记录</button>
    <p role="status">{{ practiceBusy ? "正在查询…" : practiceMessage }}</p>
    <details v-for="session in sessions" :key="session.sessionId">
      <summary>
        {{ date(session.updatedAt) }} · {{ session.closed ? "已结束" : "可续练" }}
        · {{ session.attempts.length }} 题
      </summary>
      <ol>
        <li v-for="row in session.attempts" :key="row.attemptId">
          <span lang="ja">{{ row.prompt }}</span> · {{ verdicts[row.verdict] }}
          <button v-if="row.verdict === 'MATCH' || row.verdict === 'MISMATCH'"
            :disabled="practiceBusy" @click="history(session, row.attemptId)">排除本题</button>
        </li>
      </ol>
      <button :disabled="practiceBusy" @click="history(session)">删除本次练习</button>
    </details>
  </details>
</template>
