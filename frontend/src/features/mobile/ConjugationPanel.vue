<script setup lang="ts">
import { computed, ref, watch, onUnmounted, onMounted } from "vue";
import { day, type Study } from "./study";
import { names } from "./foundation";
import {
  catalog,
  sources as rows,
  scope,
  start,
  advance,
  submit,
  formal,
  nextSlot,
  todayWork,
} from "./conjugation";
import {
  defaultConfig,
  settingsSchema,
  initial,
  type Training,
  type Attempt,
} from "./conjugationSchema";
import { formLabel, registerFeedback, kinds, table, type Kind } from "./inflection";
import { display, stats, trainingReport } from "./conjugationReport";
const props = defineProps<{
  state: Study;
  busy: boolean;
  now: number;
  save: (fn: (s: Study) => void) => Promise<boolean>;
}>();
const c = computed(() => props.state.conjugation ?? initial()),
  round = computed(() => c.value.session);
const current = computed(() => round.value?.questions[round.value.index]),
  latest = computed(() => c.value.events.at(-1));
const cfg = ref({ ...c.value.settings }),
  today = computed(() => day(new Date(props.now), props.state.timezone)),
  work = computed(() => todayWork(props.state, new Date(props.now))),
  slot = computed(() => nextSlot(props.state, today.value));
const input = ref(""),
  message = ref(""),
  search = ref("書く"),
  picked = ref(""),
  hidden = ref(false),
  correction = ref<Kind>("g");
const all = computed(() => catalog(props.state)),
  pool = computed(() => scope(all.value, cfg.value));
const titles = computed(() => [
  ...new Set(
    ["書く", "静か", "高い", "学生"].flatMap((w) => {
      const b = all.value.find((x) => x.word === w);
      return b ? table(b).map((f) => f.title) : [];
    }),
  ),
]);
const options = computed(() => {
  const known = new Map(all.value.map((i) => [i.id, i]));
  const base = [
    ...rows,
    ...props.state.items.filter(
      (i) =>
        i.kind === "word" &&
        !i.archived &&
        !rows.some((r) => r.sourceId === i.sourceId),
    ),
  ];
  return base
    .filter(
      (i) => i.word.includes(search.value) || i.reading.includes(search.value),
    )
    .sort(
      (a, b) =>
        Number(b.word === search.value) - Number(a.word === search.value),
    )
    .slice(0, 40)
    .map((i) => ({ ...i, entry: known.get(i.id) }));
});
const selected = computed(
  () => options.value.find((i) => i.id === picked.value) ?? options.value[0],
);
watch(
  selected,
  (x) => {
    correction.value = x?.entry?.kind ?? "g";
  },
  { immediate: true },
);
const practice: Training[] = [
  "每日",
  "专项",
  "混合",
  "错题",
  "迁移",
  "句子",
  "自定义测试",
];
const label: Record<string, string> = {
  每日: "开始每日训练",
  专项: "专项练习",
  混合: "随机混合",
  错题: "错题复习",
  迁移: "换词迁移",
  句子: "短句填空",
  自定义测试: "自定义测试",
};
const report = computed(() => trainingReport(props.state, () => true));
const stat = computed(() => report.value.conjugation_statistics);
const review = ref(""),
  answerRows = computed(() =>
    c.value.events.filter((e) => e.session_id === review.value),
  );
const list = computed(() =>
  [...report.value.conjugation_assessments].reverse(),
);
const panel = ref("训练");
const groups = computed(
  () =>
    [
      ["按词性", stat.value.pos],
      ["按类别", stat.value.kinds],
      ["按形式", stat.value.forms],
      ["按规则", stat.value.rules],
    ] as const,
);
const bands = computed(
  () =>
    [
      ["全部", stat.value.all],
      ["首次独立", stat.value.first],
      ["原题复测", stat.value.retest],
      ["换词迁移", stat.value.transfer],
    ] as const,
);
let since = performance.now(),
  spent = 0;
