<script setup lang="ts">
import {
  IonPage,
  IonContent,
  onIonViewWillEnter,
  onIonViewWillLeave,
} from "@ionic/vue";
import { ref, computed, shallowRef, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useAuth } from "../features/auth/store";
import { getJson } from "../shared/api";
import type {
  Results,
  EntryRow,
  PublicEntry,
} from "../features/dictionary/types";
import { learningDatabase as db } from "../platform/web/reviewSync";
import DailyPlanPanel from "../features/mobile/DailyPlanPanel.vue";
import { wordModes } from "../features/mobile/study";
import {
  active,
  begin,
  choices,
  day,
  eligible,
  fresh,
  item,
  modes,
  plan,
  preview,
  rate,
  report,
  mergeReport,
  restore,
  undo,
  type Study,
  type Item,
  type Mode,
} from "../features/mobile/study";
import { read, save, sync } from "../features/mobile/store";
import { ApiError } from "../shared/api";
import { candidates } from "../features/mobile/dictionary";
import {
  examples,
  spoken,
  planAudio,
  importClips,
} from "../features/mobile/clips";
import { accountKey } from "../platform/web/database";
const auth = useAuth(),
  router = useRouter(),
  route = useRoute();
const tabs = ["首页", "学习", "词库", "统计", "设置"],
  pages = [
    "今日学习",
    "选择学习",
    "我的词库",
    "学习统计",
    "数据与设置",
    "回忆测试",
    "编辑词条",
    "辞书查询",
    "导入预览",
    "学习完成",
    "词条详情",
  ];
const page = computed(() =>
  pages[Number(route.query.view)] ? Number(route.query.view) : 0,
);
const state = shallowRef(fresh()),
  busy = ref(false),
  ready = ref(false),
  msg = ref(""),
  deck = ref(""),
  mode = ref<Mode>("meaning"),
  amount = ref(20),
  q = ref(""),
  book = ref("");
let owner = "",
  revision = 0;
const scope = () => ({ serverId: location.origin, userId: owner });
const logs = computed(() => active(state.value)),
  today = ref(day()),
  todayLogs = computed(() =>
    logs.value.filter((r) => day(r.reviewedAt) === today.value),
  );
const session = computed(() => state.value.session),
  round = computed(() =>
    logs.value.filter((r) => r.sessionId === session.value?.id),
  );
const current = computed(() =>
  state.value.items.find((i) => i.id === session.value?.queue[0]),
);
const list = computed(() =>
  state.value.items.filter(
    (i) =>
      !i.archived &&
      (!deck.value || i.deck === deck.value) &&
      [i.word, i.reading, i.meaning, i.tags, i.level].some((v) =>
        v.normalize("NFKC").includes(q.value.normalize("NFKC").trim()),
      ),
  ),
);
const clock = ref(Date.now());
const queue = computed(() =>
  plan(state.value, mode.value, deck.value, new Date(clock.value)),
);
const shown = ref(false),
  response = ref(""),
  errorType = ref(""),
  selected = ref<Item>(),
  draft = ref<Item>(),
  from = ref(day()),
  to = ref(day()),
  limit = ref(20),
  retention = ref(0.9);
const labels = ["忘记", "困难", "记得", "简单"],
  count = ref(30),
  mistakes = ref(false);
let started = 0,
  timer: number | undefined;
const issue = (e: unknown) => {
  msg.value = e instanceof Error ? e.message.slice(0, 180) : "操作失败，请重试";
};
function go(n: number) {
  msg.value = "";
  stop();
  void router.replace({ path: "/study", query: { view: n } });
}
function reset() {
  shown.value = false;
  response.value = "";
  errorType.value = "";
  started = Date.now();
  stop();
}
watch(page, () => {
  reset();
  document
    .querySelector(" .study ion-content")
    ?.shadowRoot?.querySelector(".inner-scroll")
    ?.scrollTo(0, 0);
});
const status = ref("本机保存"),
  syncing = ref(false);
let again = false;
/** 自动重连不阻塞离线评分。不同设备有未合并记录时保留两份。 */
async function retry() {
  if (!ready.value || owner !== auth.user?.id) return;
  if (syncing.value) {
    again = true;
    return;
  }
  if (!navigator.onLine) {
    status.value = "离线 · 仅本机保存";
    return;
  }
  const account = scope();
  syncing.value = true;
  status.value = "同步中";
  try {
    const changed = await sync(db, account);
    if (!ready.value || account.userId !== owner) return;
    if (changed) {
      const row = await read(db, account);
      if (row.revision > revision && account.userId === owner) {
        revision = row.revision;
        state.value = row.payload;
        limit.value = row.payload.limit;
        retention.value = row.payload.retention;
        reset();
        selected.value = draft.value = undefined;
        backup.value = incoming.value = undefined;
        if ([6, 8, 10].includes(page.value)) go(2);
      }
    }
    status.value = "已同步";
  } catch (e) {
    status.value =
      e instanceof ApiError
        ? e.status === 409
          ? "版本冲突，已保留本机记录，请先导出"
          : "未同步，请登录后重试"
        : e instanceof Error && e.message.includes("冲突")
          ? e.message
          : "本机保存 · 同步失败";
  } finally {
    syncing.value = false;
    if (again) {
      again = false;
      void retry();
    }
  }
}
onIonViewWillEnter(async () => {
  ready.value = false;
  owner = auth.user!.id;
  today.value = day();
  clock.value = Date.now();
  filterDate.value = filterMode.value = filterDeck.value = "";
  mistakes.value = false;
  try {
    const row = await read(db, scope());
    revision = row.revision;
    state.value = row.payload;
    limit.value = row.payload.limit;
    retention.value = row.payload.retention;
    ready.value = true;
    window.addEventListener("online", retry);
    void retry();
    reset();
    timer = window.setInterval(() => {
      today.value = day();
      clock.value = Date.now();
    }, 30000);
  } catch (e) {
    issue(e);
  }
});
onIonViewWillLeave(() => {
  window.removeEventListener("online", retry);
  clearInterval(timer);
  stop();
  ready.value = false;
  selected.value = draft.value = undefined;
  backup.value = undefined;
  clipStatus.value = "";
  response.value = "";
  state.value = fresh();
  incoming.value = undefined;
  results.value = [];
  senses.value = [];
  q.value = "";
  deck.value = "";
});
/** 写入完成才允许跳题。保存失败时保留输入和当前题。 */
async function change(fn: (s: Study) => void) {
  if (busy.value || !ready.value || auth.user?.id !== owner) return false;
  busy.value = true;
  msg.value = "";
  try {
    const next = structuredClone(state.value);
    fn(next);
    await save(db, scope(), revision, next);
    revision++;
    state.value = next;
    today.value = day();
    void retry();
    return true;
  } catch (e) {
    issue(e);
    return false;
  } finally {
    busy.value = false;
  }
}
const previewRound = ref(""),
  prepared = ref("");
