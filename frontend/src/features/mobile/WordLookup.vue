<script setup lang="ts">
import { nextTick, computed, ref, shallowRef, onBeforeUnmount } from "vue";
import type { EntryRow, PublicEntry, Results } from "../dictionary/types";
import { getJson } from "../../shared/api";
import { candidates } from "./dictionary";
import { normalize } from "./inflection";
import { type Item, type Study, updateBookRefs } from "./study";
import {
  destination,
  configureLookup,
  localMatches,
  collect,
  undoAddition,
  relevance,
  type Addition,
} from "./wordLookup";
import { reverse, lemmas } from "./lookupIndex";
const props = defineProps<{
  state: Study;
  busy: boolean;
  native?: string;
  save: (fn: (s: Study) => void) => Promise<boolean>;
}>();
defineEmits<{ edit: [i?: Item] }>();
const target = computed(() => destination(props.state)),
  auto = computed(() => !!props.state.lookup?.auto && !!target.value);
const name = ref(""),
  message = ref(""),
  note = ref(""),
  query = ref(""),
  key = ref(""),
  last = shallowRef<Addition>(),
  pending = ref(false);
const local = shallowRef<ReturnType<typeof localMatches>>([]),
  remote = shallowRef<Item[][]>([]),
  selected = shallowRef<Item[]>([]);
const more = ref<string[]>([]),
  shown = ref(12),
  page = ref(0),
  total = ref(0);
