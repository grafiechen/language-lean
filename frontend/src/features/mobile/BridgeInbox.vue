<script setup lang="ts">
import { computed, ref } from "vue";
import type { Study } from "./study";
import { inbox, decide, type Batch } from "./bridgeInbox";

const props = defineProps<{state: Study; busy: boolean; save: (fn:(s:Study)=>void)=>Promise<boolean>}>();
defineEmits<{sync: []}>();
const batches = computed(()=>inbox(props.state));
const targets = ref<Record<string,string>>({});
const message = ref("");
async function handle(b:Batch, accepted:boolean) {
  const deck = (targets.value[b.requestId] ?? b.book).trim();
  if (!confirm(accepted ? "确认导入本批内容并记录所列的听力分钟数？" : "忽略本批内容？不会加入词书或统计。")) return;
  let result = "";
  const ok = await props.save(s=>{
    const r=decide(s,b.requestId,accepted,deck);
    result = accepted ? `新增 ${r.added} 条，关联 ${r.linked} 条，跳过 ${r.skipped} 条。外部听力 ${b.podcastMinutes} 分钟。` : "已忽略";
  });
  if (ok) message.value=result;
}
</script>
<template>
  <details>
    <summary>AI 学习收件箱 · {{ batches.pending.length }} 批待确认</summary>
    <button :disabled="busy" @click="$emit('sync')">同步收件箱</button>
    <small>确认后才加入词书。相同表记、读音和释义沿用原卡，已归档词条跳过。外部听力单独统计，不改变复习进度。</small>
    <p role="status">{{ message }}</p>
    <section v-for="b in batches.pending" :key="b.requestId">
      <b>{{ b.date }} · {{ b.source }}</b>
      <p>{{ b.items.length }} 条词句 · Podcast {{ b.podcastMinutes }} 分钟</p>
      <template v-if="b.items.length">
        <label>目标词书（可新建）
          <input :list="'books-'+b.requestId" :value="targets[b.requestId] ?? b.book"
            @input="targets[b.requestId]=($event.target as HTMLInputElement).value" />
        </label>
        <datalist :id="'books-'+b.requestId"><option v-for="d in state.decks" :key="d" :value="d"/></datalist>
        <p v-for="(c,i) in b.items" :key="i">
          <b lang="ja">{{ c.word }} · {{ c.reading }}</b><br/>{{ c.meaning }}
          <small v-if="c.example">{{ c.example }}</small>
        </p>
      </template>
      <div class="grid">
        <button class="primary" :disabled="busy" @click="handle(b,true)">确认导入</button>
        <button :disabled="busy" @click="handle(b,false)">忽略本批</button>
      </div>
    </section>
    <details v-if="batches.accepted.length">
      <summary>已接收记录</summary>
      <p v-for="b in [...batches.accepted].reverse()" :key="b.requestId">{{ b.date }} · {{ b.source }} · {{ b.items.length }} 条 · 听力 {{ b.podcastMinutes }} 分钟</p>
    </details>
  </details>
</template>
