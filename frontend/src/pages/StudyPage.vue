<script setup lang="ts">
import { transitivity } from "../features/mobile/transitivity";
import { practiceBooks } from "../features/mobile/practiceBooks";
import {
  IonPage,
  IonContent,
  onIonViewWillEnter,
  onIonViewWillLeave,
} from "@ionic/vue";
import { ref, computed, shallowRef, watch } from "vue";
import { useRouter, useRoute } from "vue-router";
import { useAuth } from "../features/auth/store";
import {
  commonSentences,
  sentenceBook,
} from "../features/mobile/commonSentences";
import WordLookup from "../features/mobile/WordLookup.vue";
import VersionNotice from "../features/mobile/VersionNotice.vue";
import { learningDatabase as db } from "../platform/web/reviewSync";
import DailyPlanPanel from "../features/mobile/DailyPlanPanel.vue";
import AssessmentPanel from "../features/mobile/AssessmentPanel.vue";
import ConjugationPanel from "../features/mobile/ConjugationPanel.vue";
import { nextSlot, todayWork } from "../features/mobile/conjugation";
import MemoryPanel from "../features/mobile/MemoryPanel.vue";
import SceneLinks from "../features/mobile/SceneLinks.vue";
import BridgePanel from "../features/mobile/BridgePanel.vue";
import AiConnections from "../features/mobile/AiConnections.vue";
import BridgeInbox from "../features/mobile/BridgeInbox.vue";
import PluginInbox from "../features/mobile/PluginInbox.vue";
import DiagnosisPanel from "../features/mobile/DiagnosisPanel.vue";
import {
  upcoming,
  distance,
  labels as bookLabels,
} from "../features/mobile/assessment";
import { filteredSummary } from "../features/mobile/daily";
import {
  dailyUsage,
  zones,
  overdue,
  newObservation,
  defaultQuotas,
  recommendedWords,
  wordModes,
} from "../features/mobile/study";
import {
  active,
  resetProgress,
  preservesEpochs,
  studyTrend,
  begin,
  beginMixed,
  advance,
  booksOf,
  updateBookRefs,
  remapBook,
  choices,
  day,
  eligible,
  playbackSpeeds,
  exerciseMode,
  fresh,
  forecast,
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
import {
  read,
  save,
  sync,
  saveAnswer,
  type AnswerDraft,
} from "../features/mobile/store";
import {
  buildBackup,
  unpackBackup,
  restoreBundle,
  inspectExtras,
  type LocalExtras,
} from "../features/mobile/backup";
import { ApiError } from "../shared/api";

import {
  foundationItems,
  keepRound,
  inBookOrder,
  names as foundationNames,
  route as foundationRoute,
  selection,
  sizes as foundationSizes,
} from "../features/mobile/foundation";
import ExampleReader from "../features/mobile/ExampleReader.vue";
import FoundationAudio from "../features/mobile/FoundationAudio.vue";
import { nanamiClip } from "../features/mobile/foundationAudio";
import {
  preferredExample,
  setExamplePreference,
  type ExamplePreferences,
  examples,
  spoken,
  planAudio,
  importClips,
} from "../features/mobile/clips";
import { accountKey } from "../platform/web/database";
import { checkStudyShell } from "../platform/web/offlineShell";
import { availableCachedAccounts } from "../platform/web/cachedAccounts";
const auth = useAuth(),
  router = useRouter(),
  route = useRoute();
import { splitSentence, shuffle, cloze } from "../features/mobile/puzzle";
import ShadowRecognition from "../features/mobile/ShadowRecognition.vue";
import ShadowResult from "../features/mobile/ShadowResult.vue";
import ShadowHistory from "../features/mobile/ShadowHistory.vue";
import { compareShadow } from "../features/mobile/shadow";
import type { Assessment } from "../features/mobile/pronunciation";
import type { ShadowAttempt } from "../features/mobile/study";
const recognized = ref("");
const pronunciation = shallowRef<Assessment>();
const attempts = shallowRef<ShadowAttempt[]>([]);
/** 每次明确重试或评级时保存识别证据，只有评级推进独立卡片。 */
function shadowSnapshot(i: Item): ShadowAttempt {
  const raw = recognized.value;
  const diff = raw ? compareShadow(raw, i.word, i.reading) : null;
  return {
    transcript: raw,
    corrected: response.value,
    reading: i.reading,
    contentScore: diff?.score ?? null,
    difference: diff?.message ?? "",
    speed: state.value.speed,
    pronunciation: pronunciation.value,
    source: raw ? "browser" : response.value ? "input" : "self",
    at: new Date().toISOString(),
  };
}
function retryShadow(i: Item) {
  stop();
  if (recognized.value || response.value || pronunciation.value)
    attempts.value = [...attempts.value, shadowSnapshot(i)];
  pronunciation.value = undefined;
  recognized.value = response.value = "";
  shown.value = false;
}
const recognizing = ref(false),
  capturing = ref(false);
import {
  difficulties,
  suggest,
  type Difficulty,
} from "../features/mobile/puzzle";
const difficulty = ref<Difficulty>("standard");
const splitFields = {
  basic: "basicSplit",
  standard: "segmentation",
  advanced: "advancedSplit",
} as const;
const splitKey = computed(
  () => splitFields[session.value?.difficulty ?? "standard"],
);
function splitFor(i: Item) {
  const manual = i[splitKey.value];
  if (manual || !session.value?.difficulty) return manual;
  return suggest(i.word, session.value.difficulty).join("｜") || undefined;
}
import SpeechPractice from "../features/mobile/SpeechPractice.vue";
const cues: Record<Mode, string> = {
  cloze: "根据句意补全日语词块",
  meaning: "日语文字 → 中文",
  kana: "假名 → 中文",
  reading: "汉字 → 假名",
  listening: "音频 → 词义（隐藏文字）",
  recall: "中文 → 日语",
  translate: "日语原句 → 中文",
  compose: "中文 → 日语原句",
  audio: "只听原句 → 中文",
  shadow: "听原音跟读 · 日语语音识别",
  puzzle: "中文 → 乱序词块",
};
import PracticePanel from "../features/mobile/PracticePanel.vue";
import type { Line } from "../features/mobile/ScenePractice.vue";
import importTemplate from "../features/mobile/import-template.json";
import CoursePanel from "../features/mobile/CoursePanel.vue";
import PodcastPanel from "../features/mobile/PodcastPanel.vue";
function collectSentence(text: string, source: string) {
  edit();
  Object.assign(draft.value!, {
    kind: "sentence",
    word: text,
    source: "Podcast · " + source,
  });
}
import { exerciseItems, type Exercise } from "../features/mobile/courses";
async function train(
  course: string,
  rows: Exercise[],
  target:
    | "recall"
    | "meaning"
    | "listening"
    | "shadow"
    | "puzzle"
    | "compose" = "recall",
) {
  if (
    await change((s) =>
      begin(s, target, exerciseItems(s, course, rows, target), true),
    )
  ) {
    mode.value = target;
    reset();
    go(5);
  }
}
const oauthEnabled = import.meta.env.VITE_OAUTH_ENABLED === "true";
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
    "专项学习",
    "可选练习",
    "复习管理",
    "Podcast 精听",
    "我的词书",
    "错题强化",
    "日语基础词单",
    "阶段测试",
    "日语活用",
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
const zone = ref<Study["timezone"]>("Asia/Tokyo"),
  backlog = ref<NonNullable<Study["backlog"]>>("normal");
watch(
  () => state.value.timezone,
  (v) => {
    zone.value = v;
    today.value = day(new Date(), v);
  },
);
watch(
  () => state.value.backlog,
  (v) => (backlog.value = v ?? "normal"),
);
const logs = computed(() => active(state.value)),
  today = ref(day()),
  todayLogs = computed(() =>
    logs.value.filter(
      (r) => day(r.reviewedAt, state.value.timezone) === today.value,
    ),
  );
const testSlot = computed(() =>
  page.value === 0 ? upcoming(state.value, today.value) : null,
);
const session = computed(() => state.value.session),
  round = computed(() =>
    logs.value.filter((r) => r.sessionId === session.value?.id),
  );
const current = computed(() =>
  state.value.items.find((i) => i.id === session.value?.queue[0]),
);
const verbLabel = computed(() => current.value && transitivity(current.value));
const retest = computed(() => {
  const ids = new Set(round.value.map((r) => r.wordId));
  return state.value.items.filter(
    (i) => ids.has(i.id) && eligible(i, "compose"),
  );
});
const list = computed(() =>
  state.value.items.filter(
    (i) =>
      !i.archived &&
      (!deck.value || booksOf(i).includes(deck.value)) &&
      [i.word, i.reading, i.meaning, i.tags, i.level].some((v) =>
        v.normalize("NFKC").includes(q.value.normalize("NFKC").trim()),
      ),
  ),
);
const clock = ref(Date.now());
const trend = computed(() => studyTrend(state.value, new Date(clock.value)));
/** 所有模式共用重置边界，共享词条在各本中同步从零开始。 */
async function clearProgress(name: string, items: Item[]) {
  const ids = new Set(items.map((i) => i.id));
  if (!ids.size) return;
  const count = logs.value.filter((r) => ids.has(r.wordId)).length;
  if (
    !confirm(
      "确认重置「" +
        name +
        "」的 " +
        ids.size +
        " 条词句、" +
        count +
        " 次有效评分？所有模式和其他词书引用的共享进度都会归零。保留词句和历史审计记录。",
    )
  )
    return;
  if (await change((s) => resetProgress(s, ids))) {
    if (selected.value)
      selected.value = state.value.items.find(
        (i) => i.id === selected.value?.id,
      );
    msg.value = "已重置学习进度";
  }
}
const intervals = computed(() => {
  if (!shown.value || page.value !== 5) return [];
  const now = clock.value;
  return forecast(state.value, new Date(now)).map((at) => {
    const minutes = Math.max(1, Math.round((+at - now) / 60000));
    return minutes < 60
      ? minutes + " 分钟"
      : minutes < 1440
        ? Math.round(minutes / 60) + " 小时"
        : Math.round(minutes / 1440) + " 天";
  });
});
const missedRound = computed(() => {
  const missed = new Set(
    round.value
      .filter((r) => r.rating === 1)
      .map((r) => r.mode + ":" + r.wordId),
  );
  return choices.flatMap((mode) =>
    allPlans.value
      .get(mode)!
      .forgotten.filter((i) => missed.has(mode + ":" + i.id))
      .map((item) => ({ item, mode })),
  );
});
/** 同一批有效历史只排序一次，撤销、重连和到期刷新后重算。 */

const shared = computed(() => {
  const key = route.query.foundation;
  return [1, 5, 9, 13, 16].includes(page.value) &&
    typeof key === "string" &&
    (/^(?:7|[0-6](,[0-6]){0,6})$/.test(key) ||
      practiceBooks.some((b) => String(b.key) === key))
    ? selection(key.split(",").map(Number))
    : null;
});
const sharedPrefix = computed(() => {
  let prefix = "shared:";
  while (state.value.decks.some((d) => d.startsWith(prefix))) prefix += ":";
  return prefix;
});
const practiceBook = computed(() =>
  practiceBooks.find((b) => b.key === shared.value?.groups[0]),
);
const sentenceScope = computed(
  () =>
    shared.value?.groups[0] === 7 ||
    !!practiceBook.value?.modes.includes("puzzle"),
);
const previewLines = computed(
  () =>
    practiceBook.value?.items.filter((i) => i.kind === "sentence") ??
    commonSentences,
);
watch(
  [shared, page],
  () => {
    if (!shared.value || page.value !== 1) return;
    if (practiceBook.value) {
      mode.value = practiceBook.value.modes[0]!;
      return;
    }
    if (sentenceScope.value && wordModes.includes(mode.value))
      mode.value = "compose";
    if (!sentenceScope.value && !wordModes.includes(mode.value))
      mode.value = "listening";
  },
  { immediate: true },
);
function openSentences() {
  if (current.value) return go(5);
  deck.value = "";
  mode.value = "compose";
  go(1, "7");
}
const manualBook = ref(false);
watch(page, () => { manualBook.value = false; });
const chosenBook = computed({
  get: () =>
    shared.value
      ? sharedPrefix.value + shared.value.groups.join(",")
      : deck.value,
  set: (value: string) => {
    manualBook.value = true;
    if (value.startsWith(sharedPrefix.value)) {
      deck.value = "";
      go(page.value, value.slice(sharedPrefix.value.length));
    } else {
      deck.value = value;
      if (shared.value) go(page.value, "");
    }
  },
});
function scheduleFor(book: string, common?: ReturnType<typeof selection>) {
  const now = new Date(clock.value);
  const history = logs.value;
  const ordered = common
    ? { ...state.value, items: foundationItems(state.value, common.seeds) }
    : inBookOrder(state.value, book);
  return new Map(
    choices.map((m) => [
      m,
      plan(ordered, m, book, now, history, usage.value, state.value),
    ]),
  );
}
const quotaLabels = {
  words: "每日新词",
  wordCards: "每日新词汇卡",
  sentences: "每日新句子",
  sentenceCards: "每日新句子卡",
};
const usage = computed(() =>
  dailyUsage(logs.value, new Date(clock.value), state.value.timezone),
);
const studiedCards = computed(
  () => new Set(todayLogs.value.map((r) => r.wordId + ":" + r.mode)).size,
);
const allPlans = computed(() => scheduleFor(""));
const dueTasks = computed(() =>
  choices.flatMap((mode) =>
    allPlans.value.get(mode)!.due.map((item) => ({ item, mode })),
  ),
);
/** 词条数按 ID 统计，到期任务按词条与模式统计。 */
const books = computed(() => {
  const learned = new Set(logs.value.map((r) => r.wordId));
  const rows = new Map(
    state.value.decks.map((name) => [
      name,
      { name, total: 0, studied: 0, due: [] as typeof dueTasks.value },
    ]),
  );
  for (const i of state.value.items)
    if (!i.archived)
      for (const name of booksOf(i)) {
        const row = rows.get(name);
        if (row) {
          row.total++;
          if (learned.has(i.id)) row.studied++;
        }
      }
  for (const task of dueTasks.value)
    for (const name of booksOf(task.item)) rows.get(name)?.due.push(task);
  return [...rows.values()];
});
async function continuous(tasks: typeof dueTasks.value, retraining = false) {
  if (
    await change((s) => {
      beginMixed(s, tasks, retraining);
      if (tasks.some((t) => t.mode === "puzzle"))
        s.session!.difficulty = difficulty.value;
    })
  ) {
    previewRound.value = prepared.value = "";
    reset();
    go(5);
  }
}
const schedules = computed(() =>
  shared.value
    ? scheduleFor("", shared.value)
    : deck.value
      ? scheduleFor(deck.value)
      : allPlans.value,
);
const overview = computed(() =>
  [true, false].map((word) => {
    const group = choices.filter((m) => wordModes.includes(m) === word);
    const p = allPlans.value;
    return {
      word,
      due: group.reduce((sum, m) => sum + p.get(m)!.due.length, 0),
      mode:
        group.find((m) => p.get(m)!.due.length) ??
        group.find((m) => p.get(m)!.newItems.length) ??
        group[0]!,
    };
  }),
);
const roundHelp = ref<HTMLDialogElement>();

// 单词和句子分别保存本机偏好。
const extra = ref<Mode[]>([]),
  multiple = ref(false);
const directions = computed(() => [mode.value, ...extra.value]);
function prefKey() {
  return JSON.stringify([
    "round",
    accountKey(scope()),
    practiceBook.value?.label ??
      (shared.value ? wordModes.includes(mode.value) : "personal"),
  ]);
}
function remember() {
  try {
    localStorage.setItem(
      prefKey(),
      JSON.stringify({ multi: multiple.value, list: directions.value }),
    );
  } catch {
    msg.value = "无法保存本机偏好";
  }
}
function pick(m: Mode) {
  const list = directions.value;
  const next =
    !multiple.value || wordModes.includes(m) !== wordModes.includes(mode.value)
      ? [m]
      : list.includes(m)
        ? list.filter((x) => x !== m)
        : [...list, m];
  if (!next.length) return;
  mode.value = next[0]!;
  extra.value = next.slice(1);
  remember();
  if (m === "puzzle") offerCommonPuzzles();
}
// 从通用学习入口进入时，只有个人拼接已无任务才续接共用句子。
let openingPuzzles = false;
function openCommonPuzzles() {
  if (current.value) return go(5);
  openingPuzzles = true;
  deck.value = "";
  go(1, "7");
}
function offerCommonPuzzles() {
  if (manualBook.value || shared.value || deck.value || multiple.value || current.value ||
      mode.value !== "puzzle" || hasNew.value || hasDue.value) return;
  const common = scheduleFor("", selection([7])).get("puzzle")!;
  if (common.newItems.length || common.due.length) openCommonPuzzles();
}
watch(
  [ready, page, shared],
  () => {
    if (!ready.value || page.value !== 1) return;
    multiple.value = false;
    extra.value = [];
    if (openingPuzzles && shared.value?.groups[0] === 7) {
      openingPuzzles = false;
      mode.value = "puzzle";
      return;
    }
    try {
      const saved = JSON.parse(localStorage.getItem(prefKey()) || "null");
      if (
        !Array.isArray(saved?.list) ||
        !saved.list.length ||
        !saved.list.every(
          (m: Mode) =>
            (practiceBook.value?.modes ?? choices).includes(m) &&
            wordModes.includes(m) ===
              wordModes.includes(shared.value ? mode.value : saved.list[0]),
        )
      )
        return;
      mode.value = saved.list[0];
      multiple.value = saved.multi === true;
      if (multiple.value) extra.value = saved.list.slice(1);
    } catch {
      /* 保留默认方向 */
    }
  },
  { flush: "post" },
);
const plans = computed(() =>
  directions.value.map((m) => schedules.value.get(m)!),
);
const hasDue = computed(() => plans.value.some((p) => p.due.length));
const hasNew = computed(() => plans.value.some((p) => p.newItems.length));
watch([ready, page], () => {
  if (ready.value && page.value === 1) offerCommonPuzzles();
}, { flush: "post" });
// 自由练习取交集，常规学习只取各方向实际可用的卡。
async function runRound(kind = "normal") {
  if (!extra.value.length) {
    if (kind === "practice") return practiceRound();
    if (kind === "due") return start(queue.value.due.slice(0, amount.value));
    if (kind === "new")
      return start(queue.value.newItems.slice(0, amount.value), true);
    return start();
  }
  if (
    !Number.isInteger(amount.value) ||
    amount.value < 1 ||
    amount.value > 500
  ) {
    msg.value = "本轮数量应为 1 到 500 的整数";
    return;
  }
  const practice = kind === "practice";
  const rows = plans.value.map((p) => ({
    due: kind === "new" ? [] : p.due,
    fresh: kind === "due" ? [] : p.newItems,
    all: p.practiceItems,
  }));
  const sets = rows.map(
    (p) =>
      new Set((practice ? p.all : [...p.due, ...p.fresh]).map((i) => i.id)),
  );
  const ordered = [
    ...rows.flatMap((p) => p.due),
    ...rows.flatMap((p) => p.fresh),
  ];
  let pool = [...new Map(ordered.map((i) => [i.id, i])).values()];
  if (practice) {
    pool = rows[0]!.all.filter((i) => sets.every((set) => set.has(i.id)));
    const known = pool.filter((i) => usage.value.first.has(i.id));
    if (known.length) pool = known;
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j]!, pool[i]!];
    }
  }
  const group = pool.slice(0, amount.value);
  if (!group.length) {
    msg.value = "没有同时支持这些方式的词句，请减少选择";
    return;
  }
  const tasks: typeof dueTasks.value = [];
  for (let n = 0; n < group.length; n += 10) {
    directions.value.forEach((m, k) => {
      for (const item of group.slice(n, n + 10))
        if (sets[k]!.has(item.id)) tasks.push({ item, mode: m });
    });
  }
  if (
    await change((s) => {
      if (shared.value) keepRound(s, group);
      beginMixed(s, tasks, practice);
      if (directions.value.includes("puzzle"))
        s.session!.difficulty = difficulty.value;
    })
  ) {
    reset();
    prepared.value = "";
    previewRound.value = kind === "new" ? session.value!.id : "";
    go(5);
  }
}
const queue = computed(() => schedules.value.get(mode.value)!);
const puzzlePlan = computed(() => schedules.value.get("puzzle")!);
const conjugationToday = computed(() =>
  todayWork(state.value, new Date(clock.value)),
);
const conjugationSlot = computed(() => nextSlot(state.value, today.value));
const memoryItems = computed(() =>
  shared.value
    ? foundationItems(state.value, shared.value.seeds)
    : state.value.items.filter(
        (i) => !deck.value || booksOf(i).includes(deck.value),
      ),
);
const reviewGroups = computed(() =>
  choices
    .map((m) => ({ m, ...schedules.value.get(m)! }))
    .filter((g) => g.due.length || g.unseen || g.nextDue)
    .sort((a, b) => {
      const rank = (g: typeof a) =>
        g.due.length ? 0 : g.newItems.length ? 1 : 2;
      return (
        rank(a) - rank(b) ||
        b.due.length - a.due.length ||
        (a.nextDue ?? "~").localeCompare(b.nextDue ?? "~")
      );
    }),
);
const displayTime = computed(
  () =>
    new Intl.DateTimeFormat("zh-CN", {
      timeZone: state.value.timezone,
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }),
);
function when(at: string) {
  return displayTime.value.format(new Date(at));
}
function chooseReview() {
  const first = reviewGroups.value[0];
  if (first) mode.value = first.m;
  go(1);
}
const shown = ref(false),
  response = ref(""),
  errorType = ref(""),
  selected = ref<Item>(),
  draft = ref<Item>(),
  from = ref(day()),
  to = ref(day()),
  limits = ref({ ...defaultQuotas }),
  retention = ref(0.9);
