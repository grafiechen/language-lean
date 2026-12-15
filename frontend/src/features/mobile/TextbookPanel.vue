<script setup lang="ts">
import { computed, ref } from "vue";
import { chapter, progress, stamp, type MaterialEvent } from "./textbook";
const props = defineProps<{
  events: MaterialEvent[];
  today: string;
  busy: boolean;
  save: (e: MaterialEvent) => Promise<boolean>;
}>();
const sources = [
  "基础核心语法10讲",
  "大家的日语 初级1",
  "大家的日语 初级2",
  "会话超迷你短句200",
];
const book = ref(""),
  title = ref(""),
  point = ref(""),
  example = ref(""),
  level = ref<"N1" | "N2" | "N3" | "N4" | "N5">("N3");
const printed = ref<number | string>(""),
  pdf = ref<number | string>(""),
  selected = ref(""),
  editing = ref(false),
  message = ref("");
const date = ref(props.today),
  minutes = ref<number | string>(""),
  completed = ref(false),
  prompt = ref(""),
  reference = ref("");
const stage = ref<7 | 28>(),
  response = ref(""),
  shown = ref(false);
const chapters = computed(() =>
  props.events.filter((e) => e.type === "chapter"),
);
const current = computed(() =>
  chapters.value.find((e) => e.eventId === selected.value),
);
const summary = computed(() => progress(props.events, selected.value));
const question = computed(() => summary.value.unused[0]);
function reset() {
  message.value = "";
  editing.value = false;
  selected.value = "";
  stage.value = undefined;
  response.value =
    prompt.value =
    reference.value =
    title.value =
    point.value =
    example.value =
      "";
  minutes.value = printed.value = pdf.value = "";
  completed.value = shown.value = false;
  date.value = props.today;
}
async function add() {
  const parsed = chapter.safeParse({
    ...stamp(),
    type: "chapter",
    book: book.value,
    title: title.value,
    point: point.value,
    level: level.value,
    example: example.value,
    printed: printed.value === "" ? null : printed.value,
    pdf: pdf.value === "" ? null : pdf.value,
  });
  if (!parsed.success) {
    message.value = "请填写来源、章节、知识点。页码需为正整数或留空";
    return;
  }
  if (
    chapters.value.some(
      (e) =>
        e.book === parsed.data.book &&
        e.title === parsed.data.title &&
        e.point === parsed.data.point,
    )
  ) {
    message.value = "已有相同章节和知识点";
    return;
  }
  if (await props.save(parsed.data)) {
    reset();
    selected.value = parsed.data.eventId;
  }
}
async function log() {
  if (
    !date.value ||
    date.value > props.today ||
    !Number.isInteger(minutes.value) ||
    +minutes.value < 1 ||
    +minutes.value > 1440
  ) {
    message.value = "请核对日期和实际分钟数（1–1440）";
    return;
  }
  if (
    await props.save({
      ...stamp(),
      chapterId: selected.value,
      type: "manual",
      date: date.value,
      minutes: +minutes.value,
      completed: completed.value,
    })
  ) {
    message.value = "已记录实际学习，不计入 FSRS";
    minutes.value = "";
    completed.value = false;
  }
}
async function addQuestion() {
  if (
    await props.save({
      ...stamp(),
      chapterId: selected.value,
      type: "question",
      prompt: prompt.value,
      reference: reference.value,
    })
  ) {
    prompt.value = reference.value = "";
    message.value = "已加入本章复测题库";
  }
}
async function score(rating: number) {
  if (!question.value || !stage.value || !shown.value) return;
  if (
    await props.save({
      ...stamp(),
      type: "check",
      chapterId: selected.value,
      questionId: question.value.eventId,
      stage: stage.value,
      response: response.value,
      rating,
    })
  ) {
    stage.value = undefined;
    response.value = "";
    shown.value = false;
    message.value = "已保存独立复测结果";
  }
}
const grades = ["忘记", "困难", "记得", "简单"];
</script>
<template>
  <div class="course">
    <p v-if="message" role="status">{{ message }}</p>
    <template v-if="editing">
      <label>教材名称<input maxlength="160" v-model="book" /></label>
      <label>章节<input maxlength="160" v-model="title" /></label>
      <label>知识点<input maxlength="160" v-model="point" /></label>
      <label
        >难度<select v-model="level">
          <option v-for="n in 5" :key="n">N{{ n }}</option>
        </select></label
      >
      <div class="grid">
        <label
          >印刷页<input
            type="number"
            v-model.number="printed"
            placeholder="未核实" /></label
        ><label
          >PDF 页<input type="number" v-model.number="pdf" placeholder="未核实"
        /></label>
      </div>
      <label
        >关联例句（可选）<textarea v-model="example" maxlength="1500" />
      </label>
      <button class="primary" :disabled="busy" @click="add">保存章节</button>
    </template>
    <template v-else-if="current">
      <section>
        <small>{{ current.book }} · {{ current.level }}</small>
        <h2>{{ current.title }} · {{ current.point }}</h2>
        <small
          >印刷页 {{ current.printed ?? "未核实" }} · PDF 页
          {{ current.pdf ?? "未核实" }}</small
        >
        <p lang="ja">{{ current.example }}</p>
        <b
          >{{
            summary.first
              ? "已完成"
              : summary.manual.length
                ? "学习中"
                : "未报告"
          }}
          · {{ summary.minutes }} 分钟</b
        >
      </section>
      <template v-if="stage && question">
        <section>
          <small>第 {{ stage }} 天 · {{ current.level }}</small>
          <h2>{{ question.prompt }}</h2>
          <textarea
            v-model="response"
            :disabled="shown"
            maxlength="1500"
            placeholder="独立作答"
          />
          <button
            v-if="!shown"
            :disabled="!response.trim()"
            @click="shown = true"
          >
            查看参考答案
          </button>
          <template v-else
            ><p>{{ question.reference }}</p>
            <button
              v-for="(label, n) in grades"
              :key="label"
              :disabled="busy"
              @click="score(n + 1)"
            >
              {{ label }}
            </button></template
          >
        </section>
      </template>
      <template v-else>
        <section>
          <h2>实际学习 · 手动记录</h2>
          <label
            >学习日期<input type="date" v-model="date" :max="today"
          /></label>
          <label
            >实际分钟数<input
              type="number"
              min="1"
              max="1440"
              v-model.number="minutes"
          /></label>
          <button :aria-pressed="completed" @click="completed = !completed">
            {{ completed ? "本次完成章节" : "标记本次完成章节" }}
          </button>
          <button class="primary" :disabled="busy || !minutes" @click="log">
            记录学习
          </button>
          <small v-for="row in summary.manual" :key="row.eventId"
            >{{ row.date }} · {{ row.minutes }} 分钟 ·
            {{ row.completed ? "完成" : "学习中" }}</small
          >
        </section>
        <section v-for="t in summary.tests" :key="t.stage">
          <h2>{{ t.stage === 7 ? "每周小测" : "28 天复测" }}</h2>
          <small>{{ t.due || "记录完成后安排" }} · {{ current.level }}</small>
          <template v-if="t.result"
            ><b>{{ grades[t.result.rating - 1] }}</b>
            <p>
              {{
                summary.questions.find(
                  (q) => q.eventId === t.result?.questionId,
                )?.prompt
              }}
              · {{ t.result.response }}
            </p></template
          >
          <template v-else-if="t.due && t.due <= today"
            ><button
              v-if="question"
              @click="
                stage = t.stage;
                message = '';
              "
            >
              开始第 {{ t.stage }} 天测验</button
            ><small v-else>请补充同难度的新题</small></template
          >
        </section>
        <details>
          <summary>添加复测题 · 剩余 {{ summary.unused.length }} 题</summary>
          <small
            >请按本章
            {{ current.level }} 难度准备不同题目，每道题只用一次。</small
          >
          <label>新题题面<textarea v-model="prompt" maxlength="1500" /></label>
          <label
            >参考答案<textarea v-model="reference" maxlength="1500" />
          </label>
          <button
            :disabled="busy || !prompt.trim() || !reference.trim()"
            @click="addQuestion"
          >
            保存新题
          </button>
        </details>
      </template></template
    >
    <template v-else>
      <small>仅记录合法来源。目录不代表已学，未核实的页码请留空。</small>
      <button
        v-for="b in new Set([...sources, ...chapters.map((c) => c.book)])"
        :key="b"
        class="row"
        @click="
          book = b;
          editing = true;
        "
      >
        <b>{{ b }}</b
        ><small
          >添加章节 · 已登记
          {{ chapters.filter((c) => c.book === b).length }} 项</small
        >
      </button>
      <button
        @click="
          book = '';
          editing = true;
        "
      >
        新增其他来源
      </button>
      <h2>教材目录</h2>
      <button
        class="row"
        v-for="c in chapters"
        :key="c.eventId"
        @click="selected = c.eventId"
      >
        <b>{{ c.title }} · {{ c.point }}</b
        ><small
          >{{ c.book }} · {{ progress(events, c.eventId).minutes }} 分钟</small
        >
      </button>
    </template>
    <button v-if="current || editing" :disabled="busy" @click="reset">
      返回教材目录
    </button>
  </div>
</template>