const previewing = computed(
  () =>
    session.value?.id === previewRound.value &&
    current.value?.id !== prepared.value,
);
const filterDate = ref(""),
  filterMode = ref(""),
  filterDeck = ref("");
const filteredLogs = computed(() => {
  const ids = new Set(
    state.value.items
      .filter((i) => i.deck === filterDeck.value)
      .map((i) => i.id),
  );
  return logs.value.filter(
    (r) =>
      (!mistakes.value || r.rating === 1) &&
      (!filterDate.value || day(r.reviewedAt) === filterDate.value) &&
      (!filterMode.value || r.mode === filterMode.value) &&
      (!filterDeck.value || ids.has(r.wordId)),
  );
});
async function start(
  items = [...queue.value.due, ...queue.value.newItems].slice(0, amount.value),
  previewFirst = false,
) {
  if (
    !Number.isInteger(amount.value) ||
    amount.value < 1 ||
    amount.value > 500
  ) {
    msg.value = "本轮数量应为 1 到 500 的整数";
    return;
  }
  if (await change((s) => begin(s, mode.value, items))) {
    reset();
    previewRound.value = previewFirst ? session.value!.id : "";
    prepared.value = "";
    go(items.length ? 5 : 9);
  }
}
async function next(g: number) {
  const i = current.value;
  if (!i || busy.value || (g && !shown.value)) return;
  if (
    await change((s) => {
      if (!g) {
        s.session!.queue.shift();
        s.session!.skipped++;
      } else
        rate(
          s,
          i.id,
          g as 1 | 2 | 3 | 4,
          response.value,
          Math.max(0, Date.now() - started),
          errorType.value,
        );
    })
  ) {
    reset();
    if (!current.value) go(9);
  }
}
async function reverse() {
  if (await change(undo)) {
    reset();
    go(5);
  }
}
let audio: SpeechSynthesisUtterance | undefined;
const clipBusy = ref(false),
  clipStatus = ref(""),
  clipVersion = ref(0);
const clipMap = shallowRef(new Map<string, Blob>());
const clipReady = ref(false);
const coverage = ref("");
/** 只读取主键统计覆盖率，不把整本词书的 MP3 加载进内存。 */
watch([page, ready, state, clipVersion], async (_, __, cancel) => {
  let stale = false;
  cancel(() => (stale = true));
  coverage.value = "";
  if (page.value !== 4 || !ready.value) return;
  const texts = new Set<string>();
  for (const i of state.value.items)
    if (!i.archived) {
      texts.add(spoken(i));
      for (const example of examples(i)) texts.add(example);
    }
  try {
    const keys = await db.mobileClips
      .where("accountKey")
      .equals(accountKey(scope()))
      .primaryKeys();
    if (!stale)
      coverage.value =
        "本机已备齐 " +
        keys.filter((k) => texts.has(k[1])).length +
        " / " +
        texts.size +
        " 段";
  } catch {
    if (!stale) coverage.value = "无法读取本机音频数量";
  }
});
let playing: HTMLAudioElement | undefined,
  url = "";
