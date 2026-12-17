<script setup lang="ts">
import {
  computed,
  onMounted,
  onBeforeUnmount,
  ref,
  shallowRef,
  toRaw,
  watch,
} from "vue";
import { active, day, modes, type Study } from "./study";
import {
  assessmentSchema,
  directions,
  verdicts,
  type Test,
  type TestAnswer,
  type Question,
  type Assessment,
} from "./assessmentSchema";
import {
  initialPlan,
  generate,
  moveDay,
  upcoming,
  consume,
  labels,
  results,
  percent,
  expected,
  promptFor,
  auditory,
  evaluate,
  buckets,
  bucket,
  type Slot,
} from "./assessment";
import {
  focusQuestions,
  matchLines,
  mergeFocus,
  supported,
  type FocusLine,
} from "./wordLookup";
import type { Direction } from "./assessmentSchema";
const pasted = ref(""),
  direction = ref<Direction>("kana"),
  matches = ref<FocusLine[]>([]),
  receipt = ref("");
watch([pasted, direction], () => {
  matches.value = [];
  receipt.value = "";
});
const chosen = computed(() =>
  focusQuestions(props.state, matches.value, direction.value),
);
function previewWords() {
  receipt.value = "";
  matches.value = matchLines(props.state, pasted.value, direction.value);
}
async function applyWords(run: boolean) {
  const items = chosen.value;
  if (!items.length || items.length > 500) return;
  if (run) {
    await focused(items, true);
    return;
  }
  const before = plan.value?.focus.length ?? 0;
  if (await update((p) => mergeFocus(p.focus, items)))
    receipt.value =
      "本次新增 " +
      ((plan.value?.focus.length ?? 0) - before) +
      " 项，重复项已跳过";
}
const newId = () => crypto.randomUUID();
const props = defineProps<{
  state: Study;
  today: string;
  busy: boolean;
  save: (f: (s: Study) => void) => Promise<boolean>;
}>();
const plan = computed(() => props.state.assessment);
const pending = computed(() =>
  plan.value?.sessions.find((t) => !t.completedAt),
);
const previous = computed(
  () =>
    plan.value?.sessions
      .filter((t) => t.completedAt)
      .slice()
      .reverse() ?? [],
);
const slot = computed(() => upcoming(props.state, props.today));
const settings = ref(structuredClone(plan.value ?? initialPlan(props.today)));
const book = ref(plan.value?.book ?? 0),
  scope = ref<Test["scope"]>("摸底"),
  counts = ref({ ...settings.value.weeklyCounts });
const warning = ref(""),
  selected = ref(""),
  running = ref(false),
  input = ref(""),
  label = ref(""),
  score = ref<number>();
const shown = computed(() =>
  previous.value.find((t) => t.id === selected.value),
);
const question = computed(
  () => pending.value?.questions[pending.value.answers.length],
);
const size = (c: Test["requested"]) =>
  Object.values(c).reduce((a, b) => a + b, 0);
