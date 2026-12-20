<script setup lang="ts">
import { playbackSpeeds } from "./study";
import { computed, onMounted, onBeforeUnmount, ref, shallowRef } from "vue";
import type { AccountScope } from "../../core/reviews";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import { accountKey, requireLiveCache } from "../../platform/web/database";
import {
  addEpisode,
  logListening,
  listeningState,
  listeningSummary,
  podcastReport,
  type Episode,
  type ListeningEvent,
  type ListeningAction,
} from "./podcast";
import SpeechPractice from "./SpeechPractice.vue";
const stamp = () => ({
  eventId: crypto.randomUUID(),
  at: new Date().toISOString(),
});
const props = defineProps<{ scope: AccountScope; today: string }>();
const emit = defineEmits<{
  download: [value: unknown, name: string];
  collect: [text: string, source: string];
}>();
const library = shallowRef<Episode[]>([]),
  rows = shallowRef<ListeningEvent[]>([]),
  ep = shallowRef<Episode>(),
  file = shallowRef<File>();
const missing = shallowRef<Episode>();
/** 只给恢复的节目补回本机文件，不覆盖已有音频或重建首听记录。 */
async function attachMedia(event: Event) {
  const input = event.target as HTMLInputElement;
  const audio = input.files?.[0],
    target = missing.value;
  input.value = "";
  if (!audio || !target || busy.value) return;
  if (
    !audio.size ||
    audio.size > 150 * 1024 * 1024 ||
    !audio.type.startsWith("audio/")
  ) {
    error.value = "请选择 150 MB 以内的音频文件";
    return;
  }
  busy.value = true;
  try {
    const bytes = await audio.arrayBuffer();
    if (disposed) return;
    await db.transaction(
      "rw",
      db.syncMeta,
      db.episodes,
      db.episodeMedia,
      async () => {
        await requireLiveCache(db, props.scope);
        if (!(await db.episodes.get([key, target.eventId]))) throw Error();
        await db.episodeMedia.add({
          accountKey: key,
          eventId: target.eventId,
          bytes,
          mime: audio.type,
        });
      },
    );
    if (!disposed) await open(target);
  } catch {
    error.value = "补回音频失败，请刷新检查节目及可用空间";
  } finally {
    busy.value = false;
  }
}
const title = ref(""),
  source = ref(""),
  level = ref(""),
  transcript = ref(""),
  note = ref(""),
  sentence = ref(""),
  error = ref(""),
  busy = ref(false);
const player = ref<HTMLAudioElement>(),
  url = ref(""),
  a = ref(0),
  b = ref(0),
  speed = ref(1),
  loop = ref(false),
  reveal = ref(false);
const key = accountKey(props.scope);
let disposed = false;
function history(e: Episode) {
  return rows.value.filter((r) => r.episode === e.eventId);
}
function state(e: Episode) {
  return listeningState(history(e), props.today);
}
const current = computed(() => (ep.value ? state(ep.value) : undefined));
const period = ref(7),
  onlyDue = ref(false);