/** 题目变动时先从 IndexedDB 取出本题音频，保证点击回调内同步调用 play。 */
watch([current, selected, page, ready, clipVersion], async (_, __, cancel) => {
  let stale = false;
  cancel(() => (stale = true));
  clipMap.value = new Map();
  clipReady.value = false;
  const i =
    page.value === 5
      ? current.value
      : page.value === 10
        ? selected.value
        : undefined;
  if (!ready.value || !i) return;
  const key = accountKey(scope());
  try {
    const rows = await db.mobileClips.bulkGet(
      [spoken(i), ...examples(i)].map((t) => [key, t]),
    );
    if (!stale)
      clipMap.value = new Map(
        rows.filter((r) => !!r).map((r) => [r.text, r.blob]),
      );
  } catch {
    if (!stale) msg.value = "本地音频读取失败，可使用系统朗读";
  } finally {
    if (!stale) clipReady.value = true;
  }
});
/** 导出仅限朗读材料，不包含作答、用户信息或复习进度。 */
async function exportAudio(missing: boolean) {
  if (clipBusy.value) return;
  clipBusy.value = true;
  clipStatus.value = "整理日语文本…";
  const account = scope();
  try {
    const plan = await planAudio(state.value.items);
    if (missing) {
      const keys = await db.mobileClips
        .where("accountKey")
        .equals(accountKey(account))
        .primaryKeys();
      const known = new Set(keys.map((k) => k[1]));
      plan.clips = plan.clips.filter((c) => !known.has(c.text));
    }
    if (!ready.value || owner !== account.userId) return;
    if (plan.clips.length) download(plan, "jp-audio-plan");
    clipStatus.value = plan.clips.length
      ? "已导出 " + plan.clips.length + " 段日语文本"
      : "没有需要导出的内容";
  } catch {
    clipStatus.value = "导出失败，请检查浏览器存储及安全连接";
  } finally {
    clipBusy.value = false;
  }
}
async function uploadAudio(e: Event) {
  const input = e.target as HTMLInputElement,
    files = Array.from(input.files ?? []);
  input.value = "";
  if (clipBusy.value || !files.length) return;
  clipBusy.value = true;
  const account = scope();
  let matched = 0,
    skipped = 0;
  try {
    for (const [index, file] of files.entries()) {
      if (!ready.value || owner !== account.userId) return;
      clipStatus.value = "正在读取第 " + (index + 1) + " 包";
      const result = await importClips(
        db,
        account,
        state.value.items,
        file,
        (n, total) =>
          (clipStatus.value =
            "校验 " +
            (index + 1) +
            " / " +
            files.length +
            " 包 · " +
            n +
            " / " +
            total),
      );
      matched += result.matched;
      skipped += result.skipped;
      clipVersion.value++;
    }
    clipStatus.value =
      "已匹配 " +
      matched +
      " 段，跳过 " +
      skipped +
      " 段。重复导入不会增加副本。";
  } catch (err) {
    clipStatus.value =
      "已保存 " +
      matched +
      " 段。当前包未写入，检查 ZIP 完整性、词书及设备空间。" +
      (err instanceof Error ? err.message.slice(0, 90) : "");
  } finally {
    clipBusy.value = false;
  }
}
function stop() {
  if (playing) {
    playing.pause();
    playing.removeAttribute("src");
    playing = undefined;
  }
  if (url) {
    URL.revokeObjectURL(url);
    url = "";
  }
  if (audio) {
    audio = undefined;
    window.speechSynthesis?.cancel();
  }
}
function speak(i: Item, text = spoken(i)) {
  stop();
  msg.value = "";
  const clip = clipMap.value.get(text);
  if (clip) {
    const player = new Audio();
    playing = player;
    url = URL.createObjectURL(clip);
    player.src = url;
    player.defaultPlaybackRate = player.playbackRate = state.value.speed;
    player.preservesPitch = true;
    player.onended = () => {
      if (playing === player) stop();
    };
    const fail = () => {
      if (playing === player) {
        stop();
        msg.value = "本地音频播放失败，请重新导入或跳过本题";
      }
    };
    player.onerror = fail;
    void player.play().catch(fail);
    return;
  }
  try {
    const synth = window.speechSynthesis;
    const voices = synth
      .getVoices()
      .filter((v) => /^ja(-|_|$)/i.test(v.lang))
      .sort((a, b) => Number(b.localService) - Number(a.localService));
    const voice = voices.find((v) => navigator.onLine || v.localService);
    if (!voice && (!navigator.onLine || synth.getVoices().length))
      throw Error("请先安装日语语音，或跳过本题");
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ja-JP";
    u.voice = voice ?? null;
    u.rate = state.value.speed;
    audio = u;
    u.onerror = () => {
      if (audio === u) msg.value = "朗读失败，请重播或跳过，不计错误";
    };
    u.onend = () => {
      if (audio === u) audio = undefined;
    };
    synth.speak(u);
  } catch {
    msg.value = "日语朗读不可用，请安装日语语音或跳过本题";
  }
}
function edit(i?: Item) {
  draft.value = i
    ? { ...i }
    : {
        id: crypto.randomUUID(),
        deck: deck.value || state.value.decks[0]!,
        kind: "word",
        word: "",
        reading: "",
        meaning: "",
        tags: "",
        notes: "",
        level: "",
        example: "",
        source: "手工录入",
        sourceId: "",
        archived: false,
      };
  go(6);
}
async function put() {
  if (
    await change((s) => {
      const v = item.parse(draft.value);
      if (!s.decks.includes(v.deck)) throw Error("请选择词书");
      if (
        s.items.some(
          (i) =>
            i.id !== v.id &&
            ((v.sourceId && v.sourceId === i.sourceId) ||
              (i.word === v.word &&
                i.kind === v.kind &&
                i.reading === v.reading &&
                i.meaning === v.meaning)),
        )
      )
        throw Error("词条已存在");
      if (s.session?.queue.includes(v.id) && !eligible(v, s.session.mode))
        throw Error("请先结束关联的学习会话");
      s.items = s.items.filter((i) => i.id !== v.id).concat(v);
    })
  ) {
    deck.value = draft.value!.deck;
    q.value = "";
    go(2);
  }
}
async function archive(i: Item) {
  if (!confirm("移出词库并保留历史？")) return;
  if (
    await change((s) => {
      if (s.session?.queue.includes(i.id)) throw Error("请先结束本轮学习");
      s.items.find((v) => v.id === i.id)!.archived = true;
    })
  )
    go(2);
}
async function addBook() {
  const name = book.value.trim();
  if (
    name &&
    (await change((s) => {
      if (s.decks.includes(name)) throw Error("词书已存在");
      s.decks.push(name);
    }))
  ) {
    deck.value = name;
    book.value = "";
  }
}
/** 改名只改变归类，不重建学习卡片。 */
async function renameBook() {
  const name = book.value.trim();
  if (
    deck.value &&
    name &&
    (await change((s) => {
      if (s.decks.includes(name)) throw Error("词书已存在");
      s.decks = s.decks.map((d) => (d === deck.value ? name : d));
      for (const i of s.items) if (i.deck === deck.value) i.deck = name;
    }))
  ) {
    deck.value = name;
    book.value = "";
  }
}
function dueLabel(i: Item, m: Mode) {
  const last = logs.value
    .filter((r) => r.wordId === i.id && r.mode === m)
    .at(-1);
  return last ? day(last.after.due) : "未学习";
}
async function removeBook() {
  if (
    !deck.value ||
    state.value.decks.length < 2 ||
    !confirm("删除此词书，词条移至剩余第一本词书，保留历史？")
  )
    return;
  if (
    await change((s) => {
      s.decks = s.decks.filter((d) => d !== deck.value);
      for (const i of s.items) if (i.deck === deck.value) i.deck = s.decks[0]!;
    })
  )
    deck.value = "";
}
function download(value: unknown, name = "study") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  );
  a.download = name + "-" + day() + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const incremental = ref(false);