const labels = ["忘记", "困难", "记得", "简单"],
  count = ref(30),
  mistakes = ref(false);
let started = 0,
  timer: number | undefined;
let hiddenAt = 0,
  epoch = 0;
/** 只累计题面在前台的时间，暂停和切后台期间不增加耗时。 */
let trace = newObservation();
function captureTrace() {
  return {
    ...trace,
    hintCount: hints.value,
    previewed: previewRound.value === session.value?.id,
  };
}
function visibility() {
  if (document.hidden) {
    if (!hiddenAt) hiddenAt = Date.now();
    if (page.value === 5 && current.value && !busy.value) {
      trace.interrupted = true;
      localAnswer = captureAnswer(current.value);
    }
    flushAnswer();
  } else if (hiddenAt) {
    started += Date.now() - hiddenAt;
    hiddenAt = 0;
  }
}
function elapsed() {
  return Math.max(0, (hiddenAt || Date.now()) - started);
}
function captureAnswer(i: Item): AnswerDraft {
  return {
    itemId: i.id,
    original: i.word,
    observation: captureTrace(),
    split: session.value?.mode === "puzzle" ? splitFor(i) : i.segmentation,
    shown: shown.value,
    response: response.value,
    ...(session.value?.mode === "shadow"
      ? {
          recognized: recognized.value,
          shadowAttempts: attempts.value,
          pronunciation: pronunciation.value,
        }
      : {}),
    errorType: errorType.value,
    picked: [...picked.value],
    hints: hints.value,
    elapsed: elapsed(),
    preview: previewRound.value === session.value!.id,
    prepared: prepared.value === i.id,
  };
}
async function pause() {
  const i = current.value;
  if (!i) return;
  if (
    await change((s) => {
      trace.paused = true;
      s.session!.paused = captureAnswer(i);
    })
  )
    go(0);
}
function resumeDraft() {
  const saved = localAnswer ?? session.value?.paused,
    i = current.value;
  if (
    page.value !== 5 ||
    !saved ||
    !i ||
    saved.itemId !== i.id ||
    saved.original !== i.word ||
    saved.split !==
      (session.value?.mode === "puzzle" ? splitFor(i) : i.segmentation)
  )
    return;
  if (
    new Set(saved.picked).size !== saved.picked.length ||
    saved.picked.some((n) => !parts.value[n])
  )
    return;
  picked.value = [...saved.picked];
  hints.value = saved.hints;
  shown.value = saved.shown;
  response.value = saved.response;
  recognized.value = saved.recognized ?? "";
  attempts.value = saved.shadowAttempts ?? [];
  pronunciation.value = saved.pronunciation;
  errorType.value = saved.errorType;
  started -= saved.elapsed;
  if (saved.observation) trace = { ...saved.observation, interrupted: true };
  previewRound.value = saved.preview ? session.value!.id : "";
  prepared.value = saved.prepared ? i.id : "";
}
const issue = (e: unknown) => {
  msg.value = e instanceof Error ? e.message.slice(0, 180) : "操作失败，请重试";
};
function go(
  n: number,
  foundation = [1, 5, 9, 13, 16].includes(n)
    ? (shared.value?.groups.join(",") ?? "")
    : "",
) {
  clock.value = Date.now();
  msg.value = "";
  stop();
  void router.replace({
    path: "/study",
    query: { view: n, ...(foundation ? { foundation } : {}) },
  });
}
const parts = computed(() =>
  current.value && session.value?.mode === "puzzle"
    ? splitSentence(current.value.word, splitFor(current.value))
    : [],
);
const mixed = computed(() => shuffle(parts.value));
const picked = ref<number[]>([]),
  hints = ref(0),
  hintIndex = ref(-1);
const assembled = computed(() =>
  picked.value.map((i) => parts.value[i]?.value).join(""),
);
watch(
  [response, picked],
  () => {
    if (
      !busy.value &&
      page.value === 5 &&
      !shown.value &&
      !trace.firstInputAt &&
      (response.value.trim() || picked.value.length)
    ) {
      trace.firstInputAt = new Date().toISOString();
      trace.firstInputMs = elapsed();
    }
  },
  { deep: true, flush: "sync" },
);
watch(
  shown,
  (v) => {
    if (v && !trace.revealedAt) {
      trace.revealedAt = new Date().toISOString();
      trace.revealMs = elapsed();
    }
  },
  { flush: "sync" },
);
function reset() {
  if (page.value === 5)
    document
      .querySelector(".study ion-content")
      ?.shadowRoot?.querySelector(".inner-scroll")
      ?.scrollTo(0, 0);
  trace = newObservation();
  attempts.value = [];
  pronunciation.value = undefined;
  recognized.value = "";
  picked.value = [];
  hints.value = 0;
  shown.value = false;
  response.value = "";
  errorType.value = "";
  started = Date.now();
  hiddenAt = document.hidden ? started : 0;
  hintIndex.value = -1;
  stop();
}
watch(page, () => {
  reset();
  resumeDraft();
  document
    .querySelector(" .study ion-content")
    ?.shadowRoot?.querySelector(".inner-scroll")
    ?.scrollTo(0, 0);
});
const status = ref("本机保存"),
  syncing = ref(false);
const offline = ref(!navigator.onLine),
  pendingCount = ref(0),
  checking = ref(false),
  shellStatus = ref("");