const upcomingCounts = computed(() =>
  slot.value?.kind === "综合"
    ? settings.value.fullCounts
    : settings.value.weeklyCounts,
);
async function update(fn: (p: Assessment) => void) {
  warning.value = "";
  return props.save((s) => {
    const p = s.assessment ?? initialPlan(props.today);
    if (!s.assessment) p.enabled = false;
    fn(p);
    const result = assessmentSchema.safeParse(p);
    if (!result.success)
      throw Error("请检查日期、测试周期和题量，题量必须是 0–500 的整数");
    s.assessment = result.data;
  });
}
async function configure() {
  const v = toRaw(settings.value);
  const valid = [v.weeklyCounts, v.fullCounts].every(
    (c) => size(c) > 0 && size(c) <= 500,
  );
  if (!valid) {
    warning.value = "每套测试总题量须为 1–500";
    return;
  }
  await update((p) => {
    if (!plan.value) p.start = props.today;
    p.enabled = v.enabled;
    p.weekly = v.weekly;
    p.full = v.full;
    p.book = v.book;
    p.weeklyCounts = { ...toRaw(v.weeklyCounts) };
    p.fullCounts = { ...toRaw(v.fullCounts) };
  });
}
async function start(
  slot: Slot,
  range: Test["scope"],
  requested: Test["requested"],
) {
  try {
    const test = generate(props.state, slot, range, { ...requested });
    if (
      await update((p) => {
        if (p.sessions.some((t) => !t.completedAt))
          throw Error("请先完成当前测试");
        p.sessions.push(test);
      })
    )
      resume();
  } catch (e) {
    warning.value = (e as Error).message;
  }
}
function manual(weak = false) {
  start(
    { date: props.today, kind: weak ? "薄弱项" : "自定义", book: book.value },
    weak ? "已学" : scope.value,
    counts.value,
  );
}
function scheduled() {
  const a = slot.value,
    p = plan.value;
  if (!a || !p) return;
  start(
    a,
    a.kind === "基线" ? "摸底" : "已学",
    a.kind === "综合" ? p.fullCounts : p.weeklyCounts,
  );
}
async function focused(items = plan.value?.focus, add = false) {
  if (!items?.length) return;
  const test: Test = {
    id: newId(),
    kind: "薄弱项",
    date: props.today,
    startedAt: new Date().toISOString(),
    completedAt: null,
    seed: 0,
    version: 1,
    scope: "摸底",
    book: -1,
    requested: {
      reading: 0,
      listening: 0,
      recall: 0,
      kana: 0,
      audio: 0,
      compose: 0,
    },
    questions: [],
    answers: [],
  };
  for (const item of items.slice(0, 500)) {
    if (test.questions.some((q) => q.entryId === item.entryId)) continue;
    const last = props.state.reviews
      .filter(
        (r) =>
          r.wordId === item.entryId &&
          r.mode === item.mode &&
          !props.state.undos.some((u) => u.target === r.eventId),
      )
      .sort((a, b) => a.reviewedAt.localeCompare(b.reviewedAt))
      .at(-1);
    test.requested[item.mode]++;
    test.questions.push({
      ...item,
      id: newId(),
      lastReviewed: last?.reviewedAt ?? null,
      anchor: false,
      bucket: "重点复测",
    });
  }
  if (
    await update((p) => {
      if (add) mergeFocus(p.focus, items);
      p.sessions.push(test);
    })
  )
    resume();
}
const stamp = () => new Date().toISOString();
let startAt = 0,
  hidden = 0,
  player: SpeechSynthesisUtterance | undefined,
  playAt: number | undefined;