let importRevision = 0;
const incoming = shallowRef<ReturnType<typeof preview>>(),
  backup = shallowRef<Study>();
async function load(e: Event) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = "";
  if (!file) return;
  incoming.value = backup.value = undefined;
  try {
    if (file.size > 20 * 1024 * 1024) throw Error("文件超过 20 MB");
    const raw = (await file.text()).trim();
    importRevision = revision;
    if (raw.startsWith("{")) {
      const value = JSON.parse(raw);
      incremental.value = value?.schemaVersion === "report-1";
      backup.value = incremental.value
        ? mergeReport(state.value, value)
        : restore(value);
    } else
      incoming.value = preview(
        raw,
        state.value,
        deck.value || state.value.decks[0]!,
      );
    go(8);
  } catch {
    msg.value = "无法读取，请核对备份版本或 CSV / JSON 格式";
  }
}
async function apply() {
  if (importRevision !== revision) {
    msg.value = "数据已更新，请重新预览";
    return;
  }
  if (backup.value) {
    if (!incremental.value) {
      if (
        state.value.reviews.some(
          (r, n) =>
            JSON.stringify(r) !== JSON.stringify(backup.value!.reviews[n]),
        ) ||
        state.value.undos.some(
          (u, n) =>
            JSON.stringify(u) !== JSON.stringify(backup.value!.undos[n]),
        )
      ) {
        msg.value = "备份缺少本机历史或版本冲突，请使用增量报告导入";
        return;
      }
      if (!confirm("用备份替换本机新版学习数据？请先导出当前备份。")) return;
    }
    if (await change((s) => Object.assign(s, backup.value))) {
      deck.value = "";
      limit.value = state.value.limit;
      retention.value = state.value.retention;
      go(0);
    }
  } else if (
    incoming.value &&
    (await change((s) => {
      const rows = incoming.value!.accepted;
      s.decks = [...new Set([...s.decks, ...rows.map((i) => i.deck)])];
      s.items = s.items.concat(rows);
    }))
  ) {
    deck.value = "";
    q.value = "";
    go(2);
  }
}
const results = ref<EntryRow[]>([]),
  senses = ref<Item[]>([]),
  searching = ref(false);
const resultPage = ref(0),
  total = ref(0),
  submitted = ref("");