function tick() {
  const now = performance.now();
  if (!document.hidden) spent += now - since;
  since = now;
}
function visibility() {
  const now = performance.now();
  if (document.hidden) spent += now - since;
  since = now;
}
document.addEventListener("visibilitychange", visibility);
onUnmounted(() => document.removeEventListener("visibilitychange", visibility));
watch(
  () => current.value?.question_id,
  () => {
    input.value = "";
    spent = 0;
    since = performance.now();
  },
);
async function launch(mode: Training, allVerbs = false) {
  const v = settingsSchema.safeParse(
    allVerbs
      ? {
          ...defaultConfig,
          pos: "动词",
          minutes: cfg.value.minutes,
          count: cfg.value.count,
        }
      : cfg.value,
  );
  if (!v.success) {
    message.value = "请填写 1–120 分钟和 1–100 道题的整数";
    return;
  }
  review.value = "";
  message.value = "";
  const config =
    mode === "混合"
      ? { ...v.data, kind: "", pos: "", title: "", tail: "" }
      : v.data;
  if (await props.save((s) => start(s, mode, config))) {
    if (!allVerbs) cfg.value = { ...v.data };
    spent = 0;
    since = performance.now();
  }
}
async function answer(action: Parameters<typeof submit>[2]) {
  tick();
  const t = round.value!;
  if (await props.save((s) => submit(s, input.value, action, spent))) {
    if (!round.value) {
      review.value = t.id;
      panel.value = "记录";
    }
    input.value = "";
  }
}
async function next() {
  const id = round.value!.id;
  if ((await props.save((s) => advance(s.conjugation!))) && !round.value) {
    review.value = id;
    panel.value = "记录";
  }
}
async function correct() {
  const i = selected.value;
  if (!i) return;
  if (
    await props.save((s) => {
      const a = (s.conjugation ??= initial());
      a.overrides[i.id] = correction.value;
    })
  )
    message.value = "已仅为当前账号保存分类";
}
async function saveSettings() {
  const v = settingsSchema.safeParse(cfg.value);
  if (!v.success) {
    message.value = "请核对时长及题数范围";
    return;
  }
  if (
    await props.save((s) => {
      (s.conjugation ??= initial()).settings = v.data;
    })
  )
    message.value = "已保存训练范围与目标";
}
const question = ref<HTMLElement>();
const answerRow = ref<HTMLElement>();
let frame = 0;
// iOS 键盘通常只缩小 visualViewport，Ionic 的滚动容器仍然占满布局视口。
function fitQuestion() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    const card = question.value;
    const row = answerRow.value;
    if (!card) return;
    if (!row || !row.contains(document.activeElement)) {
      card.style.removeProperty("margin-bottom");
      return;
    }
    const scroll = card.closest("ion-content")?.shadowRoot?.querySelector(".inner-scroll");
    if (!scroll) return;
    const viewport = window.visualViewport;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const bounds = scroll.getBoundingClientRect();
    const visibleTop = Math.max(bounds.top, top) + 8;
    const visibleBottom = Math.min(bounds.bottom, bottom) - 12;
    card.style.marginBottom = Math.max(0, bounds.bottom - bottom) + "px";
    const start = card.getBoundingClientRect().top;
    const end = row.getBoundingClientRect().bottom;
    if (start < visibleTop || end > visibleBottom)
      scroll.scrollTop += Math.max(start - visibleTop, end - visibleBottom);
  });
}
onMounted(() => {
  window.visualViewport?.addEventListener("resize", fitQuestion);
  window.visualViewport?.addEventListener("scroll", fitQuestion);
});
onUnmounted(() => {
  cancelAnimationFrame(frame);
  window.visualViewport?.removeEventListener("resize", fitQuestion);
  window.visualViewport?.removeEventListener("scroll", fitQuestion);
});
function answerText(e: Attempt) {
  return (
    e.answers.join(" / ") +
    (e.short.length ? " · 口语 " + e.short.join(" / ") : "")
  );
}
</script>
<template>
  <section class="flexion question" v-if="round && current" ref="question">
    <div class="question-meta">
      <small>{{ round.mode }} · 第 {{ round.index + 1 }} / {{ round.questions.length }} 题</small>
      <small v-if="current.title !== '动词分类'">{{ current.category }}</small>
    </div>
    <div class="verb-line" lang="ja">
      <h2>{{ current.word }}</h2><span>{{ current.reading }}</span>
    </div>
    <p class="gloss">{{ current.meaning }}</p>
    <p v-if="current.prompt">{{ current.prompt }}</p>
    <strong class="target-form">{{ formLabel(current.title) }}</strong>
    <small v-if="current.title === '动词分类'">填写五段、一段、サ变或カ变</small>
    <small v-else>请写完整形式，汉字或假名均可。</small>
    <template v-if="!round.feedback">
      <div class="answer-row" ref="answerRow">
      <input
        v-model="input"
        aria-label="活用答案"
        maxlength="4000"
        autocomplete="off"
        autocorrect="off"
        placeholder="输入答案"
        enterkeyhint="done"
        @focus="fitQuestion"
        @keydown.enter.prevent="
          !$event.isComposing && !busy && input.trim() && answer('提交')
        "
      />
      <button
        class="primary"
        :disabled="busy || !input.trim()"
        @click="answer('提交')"
      >
        提交答案
      </button>
      </div>
      <div class="pairs">
        <button :disabled="busy" @click="answer('不会')">不会</button
        ><button :disabled="busy" @click="answer('跳过')">跳过</button>
        <button :disabled="busy || !input.trim()" @click="answer('待确认')">
          待确认
        </button>
        <button
          v-if="
            !formal(round.mode) && current.title !== '动词分类' && !round.hint
          "
          :disabled="busy"
          @click="
            save((s) => {
              s.conjugation!.session!.hint = true;
            })
          "
        >
          查看提示
        </button>
      </div>
      <p v-if="round.hint">{{ current.note }}</p>
      <small v-if="formal(round.mode)"
        >交卷后统一查看答案。离开后可继续本题。</small
      >
    </template>
    <template v-else-if="latest">
      <h3>{{ latest.result }}<template v-if="latest.variant"> · {{ latest.variant }}</template></h3>
      <p v-if="registerFeedback(latest)" class="register-feedback">{{ registerFeedback(latest) }}</p>
      <p>你的答案　{{ latest.user_answer || "未填写" }}</p>
      <p>参考　{{ answerText(latest) }}</p>
      <small>{{ current.note }}</small>
      <button :disabled="busy" @click="next">
        {{ round.index + 1 === round.questions.length ? "本轮总结" : "下一题" }}
      </button>
    </template>
  </section>
  <template v-else>
    <div class="flexion tabs">
      <button
        v-for="tab in ['训练', '规则', '记录']"
        :key="tab"
        :aria-pressed="panel === tab"
        @click="
          panel = tab;
          message = '';
        "
      >
        {{ tab }}
      </button>
    </div>
    <section class="flexion" v-if="panel === '训练'">
      <strong
        >今日 {{ work.count }} / {{ cfg.count }} 题 ·
        {{ Math.floor(work.ms / 60000) }} / {{ cfg.minutes }} 分钟</strong
      >
      <p>到期错题 {{ work.due }} · 规则复测 {{ work.rules }}</p>
      <button :disabled="busy" @click="launch('每日')">开始每日训练</button>
      <button :disabled="busy" @click="launch('专项', true)">
        动词全形态混练
      </button>
      <small
        >按题量随机抽取适用形式，含可能、被动、使役和使役被动的肯定、否定、过去与礼貌变化。此轮不沿用范围筛选。</small
      >
      <small
        >到期优先，穿插换词与随机抽查。只累计日常练习，不占新词额度。</small
      >
      <details>
        <summary>训练范围与目标 · {{ pool.length }} 个候选词</summary>
        <div class="pairs">
          <label
            >分钟<input
              type="number"
              v-model.number="cfg.minutes"
              min="1"
              max="120"
          /></label>
          <label
            >题量<input
              type="number"
              v-model.number="cfg.count"
              min="1"
              max="100"
          /></label>
          <label
            >词性<select v-model="cfg.pos">
              <option value="">全部</option>
              <option v-for="p in ['动词', '形容词', '名词']" :key="p">
                {{ p }}
              </option>
            </select></label
          >
          <label
            >活用类别<select v-model="cfg.kind">
              <option value="">全部</option>
              <option v-for="(v, k) in kinds" :value="k" :key="k">
                {{ v }}
              </option>
            </select></label
          >
          <label
            >五段词尾<select v-model="cfg.tail">
              <option value="">不限</option>
              <option v-for="x in 'うつるむぶぬくぐす'" :key="x">
                {{ x }}
              </option>
            </select></label
          >
          <label
            >参考等级<select v-model="cfg.level">
              <option value="">全部</option>
              <option>N5</option>
              <option>N4</option>
              <option>N3</option>
            </select></label
          >
        </div>
        <label
          >词单<select v-model="cfg.book">
            <option value="">全部</option>
            <option v-for="x in new Set([...names, ...state.decks])" :key="x">
              {{ x }}
            </option>
          </select></label
        >
        <label
          >活用形式<select v-model="cfg.title">
            <option value="">全部</option>
            <option v-for="x in titles" :key="x" :value="x">{{ formLabel(x) }}</option>
          </select></label
        >
        <label><input type="checkbox" v-model="cfg.learned" />已学词汇</label>
        <label
          ><input
            type="checkbox"
            v-model="cfg.exception"
          />特殊例外与易错词</label
        >
        <label
          ><input type="checkbox" v-model="cfg.weak" />有过错误的规则</label
        >
        <button :disabled="busy" @click="saveSettings">保存训练设置</button>
        <button @click="cfg = { ...defaultConfig }">恢复默认筛选</button>
      </details>
      <div class="pairs">
        <button
          v-for="m in practice.slice(1)"
          :key="m"
          :disabled="busy"
          @click="launch(m)"
        >
          {{ label[m] }}
        </button>
      </div>
      <small
        >随机混合仅本轮放开词性、类别、词尾和形式。换词迁移仅使用同规则下未练过的词。短句填空仅提供已校对的例句。</small
      >
    </section>
    <section class="flexion" v-if="panel === '训练' && slot">
      <strong>活用阶段测试 · {{ slot.kind }}</strong>
      <p>
        {{ slot.date }} ·
        {{ slot.kind === "周测" ? 20 : slot.kind === "综合" ? 30 : cfg.count }}
        题，按可用词量调整
      </p>
      <button
        v-if="slot.date <= today"
        :disabled="busy"
        @click="launch(slot.kind as Training)"
      >
        开始活用{{ slot.kind }}
      </button>
    </section>
    <section v-if="panel === '规则'" class="flexion">
      <details>
        <summary>活用接续速查</summary>
        <p>
          五段动词先查辞典分类。あ段接ない（う变わ），い段接ます，え段接ば或る表示条件或可能，お段接う表示意向。
        </p>
        <p>
          て形与た形同音便。う・つ・る变って，む・ぶ・ぬ变んで，く变いて，ぐ变いで，す变して。行く用行って、行った。
        </p>
        <p>
          五段あ段接れる、せる、せられる。使役被动可缩为される，す结尾只练完整形式。一段去る后接られる、させる、させられる。
        </p>
        <p>
          する的可能形为できる。来る按き、こ、く分别变化。形容词去い接く或かった，いい用よく、よかった。な形容词修饰名词接な，名词作谓语时接判断表达。
        </p>
      </details>
      <div class="pairs">
        <button
          v-for="w in [
            '帰る',
            '入る',
            '走る',
            '切る',
            '着る',
            '行く',
            'する',
            '来る',
            'ある',
            'いい',
            '静か',
            '学生',
          ]"
          :key="w"
          @click="
            search = w;
            picked = '';
          "
        >
          {{ w }}
        </button>
      </div>
      <label
        >例词或读音<input v-model="search" placeholder="例如 帰る"
      /></label>
      <select v-if="options.length" v-model="picked" aria-label="选择例词">
        <option value="">首个匹配</option>
        <option v-for="i in options" :key="i.id" :value="i.id">
          {{ i.word }} · {{ i.reading }} · {{ i.meaning }}
        </option>
      </select>
      <template v-if="selected">
        <p>
          {{ selected.word }} · {{ selected.reading }} · {{ selected.meaning }}
        </p>
        <small
          >当前分类　{{
            selected.entry ? kinds[selected.entry.kind] : "待确认"
          }}</small
        >
        <details>
          <summary>修正个人分类</summary>
          <select v-model="correction">
            <option v-for="(v, k) in kinds" :key="k" :value="k">
              {{ v }}
            </option></select
          ><button :disabled="busy" @click="correct">保存个人分类</button>
        </details>
        <template v-if="selected.entry">
          <p>
            {{ table(selected.entry)[0]?.note || "该表记与分类不符，请核对" }}
          </p>
          <button @click="hidden = !hidden">
            {{ hidden ? "显示答案" : "隐藏答案默写" }}
          </button>
          <article v-for="f in table(selected.entry)" :key="f.title">
            <small>{{ f.category }}</small><b>{{ formLabel(f.title) }}</b>
            <input v-if="hidden" :placeholder="formLabel(f.title)" autocomplete="off" />
            <details :open="!hidden">
              <summary>参考答案</summary>
              {{ f.answers.join(" / ") }}
              <p v-if="f.short.length">口语　{{ f.short.join(" / ") }}</p>
            </details>
          </article>
        </template></template
      >
      <p v-else>没有匹配词条</p>
    </section>
    <section v-if="panel === '记录'" class="flexion">
      <strong>活用记录</strong>
      <template v-if="answerRows.length"
        ><p>本轮 {{ display(stats(answerRows).all) }}</p>
        <article v-for="a in answerRows" :key="a.event_id">
          {{ a.word }} · {{ formLabel(a.title) }} · {{ a.result }}
          <small v-if="registerFeedback(a)">{{ registerFeedback(a) }}</small>
          <p>{{ a.user_answer || "未填写" }} → {{ answerText(a) }}</p>
          <small>{{ a.note }}</small>
        </article>
        <button @click="review = ''">收起本轮</button></template
      >
      <small
        >正确数 / 已评分数 · 少于 5 次或不足 2
        个词标记待验证。跳过和待确认不计分。</small
      >
      <p v-for="[title, m] in bands" :key="title">
        {{ title }}　{{ display(m) }}
      </p>
      <p>
        平均 {{ stat.all.mean_ms ?? "—" }} ms · 中位
        {{ stat.all.median_ms ?? "—" }} ms
      </p>
      <details v-for="[title, group] in groups" :key="title">
        <summary>{{ title }}</summary>
        <p v-for="m in group" :key="m.label">
          {{ title === "按形式" ? formLabel(m.label) : m.label }} · {{ display(m) }}
          {{ m.errors >= 2 ? " · 反复错误" : "" }}
        </p>
      </details>
      <details>
        <summary>历次作答</summary>
        <article
          v-for="e in [...c.events].reverse().slice(0, 100)"
          :key="e.event_id"
        >
          {{ e.word }} · {{ formLabel(e.title) }} · {{ e.result }}
          <p>{{ e.user_answer || "未填写" }} → {{ answerText(e) }}</p>
          <small>{{ e.practiced_at }}</small>
        </article>
      </details>
      <details>
        <summary>复测安排</summary>
        <article v-for="r in report.conjugation_rules" :key="r.rule_id">
          {{ r.rule_id }} · 第 {{ r.step }} 阶段<small>{{
            new Date(r.next_due_at!).toLocaleString("zh-CN", {
              timeZone: state.timezone,
            })
          }}</small>
        </article>
        <article
          v-for="r in report.conjugation_review_states"
          :key="r.question_id"
        >
          {{ c.events.find((e) => e.question_id === r.question_id)?.word }} ·
          {{ formLabel(c.events.find((e) => e.question_id === r.question_id)?.title ?? "")
          }}<small>{{
            new Date(r.next_due_at!).toLocaleString("zh-CN", {
              timeZone: state.timezone,
            })
          }}</small>
        </article>
      </details>
      <h3>阶段测试</h3>
      <button v-for="t in list" :key="t.id" @click="review = t.id">
        {{ t.mode }} · {{ t.finished_at.slice(0, 10) }} · {{ display(t.all)
        }}<small
          >已练 {{ display(t.practiced) }} · 未练 {{ display(t.unseen) }} ·
          {{
            t.delta === null
              ? "暂无可比测试"
              : "较上次变化 " + (100 * t.delta).toFixed(1) + " 个百分点"
          }}</small
        >
      </button>
    </section>
    <p v-if="message" role="status">{{ message }}</p>
  </template>