const record = shallowRef<TestAnswer>();
function elapsed() {
  return Math.max(0, (hidden || Date.now()) - startAt);
}
function stop() {
  if (player) {
    player = undefined;
    window.speechSynthesis?.cancel();
  }
  playAt = undefined;
}
function visibility() {
  if (!running.value || !record.value) return;
  if (document.hidden) {
    record.value.interrupted = true;
    hidden ||= Date.now();
    stop();
  } else if (hidden) {
    startAt += Date.now() - hidden;
    hidden = 0;
  }
}
onMounted(() => document.addEventListener("visibilitychange", visibility));
onBeforeUnmount(() => {
  stop();
  document.removeEventListener("visibilitychange", visibility);
});
function resume() {
  const q = question.value;
  if (!q) return;
  warning.value = "";
  input.value = "";
  running.value = true;
  startAt = Date.now();
  hidden = 0;
  record.value = {
    questionId: q.id,
    presentedAt: stamp(),
    firstInputAt: null,
    firstInputMs: null,
    submittedAt: stamp(),
    responseMs: 0,
    audioStarts: 0,
    audioEnds: 0,
    audioMs: 0,
    lastAudioEndMs: null,
    interrupted: false,
    hintUsed: false,
    input: null,
    result: "待人工确认",
    method: "待核",
  };
  const saved = pending.value?.paused;
  if (saved?.questionId === q.id) {
    Object.assign(record.value, saved);
    input.value = saved.input ?? "";
    startAt -= saved.responseMs;
  }
}
watch(
  input,
  (v) => {
    const r = record.value;
    if (v.trim() && r && !r.firstInputAt) {
      r.firstInputAt = stamp();
      r.firstInputMs = elapsed();
    }
  },
  { flush: "sync" },
);
function play() {
  const q = question.value,
    r = record.value;
  if (!q || !r) return;
  stop();
  warning.value = "";
  try {
    const u = new SpeechSynthesisUtterance(
      q.mode === "listening" ? q.reading || q.word : q.word,
    );
    player = u;
    u.lang = "ja-JP";
    u.voice =
      window.speechSynthesis
        .getVoices()
        .filter((v) => /^ja/i.test(v.lang))
        .sort((a, b) => Number(b.localService) - Number(a.localService))[0] ??
      null;
    u.onstart = () => {
      if (player === u) {
        r.audioStarts++;
        playAt = elapsed();
      }
    };
    u.onend = () => {
      if (player === u && playAt !== undefined) {
        r.audioEnds++;
        r.lastAudioEndMs = elapsed();
        r.audioMs += Math.max(0, elapsed() - playAt);
        player = undefined;
      }
    };
    u.onerror = () => {
      if (player === u) warning.value = "语音不可用，可跳过本题，不计错误";
    };
    window.speechSynthesis.speak(u);
  } catch {
    warning.value = "语音不可用，可跳过本题，不计错误";
  }
}
async function pause() {
  stop();
  const r = record.value;
  if (!r || props.busy) return;
  const draft = {
    ...r,
    input: input.value || null,
    responseMs: elapsed(),
    interrupted: true,
  };
  if (
    await update((p) => {
      p.sessions.find((t) => !t.completedAt)!.paused = draft;
    })
  )
    running.value = false;
}
async function submit(result?: "不会" | "跳过") {
  const q = question.value,
    r = record.value,
    t = pending.value;
  if (!q || !r || !t || props.busy || r.questionId !== q.id) return;
  stop();
  const inputText = input.value.trim();
  const verdict = result ?? evaluate(q, inputText);
  const answer: TestAnswer = {
    ...r,
    submittedAt: stamp(),
    responseMs: elapsed(),
    input: inputText || null,
    result: verdict,
    method: result ? "自报" : verdict === "待人工确认" ? "待核" : "匹配",
  };
  if (
    await update((p) => {
      const run = p.sessions.find((v) => v.id === t.id)!;
      if (run.questions[run.answers.length]?.id !== q.id)
        throw Error("测试进度已变化");
      delete run.paused;
      // 分段测试可能跨天，间隔统计按实际出题前的学习事件重算。
      const history = active(props.state).filter(
        (e) => e.wordId === q.entryId && e.reviewedAt <= r.presentedAt,
      );
      const item = run.questions[run.answers.length]!;
      item.learned = history.length > 0;
      item.lastReviewed =
        history.filter((e) => e.mode === item.mode).at(-1)?.reviewedAt ?? null;
      item.bucket = bucket(item.lastReviewed, new Date(r.presentedAt));
      run.answers.push(answer);
      if (run.questions.length === run.answers.length) {
        run.completedAt = answer.submittedAt;
        consume(p, run, day(run.completedAt, props.state.timezone));
      }
    })
  ) {
    if (pending.value) resume();
    else {
      running.value = false;
      selected.value = t.id;
    }
  }
}
function judge(t: Test, n: number, event: Event) {
  const v = (event.target as HTMLSelectElement).value as TestAnswer["result"];
  update((p) => {
    const a = p.sessions.find((s) => s.id === t.id)!.answers[n]!;
    a.result = v;
    a.method = "人工";
  });
}
function toggleFocus(q: Question) {
  update((p) => {
    const at = p.focus.findIndex(
      (i) => i.entryId === q.entryId && i.mode === q.mode,
    );
    if (at >= 0) p.focus.splice(at, 1);
    else p.focus.push({ ...q });
  });
}
</script>
<template>
  <div class="stage">
    <p v-if="warning" role="alert">{{ warning }}</p>
    <section v-if="pending && running && question">
      <small
        >{{ pending.kind }} · {{ pending.answers.length + 1 }} /
        {{ pending.questions.length }} · {{ modes[question.mode] }}</small
      >
      <h2 lang="ja">{{ promptFor(question) }}</h2>
      <button v-if="auditory(question)" @click="play">播放题目</button>
      <label
        >我的答案<input
          v-model="input"
          maxlength="4000"
          autocomplete="off"
          @keyup.enter="input.trim() && submit()"
      /></label>
      <button
        class="primary"
        :disabled="busy || !input.trim()"
        @click="submit()"
      >
        提交并继续
      </button>
      <div class="grid">
        <button :disabled="busy" @click="submit('不会')">不会</button
        ><button :disabled="busy" @click="submit('跳过')">跳过</button>
      </div>
      <button :disabled="busy" @click="pause">暂停测试</button>
      <small
        >每次提交保存断点。暂停保存当前输入并停止计时。全部提交后统一复核，测试不改
        FSRS。</small
      >
    </section>
    <template v-else>
      <section v-if="pending">
        <h2>
          {{ pending.kind }} · 已完成 {{ pending.answers.length }} /
          {{ pending.questions.length }}
        </h2>
        <button class="primary" @click="resume">继续测试</button>
      </section>
      <section v-else>
        <template v-if="slot">
          <h2>{{ slot.kind }} · {{ slot.date }}</h2>
          <p>
            {{ labels[slot.book + 1] }} · 最多 {{ size(upcomingCounts) }} 题 ·
            约 {{ Math.ceil(size(upcomingCounts) * 0.25) }} 分钟
          </p>
          <small
            >按每题 15
            秒估算，题库不足时缩减。基线含未学词，周期测试仅测学过的方向。</small
          >
          <template v-if="slot.date <= today">
            <button class="primary" :disabled="busy" @click="scheduled">
              开始{{ slot.kind }}测试
            </button>
            <div class="grid">
              <button
                @click="
                  update((p) => {
                    p.snooze = { ...slot!, until: moveDay(today, 1) };
                  })
                "
              >
                延期一天
              </button>
              <button @click="update((p) => consume(p, slot!, today))">
                跳过本期
              </button>
            </div></template
          >
        </template>
        <small v-else>可启动学习周期或直接自测，不会阻断日常学习。</small>
      </section>
      <details :open="!plan">
        <summary>测试计划与题量</summary>
        <label
          ><input
            type="checkbox"
            v-model="settings.enabled"
          />启用周期测试</label
        >
        <label
          >阶段词单<select v-model.number="settings.book">
            <option
              v-for="(v, n) in labels.slice(0, -1)"
              :key="n"
              :value="n - 1"
            >
              {{ v }}
            </option>
          </select></label
        >
        <div class="grid">
          <label
            >周测间隔（天）<input
              type="number"
              v-model.number="settings.weekly" /></label
          ><label
            >综合间隔（天）<input type="number" v-model.number="settings.full"
          /></label>
        </div>
        <p v-if="plan">起始 {{ plan.start }}</p>
        <div class="counts">
          <b>方向</b><b>周测 / 基线</b><b>综合</b>
          <template v-for="m in directions" :key="m"
            ><span>{{ modes[m] }}</span
            ><input
              type="number"
              :aria-label="'周测' + modes[m]"
              v-model.number="settings.weeklyCounts[m]" /><input
              type="number"
              :aria-label="'综合' + modes[m]"
              v-model.number="settings.fullCounts[m]"
          /></template>
        </div>
        <button class="primary" :disabled="busy" @click="configure">
          {{ plan ? "保存测试计划" : "启动学习周期" }}
        </button>
      </details>
      <section v-if="!pending">
        <h2>重点复测</h2>
        <template v-if="plan?.focus.length">
          <button :disabled="busy" @click="focused()">
            重点复测 · {{ plan.focus.length }} 项
          </button>
          <details>
            <summary>按已收藏方向复测</summary>
            <template v-for="m in directions" :key="m"
              ><button
                v-if="plan.focus.some((q) => q.mode === m)"
                :disabled="busy"
                @click="focused(plan.focus.filter((q) => q.mode === m))"
              >
                {{ modes[m] }} ·
                {{ plan.focus.filter((q) => q.mode === m).length }} 项
              </button></template
            >
          </details></template
        >
        <details>
          <summary>批量加入外部错词</summary>
          <label
            >复测方向<select v-model="direction">
              <option v-for="m in directions.slice(0, 4)" :key="m" :value="m">
                {{ modes[m] }}
              </option>
            </select></label
          >
          <label
            >外部错词<textarea
              v-model="pasted"
              placeholder="每行一个日语单词或假名"
              rows="5"
              maxlength="30000"
            ></textarea>
          </label>
          <button :disabled="busy || !pasted.trim()" @click="previewWords">
            匹配已有词条
          </button>
          <template v-if="matches.length">
            <small
              >仅匹配个人和共用词条。多义词请手动选择，每次最多 500 项。</small
            >
            <article
              v-for="line in matches.filter(
                (r) => r.options.length && !r.unsupported,
              )"
              :key="line.text"
            >
              <label
                >{{ line.text }} ·
                {{ line.options.length > 1 ? "多个候选，请选择" : "唯一匹配" }}
                <select v-model="line.selected">
                  <option value="">不加入</option>
                  <option
                    v-for="i in line.options"
                    :value="i.id"
                    :key="i.id"
                    :disabled="!supported(i, direction)"
                  >
                    {{ i.word }}（{{ i.reading }}） · {{ i.meaning
                    }}{{ supported(i, direction) ? "" : " · 不支持" }}
                  </option>
                </select></label
              >
            </article>
            <p v-if="matches.some((r) => !r.options.length)">
              未匹配 ·
              {{
                matches
                  .filter((r) => !r.options.length)
                  .map((r) => r.text)
                  .join("、")
              }}
            </p>
            <p v-if="matches.some((r) => r.unsupported)">
              不支持该方向 ·
              {{
                matches
                  .filter((r) => r.unsupported)
                  .map((r) => r.text)
                  .join("、")
              }}
            </p>
            <p>选中 {{ chosen.length }} 项 · {{ modes[direction] }}</p>
            <button
              :disabled="busy || !chosen.length || chosen.length > 500"
              @click="applyWords(false)"
            >
              确认加入重点复测
            </button>
            <button
              :disabled="busy || !chosen.length || chosen.length > 500"
              @click="applyWords(true)"
            >
              确认并只练本批
            </button>
            <p role="status">{{ receipt }}</p></template
          >
        </details>
      </section>
      <section v-if="!pending">
        <h2>自定义测试</h2>
        <label
          >取样词单<select v-model.number="book">
            <option v-for="(v, n) in labels" :key="n" :value="n - 1">
              {{ v }}
            </option>
          </select></label
        >
        <label
          >取样范围<select v-model="scope">
            <option>摸底</option>
            <option>已学</option>
          </select></label
        >
        <small
          >摸底含未学项。共用词单的句子题取自基础常用句。各方向填 0
          可关闭。</small
        >
        <div class="grid">
          <label v-for="m in directions" :key="m"
            >{{ modes[m] }}题数<input
              type="number"
              v-model.number="counts[m]"
              min="0"
              max="500"
          /></label>
        </div>
        <button class="primary" :disabled="busy" @click="manual()">
          开始自测
        </button>
        <button :disabled="busy" @click="manual(true)">
          专项 · 同方向忘记至少两次
        </button>
      </section>
      <section>
        <h2>测试历史 · {{ previous.length }}</h2>
        <button v-for="t in previous" :key="t.id" @click="selected = t.id">
          {{ day(t.completedAt!, state.timezone) }} · {{ t.kind }} ·
          {{ t.answers.length }} 题 · {{ percent(results(t.answers).accuracy) }}
        </button>
      </section>
      <section v-if="shown">
        <h2>结果复核 · {{ shown.kind }}</h2>
        <p v-if="shown.questions.length < size(shown.requested)">
          计划 {{ size(shown.requested) }} 题，可用
          {{ shown.questions.length }} 题。未抽到的题目不计成绩。
        </p>
        <div v-for="m in directions" :key="m">
          <small v-if="shown.requested[m]"
            >{{ modes[m] }} · 实抽
            {{ shown.questions.filter((q) => q.mode === m).length }} /
            {{ shown.requested[m] }} ·
            {{
              percent(
                results(
                  shown.answers.filter(
                    (_, n) => shown!.questions[n]?.mode === m,
                  ),
                ).accuracy,
              )
            }}</small
          >
        </div>
        <small
          >正确率只计完全正确，跳过和待核不进分母。输入耗时包含打字。可人工改判同义答案。</small
        >
        <template v-for="b in buckets" :key="b"
          ><p v-if="shown.questions.some((q) => q.bucket === b)">
            {{ b }} ·
            {{ shown.questions.filter((q) => q.bucket === b).length }} 题 ·
            {{
              percent(
                results(
                  shown.answers.filter(
                    (_, n) => shown!.questions[n]?.bucket === b,
                  ),
                ).accuracy,
              )
            }}
          </p></template
        >
        <details v-for="(q, n) in shown.questions" :key="q.id">
          <summary>
            {{ n + 1 }} · {{ shown.answers[n]!.result }} · {{ q.word }}
          </summary>
          <p>{{ q.reading }} · {{ q.meaning }}</p>
          <p>
            参考 {{ expected(q) }} · 作答
            {{ shown.answers[n]!.input ?? "未输入" }}
          </p>
          <select
            :value="shown.answers[n]!.result"
            aria-label="人工判定"
            @change="judge(shown, n, $event)"
          >
            <option v-for="v in verdicts" :key="v">{{ v }}</option>
          </select>
          <button @click="toggleFocus(q)">
            {{
              plan?.focus.some(
                (i) => i.entryId === q.entryId && i.mode === q.mode,
              )
                ? "移出重点"
                : "加入重点复测"
            }}
          </button>
        </details>
      </section>
      <details>
        <summary>外部成绩 · {{ plan?.external.length ?? 0 }}</summary>
        <label>项目<input v-model="label" maxlength="100" /></label
        ><label
          >百分制成绩<input
            type="number"
            min="0"
            max="100"
            v-model.number="score"
        /></label>
        <button
          :disabled="!label.trim() || score === undefined"
          @click="
            update((p) =>
              p.external.push({
                id: newId(),
                date: today,
                label: label.trim(),
                percent: score!,
              }),
            )
          "
        >
          保存外部成绩
        </button>
        <p v-for="row in plan?.external" :key="row.id">
          {{ row.date }} {{ row.label }} · {{ row.percent }}
        </p>
      </details>
    </template>
  </div>
</template>
<style scoped>
.stage,
.stage section,
.stage details[open] {
  display: grid;
  gap: 12px;
  min-width: 0;
}
.stage .counts {
  display: grid;
  grid-template-columns: 1.1fr 1fr 1fr;
  gap: 8px;
  align-items: center;
}
.stage input,
.stage select {
  min-width: 0;
  width: 100%;
}
.stage input[type="checkbox"] {
  width: auto;
}
.stage p,
.stage h2 {
  overflow-wrap: anywhere;
}
</style>