/** 保留已提交的查询条件，分页不受尚未提交的输入影响。 */
async function search(id?: string, target = 0, query = q.value) {
  if (searching.value) return;
  searching.value = true;
  msg.value = "";
  senses.value = [];
  try {
    if (id) {
      senses.value = candidates(
        await getJson<PublicEntry>(
          "/api/v1/dictionary/" + encodeURIComponent(id),
        ),
        deck.value || state.value.decks[0]!,
        auth.user?.nativeLanguage,
      );
      if (!senses.value.length) msg.value = "当前词条没有可收藏的公开义项";
    } else {
      results.value = [];
      const params = new URLSearchParams({
        language: "ja",
        q: query.normalize("NFKC").trim(),
        page: String(target),
      });
      const found = await getJson<Results<EntryRow>>(
        "/api/v1/dictionary?" + params,
      );
      results.value = found.items.filter((i) => i.status === "PUBLISHED");
      resultPage.value = target;
      total.value = found.total;
      submitted.value = query;
      if (!results.value.length) msg.value = "没有匹配的词条，可以手动新增";
    }
  } catch {
    msg.value = "辞书暂时无法访问，请联网登录后重试。已收藏的内容仍可学习。";
  } finally {
    searching.value = false;
  }
}
</script>
<template>
  <ion-page class="study"
    ><ion-content>
      <main>
        <header>
          <small>日本語　/　{{ today }} · {{ status }}</small>
          <p v-if="auth.mode === 'CACHED'">
            <small>离线账号 · {{ auth.user?.username }}</small>
            <router-link v-if="page !== 5" to="/login?reauth=1"
              >重新登录</router-link
            >
          </p>
          <h1>{{ pages[page] }}</h1>
        </header>
        <p v-if="msg" role="alert">{{ msg }}</p>
        <p v-if="!ready">{{ msg ? "请刷新后重试" : "读取学习记录…" }}</p>
        <template v-else>
          <button v-if="current && page !== 5" class="primary" @click="go(5)">
            继续上轮 · 剩余 {{ session?.queue.length }} 项
          </button>
          <template v-if="page === 0">
            <section class="hero">
              今日已评 <strong>{{ todayLogs.length }}</strong> 次 ·
              {{ new Set(todayLogs.map((r) => r.wordId)).size }} 个独立词句
              <p>
                词库中有
                {{ state.items.filter((i) => !i.archived).length }} 个词句
              </p>
            </section>
            <DailyPlanPanel
              :key="owner"
              :scope="scope()"
              :state="state"
              :today="today"
              @download="download"
              @choose="
                (m, count) => {
                  mode = m;
                  amount = count;
                  deck = '';
                  go(1);
                }
              "
            />
            <section v-for="m in ['meaning', 'compose'] as const" :key="m">
              <h2>{{ m === "meaning" ? "单词 · 词义" : "句子 · 中译日" }}</h2>
              <p>
                到期 {{ plan(state, m).due.length }}　可新学
                {{ plan(state, m).newItems.length }}
              </p>
              <button
                @click="
                  mode = m;
                  deck = '';
                  go(1);
                "
              >
                选择学习方式 →
              </button>
            </section>
            <button v-if="!state.items.length" class="primary" @click="go(2)">
              导入词书或从辞书收藏
            </button>
            <small>语法与动词 · 后续开放</small
            ><router-link to="/">返回原版首页</router-link>
          </template>
          <label v-if="[1, 2, 7].includes(page)"
            >词书<select v-model="deck">
              <option value="">全部词书</option>
              <option v-for="d in state.decks" :key="d">{{ d }}</option>
            </select></label
          >
          <template v-if="page === 1">
            <div class="grid">
              <button
                v-for="m in choices"
                :key="m"
                :aria-pressed="mode === m"
                @click="mode = m"
              >
                {{ modes[m]
                }}<small>{{ choices.indexOf(m) < 4 ? "单词" : "句子" }}</small>
              </button>
            </div>
            <label
              >本轮数量<input
                type="number"
                min="1"
                max="500"
                v-model.number="amount"
            /></label>
            <p>
              到期 {{ queue.due.length }} · 可新学 {{ queue.newItems.length }}
            </p>
            <button
              v-if="queue.due.length || queue.newItems.length"
              class="primary"
              :disabled="!!current || busy"
              @click="start()"
            >
              开始学习 · 到期优先
            </button>
            <section v-else>
              没有待学习的卡片。可检查新学上限，或添加词句。<button
                @click="go(2)"
              >
                打开词库
              </button>
            </section>
            <button
              v-if="queue.due.length"
              @click="start(queue.due.slice(0, amount))"
            >
              仅复习到期
            </button>
            <button
              v-if="queue.newItems.length && wordModes.includes(mode)"
              @click="start(queue.newItems.slice(0, amount), true)"
            >
              预习新词
            </button>
            <small>AI 专项默认关闭，尚未接入。普通学习不使用付费 API。</small>
          </template>
          <template v-if="page === 2">
            <div class="grid">
              <button class="primary" @click="go(7)">查辞书</button
              ><button @click="edit()">新增词句</button>
            </div>
            <details>
              <summary>管理词书与导入</summary>
              <input
                placeholder="新词书名称"
                v-model="book"
                maxlength="80"
              /><button v-if="deck" @click="renameBook">重命名当前词书</button>
              <button @click="addBook">新建词书</button
              ><button
                v-if="deck && state.decks.length > 1"
                @click="removeBook"
              >
                删除词书
              </button>
              <label
                >导入 CSV / JSON 数组<input
                  type="file"
                  accept=".csv,.json"
                  @change="load"
              /></label>
              <small
                >必填 word、meaning，可选
                reading、id、deck、tags、level、source、example。句子使用
                kind=sentence。</small
              >
            </details>
            <details v-if="state.items.some((i) => i.archived)">
              <summary>已移出的词句</summary>
              <button
                v-for="i in state.items.filter((i) => i.archived)"
                :key="i.id"
                @click="
                  change((s) => {
                    s.items.find((v) => v.id === i.id)!.archived = false;
                  })
                "
              >
                恢复 {{ i.word }} · {{ i.meaning }}
              </button>
            </details>
            <input
              placeholder="搜索日语、假名、中文、等级或标签"
              v-model="q"
              @input="count = 30"
            />
            <button
              v-for="i in list.slice(0, count)"
              :key="i.id"
              class="row"
              @click="
                selected = i;
                go(10);
              "
            >
              <b>{{ i.word }}</b><small>{{ i.reading }}　{{ i.meaning }}</small>
            </button>
            <button v-if="list.length > count" @click="count += 30">
              显示更多
            </button>
            <p v-if="!list.length">没有匹配的词句</p>
          </template>
          <template v-if="page === 3">
            <section>
              <h2>全部自评</h2>
              {{ logs.length }} 次 ·
              {{ new Set(logs.map((r) => r.wordId)).size }} 个独立词句
              <p v-for="m in choices" :key="m">
                {{ modes[m] }}　{{ logs.filter((r) => r.mode === m).length }} 次
                · 忘记
                {{ logs.filter((r) => r.mode === m && r.rating === 1).length }}
              </p>
            </section>
            <label>评分日期<input type="date" v-model="filterDate" /></label>
            <select aria-label="筛选模式" v-model="filterMode">
              <option value="">所有模式</option>
              <option v-for="(label, m) in modes" :key="m" :value="m">
                {{ label }}
              </option>
            </select>
            <select aria-label="筛选当前词书" v-model="filterDeck">
              <option value="">所有词书</option>
              <option v-for="d in state.decks" :key="d">{{ d }}</option>
            </select>
            <button
              @click="
                filterDate = filterMode = filterDeck = '';
                mistakes = false;
              "
            >
              清除筛选 · {{ filteredLogs.length }} 条
            </button>
            <button @click="mistakes = !mistakes">
              {{ mistakes ? "显示全部" : "仅看忘记" }} · 最近 50 条
            </button>
            <section
              v-for="r in filteredLogs.slice(-50).reverse()"
              :key="r.eventId"
            >
              <small
                >{{ day(r.reviewedAt) }} · {{ modes[r.mode] }} ·
                {{ labels[r.rating - 1] }} {{ r.errorType }}</small
              >
              {{ state.items.find((i) => i.id === r.wordId)?.word }}　{{
                r.response || "口头自评"
              }}
              → {{ r.correctAnswer }}
              <button
                v-if="
                  !current &&
                  state.items.some(
                    (i) => i.id === r.wordId && eligible(i, r.mode),
                  )
                "
                @click="
                  mode = r.mode;
                  start(state.items.filter((i) => i.id === r.wordId));
                "
              >
                独立复测
              </button>
            </section>
          </template>
          <template v-if="page === 4">
            <section>
              <h2>学习设置 · 东京时间</h2>
              <label
                >每日新卡上限<input type="number" v-model.number="limit"
              /></label>
              <label
                >FSRS 目标记忆率（0.70–0.97）<input
                  type="number"
                  step=".01"
                  v-model.number="retention"
              /></label>
              <button
                @click="
                  change((s) => {
                    s.limit = limit;
                    s.retention = retention;
                    restore(s);
                  }).then((ok) => {
                    if (ok) msg = '已保存';
                  })
                "
              >
                保存设置
              </button>
            </section>
            <section>
              <h2>离线日语音频</h2>
              <b>{{ coverage }}</b>
              <small
                >导出未移出的单词、句子和例句。导入的 MP3
                仅保存在此设备，优先播放，缺少时使用系统朗读。请另外保留
                ZIP。</small
              >
              <button :disabled="clipBusy" @click="exportAudio(false)">
                导出全部朗读清单
              </button>
              <button :disabled="clipBusy" @click="exportAudio(true)">
                仅导出缺少音频的文本
              </button>
              <label
                >导入日语音频包 ZIP<input
                  type="file"
                  multiple
                  accept=".zip"
                  :disabled="clipBusy"
                  @change="uploadAudio"
              /></label>
              <small role="status">{{ clipStatus }}</small>
            </section>
            <section>
              <h2>数据与同步</h2>
              <button :disabled="syncing" @click="retry">立即同步</button>
              <small
                >换设备前请确认同步状态并备份。导出的文件含个人学习记录，请妥善保管。</small
              >
              <button @click="download(state, 'backup')">导出完整备份</button>
              <label
                >恢复新版备份或导入增量报告<input
                  type="file"
                  accept=".json"
                  @change="load"
              /></label>
              <label>起始日期<input type="date" v-model="from" /></label
              ><label>结束日期<input type="date" v-model="to" /></label>
              <button
                :disabled="!from || !to || from > to"
                @click="download(report(state, from, to))"
              >
                导出区间报告 JSON</button
              ><button @click="download(report(state, day(), day()))">
                导出今日报告
              </button>
            </section>
            <router-link to="/">原版与账号管理</router-link>
          </template>
          <template v-if="page === 5">
            <template v-if="current && session">
              <div class="line">
                <small
                  >{{ modes[session.mode] }} · 剩余 {{ session.queue.length }} /
                  {{ session.total }}</small
                ><button @click="go(0)">暂停</button>
              </div>
              <section v-if="previewing">
                <small>新词预习 · 不计评分</small>
                <h2 lang="ja">{{ current.word }}　{{ current.reading }}</h2>
                <p>{{ current.meaning }}</p>
                <p>{{ current.example }}</p>
                <button :disabled="!clipReady" @click="speak(current)">
                  朗读单词
                </button>
                <button
                  class="primary"
                  @click="
                    prepared = current.id;
                    reset();
                  "
                >
                  开始独立回忆
                </button>
                <button @click="next(0)">跳过 · 不评分</button>
              </section>
              <template v-else>
                <section>
                  <h2 lang="ja" class="prompt">
                    {{
                      ["audio", "listening", "shadow"].includes(session.mode)
                        ? "请听日语"
                        : ["compose", "recall"].includes(session.mode)
                          ? current.meaning
                          : current.word
                    }}
                  </h2>
                  <template
                    v-if="
                      shown ||
                      ['listening', 'audio', 'shadow'].includes(session.mode)
                    "
                  >
                    <div class="line">
                      <button :disabled="!clipReady" @click="speak(current)">
                        朗读 / 重播</button
                      ><select
                        aria-label="语速"
                        :value="state.speed"
                        @change="
                          change((s) => {
                            s.speed = Number(
                              ($event.target as HTMLSelectElement).value,
                            ) as Study['speed'];
                          })
                        "
                      >
                        <option v-for="v in [0.8, 1, 1.2]" :key="v" :value="v">
                          {{ v }}×
                        </option>
                      </select>
                    </div></template
                  >
                  <template v-if="shown"
                    ><h2 lang="ja">
                      {{ current.word }}　{{ current.reading }}
                    </h2>
                    {{ current.meaning }}
                    <p>{{ current.example }}</p>
                    <button
                      v-for="(ex, n) in examples(current)"
                      :key="n"
                      :disabled="!clipReady"
                      @click="speak(current, ex)"
                    >
                      朗读例句 {{ n + 1 }}
                    </button>
                    <small>{{ current.notes }} {{ current.source }}</small>
                    <input
                      placeholder="错误类型（可选）"
                      maxlength="100"
                      v-model="errorType"
                  /></template>
                  <input
                    v-else
                    v-model="response"
                    maxlength="4000"
                    placeholder="口头回忆或输入答案"
                    @keyup.enter="shown = true"
                  />
                </section>
                <div class="bottom">
                  <div v-if="shown" class="grades">
                    <button
                      v-for="(l, n) in labels"
                      :key="l"
                      :disabled="busy"
                      @click="next(n + 1)"
                    >
                      {{ l }}
                    </button>
                  </div>
                  <button v-else class="primary" @click="shown = true">
                    显示答案
                  </button>
                  <div class="line">
                    <button @click="next(0)">跳过 · 不评分</button
                    ><button v-if="round.length" @click="reverse">
                      撤销上次
                    </button>
                  </div>
                  <button
                    @click="
                      change((s) => {
                        s.session!.queue = [];
                      }).then((ok) => {
                        if (ok) go(9);
                      })
                    "
                  >
                    结束本轮
                  </button>
                </div></template
              > </template
            ><button v-else @click="go(1)">没有进行中的练习，返回选择</button>
          </template>
          <template v-if="page === 6 && draft">
            <label
              >类型<select
                v-model="draft.kind"
                :disabled="state.items.some((i) => i.id === draft?.id)"
              >
                <option value="word">单词</option>
                <option value="sentence">句子</option>
              </select></label
            >
            <label
              >目标词书<select v-model="draft.deck">
                <option v-for="d in state.decks" :key="d">{{ d }}</option>
              </select></label
            >
            <label
              v-for="(title, k) in {
                word: '日语原文',
                reading: '假名',
                meaning: '释义或翻译',
                example: '例句与搭配（每行一句，译文前加「 · 」）',
                notes: '关联词汇、语法与备注',
                tags: '标签',
                level: '等级',
                source: '来源与许可',
              }"
              :key="k"
              >{{ title
              }}<textarea
                rows="2"
                maxlength="4000"
                v-model="draft[k]"
                :readonly="k === 'source' && !!draft.sourceId"
              />
            </label>
            <button class="primary" :disabled="busy" @click="put">
              保存并加入词书</button
            ><button @click="go(2)">取消</button>
          </template>
          <template v-if="page === 7">
            <form class="line" @submit.prevent="search()">
              <input placeholder="汉字或假名" v-model="q" /><button
                :disabled="searching"
              >
                查询
              </button>
            </form>
            <small
              >使用已发布的日语基础辞书。点选义项后可编辑收藏，查询不会创建卡片。</small
            >
            <p v-if="searching">查询中…</p>
            <button
              v-for="i in senses"
              :key="i.id"
              class="row"
              @click="edit(i)"
            >
              {{ i.kind === "sentence" ? "收藏例句" : "收藏义项" }} ·
              {{ i.word }} {{ i.reading }} · {{ i.tags }}
              <p>{{ i.notes }} · {{ i.meaning }}</p>
              <small>{{ i.example }} {{ i.source }}</small>
            </button>
            <button v-for="r in results" :key="r.id" @click="search(r.id)">
              {{ r.written }}　查看义项
            </button>
            <div class="line" v-if="total > 20">
              <button
                :disabled="!resultPage || searching"
                @click="search(undefined, resultPage - 1, submitted)"
              >
                上一页
              </button>
              <button
                :disabled="(resultPage + 1) * 20 >= total || searching"
                @click="search(undefined, resultPage + 1, submitted)"
              >
                下一页
              </button>
            </div>
            <button @click="edit()">手动新增</button></template
          >
          <template v-if="page === 8">
            <template v-if="backup"
              ><p v-if="incremental">
                新增 {{ backup.items.length - state.items.length }} 个词句、{{
                  backup.reviews.length - state.reviews.length
                }}
                条评分、{{ backup.undos.length - state.undos.length }}
                条撤销。重复记录已跳过。
              </p>
              <p v-else>
                完整恢复 {{ backup.items.length }} 个词句，{{
                  backup.reviews.length
                }}
                条评分。将替换本机新版记录。
              </p>
              <button @click="download(state, 'backup')">
                先备份当前数据
              </button></template
            >
            <template v-else-if="incoming"
              ><p>
                新增 {{ incoming.accepted.length }} · 跳过
                {{ incoming.errors.length }}
              </p>
              <p v-for="i in incoming.accepted.slice(0, 5)" :key="i.id">
                {{ i.word }} · {{ i.meaning }}
              </p>
              <p v-for="e in incoming.errors.slice(0, 10)" :key="e">{{ e }}</p>
              <button
                v-if="incoming.errors.length"
                @click="download(incoming.errors, 'errors')"
              >
                导出错误报告
              </button></template
            >
            <button
              class="primary"
              :disabled="busy || (!backup && !incoming?.accepted.length)"
              @click="apply"
            >
              确认导入</button
            ><button @click="go(2)">取消</button>
          </template>
          <template v-if="page === 9 && session"
            ><section>
              已评 {{ round.length }} 次 · 跳过 {{ session.skipped }} 项
              <p>
                {{ new Set(round.map((r) => r.wordId)).size }} 个独立词句 ·
                记录答题时长
                {{
                  Math.round(
                    round.reduce((sum, r) => sum + r.durationMs, 0) / 1000,
                  )
                }}
                秒
              </p>
              <p v-for="(l, n) in labels" :key="l">
                {{ l }}　{{ round.filter((r) => r.rating === n + 1).length }}
              </p>
            </section>
            <button v-if="round.length" @click="reverse">撤销上次评分</button>
            <button @click="download(report(state, '', '9999', session.id))">
              导出本轮记录</button
            ><button @click="go(0)">返回首页</button></template
          >
          <template v-if="page === 10 && selected"
            ><section>
              <h2>{{ selected.word }}　{{ selected.reading }}</h2>
              {{ selected.meaning }}
              <p>{{ selected.example }}</p>
              <small>{{ selected.notes }} {{ selected.source }}</small
              ><button :disabled="!clipReady" @click="speak(selected)">
                朗读
              </button>
              <button
                v-for="(ex, n) in examples(selected)"
                :key="n"
                :disabled="!clipReady"
                @click="speak(selected, ex)"
              >
                朗读例句 {{ n + 1 }}
              </button>
            </section>
            <button
              v-for="m in choices.filter((m) => eligible(selected!, m))"
              :key="m"
              :disabled="!!current"
              @click="
                mode = m;
                start([selected]);
              "
            >
              {{ modes[m] }} ·
              {{ dueLabel(selected, m) }}
              · 专项
            </button>
            <button @click="edit(selected)">编辑</button
            ><button @click="archive(selected)">移出词库</button></template
          >
        </template>
      </main>
      <nav v-if="page !== 5">
        <button
          v-for="(tab, n) in tabs"
          :key="tab"
          :aria-current="page === n ? 'page' : undefined"
          @click="go(n)"
        >
          {{ tab }}
        </button>
      </nav>
    </ion-content></ion-page
  >