const totals = computed(() =>
  listeningSummary(
    rows.value,
    new Date(Date.parse(props.today) - (period.value - 1) * 86400000)
      .toISOString()
      .slice(0, 10),
    props.today,
  ),
);
const dueEpisodes = computed(() =>
  ordered.value.filter((e) => state(e).needsReplay),
);
const ordered = computed(() =>
  [...library.value].sort(
    (x, y) =>
      Number(state(y).needsReplay) - Number(state(x).needsReplay) ||
      y.created.localeCompare(x.created),
  ),
);
async function load() {
  try {
    library.value = await db.episodes.where("accountKey").equals(key).toArray();
    rows.value = await db.listening
      .where("accountKey")
      .equals(key)
      .sortBy("at");
  } catch {
    error.value = "无法读取本机节目库";
  }
}
onMounted(load);
function close() {
  player.value?.pause();
  if (url.value) URL.revokeObjectURL(url.value);
  url.value = "";
  ep.value = undefined;
  loop.value = reveal.value = false;
  note.value = sentence.value = "";
  a.value = b.value = 0;
  speed.value = 1;
}
onBeforeUnmount(() => {
  disposed = true;
  close();
});
async function open(e: Episode) {
  close();
  missing.value = undefined;
  error.value = "";
  try {
    const media = await db.episodeMedia.get([key, e.eventId]);
    if (disposed || ep.value) return;
    if (!media) {
      missing.value = e;
      return;
    }
    url.value = URL.createObjectURL(
      new Blob([media.bytes], { type: media.mime }),
    );
    ep.value = e;
  } catch {
    error.value = "无法读取本机音频，请检查存储空间";
    return;
  }
  const s = state(e).segment;
  if (s) {
    a.value = s.start;
    b.value = s.end;
  }
}
async function add() {
  if (!file.value || busy.value) return;
  const entry = {
    ...stamp(),
    created: new Date().toISOString(),
    title: title.value.trim(),
    source: source.value.trim(),
    level: level.value,
    transcript: transcript.value,
    file: file.value,
  };
  busy.value = true;
  try {
    await addEpisode(db, props.scope, entry);
    if (disposed) return;
    const { file: _, ...metadata } = entry;
    library.value = [metadata, ...library.value];
    await open(metadata);
    title.value = source.value = level.value = transcript.value = "";
    file.value = undefined;
  } catch (err) {
    error.value =
      "未保存，请检查标题、文件大小和本机剩余空间 · " +
      (err instanceof Error ? err.name : "存储错误");
  } finally {
    busy.value = false;
  }
}
async function record(type: ListeningAction, body = "") {
  const e = ep.value;
  if (!e) return false;
  const event = {
    ...stamp(),
    episode: e.eventId,
    type,
    position: player.value?.currentTime ?? 0,
    speed: speed.value,
    note: body.trim(),
    start: a.value,
    end: b.value,
  };
  try {
    await logListening(db, props.scope, event);
    if (!disposed) rows.value = [...rows.value, event];
    return true;
  } catch (err) {
    error.value =
      err instanceof Error ? err.message : "记录失败，请检查存储空间";
    return false;
  }
}
async function submit() {
  if (busy.value) return;
  busy.value = true;
  if (
    await record(current.value?.first ? "understanding" : "first", note.value)
  ) {
    note.value = "";
    error.value = "";
  }
  busy.value = false;
}
function tick() {
  const p = player.value;
  if (p && loop.value && p.currentTime >= b.value) p.currentTime = a.value;
}
function repeat() {
  const p = player.value;
  if (!p) return;
  if (loop.value) {
    loop.value = false;
    return;
  }
  if (!(a.value >= 0 && a.value < b.value && b.value <= p.duration)) {
    error.value = "请按时间顺序标记 A 和 B";
    return;
  }
  loop.value = true;
  error.value = "";
  p.currentTime = a.value;
  void record("segment");
  void p.play().catch(() => {
    error.value = "请手动播放";
  });
}
function revealText() {
  reveal.value = !reveal.value;
  if (reveal.value) void record("transcript");
}
</script>
<template>
  <section v-if="!ep">
    <h2>本机精听</h2>
    <small
      >仅导入有权使用的音频（最多 150
      MB）。节目文字与精听记录可手动备份，音频仅在本机保留。</small
    >
    <section v-if="missing">
      <b>{{ missing.title }} · 需补回原音频</b>
      <p>{{ missing.transcript }}</p>
      <small>{{ state(missing).first?.note }}</small>
      <label
        >选择原节目音频<input
          type="file"
          accept="audio/*"
          :disabled="busy"
          @change="attachMedia"
      /></label>
    </section>
    <details v-if="library.length">
      <summary>精听统计 · 待复听 {{ dueEpisodes.length }} 期</summary>
      <label
        >统计范围<select v-model.number="period">
          <option :value="1">今天</option>
          <option :value="7">近七天</option>
          <option :value="30">近三十天</option>
        </select></label
      >
      <p>
        播放 {{ totals.played }} 期 · 首听笔记 {{ totals.first }} 期 · 复听
        {{ totals.replay }} 期 · 跟读 {{ totals.shadow }} 次
      </p>
      <small>按东京日期统计，播放和复听按节目去重。</small>
      <button :aria-pressed="onlyDue" @click="onlyDue = !onlyDue">
        {{ onlyDue ? "查看全部节目" : "只看待复听" }}
      </button>
    </details>
    <small v-if="onlyDue && !dueEpisodes.length">暂无待复听节目</small>
    <button
      class="row"
      v-for="e in onlyDue ? dueEpisodes : ordered"
      :key="e.eventId"
      @click="open(e)"
    >
      <b>{{ e.title }}</b><small
        >{{ e.level }} ·
        {{
          state(e).needsReplay
            ? "复听到期"
            : state(e).first
              ? "已首听"
              : "待首听"
        }}</small
      >
    </button>
    <details>
      <summary>导入节目</summary>
      <label>标题或 EP 编号<input v-model="title" maxlength="120" /></label>
      <label>来源链接或出处<input v-model="source" maxlength="500" /></label>
      <label
        >级别或真题年月、問題及题号<input v-model="level" maxlength="120"
      /></label>
      <label
        >原文（可选）<textarea v-model="transcript" maxlength="100000" />
      </label>
      <input
        aria-label="节目音频"
        type="file"
        accept="audio/*"
        @change="file = ($event.target as HTMLInputElement).files?.[0]"
      />
      <button :disabled="busy || !title.trim() || !file" @click="add">
        保存到本机
      </button>
    </details>
  </section>
  <template v-else>
    <section>
      <small>{{ ep.level }} {{ ep.source }}</small>
      <h2>{{ ep.title }}</h2>
      <small>{{
        current?.first
          ? "首听理解 · " + current.first.note
          : "请先盲听，记录听懂的内容和疑问"
      }}</small>
      <audio
        ref="player"
        controls
        :src="url"
        @playing="record(current?.first ? 'replay' : 'play')"
        @timeupdate="tick"
        @error="error = '音频无法解码，请换用其他文件'"
      />
      <label
        >语速<select
          v-model.number="speed"
          @change="
            player &&
            (player.playbackRate = Number(
              ($event.target as HTMLSelectElement).value,
            ))
          "
        >
          <option v-for="n in playbackSpeeds" :key="n" :value="n">
            {{ n }}
          </option>
        </select></label
      >
      <label
        >{{ current?.first ? "复听笔记或错词" : "首听理解或疑问"
        }}<textarea maxlength="1500" v-model="note" />
      </label>
      <button class="primary" :disabled="busy || !note.trim()" @click="submit">
        {{ current?.first ? "保存复听笔记" : "提交首听理解" }}
      </button>
    </section>
    <template v-if="current?.first">
      <section>
        <small
          >次日复听 {{ current.due }} ·
          {{
            current.needsReplay
              ? "已到期"
              : current.replay
                ? "已有复听记录"
                : "待复听"
          }}</small
        >
        <div class="pieces">
          <button
            @click="
              loop = false;
              a = player?.currentTime ?? 0;
            "
          >
            A {{ a.toFixed(1) }}</button
          ><button
            @click="
              loop = false;
              b = player?.currentTime ?? 0;
            "
          >
            B {{ b.toFixed(1) }}</button
          ><button @click="repeat">{{ loop ? "关闭循环" : "区间循环" }}</button>
        </div>
        <button v-if="ep.transcript" @click="revealText">
          {{ reveal ? "收起原文" : "查看完整原文" }}</button><small v-else
          >本篇未提供原文</small
        >
        <p v-if="reveal" lang="ja">{{ ep.transcript }}</p>
        <SpeechPractice
          :key="ep.eventId"
          :scope="scope"
          :subject="'podcast:' + ep.eventId"
          @quiet="player?.pause()"
          @recorded="record('shadow')"
        />
        <label
          >收藏日语句子<textarea v-model="sentence" maxlength="4000" />
        </label>
        <button
          :disabled="!sentence.trim()"
          @click="emit('collect', sentence.trim(), ep.title)"
        >
          补充释义并加入句库
        </button>
      </section>
    </template>
    <details>
      <summary>听力记录 · {{ history(ep).length }}</summary>
      <small v-for="r in history(ep)" :key="r.eventId"
        >{{ new Date(r.at).toLocaleString() }} ·
        {{
          {
            play: "播放",
            first: "首听理解",
            replay: "复听",
            understanding: "复听笔记",
            segment: "区间",
            shadow: "跟读录音",
            transcript: "原文",
          }[r.type]
        }}
        · {{ r.position.toFixed(1) }} 秒 {{ r.note }}</small
      >
      <button @click="emit('download', podcastReport(ep, rows), 'listening')">
        导出听力记录（含笔记）
      </button>
    </details>
    <button @click="close">返回节目库</button>
  </template>
  <p v-if="error" role="alert">{{ error }}</p>
</template>