function disconnected() {
  offline.value = true;
  status.value = "离线 · 仅本机保存";
}
function reconnected() {
  offline.value = false;
  void retry();
}
/** 启动文件和账号内容分开检查，缺少音频不阻止文字练习。 */
async function prepareOffline() {
  if (checking.value || !ready.value || owner !== auth.user?.id) return;
  const stamp = epoch,
    account = scope();
  checking.value = true;
  shellStatus.value =
    navigator.serviceWorker && !navigator.serviceWorker.controller
      ? "正在准备首次离线启动，请保持联网并停留在此页…"
      : "正在检查离线启动文件…";
  try {
    const shell = await checkStudyShell(navigator.onLine);
    const accounts = await availableCachedAccounts(account.serverId);
    const row = await db.mobile.get(accountKey(account));
    if (stamp !== epoch || owner !== auth.user?.id) return;
    const count =
      row?.payload.items.filter((i) => choices.some((m) => eligible(i, m)))
        .length ?? 0;
    shellStatus.value = !shell
      ? "离线启动文件未就绪，请联网后重新检查。"
      : !count
        ? "请先导入词书或收藏词句。"
        : !accounts.some((a) => a.userId === account.userId)
          ? "当前账号未缓存，请联网重新登录。"
          : "可离线学习 · 本机已保存 " + count + " 条词句";
  } catch {
    if (stamp === epoch)
      shellStatus.value = "暂时无法确认离线启动，请检查网络和浏览器存储。";
  } finally {
    if (stamp === epoch) checking.value = false;
  }
}
let again = false;
// 新设备还没有本地快照时，避免在首次拉取完成前导出空备份或开始编辑。
const firstDownload = ref(false);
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
  if (!revision) firstDownload.value = true;
  status.value = "同步中";
  try {
    const changed = await sync(db, account);
    if (!ready.value || account.userId !== owner) return;
    if (changed) {
      const row = await read(db, account);
      if (row.revision > revision && account.userId === owner) {
        revision = row.revision;
        clearAnswer();
        localAnswer = row.answerDraft;
        state.value = row.payload;
        limits.value = { ...(row.payload.quotas ?? defaultQuotas) };
        retention.value = row.payload.retention;
        reset();
        resumeDraft();
        selected.value = draft.value = undefined;
        backup.value = incoming.value = undefined;
        if ([6, 8, 10].includes(page.value)) go(2);
      }
    }
    const local = await db.mobile.get(accountKey(account));
    if (!ready.value || account.userId !== owner) return;
    pendingCount.value = local?.pending?.length ?? 0;
    status.value = offline.value
      ? "离线 · 仅本机保存"
      : pendingCount.value
        ? "本机有待同步更改"
        : "已同步";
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
    firstDownload.value = false;
    if (again) {
      again = false;
      void retry();
    }
  }
}
onIonViewWillEnter(async () => {
  const activeEpoch = ++epoch;
  ready.value = false;
  owner = auth.user!.id;
  offline.value = !navigator.onLine;
  shellStatus.value = "";
  checking.value = false;
  today.value = day(new Date(), state.value.timezone);
  clock.value = Date.now();
  filterDate.value =
    filterMode.value =
    filterDeck.value =
    historicalBook.value =
      "";
  mistakes.value = false;
  try {
    const row = await read(db, scope());
    const prefs = await db.examplePreferences.get(accountKey(scope()));
    if (activeEpoch !== epoch || owner !== auth.user?.id) return;
    examplePrefs.value = prefs;
    refreshVoices();
    window.speechSynthesis?.addEventListener?.("voiceschanged", refreshVoices);
    revision = row.revision;
    pendingCount.value = "pending" in row ? (row.pending?.length ?? 0) : 0;
    localAnswer = row.answerDraft;
    state.value = row.payload;
    limits.value = { ...(row.payload.quotas ?? defaultQuotas) };
    retention.value = row.payload.retention;
    ready.value = true;
    window.addEventListener("online", reconnected);
    window.addEventListener("offline", disconnected);
    window.addEventListener("pagehide", flushAnswer);
    document.addEventListener("visibilitychange", visibility);
    void retry();
    reset();
    resumeDraft();
    timer = window.setInterval(() => {
      today.value = day(new Date(), state.value.timezone);
      clock.value = Date.now();
    }, 30000);
  } catch (e) {
    issue(e);
  }
});
onIonViewWillLeave(() => {
  window.speechSynthesis?.removeEventListener?.("voiceschanged", refreshVoices);
  examplePrefs.value = undefined;
  flushAnswer();
  clearAnswer();
  window.removeEventListener("pagehide", flushAnswer);
  epoch++;
  document.removeEventListener("visibilitychange", visibility);
  previewRound.value = prepared.value = "";
  reset();
  window.removeEventListener("online", reconnected);
  window.removeEventListener("offline", disconnected);
  clearInterval(timer);
  stop();
  ready.value = false;
  selected.value = draft.value = undefined;
  backup.value = undefined;
  extraPreview.value = undefined;
  clipStatus.value = "";
  response.value = "";
  state.value = fresh();
  incoming.value = undefined;

  q.value = "";
  deck.value = "";
});
/** 写入完成才允许跳题。保存失败时保留输入和当前题。 */
async function change(fn: (s: Study) => void, extras?: BundlePreview) {
  if (busy.value || !ready.value || auth.user?.id !== owner) return false;
  busy.value = true;
  msg.value = "";
  const activeEpoch = epoch;
  try {
    const next = structuredClone(state.value);
    if (
      page.value === 18 &&
      next.session &&
      localAnswer &&
      next.session.queue[0] === localAnswer.itemId
    )
      next.session.paused = structuredClone(localAnswer);
    next.quotas ??= { ...defaultQuotas };
    fn(next);
    if (
      JSON.stringify(state.value.decks) !== JSON.stringify(next.decks) &&
      JSON.stringify(state.value.bookRefs) === JSON.stringify(next.bookRefs)
    )
      updateBookRefs(next, state.value);
    if (extras)
      await restoreBundle(
        db,
        scope(),
        revision,
        next,
        extras.local,
        extras.preview,
      );
    else await save(db, scope(), revision, next);
    if (activeEpoch !== epoch || owner !== auth.user?.id) return false;
    if (extras?.preview.prefs)
      examplePrefs.value = {
        ...extras.preview.prefs,
        accountKey: accountKey(scope()),
      };
    revision++;
    pendingCount.value++;
    shellStatus.value = "";
    clearAnswer();
    state.value = next;
    clock.value = Date.now();
    today.value = day(new Date(), state.value.timezone);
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
let localAnswer: AnswerDraft | undefined;
let answerTimer: number | undefined;
function clearAnswer() {
  clearTimeout(answerTimer);
  localAnswer = undefined;
}
/** 连续输入合并写入，切后台立即尝试落盘，不触发云端同步。 */
function flushAnswer() {
  clearTimeout(answerTimer);
  if (!ready.value || owner !== auth.user?.id || !session.value || !localAnswer)
    return;
  const stamp = epoch;
  void saveAnswer(db, scope(), revision, session.value.id, localAnswer).catch(
    () => {
      if (stamp === epoch) msg.value = "本机草稿保存失败，请暂停保存后再退出";
    },
  );
}
watch(
  [
    response,
    recognized,
    pronunciation,
    shown,
    errorType,
    picked,
    hints,
    prepared,
    previewRound,
  ],
  () => {
    if (
      page.value !== 5 ||
      !ready.value ||
      !current.value ||
      busy.value ||
      owner !== auth.user?.id
    )
      return;
    localAnswer = captureAnswer(current.value);
    clearTimeout(answerTimer);
    answerTimer = window.setTimeout(flushAnswer, 180);
  },
  { deep: true, flush: "post" },
);
const previewing = computed(
  () =>
    session.value?.id === previewRound.value &&
    current.value?.id !== prepared.value,
);
const filterDate = ref(""),
  filterMode = ref(""),
  historicalBook = ref(""),
  filterDeck = ref("");
const historicalBooks = computed(() => {
  const names = new Map<string, Set<string>>();
  for (const r of logs.value)
    for (const b of r.booksAtReview ?? []) {
      if (!names.has(b.key)) names.set(b.key, new Set());
      names.get(b.key)!.add(b.name);
    }
  return [...names].map(([key, values]) => ({
    key,
    title: [...values].join(" → "),
  }));
});
const filteredLogs = computed(() => {
  const ids = new Set(
    state.value.items
      .filter((i) => booksOf(i).includes(filterDeck.value))
      .map((i) => i.id),
  );
  return logs.value.filter(
    (r) =>
      (!mistakes.value || r.rating === 1) &&
      (!filterDate.value ||
        day(r.reviewedAt, state.value.timezone) === filterDate.value) &&
      (!filterMode.value || r.mode === filterMode.value) &&
      (!historicalBook.value ||
        r.booksAtReview?.some((b) => b.key === historicalBook.value)) &&
      (!filterDeck.value || ids.has(r.wordId)),
  );
});
const historyPage = ref(0);
const pageSize = 50;
const historyPages = computed(() =>
  Math.ceil(filteredLogs.value.length / pageSize),
);
const historyRows = computed(() => {
  const end = filteredLogs.value.length - historyPage.value * pageSize;
  return filteredLogs.value.slice(Math.max(0, end - pageSize), end).reverse();
});
watch(filteredLogs, () => {
  historyPage.value = 0;
});
/** 导出所有符合筛选的有效事件，不受当前页限制。 */
function exportHistory() {
  const ids = new Set(filteredLogs.value.map((r) => r.eventId));
  if (ids.size)
    download(report(state.value, "", "9999", undefined, ids), "study-filtered");
}
// 优先抽取已经接触过的词句，首次练习时从当前范围抽取。
function practiceRound() {
  const all = queue.value.practiceItems;
  const known = all.filter((i) => usage.value.first.has(i.id));
  const pool = known.length ? known : [...all];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return start(pool.slice(0, amount.value), false, true);
}
async function start(
  items = [...queue.value.due, ...queue.value.newItems].slice(0, amount.value),
  previewFirst = false,
  retraining = false,
) {
  if (
    !Number.isInteger(amount.value) ||
    amount.value < 1 ||
    amount.value > 500
  ) {
    msg.value = "本轮数量应为 1 到 500 的整数";
    return;
  }
  if (
    await change((s) => {
      if (shared.value) keepRound(s, items);
      begin(s, mode.value, items, retraining);
      if (mode.value === "puzzle") s.session!.difficulty = difficulty.value;
    })
  ) {
    reset();
    previewRound.value = previewFirst ? session.value!.id : "";
    prepared.value = "";
    go(items.length ? 5 : 9);
  }
}
/** 推荐队列不改变手选单方向的行为，统一从当前词单投影。 */
const recommended = computed(() => {
  if (
    ![1, 9].includes(page.value) ||
    sentenceScope.value ||
    !Number.isInteger(amount.value) ||
    amount.value < 1 ||
    amount.value > 500
  )
    return [];
  const items = shared.value
    ? foundationItems(state.value, shared.value.seeds)
    : state.value.items.filter(
        (i) => !deck.value || booksOf(i).includes(deck.value),
      );
  return recommendedWords(
    state.value,
    items,
    logs.value,
    new Date(clock.value),
    amount.value,
  );
});
async function startRecommended() {
  clock.value = Date.now();
  const tasks = recommended.value;
  if (!tasks.length) return go(1);
  if (
    await change((s) => {
      if (shared.value)
        keepRound(
          s,
          tasks.map((t) => t.item),
        );
      beginMixed(s, tasks);
      s.session!.recommended = true;
    })
  ) {
    previewRound.value = prepared.value = "";
    reset();
    go(5);
  }
}
const nextRound = computed(() => {
  const last = session.value;
  if (!last || page.value !== 9 || last.queuedModes || last.retraining)
    return null;
  const normal = schedules.value.get(last.mode)!;
  return {
    items: [...normal.due, ...normal.newItems].slice(
      0,
      Math.max(1, Math.min(500, last.total)),
    ),
  };
});
function continueStudy() {
  if (busy.value || !session.value) return;
  if (session.value.queue.length) return go(5);
  clock.value = Date.now();
  if (session.value.recommended) return startRecommended();
  const next = nextRound.value;
  mode.value = session.value.mode;
  if (!next?.items.length) return go(1);
  amount.value = Math.max(1, Math.min(500, session.value.total));
  return start(next.items);
}
async function next(g: number) {
  const i = current.value;
  if (!i || busy.value || (g && !shown.value)) return;
  if (
    await change((s) => {
      if (!g) {
        advance(s.session!);
        s.session!.skipped++;
      } else
        rate(
          s,
          i.id,
          g as 1 | 2 | 3 | 4,
          s.session!.mode === "puzzle" ? assembled.value : response.value,
          elapsed(),
          errorType.value,
        );
      if (g) s.reviews.at(-1)!.observation = captureTrace();
      delete s.session!.paused;
      if (g && session.value?.mode === "shadow") {
        s.reviews.at(-1)!.shadowAttempts = [
          ...attempts.value,
          shadowSnapshot(i),
        ];
      }
      if (g && session.value?.mode === "puzzle") {
        const aiSplit =
          splitKey.value === "segmentation" &&
          i.aiSplit?.parts.map((p) => p.text).join("｜") === i.segmentation
            ? i.aiSplit
            : undefined;
        s.reviews.at(-1)!.assembly = {
          source: aiSplit ? "ai" : i[splitKey.value] ? "manual" : "intl",
          ...(aiSplit ? { aiSplit } : {}),
          presented: mixed.value.map((p) => p.id),
          exact: assembled.value === i.word,
          difficulty: s.session!.difficulty,
          version: 1,
          parts: parts.value.map((p) => p.value),
          order: [...picked.value],
          hints: hints.value,
        };
      }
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
const nanami = shallowRef(new Set<string>());
const clipReady = ref(false);
// 听辨时沿用答案页的个人例句选择，不提前展示文本。
const listeningExample = computed(() =>
  !shown.value &&
  current.value?.kind === "word" &&
  session.value?.mode === "listening"
    ? preferredExample(current.value, examplePrefs.value)
    : undefined,
);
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
  nanami.value = new Set();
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
    if (stale) return;
    const clips = new Map(rows.filter((r) => !!r).map((r) => [r.text, r.blob]));
    const included = new Set<string>();
    // 只查本地清单。未收录的个人文本不会发往语音服务。
    const texts = [spoken(i), preferredExample(i, examplePrefs.value)];
    await Promise.all(
      texts.map(async (text) => {
        if (!text || clips.has(text)) return;
        const blob = await nanamiClip(text).catch(() => undefined);
        if (blob) {
          included.add(text);
          clips.set(text, blob);
        }
      }),
    );
    if (!stale) {
      clipMap.value = clips;
      nanami.value = included;
    }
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
const examplePrefs = shallowRef<ExamplePreferences>();
const source = computed(() => examplePrefs.value?.source ?? "auto");
const japaneseVoices = shallowRef<SpeechSynthesisVoice[]>([]);
function refreshVoices() {
  japaneseVoices.value = (window.speechSynthesis?.getVoices?.() ?? []).filter(
    (v) => /^ja(-|_|$)/i.test(v.lang),
  );
}
async function chooseExample(value: string, i?: Item) {
  if (!ready.value || owner !== auth.user?.id) return;
  stop();
  const stamp = epoch;
  try {
    const prefs = await setExamplePreference(db, scope(), value, i?.id);
    if (stamp === epoch && owner === auth.user?.id) {
      examplePrefs.value = prefs;
      clipVersion.value++;
    }
  } catch {
    if (stamp === epoch) msg.value = "未能保存个人朗读设置，请检查本机存储";
  }
}

// 只覆盖本机此账号、词条和原文的朗读，不改变共享音频。
const correctionVersion = ref(0);
function speechKey(i: Item, text: string) {
  return JSON.stringify(["pronunciation", accountKey(scope()), i.id, text]);
}
function corrected(i: Item, text: string) {
  void correctionVersion.value;
  try {
    return localStorage.getItem(speechKey(i, text)) || "";
  } catch {
    return "";
  }
}
function correctSpeech(i: Item, text: string, input: string) {
  if (!ready.value || auth.user?.id !== owner) return;
  try {
    const key = speechKey(i, text);
    if (input.trim()) localStorage.setItem(key, input.trim());
    else localStorage.removeItem(key);
    correctionVersion.value++;
  } catch {
    msg.value = "本机无法保存发音修正";
  }
}
function exampleAudioLabel(i: Item) {
  const text = preferredExample(i, examplePrefs.value) ?? "";
  if (corrected(i, text) || source.value !== "auto" || !clipMap.value.has(text))
    return "系统日语朗读";
  return nanami.value.has(text) ? "微软 Nanami" : "导入音频";
}
function speak(i: Item, example?: string, trial?: string) {
  if (!ready.value || owner !== auth.user?.id) return;
  const text = example ?? spoken(i);
  const observed =
    page.value === 5 && current.value?.id === i.id ? trace : null;
  let at: number | undefined;
  const remember = () => {
    if (current.value && observed === trace && !busy.value) {
      localAnswer = captureAnswer(current.value);
      flushAnswer();
    }
  };
  function audioStart() {
    if (!observed || observed !== trace || at !== undefined) return;
    at = elapsed();
    if (example) observed.exampleStarts++;
    else observed.audioStarts++;
    remember();
  }
  function audioEnd() {
    if (!observed || observed !== trace || at === undefined || example) return;
    observed.audioEnds++;
    observed.lastAudioEndMs = elapsed();
    observed.audioMs += Math.max(0, elapsed() - at);
    remember();
  }
  const override = trial?.trim() || corrected(i, text);
  const preference = override ? "system" : example ? source.value : "auto";
  stop();
  msg.value = "";
  const clip = preference === "auto" ? clipMap.value.get(text) : undefined;
  if (clip) {
    const player = new Audio();
    playing = player;
    url = URL.createObjectURL(clip);
    player.src = url;
    player.defaultPlaybackRate = player.playbackRate = state.value.speed;
    player.preservesPitch = true;
    player.onplaying = () => {
      if (playing === player) audioStart();
    };
    player.onended = () => {
      if (playing === player) {
        audioEnd();
        stop();
      }
    };
    const fail = () => {
      if (playing === player) {
        stop();
        msg.value = nanami.value.has(text)
          ? "微软音频播放失败，请重试或在设置中校验音频"
          : "本地音频播放失败，请重新导入或跳过本题";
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
    const specific = preference.startsWith("voice:");
    const voice = voices.find(
      (v) =>
        (navigator.onLine || v.localService) &&
        (!specific || "voice:" + v.voiceURI === preference),
    );
    if (specific && !voice) {
      msg.value = "所选日语音色当前不可用，请联网或在设置中更换例句音源";
      return;
    }
    if (!voice && (!navigator.onLine || synth.getVoices().length))
      throw Error("请先安装日语语音，或跳过本题");
    const u = new SpeechSynthesisUtterance(override || text);
    u.lang = "ja-JP";
    u.voice = voice ?? null;
    u.rate = state.value.speed;
    audio = u;
    u.onerror = () => {
      if (audio === u) msg.value = "朗读失败，请重播或跳过，不计错误";
    };
    u.onstart = () => {
      if (audio === u) audioStart();
    };
    u.onend = () => {
      if (audio === u) {
        audioEnd();
        audio = undefined;
      }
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
      if (
        Object.values(splitFields).some(
          (key) => v[key] && !splitSentence(v.word, v[key]).length,
        )
      )
        throw Error("词块须用全角｜分隔，拼回后与原句完全相同");
      v.also = booksOf(v).slice(1);
      if (booksOf(v).some((d) => !s.decks.includes(d)))
        throw Error("请选择词书");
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
      if (
        s.session?.queue.some(
          (id, n) =>
            id === v.id &&
            !eligible(v, s.session!.queuedModes?.[n] ?? s.session!.mode),
        )
      )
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
const foundationChoice = ref<number[]>([0]);
const foundationPreview = computed(() =>
  foundationChoice.value.length ? selection(foundationChoice.value) : null,
);
function useFoundation() {
  const preview = foundationPreview.value;
  if (!preview || current.value || busy.value) return;
  deck.value = "";
  mode.value = "listening";
  q.value = "";
  go(1, preview.groups.join(","));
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
      updateBookRefs(s, state.value, { from: deck.value, to: name });
      for (const i of s.items) remapBook(i, deck.value, name, s.decks[0]!);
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
  return last
    ? Date.parse(last.after.due) <= clock.value
      ? "已到期"
      : when(last.after.due)
    : "未学习";
}
async function removeBook() {
  if (
    !deck.value ||
    state.value.decks.length < 2 ||
    !confirm(
      "删除此词书并保留历史？共享词条仍在其他词书，独有词条移到剩余第一本。",
    )
  )
    return;
  if (
    await change((s) => {
      s.decks = s.decks.filter((d) => d !== deck.value);
      for (const i of s.items) remapBook(i, deck.value, undefined, s.decks[0]!);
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
type BundlePreview = {
  local: LocalExtras;
  preview: Awaited<ReturnType<typeof inspectExtras>>;
};
const extraPreview = shallowRef<BundlePreview>();
/** 比较稳定 ID 和内容，提醒用户确认备份可能覆盖的本机编辑。 */
const restoreChanges = computed(() => {
  if (!backup.value || incremental.value) return;
  const index = new Map(
    backup.value.items.map((i) => [i.id, JSON.stringify(i)]),
  );
  const items = restore(state.value).items;
  const missing = items.filter((i) => !index.has(i.id)).length;
  const identical = items.filter(
    (i) => index.get(i.id) === JSON.stringify(i),
  ).length;
  return {
    missing,
    identical,
    changed: items.length - identical - missing,
    added: index.size - items.length + missing,
  };
});
/** 在同一账号下打包文字与设置，不自动导出本机媒体。 */
async function exportBackup() {
  if (busy.value || owner !== auth.user?.id) return;
  const stamp = epoch;
  busy.value = true;
  try {
    const data = await buildBackup(db, scope(), state.value, revision);
    if (stamp === epoch && owner === auth.user?.id) download(data, "backup");
  } catch (e) {
    if (stamp === epoch) issue(e);
  } finally {
    busy.value = false;
  }
}
let importRevision = 0;
const incoming = shallowRef<ReturnType<typeof preview>>(),
  backup = shallowRef<Study>();
/** 复用普通导入校验和二次确认，AI 结果不能携带评分、ID 或其他学习状态。 */
function reviewScene(rows: Line[]) {
  const data = rows.map(
    ({ word, reading, meaning, notes, segmentation, aiSplit }) => ({
      aiSplit,
      word,
      reading,
      meaning,
      notes,
      segmentation,
      kind: "sentence",
      source: "AI 建议 · 用户确认",
    }),
  );
  backup.value = undefined;
  incremental.value = false;
  importRevision = revision;
  incoming.value = preview(JSON.stringify(data), state.value, "AI 场景");
  go(8);
}
async function load(e: Event) {
  const input = e.target as HTMLInputElement,
    file = input.files?.[0];
  input.value = "";
  if (!file) return;
  const stamp = epoch;
  extraPreview.value = undefined;
  incoming.value = backup.value = undefined;
  try {
    if (file.size > 100 * 1024 * 1024) throw Error("文件超过 100 MB");
    const raw = (await file.text()).trim();
    if (stamp !== epoch || owner !== auth.user?.id) return;
    if (!raw.startsWith("{") && file.size > 20 * 1024 * 1024)
      throw Error("资料文件超过 20 MB");
    importRevision = revision;
    if (raw.startsWith("{")) {
      const value = JSON.parse(raw);
      incremental.value = value?.schemaVersion === "report-1";
      if (
        "bundleVersion" in value ||
        "checksum" in value ||
        "local" in value ||
        "ownerHash" in value
      ) {
        const account = scope();
        const { study, local } = await unpackBackup(account, value);
        const preview = await inspectExtras(db, account, local);
        if (stamp !== epoch || owner !== auth.user?.id) return;
        extraPreview.value = { local, preview };
        backup.value = study;
        incremental.value = false;
      } else {
        if (file.size > 20 * 1024 * 1024)
          throw Error("旧版备份或报告超过 20 MB");
        backup.value = incremental.value
          ? mergeReport(state.value, value)
          : restore(value);
      }
    } else
      incoming.value = preview(
        raw,
        state.value,
        deck.value || state.value.decks[0]!,
      );
    go(8);
  } catch (err) {
    if (stamp === epoch)
      msg.value =
        err instanceof Error && err.name === "Error"
          ? err.message
          : "无法读取，请核对备份版本或 CSV / JSON 格式";
  }
}
async function apply() {
  if (importRevision !== revision) {
    msg.value = "数据已更新，请重新预览";
    return;
  }
  if (backup.value) {
    if (!incremental.value) {
      // 统一字段顺序，避免拼接题追加的快照在恢复时被误判为不同事件。
      const local = restore(state.value);
      if (local.session?.queue.length) {
        msg.value = "本机还有未完成的学习，请先完成或结束本轮再恢复备份。";
        return;
      }
      const restoredIds = new Set(backup.value.items.map((i) => i.id));
      if (local.items.some((i) => !restoredIds.has(i.id))) {
        msg.value = "备份缺少本机词句，已阻止覆盖。请改用增量报告。";
        return;
      }
      if (
        !preservesEpochs(local, backup.value) ||
        local.conjugation?.events.some(
          (e, i) =>
            JSON.stringify(e) !==
            JSON.stringify(backup.value!.conjugation?.events[i]),
        ) ||
        local.materials?.some(
          (r, n) =>
            JSON.stringify(r) !== JSON.stringify(backup.value!.materials?.[n]),
        ) ||
        local.reviews.some(
          (r, n) =>
            JSON.stringify(r) !== JSON.stringify(backup.value!.reviews[n]),
        ) ||
        local.undos.some(
          (u, n) =>
            JSON.stringify(u) !== JSON.stringify(backup.value!.undos[n]),
        )
      ) {
        msg.value = "备份缺少本机历史或版本冲突，请使用增量报告导入";
        return;
      }
      if (!confirm("用备份替换本机新版学习数据？请先导出当前备份。")) return;
    }
    if (
      await change(
        (s) => {
          delete s.bookRefs;
          Object.assign(s, backup.value);
        },
        incremental.value ? undefined : extraPreview.value,
      )
    ) {
      deck.value = "";
      limits.value = { ...(state.value.quotas ?? defaultQuotas) };
      retention.value = state.value.retention;
      go(0);
    }
  } else if (
    incoming.value &&
    (await change((s) => {
      const rows = incoming.value!.accepted;
      s.decks = [...new Set([...s.decks, ...rows.flatMap(booksOf)])];
      s.items = s.items.concat(rows);
    }))
  ) {
    const rows = incoming.value.accepted;
    deck.value = rows.every((i) => i.deck === rows[0]?.deck)
      ? rows[0]!.deck
      : "";
    q.value = "";
    const first = rows[0];
    if (first)
      mode.value = choices.find((m) => eligible(first, m)) ?? mode.value;
    incoming.value = undefined;
    go(2);
    msg.value =
      "已导入 " + rows.length + " 条，尚未评分。可进入复习管理选择练习。";
  }
}
</script>
<template>
  <ion-page class="study"
    ><ion-content>
      <main
        :class="{
          studying: page === 5,
          flash: page === 5 && current?.kind === 'word',
        }"
      >
        <header>
          <h1 v-if="page !== 5">{{ pages[page] }}</h1>
          <small v-if="page !== 5">{{ today }}　·　{{ status }}</small>
          <small v-if="page === 5" class="sync-slot" role="status">{{
            pendingCount ? `${pendingCount} 次本机更改待同步` : ""
          }}</small>
          <small v-else-if="pendingCount"
            >{{ pendingCount }} 次本机更改待同步</small
          >
          <p v-if="auth.mode === 'CACHED'">
            <small>离线账号 · {{ auth.user?.username }}</small>
            <router-link v-if="page !== 5" to="/login?reauth=1"
              >重新登录</router-link
            >
          </p>
        </header>
        <VersionNotice
          v-if="page === 0 || page === 4"
          :blocked="busy || !!pendingCount || !ready || firstDownload"
          :details="page === 4"
        />
        <p v-if="msg" role="alert">{{ msg }}</p>
        <p v-if="!ready">{{ msg ? "请刷新后重试" : "读取学习记录…" }}</p>
        <p v-else-if="firstDownload" role="status">正在读取云端学习记录…</p>
        <template v-else>
          <button v-if="current && page !== 5" class="primary" @click="go(5)">
            继续上轮 · 剩余 {{ session?.queue.length }} 项
          </button>
          <section v-if="[0, 3].includes(page)">
            <h2>今日学习 · {{ state.timezone }}</h2>
            <div class="grid">
              <small v-for="(title, key) in quotaLabels" :key="key"
                >{{ title }} {{ usage.used[key] }} /
                {{ (state.quotas ?? defaultQuotas)[key] }}</small
              >
            </div>
            <p>
              已练 {{ new Set(todayLogs.map((r) => r.wordId)).size }} 个词句 ·
              {{ studiedCards }} 张卡 · 复习 {{ usage.reviews }} 次
            </p>
            <div v-if="usage.exercises.length">
              <p v-for="entry in usage.exercises" :key="entry.mode">
                <b>{{ modes[entry.mode] }} {{ entry.sentences }} 句</b>
                · 已评分 {{ entry.attempts }} 次
              </p>
              <small>专项练习按模式去重计句，已计入上方总数，不占新学额度。</small>
            </div>
            <small
              >答题 {{ Math.floor(usage.responseMs / 60000) }} 分
              {{ Math.floor(usage.responseMs / 1000) % 60 }} 秒 · 回忆成功率
              {{
                usage.events
                  ? Math.round((usage.success * 100) / usage.events) + "%"
                  : "—"
              }}</small
            >
            <small v-if="page === 3"
              >按全部有效自评中记得与简单的比例统计。答题时间只累计已评分题目的前台作答时长。</small
            >
          </section>
          <ConjugationPanel
            v-if="page === 19"
            :state="state"
            :now="clock"
            :busy="busy"
            :save="change"
            :key="owner"
          />
          <button v-if="page === 18" @click="go(19)">
            活用专项测试<small v-if="conjugationSlot"
              >{{ conjugationSlot.kind }} · {{ conjugationSlot.date }}</small
            >
          </button>
          <AssessmentPanel
            v-if="page === 18"
            :state="state"
            :today="today"
            :busy="busy"
            :save="change"
            :key="owner"
          />
          <template v-if="page === 0">
            <PluginInbox v-if="owner && oauthEnabled" :key="'plugin-' + owner"
              :owner="owner" :busy="busy || syncing || offline || pendingCount > 0" @sync="retry" />
            <BridgeInbox
              :key="owner"
              :state="state"
              :busy="busy || syncing"
              :save="change"
              @sync="retry"
            />
            <button v-if="offline || pendingCount" @click="go(4)">
              离线学习与同步
            </button>
            <section class="hero">
              <h2>今日已评 {{ todayLogs.length }} 次</h2>
              <small
                >其中待复习队列逾期
                {{ overdue(state, logs, new Date(clock)) }} 张</small
              >
            </section>
            <div class="grid daily-actions">
              <button class="primary" @click="go(1)">
                <b>学习</b>
                <small>选择词书与模式</small>
              </button>
              <button
                :disabled="busy || !!current || !dueTasks.length"
                @click="continuous(dueTasks)"
              >
                <b>今日复习</b>
                <small>{{ dueTasks.length }} 项到期</small>
              </button>
            </div>
            <button @click="go(19)">
              日语活用<small
                >今日 {{ conjugationToday.count }} 题 · 到期错题
                {{ conjugationToday.due
                }}<template v-if="state.conjugation?.session">
                  · 继续本轮</template
                ><template
                  v-else-if="conjugationSlot && conjugationSlot.date <= today"
                >
                  · {{ conjugationSlot.kind }}待测</template
                ></small
              >
            </button>
            <button @click="go(18)">
              阶段测试
              <small
                v-if="state.assessment?.sessions.some((t) => !t.completedAt)"
                >继续未完成测试</small
              >
              <small v-else-if="testSlot"
                >{{ bookLabels[testSlot.book + 1] }} · {{ testSlot.kind }} ·
                {{
                  testSlot.date <= today
                    ? "已到期"
                    : "还有 " + distance(today, testSlot.date) + " 天"
                }}</small
              >
              <small v-else>基线 · 周测 · 综合 · 自测</small>
            </button>
            <div class="line">
              <button @click="go(15)">我的词书</button>
              <button
                @click="
                  deck = '';
                  go(16);
                "
              >
                错题强化
              </button>
            </div>
            <button
              v-for="g in overview"
              :key="g.mode"
              class="row"
              @click="
                if (!g.word && !allPlans.get(g.mode)?.practiceItems.length) {
                  openSentences();
                } else {
                  mode = g.mode;
                  deck = '';
                  go(1);
                }
              "
            >
              <b>{{ g.word ? "单词复习" : "句子训练" }}　{{ g.due }} 项到期</b
              ><small>{{
                g.word
                  ? "读音 / 词义 / 听辨 / 主动回忆"
                  : "中译日 · 日译中 · 听句 · 跟读 · 拼接"
              }}</small>
            </button>
            <button class="row" @click="go(17)">
              <b>日语基础词单</b><small>N5 → N4 → N3 · 日常生活与专项</small>
            </button>
            <DiagnosisPanel
              :state="state"
              :today="today"
              :scope="scope()"
              quick
            />
            <button class="row" @click="current ? go(5) : go(1, '13')">
              <b>共用拼句与变形</b
              ><small>工作 · 日常 · N5～N1 · 动词与形容词</small>
            </button>
            <button class="row" @click="openSentences">
              <b>基础常用句</b
              ><small
                >{{ commonSentences.length }} 句 · 生活与工作 ·
                听句与背诵</small
              >
            </button>
            <button class="row" @click="go(11)">
              <b>语法与动词</b
              ><small>语法 · 动词活用 · 数字 · Podcast</small></button
            ><button
              v-if="!current"
              class="primary"
              @click="
                deck = '';
                state.items.some((i) => !i.archived) ? chooseReview() : go(2);
              "
            >
              {{
                state.items.some((i) => !i.archived)
                  ? "继续学习"
                  : "导入词书或从辞书收藏"
              }}
            </button>
            <button
              @click="
                deck = '';
                go(13);
              "
            >
              复习管理
            </button>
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
          </template>
          <template v-if="page === 15">
            <small
              >任一模式评过分即算已学。待复习按模式计数，跨书共享进度。</small
            >
            <section v-for="book in books" :key="book.name">
              <h2>{{ book.name }}</h2>
              <small
                >共 {{ book.total }} 条 · 已学 {{ book.studied }} · 未学
                {{ book.total - book.studied }} · 待复习
                {{ book.due.length }} 项</small
              >
              <div class="line">
                <button
                  @click="
                    deck = book.name;
                    chooseReview();
                  "
                >
                  学习
                </button>
                <button
                  class="primary"
                  :disabled="busy || !!current || !book.due.length"
                  @click="
                    deck = book.name;
                    continuous(book.due);
                  "
                >
                  复习到期
                </button>
                <button
                  @click="
                    deck = book.name;
                    go(2);
                  "
                >
                  查看词条
                </button>
              </div>
              <button
                :disabled="busy || !book.total"
                @click="
                  clearProgress(
                    book.name,
                    state.items.filter((i) => booksOf(i).includes(book.name)),
                  )
                "
              >
                重置本书进度
              </button>
            </section>
            <button @click="go(2)">管理词书与导入</button>
          </template>
          <label v-if="[1, 2, 7, 13, 16].includes(page)"
            >词书<select v-model="chosenBook">
              <option value="">全部个人词书</option>
              <option v-for="d in state.decks" :key="d" :value="d">{{ d === sentenceBook ? "个人 · " + d : d }}</option>
              <optgroup v-if="[1, 13, 16].includes(page)" label="共用词单">
                <option
                  v-for="b in practiceBooks"
                  :key="b.key"
                  :value="sharedPrefix + b.key"
                >
                  共用 · {{ b.label }}
                </option>
                <option :value="sharedPrefix + '7'">
                  共用 · {{ sentenceBook }}
                </option>
                <option
                  v-for="(name, n) in foundationNames"
                  :key="n"
                  :value="sharedPrefix + n"
                >
                  共用 · {{ name }}
                </option>
                <option
                  v-if="shared && shared.groups.length > 1"
                  :value="sharedPrefix + shared.groups.join(',')"
                >
                  {{ shared.label }}
                </option>
              </optgroup>
            </select></label
          >
          <template v-if="page === 13 || page === 16">
            <MemoryPanel
              v-if="page === 13"
              :state="state"
              :now="clock"
              :items="memoryItems"
              :save="change"
              :busy="busy || !!current"
              @start="continuous($event)"
            />
            <label
              >每轮上限<input
                type="number"
                v-model.number="amount"
                min="1"
                max="500"
            /></label>
            <small>重练按最近一次评分筛选，可提前练习，评分会更新 FSRS。</small>
            <small
              >{{ state.timezone }} · 每种练习独立计算 FSRS
              到期时间。共享词条只计一次。</small
            >
            <p
              v-if="
                page === 16 &&
                !reviewGroups.some(
                  (g) => g.forgotten.length || g.difficult.length,
                )
              "
            >
              当前范围没有需要强化的错题。
            </p>
            <section
              v-for="g in reviewGroups.filter(
                (g) => page === 13 || g.forgotten.length || g.difficult.length,
              )"
              :key="g.m"
            >
              <h2>{{ modes[g.m] }} · 到期 {{ g.due.length }}</h2>
              <small
                >未学 {{ g.unseen }} ·
                {{
                  exerciseMode(g.m)
                    ? "练习免额度"
                    : "今日可新学 " + g.newItems.length
                }}</small
              >
              <small v-if="g.nextDue">下次到期 {{ when(g.nextDue) }}</small>
              <button
                v-if="g.forgotten.length"
                :disabled="!!current || busy"
                @click="
                  mode = g.m;
                  start(g.forgotten.slice(0, amount), false, true);
                "
              >
                重练忘记 · {{ modes[g.m] }} × {{ g.forgotten.length }}
              </button>
              <button
                v-if="g.difficult.length"
                :disabled="!!current || busy"
                @click="
                  mode = g.m;
                  start(g.difficult.slice(0, amount), false, true);
                "
              >
                重练困难 · {{ modes[g.m] }} × {{ g.difficult.length }}
              </button>
              <button
                v-if="page === 13 && g.due.length"
                class="primary"
                :disabled="!!current || busy"
                @click="
                  mode = g.m;
                  start(g.due.slice(0, amount));
                "
              >
                只复习到期 · {{ modes[g.m] }}
              </button>
              <button
                v-if="page === 13 && g.practiceItems.length"
                @click="
                  mode = g.m;
                  go(1);
                "
              >
                选择学习 · {{ modes[g.m] }}
              </button>
            </section>
            <p v-if="page === 13 && !reviewGroups.length">
              暂无启用的练习，请导入内容或调整词条模式。
            </p>
            <button @click="go(2)">打开词库</button>
          </template>
          <PracticePanel
            v-if="page === 12"
            :key="owner"
            :scope="scope()"
            :study="state"
            @review="reviewScene"
            @download="download"
            @practice="train"
            @local="go(11)"
          /><PodcastPanel
            v-if="page === 14"
            :key="owner"
            :scope="scope()"
            :today="today"
            @download="download"
            @collect="collectSentence"
          />
          <CoursePanel
            v-if="page === 11"
            @practice="train"
            @podcast="go(14)"
          /><template v-if="page === 1"
            ><button @click="go(11)">语法 · 动词 · 数字 · Podcast</button>
            <SceneLinks v-if="sentenceScope" />
            <details v-if="sentenceScope">
              <summary>浏览与试听 · {{ previewLines.length }} 句</summary>
              <section v-for="line in previewLines" :key="line.id">
                <b lang="ja">{{ line.word }}</b><small lang="ja">{{
                  line.reading
                }}</small>
                <p>{{ line.meaning }}</p>
                <button @click="speak(line)">试听原句</button>
              </section>
            </details>
            <label class="multi-switch"
              ><input
                type="checkbox"
                v-model="multiple"
                @change="
                  extra = [];
                  remember();
                "
              />多选 · 按点击顺序练习</label
            >
            <div class="mode-list study-modes">
              <button
                v-for="m in practiceBook?.modes ??
                (shared
                  ? choices.filter(
                      (m) => wordModes.includes(m) !== sentenceScope,
                    )
                  : choices)"
                :key="m"
                :aria-pressed="directions.includes(m)"
                @click="pick(m)"
              >
                <b
                  ><span v-if="multiple && directions.includes(m)"
                    >{{ directions.indexOf(m) + 1 }}·</span
                  >{{ modes[m] }}</b
                >
                <small
                  >到期 {{ schedules.get(m)?.due.length
                  }}<template v-if="!exerciseMode(m)">
                    · 新学 {{ schedules.get(m)?.newItems.length }}</template
                  ><template v-else-if="m === 'puzzle'"> · 未学 {{ schedules.get(m)?.unseen }}</template
                  ></small
                >
              </button>
            </div>
            <div v-if="directions.includes('puzzle')" class="puzzle-progress" role="status">
              <b>{{ shared?.label || deck || "全部个人词书" }} · 拼接</b>
              <small>已学 {{ puzzlePlan.practiceItems.length - puzzlePlan.unseen }} / {{ puzzlePlan.practiceItems.length }} 句 · 剩余 {{ puzzlePlan.unseen }} 句 · 到期 {{ puzzlePlan.due.length }} 句</small>
              <button v-if="!shared && !extra.length && !hasDue && !hasNew"
                @click="openCommonPuzzles">切换到共用基础常用句 · {{ commonSentences.length }} 句</button>
            </div>
            <label v-if="directions.includes('puzzle')"
              >拼接难度<select v-model="difficulty">
                <option
                  v-for="(title, key) in difficulties"
                  :key="key"
                  :value="key"
                >
                  {{ title }}
                </option>
              </select></label
            >
            <section class="round-panel">
              <div class="round-head">
                <label
                  >本轮数量<input
                    type="number"
                    inputmode="numeric"
                    min="1"
                    max="500"
                    v-model.number="amount"
                /></label>
                <button
                  class="round-info"
                  aria-label="学习方式说明"
                  aria-haspopup="dialog"
                  @click="roundHelp?.showModal()"
                >
                  <span>!</span>
                </button>
              </div>
              <small v-if="extra.length">{{
                directions.map((m) => modes[m]).join(" → ")
              }}</small><small v-else
                >{{ cues[mode] }} · 到期 {{ queue.due.length
                }}<template v-if="!exerciseMode(mode)">
                  · 可新学 {{ queue.newItems.length }}</template
                ></small
              >
              <div class="grid">
                <button
                  v-if="hasDue || hasNew || mode === 'puzzle'"
                  class="primary"
                  :disabled="busy || !!current || (!hasDue && !hasNew)"
                  @click="runRound('normal')"
                >
                  {{ hasDue || hasNew ? "开始学习" : "暂无待学句子" }}
                </button>
                <button
                  v-if="queue.practiceItems.length"
                  :disabled="busy || !!current"
                  @click="runRound('practice')"
                >
                  自由练习
                </button>
                <button
                  v-if="hasDue"
                  :disabled="busy || !!current"
                  @click="runRound('due')"
                >
                  仅复习到期
                </button>
                <button
                  v-if="hasNew"
                  :disabled="busy || !!current"
                  @click="runRound('new')"
                >
                  {{ wordModes.includes(mode) ? "预习新词" : "预习新句" }}
                </button>
                <button
                  v-if="!sentenceScope && recommended.length"
                  :disabled="busy || !!current"
                  @click="startRecommended"
                >
                  推荐背词
                </button>
                <button @click="go(12)">场景复盘与 AI</button>
              </div>
              <dialog
                ref="roundHelp"
                aria-labelledby="round-help-title"
                @click.self="roundHelp?.close()"
              >
                <div>
                  <h2 id="round-help-title">学习方式说明</h2>
                  <p>
                    多选保留当前方向，再按点击顺序添加。单词和句子分开选，每组最多
                    10
                    项。自由练习用同一组词句，正常学习仅安排到期或可新学的方向。
                  </p>
                  <p>
                    <b>开始学习</b
                    >　按选定方向先复习到期卡，再学新内容。拼接、填空和跟读不占新学额度。
                  </p>
                  <p>
                    <b>自由练习</b
                    >　随机抽取已学词句。没有已学内容时，从当前词书抽取。不占新学额度，评分会更新本方向的复习时间。
                  </p>
                  <p><b>仅复习到期</b>　只练当前方向已到期的卡片。</p>
                  <p>
                    <b>预习新词或新句</b>　先看答案，再独立回忆。预习时不评分。
                  </p>
                  <p v-if="!sentenceScope">
                    <b>推荐背词</b
                    >　自动混合多个方向，到期优先。新词先练听辨和假名辨义，再逐步补齐其他方向。
                  </p>
                  <p>
                    <b>场景复盘与 AI</b>　回顾场景对话或选择 AI
                    文字练习。普通学习不调用付费 API。
                  </p>
                  <button class="primary" @click="roundHelp?.close()">
                    知道了
                  </button>
                </div>
              </dialog>
            </section>
            <section v-if="!hasDue && !hasNew">
              <span v-if="queue.nextDue"
                >下次复习 {{ when(queue.nextDue) }}（{{
                  state.timezone
                }}）</span
              >
              <template v-if="queue.unseen">
                <span>今日新学额度已用完</span>
                <small v-if="!wordModes.includes(mode)"
                  >新句 {{ usage.used.sentences }} /
                  {{ (state.quotas ?? defaultQuotas).sentences }} · 新句卡
                  {{ usage.used.sentenceCards }} /
                  {{ (state.quotas ?? defaultQuotas).sentenceCards }}</small
                >
                <small v-if="state.backlog && state.backlog !== 'normal'"
                  >有逾期时，积压恢复设置会减少或暂停新学。</small
                >
              </template>
              <span v-else-if="!queue.nextDue"
                >当前词书没有适用此模式的内容。</span
              >

              <button @click="go(13)">复习管理</button
              ><button @click="go(2)">打开词库</button>
            </section>
            <button
              v-if="
                !queue.practiceItems.length &&
                mode !== 'puzzle' &&
                !wordModes.includes(mode) &&
                !sentenceScope
              "
              @click="
                deck = '';
                go(1, '7');
              "
            >
              切换到共用基础常用句
            </button>
          </template>
          <template v-if="page === 17">
            <button @click="go(2)">返回词库</button>
            <section>
              <h2>先听，再回忆</h2>
              <small
                >默认从 N5 开始。选主线会按 N5、N4、N3
                的顺序学习，穿插生活补充词。专项可单选或与主线混学。</small
              >
              <div class="grid">
                <button @click="foundationChoice = [0]">只选 N5</button>
                <button @click="foundationChoice = [...foundationRoute]">
                  选择主线
                </button>
              </div>
              <button
                v-for="(name, n) in foundationNames"
                :key="name"
                class="row"
                :aria-pressed="foundationChoice.includes(n)"
                @click="
                  foundationChoice = foundationChoice.includes(n)
                    ? foundationChoice.filter((v) => v !== n)
                    : [...foundationChoice, n]
                "
              >
                <b>{{ foundationChoice.includes(n) ? "✓ " : "" }}{{ name }}</b>
                <small>{{ foundationSizes[n] }} 词</small>
              </button>
            </section>
            <section v-if="foundationPreview">
              <h2>去重后 {{ foundationPreview.seeds.length }} 词</h2>
              <small>{{
                foundationPreview.seeds
                  .slice(0, 6)
                  .map((v) => v.word)
                  .join(" · ")
              }}</small>
              <p>
                所有账号共用词单。只保存本轮练习卡片，已有进度和个人修改会保留。
              </p>
              <button
                class="primary"
                :disabled="busy || !!current"
                @click="useFoundation"
              >
                使用共用词单
              </button>
              <button @click="openSentences">
                基础常用句 · {{ commonSentences.length }} 句
              </button>
              <small v-if="current">请先完成或结束当前练习。</small>
            </section>
            <small v-else>请至少选择一个词单。</small>
            <small
              >参考分级来自 Jonathan Waller / stephenmk，非 JLPT
              官方词表。JMdict（EDRDG）及
              Tomoshi（Y1Z）中文机器译文，部分经编校。生活优先级为人工选择。</small
            >
            <small
              ><a
                href="https://www.edrdg.org/wiki/JMdict-EDICT_Dictionary_Project.html"
                >JMdict</a
              >
              ·
              <a href="https://github.com/tomoshi-app/tomoshi-dict-data"
                >Tomoshi</a
              >
              ·
              <a href="https://github.com/stephenmk/yomitan-jlpt-vocab"
                >参考分级</a
              >
              ·
              <a href="https://creativecommons.org/licenses/by-sa/4.0/"
                >CC BY-SA 4.0</a
              ></small
            >
          </template>
          <template v-if="page === 2">
            <button class="primary" @click="go(17)">日语基础词单</button>
            <button @click="go(13)">复习管理</button>
            <button @click="go(14)">Podcast 节目库</button>
            <div class="grid">
              <button class="primary" @click="go(7)">查辞书</button
              ><button @click="edit()">新增词句</button>
            </div>
            <details>
              <summary>管理词书与导入</summary>
              <button @click="download(importTemplate, 'learning-template')">
                下载 AI 导入模板
              </button>
              <small
                >让 AI 按模板输出 JSON 数组，删除示例。语法、活用等可用 word
                保存日语答案，meaning 保存问题，modes 填 ["recall"]。</small
              >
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
                >必填 word，单词须填 meaning，句子缺译文时存为草稿。可选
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
              <b>{{ i.word }}</b><small
                >{{ i.reading }}　{{ i.meaning || "草稿 · 待补译文" }}</small
              >
            </button>
            <button v-if="list.length > count" @click="count += 30">
              显示更多
            </button>
            <p v-if="!list.length">没有匹配的词句</p>
          </template>
          <template v-if="page === 3">
            <DiagnosisPanel
              @summary="download"
              :state="state"
              :today="today"
              :scope="scope()"
            />
            <section>
              <h2>近七天自评与到期预测</h2>
              <small
                >记得率按「记得」和「简单」占比计算。今天包含逾期，后续按当前
                FSRS 到期日统计。</small
              >
              <table style="width: 100%; text-align: center; font-size: 14px">
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>评分</th>
                    <th>记得率</th>
                    <th>日期</th>
                    <th>到期</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="r in trend" :key="r.past">
                    <td>{{ r.past.slice(5) }}</td>
                    <td>{{ r.count }}</td>
                    <td>
                      {{
                        r.count
                          ? Math.round((100 * r.remembered) / r.count) + "%"
                          : "—"
                      }}
                    </td>
                    <td>{{ r.next.slice(5) }}</td>
                    <td>{{ r.due }}</td>
                  </tr>
                </tbody>
              </table>
            </section>
            <section>
              <h2>全部自评</h2>
              {{ logs.length }} 次 ·
              {{ new Set(logs.map((r) => r.wordId)).size }} 个独立词句
              <small
                >答题
                {{
                  Math.round(logs.reduce((s, r) => s + r.durationMs, 0) / 60000)
                }}
                分钟</small
              >
            </section>

            <button
              class="row"
              v-for="m in choices"
              :key="m"
              @click="filterMode = filterMode === m ? '' : m"
              :aria-pressed="filterMode === m"
            >
              <b>{{ modes[m] }}</b><small
                >自评 {{ logs.filter((r) => r.mode === m).length }} 次　·　忘记
                {{ logs.filter((r) => r.mode === m && r.rating === 1).length }}
                次</small
              >
            </button>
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
            <label
              >评分时所属词书<select v-model="historicalBook">
                <option value="">全部历史（含旧记录）</option>
                <option
                  v-for="(b, n) in historicalBooks"
                  :key="b.key"
                  :value="b.key"
                >
                  {{ n + 1 }} · {{ b.title }}
                </option>
              </select></label
            >
            <button
              @click="
                filterDate = filterMode = filterDeck = historicalBook = '';
                mistakes = false;
              "
            >
              清除筛选 · {{ filteredLogs.length }} 条
            </button>
            <button @click="mistakes = !mistakes">
              {{ mistakes ? "显示全部" : "仅看忘记" }}
            </button>
            <template v-if="filteredLogs.length">
              <button
                @click="
                  download(
                    filteredSummary(filteredLogs, state.timezone),
                    'study-summary',
                  )
                "
              >
                导出脱敏统计
              </button>
              <small
                >仅导出筛选范围内的日期、时长和计数，可用于 ChatGPT
                复盘。无法用于恢复进度。</small
              >
              <button @click="exportHistory">
                导出筛选结果 · {{ filteredLogs.length }} 条
              </button>
              <small
                >明细含个人作答、词句和跟读文本，不含录音。请妥善保管。</small
              >
              <div class="line" v-if="historyPages > 1">
                <button :disabled="!historyPage" @click="historyPage--">
                  上一页
                </button>
                <small aria-live="polite"
                  >{{ historyPage + 1 }} / {{ historyPages }}</small
                >
                <button
                  :disabled="historyPage + 1 >= historyPages"
                  @click="historyPage++"
                >
                  下一页
                </button>
              </div>
            </template>
            <small v-else>没有符合条件的评分记录。</small>
            <section v-for="r in historyRows" :key="r.eventId">
              <small
                >{{ day(r.reviewedAt, state.timezone) }} · {{ modes[r.mode] }} ·
                {{ labels[r.rating - 1] }} {{ r.errorType }}
                {{ r.retraining ? "· 重练" : "" }}</small
              >
              <small
                >评分时 ·
                {{
                  r.booksAtReview?.map((b) => b.name).join("、") ||
                  "旧记录未保存词书归属"
                }}</small
              >
              {{ state.items.find((i) => i.id === r.wordId)?.word }}　{{
                r.response || "口头自评"
              }}
              → {{ r.correctAnswer }}
              <ShadowHistory
                v-if="r.shadowAttempts?.length"
                :attempts="r.shadowAttempts"
                :word="r.correctAnswer"
              />
              <button
                v-if="
                  !current &&
                  state.items.some(
                    (i) => i.id === r.wordId && eligible(i, r.mode),
                  )
                "
                @click="
                  mode = r.mode;
                  start(
                    state.items.filter((i) => i.id === r.wordId),
                    false,
                    true,
                  );
                "
              >
                独立复测
              </button>
            </section>
          </template>
          <template v-if="page === 4"
            ><button @click="go(12)">AI 练习与预算</button>
            <section>
              <h2>同步状态</h2>
              <small>{{ status }}</small>
            </section>
            <router-link to="/">账号与更多功能</router-link>
            <BridgePanel v-if="owner" :key="owner" :owner="owner" />
            <AiConnections v-if="owner && oauthEnabled" :key="'oauth-' + owner" :owner="owner" />
            <section>
              <h2>学习设置 · {{ state.timezone }}</h2>
              <label
                >学习时区<select v-model="zone">
                  <option v-for="z in zones" :key="z">{{ z }}</option>
                </select></label
              >
              <label
                >有逾期卡时<select v-model="backlog">
                  <option value="normal">保持原上限</option>
                  <option value="half">新学上限减半（向下取整）</option>
                  <option value="pause">暂停新学</option>
                </select></label
              >
              <small
                >按学习时区零点划日。逾期指到期日早于今天。上限只限制新增，复习不限。</small
              >
              <label v-for="(title, key) in quotaLabels" :key="key"
                >{{ title }}上限<input
                  type="number"
                  min="0"
                  max="500"
                  step="1"
                  v-model.number="limits[key]"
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
                    s.timezone = zone;
                    s.backlog = backlog;
                    s.quotas = { ...limits };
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
            <FoundationAudio />
            <section>
              <h2>例句朗读</h2>
              <label
                >例句音源<select
                  :value="source"
                  @focus="refreshVoices"
                  @change="
                    chooseExample(($event.target as HTMLSelectElement).value)
                  "
                >
                  <option value="auto">自动 · 个人音频 → 微软 → 系统</option>
                  <option value="system">始终用系统日语</option>
                  <option
                    v-if="
                      source.startsWith('voice:') &&
                      !japaneseVoices.some(
                        (v) => 'voice:' + v.voiceURI === source,
                      )
                    "
                    :value="source"
                  >
                    所选音色暂不可用
                  </option>
                  <option
                    v-for="v in japaneseVoices"
                    :key="v.voiceURI"
                    :value="'voice:' + v.voiceURI"
                  >
                    {{ v.name }} · {{ v.localService ? "本机" : "联网" }}
                  </option>
                </select></label
              >
              <small
                >仅对本机当前账号生效。单词发音和听力题保持原有音源。</small
              >
            </section>
            <section>
              <h2>离线学习</h2>
              <button :disabled="checking" @click="prepareOffline">
                检查离线准备
              </button>
              <p role="status" v-if="shellStatus">{{ shellStatus }}</p>
              <small
                >断网可学习本机词句，联网后自动同步。未同步前请勿清除网站数据。查在线辞书需要联网。</small
              >
              <small
                >离线听力请提前缓存微软音频、导入 MP3
                或安装本机日语音色。</small
              >
              <h2>个人导入音频</h2>
              <b>{{ coverage }}</b>
              <small
                >导出未移出的单词、句子和例句。导入的 MP3
                仅保存在此设备，自动模式下优先播放。请另外保留 ZIP。</small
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
              <small
                >包含账号内的词句、学习事件、设置、复盘原话、每日计划和节目文字。录音、节目音频和朗读包请单独保管。仅限原站点同一账号恢复。</small
              >
              <button :disabled="busy" @click="exportBackup">
                导出完整备份
              </button>
              <button
                :disabled="busy || !state.items.length"
                @click="clearProgress('全部词句', state.items)"
              >
                重置全部学习进度
              </button>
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
              ><button @click="download(report(state, today, today))">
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
                  {{ session.total
                  }}{{
                    session.retraining || exerciseMode(session.mode)
                      ? " · 练习"
                      : ""
                  }}</small
                ><button :disabled="busy" @click="pause">暂停</button>
              </div>
              <section v-if="previewing">
                <small
                  >{{ current.kind === "sentence" ? "新句" : "新词" }}预习 ·
                  不计评分</small
                >
                <h2 lang="ja">{{ current.word }}　{{ current.reading }}</h2>
                <b v-if="verbLabel">{{ verbLabel }}</b>
                <p>{{ current.meaning }}</p>
                <p>{{ current.example }}</p>
                <button :disabled="!clipReady" @click="speak(current)">
                  {{ current.kind === "sentence" ? "朗读原句" : "朗读单词" }}
                </button>
                <SpeechPractice
                  v-if="current.kind === 'sentence'"
                  :key="'preview-' + current.id"
                  :scope="scope()"
                  :subject="current.id"
                  @quiet="stop"
                />
                <ExampleReader
                  :item="current"
                  :preferences="examplePrefs"
                  :ready="clipReady"
                  :audio-label="exampleAudioLabel(current)"
                  @choose="chooseExample($event, current)"
                  @play="speak(current!, $event)"
                />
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
                <section :class="{ shadow: session.mode === 'shadow' }">
                  <h2 v-if="!shown && session.mode === 'shadow'">
                    听示范，慢半拍跟读
                  </h2>
                  <h2 lang="ja" class="prompt" v-else-if="!shown">
                    {{
                      ["audio", "listening"].includes(session.mode)
                        ? "请听日语"
                        : session.mode === "cloze"
                          ? cloze(current.word, current.segmentation)?.prompt
                          : ["compose", "recall", "puzzle"].includes(
                                session.mode,
                              )
                            ? current.meaning
                            : session.mode === "kana"
                              ? current.reading
                              : current.word
                    }}
                  </h2>
                  <p
                    v-if="
                      verbLabel &&
                      (shown ||
                        session.mode === 'meaning' ||
                        session.mode === 'reading')
                    "
                    class="verb-label"
                  >
                    {{ verbLabel }}
                  </p>
                  <p v-if="!shown && session.mode === 'cloze'">
                    {{ current.meaning }}
                  </p>
                  <p v-if="shown && session.mode === 'cloze'">
                    填空参考 ·
                    {{ cloze(current.word, current.segmentation)?.answer }}
                  </p>
                  <template
                    v-if="
                      shown ||
                      ['listening', 'audio', 'shadow'].includes(session.mode)
                    "
                  >
                    <div
                      class="line"
                      :class="{ 'with-example': listeningExample }"
                    >
                      <button
                        :disabled="!clipReady || recognizing || busy"
                        @click="speak(current)"
                      >
                        朗读 / 重播
                      </button>
                      <button
                        v-if="listeningExample"
                        :disabled="!clipReady || recognizing || busy"
                        @click="speak(current, listeningExample)"
                      >
                        朗读句子
                      </button>
                      <select
                        aria-label="语速"
                        :disabled="recognizing || busy"
                        :value="state.speed"
                        @change="
                          change((s) => {
                            s.speed = Number(
                              ($event.target as HTMLSelectElement).value,
                            ) as Study['speed'];
                          })
                        "
                      >
                        <option v-for="v in playbackSpeeds" :key="v" :value="v">
                          {{ v }}×
                        </option>
                      </select>
                    </div></template
                  >
                  <template v-if="shown && session.mode === 'shadow'">
                    <h2 lang="ja">{{ current.word }}　{{ current.reading }}</h2>
                    <small>{{ current.meaning }}</small>
                    <ShadowResult
                      v-if="recognized || response"
                      :raw="recognized"
                      :answer="response"
                      :word="current.word"
                      :reading="current.reading"
                    />
                  </template>
                  <ShadowRecognition
                    v-if="session.mode === 'shadow' && !shown"
                    :key="'shadow-' + current.id"
                    :ready="clipReady"
                    :disabled="capturing || busy"
                    @active="recognizing = $event"
                    @quiet="stop"
                    @play="speak(current!)"
                    @result="recognized = response = $event"
                  />
                  <SpeechPractice
                    v-if="session.mode === 'shadow'"
                    :recognizing="recognizing"
                    :reference="shown ? current.word : undefined"
                    @scored="pronunciation = $event"
                    @capture="capturing = $event"
                    :key="current.id + '-' + attempts.length"
                    :scope="scope()"
                    :subject="current.id"
                    @quiet="stop"
                  />
                  <template v-if="shown">
                    <p v-if="session.mode === 'puzzle'">
                      你的拼接 · {{ assembled
                      }}<small
                        >{{
                          assembled === current.word
                            ? "与原句相同"
                            : "与原句不同，请自行判断表达是否合理"
                        }}
                        · 提示 {{ hints }} 次</small
                      >
                    </p>
                    <template v-if="session.mode === 'shadow'">
                      <button
                        :disabled="capturing || busy"
                        @click="retryShadow(current)"
                      >
                        再跟读一次
                      </button>
                    </template>
                    <template v-else>
                      <h2 lang="ja">
                        {{ current.word
                        }}<small v-if="current.word !== current.reading"
                          >　{{ current.reading }}</small
                        >
                      </h2>
                      {{ current.meaning }}
                    </template>
                    <p v-if="current.example">
                      {{
                        current.example
                          .split(/\r?\n/)
                          .find(
                            (line) =>
                              line.split(" · ")[0]?.trim() ===
                              preferredExample(current!, examplePrefs),
                          ) ?? current.example
                      }}
                    </p>
                    <ExampleReader
                      :item="current"
                      compact
                      :preferences="examplePrefs"
                      :ready="clipReady"
                      :audio-label="exampleAudioLabel(current)"
                      @choose="chooseExample($event, current)"
                      @play="speak(current!, $event)" />
                    <details :key="'speech' + current.id">
                      <summary>修正发音</summary>
                      <small
                        >仅本机当前账号生效。填写完整朗读文本，例如把助词「は」写作「わ」。保存后使用系统日语，恢复后沿用原音源。</small
                      >
                      <form
                        v-for="(t, k) in [
                          spoken(current),
                          ...examples(current),
                        ]"
                        :key="t + k + correctionVersion"
                        @submit.prevent="
                          correctSpeech(
                            current!,
                            t,
                            ($event.target as HTMLFormElement).reading.value,
                          )
                        "
                      >
                        <label
                          >{{ k ? "例句" : "原文" }} · {{ t
                          }}<input
                            name="reading"
                            required
                            maxlength="1000"
                            :value="corrected(current, t) || t"
                        /></label>
                        <div class="grid">
                          <button
                            type="button"
                            @click="
                              speak(
                                current!,
                                k ? t : undefined,
                                ($event.currentTarget as HTMLButtonElement)
                                  .form!.reading.value,
                              )
                            "
                          >
                            试听</button
                          ><button type="submit">保存发音</button
                          ><button
                            v-if="corrected(current, t)"
                            type="button"
                            @click="correctSpeech(current!, t, '')"
                          >
                            恢复默认
                          </button>
                        </div>
                      </form>
                    </details>
                    <details :key="current.id">
                      <summary>来源与纠错</summary>
                      <p v-if="current.example?.includes('\n')">
                        {{ current.example }}
                      </p>
                      <small v-if="current.notes || current.source"
                        >{{ current.notes }} {{ current.source }}</small
                      >
                      <input
                        placeholder="错误类型（可选）"
                        maxlength="100"
                        v-model="errorType"
                      /></details
                  ></template>
                  <template v-else-if="session.mode === 'puzzle'">
                    <small v-if="!parts.length"
                      >请跳过，在词条编辑中手动划分至少两个词块。</small
                    >
                    <template v-else>
                      <small>已选 · 点击撤回</small>
                      <div class="pieces picked">
                        <button
                          v-for="(id, n) in picked"
                          :key="id"
                          @click="picked.splice(n, 1)"
                        >
                          {{ parts[id]?.value }}
                        </button>
                      </div>
                      <small>待选词块</small>
                      <div class="pieces pool">
                        <button
                          v-for="part in mixed.filter(
                            (p) => !picked.includes(p.id),
                          )"
                          :key="part.id"
                          @click="picked.push(part.id)"
                        >
                          {{ part.value }}
                        </button>
                      </div>
                      <div class="pieces">
                        <button @click="picked.pop()">撤销</button
                        ><button @click="picked = []">重置</button
                        ><button
                          v-if="picked.length < parts.length"
                          @click="
                            hintIndex = picked.length;
                            hints++;
                          "
                        >
                          提示
                        </button>
                      </div>
                      <small v-if="hints">已提示 {{ hints }} 次</small
                      ><small
                        v-if="
                          hints &&
                          hintIndex === picked.length &&
                          picked.length < parts.length
                        "
                        >原句第 {{ picked.length + 1 }} 块 ·
                        {{ parts[picked.length]?.value }}</small
                      >
                    </template></template
                  >
                  <input
                    v-else
                    v-model="response"
                    maxlength="4000"
                    :disabled="recognizing"
                    :placeholder="
                      session.mode === 'shadow'
                        ? '识别结果，可修正或用键盘听写'
                        : '口头回忆或输入答案'
                    "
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
                      <span>{{ l }}</span><small>约 {{ intervals[n] }}后</small>
                    </button>
                  </div>
                  <button
                    v-else-if="session.mode === 'puzzle'"
                    class="primary"
                    :disabled="!parts.length || picked.length !== parts.length"
                    @click="shown = true"
                  >
                    提交拼接</button
                  ><button
                    v-else
                    class="primary"
                    :disabled="recognizing"
                    @click="shown = true"
                  >
                    显示答案
                  </button>
                  <div class="round-actions">
                    <button @click="next(0)">跳过 · 不评分</button
                    ><button v-if="round.length" @click="reverse">
                      撤销上次
                    </button>
                    <button
                      @click="
                        change((s) => {
                          s.session!.queue = [];
                          delete s.session!.queuedModes;
                          delete s.session!.paused;
                        }).then((ok) => {
                          if (ok) go(9);
                        })
                      "
                    >
                      结束本轮
                    </button>
                  </div>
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

            <section v-if="state.decks.length > 1">
              <h2>同时加入 · 共享进度</h2>
              <button
                v-for="d in state.decks.filter((d) => d !== draft?.deck)"
                :key="d"
                :aria-pressed="draft.also?.includes(d) ?? false"
                @click="
                  draft.also = draft.also?.includes(d)
                    ? draft.also.filter((x) => x !== d)
                    : [...(draft.also ?? []), d]
                "
              >
                {{ d }}
              </button>
            </section>
            <details v-if="draft.kind === 'sentence'">
              <summary>词块方案 · 分级编辑</summary>
              <small
                >全角｜用于切分。移除分隔符可合并相邻词块，留空使用自动建议。原句修改后请重新核对。</small
              >
              <div v-for="(field, level) in splitFields" :key="field">
                <label
                  >{{ difficulties[level]
                  }}<textarea
                    v-model="draft[field]"
                    maxlength="4000"
                    :placeholder="
                      suggest(draft.word, level).join('｜') || '请手动切分'
                    "
                  />
                </label>
                <button
                  @click="draft[field] = suggest(draft.word, level).join('｜')"
                >
                  采用{{ difficulties[level] }}建议
                </button>
                <small
                  v-if="
                    draft[field] &&
                    !splitSentence(draft.word, draft[field]).length
                  "
                  >此拆分已失效，请重新切分</small
                >
              </div>
            </details>
            <details>
              <summary>启用的练习模式</summary>
              <button
                v-for="m in choices.filter(
                  (m) => wordModes.includes(m) === (draft?.kind === 'word'),
                )"
                :key="m"
                :aria-pressed="!draft.disabledModes?.includes(m)"
                @click="
                  draft.disabledModes = draft.disabledModes?.includes(m)
                    ? draft.disabledModes.filter((x) => x !== m)
                    : [...(draft.disabledModes ?? []), m]
                "
              >
                {{ modes[m] }} ·
                {{ draft.disabledModes?.includes(m) ? "关闭" : "启用" }}
              </button>
            </details>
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
              {{
                draft.kind === "sentence" && !draft.meaning.trim()
                  ? "保存句子草稿"
                  : "保存并加入词书"
              }}</button><button @click="go(2)">取消</button>
          </template>
          <WordLookup
            v-if="page === 7"
            :key="owner"
            :state="state"
            :native="auth.user?.nativeLanguage"
            :busy="busy"
            :save="change"
            @edit="edit"
          />
          <template v-if="page === 8">
            <small v-if="backup?.materials?.length"
              >保留旧版归档 {{ backup.materials.length }} 条，不参与复习</small
            >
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
              <section v-if="restoreChanges">
                <b>词句对比</b>
                <small
                  >新增 {{ restoreChanges.added }} 条 · 相同
                  {{ restoreChanges.identical }} 条 · 内容变更
                  {{ restoreChanges.changed }} 条</small
                >
                <small v-if="restoreChanges.changed"
                  >恢复会使用文件中的词句内容，请先备份本机修改。</small
                >
                <small v-if="restoreChanges.missing" role="alert"
                  >文件缺少本机
                  {{ restoreChanges.missing }} 条词句，不能直接覆盖。</small
                >
              </section>
              <section v-if="extraPreview">
                <b>已验证文件校验值及账号</b>
                <small
                  >本机新增复盘
                  {{ extraPreview.preview.archive.length }} 份、计划
                  {{ extraPreview.preview.plans.length }} 天、节目
                  {{ extraPreview.preview.episodes.length }} 期、精听记录
                  {{ extraPreview.preview.listening.length }} 条。</small
                >
                <small
                  >重复 {{ extraPreview.preview.duplicates }} 条，冲突
                  {{ extraPreview.preview.conflicts }}
                  条。冲突保留本机内容，节目音频需重新选择。</small
                >
              </section>
              <small v-else-if="!incremental"
                >旧版备份没有账号和完整性校验，仅恢复学习快照。</small
              >
              <button :disabled="busy" @click="exportBackup">
                先备份当前数据
              </button></template
            >
            <template v-else-if="incoming"
              ><p>
                新增 {{ incoming.accepted.length }} · 跳过
                {{ incoming.errors.length }}
              </p>
              <p v-for="i in incoming.accepted.slice(0, 5)" :key="i.id">
                {{ i.deck }} · {{ i.word }} · {{ i.meaning
                }}<small>{{
                  choices
                    .filter((m) => eligible(i, m))
                    .map((m) => modes[m])
                    .join(" / ")
                }}</small>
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
              :disabled="
                busy ||
                !!restoreChanges?.missing ||
                (!backup && !incoming?.accepted.length)
              "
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
            <button class="primary" :disabled="busy" @click="continueStudy">
              继续学习
            </button>
            <small v-if="nextRound && !nextRound.items.length"
              >当前范围暂无待学内容，继续可切换词书或模式。</small
            >
            <button
              v-if="session.mode === 'puzzle' && retest.length"
              class="primary"
              @click="
                mode = 'compose';
                start(retest, false, true);
              "
            >
              无提示中译日 · 独立复测 {{ retest.length }} 句
            </button>
            <button
              v-if="missedRound.length"
              :disabled="busy"
              @click="continuous(missedRound, true)"
            >
              重练本轮忘记 × {{ missedRound.length }}
            </button>
            <button v-if="round.length" @click="reverse">撤销上次评分</button>
            <button @click="download(report(state, '', '9999', session.id))">
              导出本轮记录</button
            ><button @click="go(0)">返回首页</button></template
          >
          <template v-if="page === 10 && selected"
            ><section>
              <h2>{{ selected.word }}　{{ selected.reading }}</h2>
              <small v-if="!selected.meaning"
                >草稿 · 编辑补充译文后进入学习队列</small
              >
              {{ selected.meaning }}
              <p>{{ selected.example }}</p>
              <small>{{ selected.notes }} {{ selected.source }}</small
              ><button :disabled="!clipReady" @click="speak(selected)">
                朗读
              </button>
              <ExampleReader
                :item="selected"
                :preferences="examplePrefs"
                :ready="clipReady"
                :audio-label="exampleAudioLabel(selected)"
                @choose="chooseExample($event, selected)"
                @play="speak(selected!, $event)"
              />
              <details v-if="preferredExample(selected, examplePrefs)">
                <summary>跟读常用例句</summary>
                <p lang="ja">{{ preferredExample(selected, examplePrefs) }}</p>
                <SpeechPractice
                  :key="preferredExample(selected, examplePrefs)"
                  :scope="scope()"
                  :subject="
                    'example:' +
                    selected.id +
                    ':' +
                    preferredExample(selected, examplePrefs)
                  "
                  @quiet="stop"
                />
              </details>
            </section>
            <button
              v-for="m in choices.filter((m) => eligible(selected!, m))"
              :key="m"
              :disabled="!!current"
              @click="
                mode = m;
                start([selected], false, true);
              "
            >
              {{ modes[m] }} ·
              {{ dueLabel(selected, m) }}
              · 专项
            </button>
            <button
              :disabled="busy"
              @click="clearProgress(selected.word, [selected])"
            >
              重置此词句进度
            </button>
            <button @click="edit(selected)">编辑</button
            ><button @click="archive(selected)">移出词库</button></template
          >
        </template>
      </main>
    </ion-content>
    <nav v-if="ready && !firstDownload && page !== 5" aria-label="学习导航">
      <button
        v-for="(tab, n) in tabs"
        :key="tab"
        :aria-current="page === n ? 'page' : undefined"
        @click="go(n)"
      >
        {{ tab }}
      </button>
    </nav>
  </ion-page>
</template>
<style>
.study {
  & {
    --bg: #f4f6fa;
    --card: white;
    --ink: #182b40;
    --muted: #526980;
    --line: #dde5ef;
    --blue: #345d92;
    --soft: #e6effb;
    --ion-background-color: var(--bg);
    background: var(--bg);
    --ion-text-color: var(--ink);
    font-family: "Noto Sans SC", "Noto Sans JP", system-ui, sans-serif;
  }
  @media (prefers-color-scheme: dark) {
    & {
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
  /* Ionic globally disables the native iOS long-press menu. */
  main
    :is(h1, h2, h3, p, small, b, span, [lang="ja"]):not(
      button,
      button *,
      summary,
      summary *,
      a,
      a *
    ) {
    -webkit-touch-callout: default;
    -webkit-user-select: text;
    user-select: text;
  }
  main {
    max-width: 540px;
    padding: calc(20px + env(safe-area-inset-top)) 16px 14px;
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
  .primary {
    background: #345d92;
    color: white;
  }
  .grid,
  .grades,
  .line {
    display: grid;
    gap: 8px;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .daily-actions button {
    display: grid;
    align-content: center;
    gap: 4px;
    min-height: 76px;
    padding: 10px 6px;
    font-size: 18px;
    line-height: 1.4;
  }
  .daily-actions .primary small {
    color: inherit;
  }
  .line {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
  }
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
    position: static;
    bottom: 0;
    padding: 12px 0 calc(12px + env(safe-area-inset-bottom));
    background: var(--bg);
  }
  nav {
    flex: none;
    margin: 6px auto max(10px, env(safe-area-inset-bottom));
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

  main,
  .mode-list {
    display: grid;
    gap: 14px;
  }
  main {
    padding-inline: 20px;
    font-size: 16px;
    line-height: 1.5;
  }
  h1 {
    font-size: 24px;
    font-weight: 700;
    margin: 4px 0 10px;
  }
  h2,
  b {
    font-size: 17px;
    font-weight: 700;
  }
  section,
  details,
  button,
  a,
  summary {
    border: none;
    border-radius: 16px;
  }
  button,
  summary,
  a {
    font-weight: 650;
    background: var(--soft);
    min-height: 52px;
    text-decoration: none;
    text-align: center;
  }
  .shadow label {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    color: var(--ink);
  }
  .shadow input[type="checkbox"] {
    flex: none;
    width: 20px;
    height: 20px;
    min-height: 20px;
    margin: 0;
    padding: 0;
    accent-color: #345d92;
  }
  .shadow input::placeholder {
    color: var(--muted);
    opacity: 1;
  }
  .shadow .voice,
  .shadow .result {
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  button[aria-pressed="true"] {
    box-shadow: inset 0 0 0 2px var(--blue);
  }
  button:disabled {
    opacity: 0.6;
  }
  .row,
  .mode-list button,
  .hero {
    display: grid;
    align-content: start;
    gap: 4px;
    background: var(--card);
    min-height: 88px;
    padding: 16px;
    text-align: left;
    color: var(--ink);
    line-height: 1.45;
  }
  small {
    font-weight: 400;
  }
  .mode-list button[aria-pressed="true"],
  .row[aria-pressed="true"] {
    box-shadow: inset 0 0 0 2px var(--blue);
  }
  .mode-list button[aria-pressed="true"] small,
  .row[aria-pressed="true"] small {
    color: var(--muted);
  }
  nav {
    width: min(calc(100% - 40px), 500px);
    padding: 6px;
    border: 0;
    border-radius: 16px;
    box-shadow: 0 4px 20px #122b4712;
    z-index: 4;
  }
  nav button {
    background: transparent;
    min-height: 46px;
    font-size: 14px;
    color: var(--blue);
    border-radius: 12px;
  }
  nav [aria-current="page"] {
    background: var(--soft);
  }
  .grades {
    grid-template-columns: 1fr;
    gap: 12px;
  }
  .grades button:nth-child(3) {
    background: #345d92;
    color: white;
  }
  main:has(.bottom) {
    padding-bottom: env(safe-area-inset-bottom);
  }
  @media (max-height: 700px) {
    .grades {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .grades button {
      padding-inline: 3px;
      font-size: 14px;
    }
  }
  .line.with-example {
    grid-template-columns: repeat(2, minmax(0, 1fr)) auto;
    gap: 5px;
  }
  .flash .with-example button {
    font-size: clamp(14px, 4vw, 16px);
    padding-inline: 2px;
  }
  .multi-switch {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .multi-switch input {
    width: 20px;
    min-height: 20px;
    height: 20px;
  }
  .puzzle-progress {
    display: grid;
    gap: 4px;
    padding: 10px 12px;
    background: var(--soft);
    border-radius: 12px;
  }
  .study-modes {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 6px;
  }
  .round-panel {
    padding: 12px;
    gap: 8px;
  }
  .round-head,
  .round-head label {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .round-head {
    justify-content: space-between;
  }
  .round-head input {
    width: 5em;
    padding: 6px 10px;
  }
  .round-panel button {
    min-height: 44px;
    padding: 7px 4px;
    font-size: 15px;
  }
  .round-head .round-info {
    width: 44px;
    display: grid;
    place-items: center;
    background: transparent;
    color: var(--blue);
  }
  .round-info span {
    width: 23px;
    line-height: 20px;
    border: 2px solid currentColor;
    border-radius: 50%;
  }
  .round-panel dialog {
    margin: auto;
    padding: 0;
    width: min(390px, 92vw);
    max-height: 80dvh;
    overflow: auto;
    border: none;
    border-radius: 18px;
    background: var(--card);
    color: var(--ink);
  }
  .round-panel dialog::backdrop {
    background: rgb(8 20 36 / 45%);
  }
  .round-panel dialog > div {
    padding: 18px;
    display: grid;
    gap: 12px;
    font-size: 15px;
  }
  .study-modes button {
    min-height: 48px;
    align-content: center;
    padding: 5px 2px;
    gap: 1px;
    text-align: center;
    font-size: 14px;
    border-radius: 12px;
  }
  .study-modes small {
    font-size: 11px;
    line-height: 1.25;
  }
  main.studying {
    padding: calc(8px + env(safe-area-inset-top)) 12px 0;
    gap: 8px;
  }
  /* 同步状态变化只替换文字，保持题面和评分按钮的位置。 */
  .studying .sync-slot {
    display: block;
    line-height: 1.4;
    height: 1.4em;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .flash section {
    padding: 12px;
    gap: 7px;
  }
  .flash :is(button, select, input, summary) {
    min-height: 43px;
    padding: 8px;
  }
  .flash :is(h2, p) {
    line-height: 1.35;
  }
  .flash details {
    padding: 0;
    border: 0;
  }
  .studying .bottom {
    position: sticky;
    bottom: 0;
    z-index: 3;
    gap: 5px;
    padding: 6px 0 calc(4px + env(safe-area-inset-bottom));
    background: var(--bg);
  }
  .studying .grades {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 5px;
  }
  .studying .grades button {
    display: grid;
    place-content: center;
    gap: 3px;
    min-height: 58px;
    padding: 6px 1px;
    font-size: 16px;
  }
  .studying .grades small {
    font-size: 11px;
    color: inherit;
  }
  .studying .round-actions {
    display: flex;
    gap: 4px;
  }
  .studying .round-actions button {
    flex: 1;
    min-height: 44px;
    padding: 4px;
    font-size: 13px;
    background: transparent;
    color: var(--blue);
  }
  .pieces {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    min-height: 46px;
  }
  .pieces button {
    min-width: 44px;
    min-height: 46px;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .course {
    display: grid;
    gap: 14px;
    grid-template-columns: minmax(0, 1fr);
  }
  audio {
    width: 100%;
  }
}
</style>