</template>
<style scoped>
.study {
  --bg: #f4f6fa;
  --card: white;
  --ink: #182b40;
  --muted: #526980;
  --line: #dde5ef;
  --blue: #345d92;
  --soft: #e6effb;
  --ion-background-color: var(--bg);
  --ion-text-color: var(--ink);
  font-family: "Noto Sans SC", "Noto Sans JP", system-ui, sans-serif;
}
@media (prefers-color-scheme: dark) {
  .study {
    --bg: #101927;
    --card: #19293b;
    --ink: #eef5ff;
    --muted: #bfd1e5;
    --line: #425970;
    --blue: #b2d3ff;
    --soft: #263f61;
    color-scheme: dark;
  }
}
main,
section,
label,
details[open],
.bottom {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
}
main {
  max-width: 540px;
  padding: calc(20px + env(safe-area-inset-top)) 16px
    calc(100px + env(safe-area-inset-bottom));
  color: var(--ink);
  overflow-wrap: anywhere;
}
section,
details {
  margin: 0;
  background: var(--card);
  padding: 16px;
  border: 1px solid var(--line);
  border-radius: 16px;
}
h1 {
  font-size: 28px;
  margin: 8px 0;
}
h2,
p {
  margin: 0;
  white-space: pre-line;
  line-height: 1.65;
}
small {
  font-size: 14px;
  color: var(--muted);
  display: block;
  line-height: 1.5;
}
button,
input,
select,
textarea,
a,
summary {
  margin: 0;
  min-width: 0;
  max-width: 100%;
  font: inherit;
  padding: 12px;
  border-radius: 12px;
  min-height: 46px;
  color: var(--blue);
  background: var(--card);
  border: 1px solid var(--line);
  white-space: normal;
}
input,
textarea,
select {
  color: var(--ink);
  width: 100%;
  font-size: 16px;
}
.hero,
.primary,
[aria-pressed="true"] {
  background: #345d92;
  color: white;
}
.hero {
  padding: 22px;
}
.hero strong {
  font-size: 32px;
}
[aria-pressed="true"] small {
  color: white;
}
.grid,
.grades,
.line {
  display: grid;
  gap: 8px;
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.line {
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
}
.grades {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.grades button {
  padding: 12px 2px;
  background: var(--soft);
  font-weight: 600;
}
.grades button:first-child,
[role="alert"] {
  background: #ffe2dc;
  color: #8a261c;
}
[role="alert"] {
  padding: 12px;
}
.prompt {
  font-size: 28px;
  text-align: center;
  padding: 28px 0;
}
.row {
  text-align: left;
  line-height: 1.7;
}
.bottom {
  position: sticky;
  bottom: 0;
  padding: 12px 0 calc(12px + env(safe-area-inset-bottom));
  background: var(--bg);
}
nav {
  position: fixed;
  bottom: 0;
  left: 50%;
  transform: translateX(-50%);
  width: min(100%, 540px);
  padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  background: var(--card);
  border-top: 1px solid var(--line);
}
nav button {
  padding: 4px;
  border: 0;
  color: var(--muted);
}
[aria-current="page"] {
  color: var(--blue);
  background: var(--soft);
  font-weight: bold;
}
</style>