const fetched = new Set<string>();
const inflected = ref<string[]>([]);
const submitted = ref("");
const top = ref<HTMLElement>();
async function choose(items: Item[]) {
  selected.value = items;
  await nextTick();
  top.value?.scrollIntoView({ block: "nearest" });
}
function editable(i: Item) {
  return props.state.items.some((x) => x.id === i.id)
    ? i
    : { ...i, deck: target.value ?? i.deck };
}
let live = true;
onBeforeUnmount(() => (live = false));
const hits = computed(() => {
  const combined = local.value.map(({ i, score }) => ({ i, score, list: [i] }));
  const known = new Set(combined.map((x) => x.i.sourceId));
  for (const list of remote.value) {
    const words = list
      .filter((i) => i.kind === "word")
      .sort((a, b) => relevance(b, key.value) - relevance(a, key.value));
    const i = words[0];
    if (!i) continue;
    const existing =
      known.has(i.sourceId) &&
      combined.find((r) => r.i.sourceId === i.sourceId);
    if (existing) {
      existing.list = list;
      continue;
    }
    combined.push({
      i,
      score: Math.max(
        relevance(i, key.value),
        inflected.value.includes(i.sourceId.split("/")[0]!) ? 100 : 0,
      ),
      list,
    });
  }
  return combined.sort(
    (a, b) => b.score - a.score || a.i.word.length - b.i.word.length,
  );
});
async function set(name: string, enabled: boolean) {
  if (await props.save((s) => configureLookup(s, name, enabled)))
    message.value = enabled
      ? "确认具体义项后加入「" + name + "」"
      : "手动加入「" + name + "」";
}
async function create() {
  const d = name.value.trim();
  if (!d) return;
  if (
    await props.save((s) => {
      if (s.decks.includes(d)) throw Error("词单已存在，请直接选择");
      s.decks.push(d);
      updateBookRefs(s, props.state);
      configureLookup(s, d, auto.value);
    })
  ) {
    message.value = "已选择「" + d + "」";
    name.value = "";
  }
}
async function add(i: Item) {
  const d = target.value;
  if (!d) return;
  let receipt: Addition | null = null;
  if (
    await props.save((s) => {
      receipt = collect(s, i, d);
    })
  ) {
    if (receipt) last.value = receipt;
    message.value = i.word + (receipt ? " 已加入" : " 已在") + "「" + d + "」";
  }
}
async function undo() {
  const r = last.value;
  if (r && (await props.save((s) => undoAddition(s, r)))) {
    last.value = undefined;
    message.value = "已撤销本次归属，保留词条及学习历史";
  }
}
async function loadMore() {
  pending.value = true;
  try {
    while (live && more.value.length) {
      const ids = more.value.splice(0, 6).filter((id) => !fetched.has(id));
      const lists = await Promise.all(
        ids.map(async (id) => {
          fetched.add(id);
          try {
            return candidates(
              await getJson<PublicEntry>(
                "/api/v1/dictionary/" + encodeURIComponent(id),
              ),
              target.value ?? props.state.decks[0]!,
              props.native,
            );
          } catch {
            note.value = "部分在线义项无法加载，可重新查询";
            return [];
          }
        }),
      );
      if (!live) return;
      const valid = lists.filter((v) => v.length);
      if (valid.length) {
        remote.value = [...remote.value, ...valid];
        break;
      }
      if (note.value) break;
    }
  } finally {
    pending.value = false;
  }
}
async function search(next = false) {
  if (pending.value) return;
  pending.value = true;
  note.value = "";
  if (!next) {
    submitted.value = query.value.normalize("NFKC").trim();
    key.value = normalize(submitted.value);
    inflected.value = [];
    selected.value = [];
    remote.value = [];
    more.value = [];
    page.value = 0;
    total.value = 0;
    shown.value = 12;
    fetched.clear();
    local.value = localMatches(props.state, key.value);
  }
  const k = key.value;
  if (!k) {
    pending.value = false;
    note.value = "请输入日语或中文";
    return;
  }
  try {
    if (next) page.value++;
    const params = new URLSearchParams({
      language: "ja",
      q: submitted.value,
      page: String(page.value),
    });
    const result = await getJson<Results<EntryRow>>(
      "/api/v1/dictionary?" + params,
    );
    total.value = result.total;
    const ids = result.items
      .filter((r) => r.status === "PUBLISHED")
      .sort(
        (a, b) =>
          Number(normalize(b.written) === k) -
          Number(normalize(a.written) === k),
      )
      .map((r) => r.id);
    if (!next && (!local.value.length || local.value[0]!.score < 100)) {
      try {
        inflected.value = await lemmas(k);
      } catch {
        note.value = "扩展词形索引暂不可用";
      }
    }
    let translated: string[] = [];
    if (
      !next &&
      !inflected.value.length &&
      (!local.value.length || local.value[0]!.score < 90) &&
      !ids.some((id) =>
        result.items.some((r) => r.id === id && normalize(r.written) === k),
      )
    ) {
      try {
        translated = await reverse(k);
      } catch {
        note.value = "中文扩展索引暂不可用，仍可查基础词单和在线辞书";
      }
    }
    more.value = [
      ...new Set([
        ...more.value,
        ...ids.slice(0, 3),
        ...inflected.value,
        ...translated,
        ...ids.slice(3),
      ]),
    ];
    await loadMore();
  } catch {
    note.value = "在线辞书暂不可用，当前仅查个人和共用词单";
  } finally {
    pending.value = false;
  }
}
</script>
<template>
  <section class="lookup">
    <form class="line" @submit.prevent="search()">
      <input
        v-model="query"
        maxlength="200"
        placeholder="汉字、假名、变形或中文"
        aria-label="查词"
      /><button :disabled="pending || !query.trim()">查询</button>
    </form>
    <label
      >目标词单<select
        :value="target ?? ''"
        :disabled="busy"
        @change="set(($event.target as HTMLSelectElement).value, auto)"
      >
        <option disabled value="">请选择词单</option>
        <option v-for="d in state.decks" :key="d">{{ d }}</option>
      </select></label
    >
    <label
      ><input
        type="checkbox"
        :checked="auto"
        :disabled="busy || !target"
        @change="set(target!, ($event.target as HTMLInputElement).checked)"
      />
      确认词条后自动加入词单</label
    >
    <details>
      <summary>新建词单</summary>
      <div class="line">
        <input
          v-model="name"
          maxlength="100"
          placeholder="例如 不会的单词"
        /><button :disabled="busy || !name.trim()" @click="create">
          创建并选用
        </button>
      </div>
    </details>
    <small
      >查看候选不会入单。撤销只移除本次归属，若没有其他归属则保留在未分类。</small
    >
    <p role="status">{{ message }}</p>
    <button v-if="last" :disabled="busy" @click="undo">
      撤销加入「{{ last.name }}」
    </button>
    <div ref="top" />
    <p v-if="pending">正在查询在线辞书…</p>
    <small v-if="note">{{ note }}</small>
    <article v-for="i in selected" :key="i.id">
      <button
        class="row"
        :disabled="busy"
        @click="i.kind === 'word' && auto ? add(i) : $emit('edit', editable(i))"
      >
        {{
          i.kind === "sentence" ? "收藏例句" : auto ? "确认义项" : "编辑收藏"
        }}
        · {{ i.word }} {{ i.reading }}
        <p>{{ i.meaning }}</p>
        <small>{{ i.tags }} · {{ i.source }}</small>
      </button>
      <button
        v-if="!auto && i.kind === 'word'"
        :disabled="busy || !target"
        @click="add(i)"
      >
        手动加入「{{ target }}」 · {{ i.meaning }}
      </button>
    </article>
    <p v-if="key && !hits.length && !pending">没有匹配的词条</p>
    <button
      v-for="r in hits.slice(0, shown)"
      :key="r.i.id"
      class="candidate"
      @click="choose(r.list)"
    >
      <b>{{ r.i.word }}（{{ r.i.reading }}） · 查看义项</b
      ><small>{{ r.i.meaning }}</small>
    </button>
    <button
      v-if="shown < hits.length || more.length || total > (page + 1) * 20"
      :disabled="pending"
      @click="
        shown < hits.length
          ? (shown += 12)
          : more.length
            ? loadMore()
            : search(true)
      "
    >
      显示更多匹配
    </button>
    <small
      >检索数据 · JMdict（EDRDG）、Tomoshi（Y1Z，机器译文） · CC BY-SA
      4.0</small
    >
    <button @click="$emit('edit')">手动新增</button>
  </section>
</template>
<style scoped>
.lookup label,
.lookup small,
.lookup summary {
  display: block;
  margin: 0.6rem 0;
}
.lookup select {
  max-width: 100%;
}
.lookup input[type="checkbox"] {
  width: auto;
}
.lookup .candidate {
  text-align: left;
  overflow-wrap: anywhere;
}
</style>