</template>
<style scoped>
.flexion {
  overflow-wrap: anywhere;
  min-width: 0;
}
.flexion label,
.flexion small,
.flexion summary,
.flexion article {
  display: block;
  margin: 0.7rem 0;
}
.flexion summary {
  cursor: pointer;
  font-weight: 600;
  padding: 0.5rem 0;
}
.flexion input:not([type="checkbox"]),
.flexion select {
  width: 100%;
  min-width: 0;
  max-width: 100%;
}
.flexion input[type="checkbox"] {
  width: auto;
}
.flexion.question {
  gap: 7px;
  padding: 12px;
}
.question small {
  margin: 0;
  font-size: 13px;
}
.question-meta, .verb-line {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 10px;
}
.question-meta {
  justify-content: space-between;
}
.verb-line h2 {
  font-size: 26px;
  line-height: 1.25;
}
.verb-line span, .question .gloss {
  color: var(--muted);
  line-height: 1.35;
}
.target-form {
  color: var(--blue);
  font-size: 19px;
  line-height: 1.35;
}
.question .register-feedback {
  color: var(--blue);
  font-weight: 600;
}
.answer-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 8px;
  margin: 4px 0;
}
.question button {
  min-height: 44px;
  padding: 8px 10px;
}
.question .pairs {
  gap: 6px;
}
@media (min-width: 374px) {
  .question .pairs {
    grid-template-columns: repeat(auto-fit, minmax(64px, 1fr));
  }
  .question .pairs button {
    padding-inline: 2px;
    font-size: 14px;
  }
}
.flexion article {
  border-top: 1px solid #8394aa55;
  padding-top: 0.65rem;
}
.tabs,
.pairs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}
.tabs {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.tabs button[aria-pressed="true"] {
  font-weight: 700;
  box-shadow: inset 0 -3px currentColor;
}
</style>
