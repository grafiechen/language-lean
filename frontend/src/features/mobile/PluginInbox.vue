<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from "vue";
import { postJson, ApiError } from "../../shared/api";
import { pendingInbox, summary, collection, type Proposal } from "./pluginInbox";

const props = defineProps<{owner:string; busy:boolean}>();
const emit = defineEmits<{sync:[]}>();
const inbox = ref<ReturnType<typeof pendingInbox.parse>>();
const ignored = ref<Record<string,boolean>>({});
const message = ref("");
const loading = ref(false);
const url = "/api/v1/oauth/inbox";
const headers = {"X-Learning-Account": props.owner};
let active = true;
onBeforeUnmount(() => { active = false; });

const expanded = ref(false);
watch([expanded, () => props.busy], ([open, busy]) => {
  if (open && !busy && !inbox.value) void refresh(true);
});

async function refresh(keepMessage = false) {
  if (loading.value || props.busy) return;
  loading.value = true;
  try {
    const next = pendingInbox.parse(await postJson(url, undefined, headers));
    if (next.batches[0]?.eventId !== inbox.value?.batches[0]?.eventId) ignored.value = {};
    inbox.value = next;
    if (!keepMessage) message.value = "";
  } catch {
    message.value = (keepMessage ? message.value : "") + "收件箱加载失败，请重试。";
  } finally { loading.value = false; }
}

async function decide(batch:Proposal, skip=false) {
  if (loading.value || props.busy || !inbox.value) return;
  const selected = batch.itemIds.filter(id => !skip && !ignored.value[id]);
  if (!confirm("确认接收 " + selected.length + " 条，忽略 " + (batch.items.length-selected.length) + " 条？")) return;
  loading.value = true;
  try {
    const result = await postJson(url+"/"+batch.eventId+"/decide",
      {revision:inbox.value.revision || null, selected}, headers);
    message.value = summary(result);
    inbox.value = undefined;
    if (active) emit("sync");
  } catch (e) {
    message.value = e instanceof ApiError && e.status === 409
      ? "数据已更新，请刷新收件箱后重新核对。" : "无法确认结果，请刷新收件箱查看。";
  } finally { loading.value = false; }
}
</script>
<template>
  <details @toggle="expanded = ($event.target as HTMLDetailsElement).open">
    <summary>插件收件箱 · <span v-if="inbox">{{ inbox.count }} 批待确认</span><span v-else>待查看</span></summary>
    <button :disabled="busy || loading" @click="refresh()">{{ loading ? "处理中…" : "刷新收件箱" }}</button>
    <p v-if="busy">请联网并等待学习数据同步完成。</p>
    <p v-else-if="inbox?.count">勾选要收藏的内容。新卡从未学习开始，已有卡片保留进度，已归档内容跳过。</p>
    <p role="status">{{ message }}</p>
    <section v-for="b in inbox?.batches" :key="b.eventId">
      <b>{{ new Date(b.at).toLocaleString() }} · {{ b.items.length }} 条</b>
      <label v-for="(card,i) in b.items" :key="b.itemIds[i]">
        <input type="checkbox" :checked="!ignored[b.itemIds[i]]" :disabled="busy || loading"
          @change="ignored[b.itemIds[i]] = !($event.target as HTMLInputElement).checked" />
        <span lang="ja">{{ card.word }}（{{ card.reading }}）</span>
        <small>{{ card.meaning }} · {{ collection[card.kind] }}</small>
        <small v-if="card.example" lang="ja">{{ card.example }}</small>
      </label>
      <div class="grid">
        <button class="primary" :disabled="busy || loading" @click="decide(b)">接收勾选项</button>
        <button :disabled="busy || loading" @click="decide(b,true)">忽略整批</button>
      </div>
    </section>
  </details>
</template>
