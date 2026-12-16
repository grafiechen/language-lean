<script setup lang="ts">
import { onMounted, ref, onBeforeUnmount, computed, watch } from "vue";
import type { AccountScope } from "../../core/reviews";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import {
  weakTopic,
  togglePractice,
  storePractice,
  savedPractice,
  removePractice,
  type PracticeEntry,
} from "./practiceArchive";
import type { Study } from "./study";
import ScenePractice, { type Line } from "./ScenePractice.vue";
const props = defineProps<{ scope: AccountScope; study: Study }>();
import { getJson, postJson, ApiError } from "../../shared/api";
import type { Exercise } from "./courses";
type Info = {
  enabled: boolean;
  model: string;
  reserve: number;
  today: { calls: number; usd: number };
  month: { calls: number; usd: number };
  daily: number;
  monthly: number;
};
type Feedback = {
  verdict: string;
  corrected: string;
  natural: string;
  kana: string;
  translation: string;
  errorType: string;
  grammar: string;
  explanation: string;
  retest: string;
};
type Result = {
  content: Feedback & { questions?: string[] };
  usd: number;
  input: number;
  output: number;
};
const emit = defineEmits<{
  review: [rows: Line[]];
  practice: [name: string, items: Exercise[]];
  local: [];
  download: [value: unknown, name: string];
}>();
const info = ref<Info>(),
  busy = ref(false),
  topic = ref("N3 助词填空"),
  questions = ref<string[]>([]),
  index = ref(0),
  answer = ref(""),
  feedback = ref<Feedback>(),
  message = ref(""),
  consent = ref(false);
const history = ref<
  {
    id: string;
    topic: string;
    answer: string;
    result: Result;
    model: string;
    at: string;
  }[]
>([]);
const path = "/api/v1/practice";
const archive = ref<PracticeEntry[]>([]),
  saving = ref(false),
  notice = ref("");
const scene = ref(""),
  prompt = ref(""),
  original = ref(""),
  correction = ref(""),
  reading = ref(""),
  note = ref("");
const weak = computed(() => weakTopic(props.study));
const find = ref(""),
  archived = ref(false),
  onlyStars = ref(false),
  opposite = ref(""),
  uncertain = ref(false);
const editing = ref<PracticeEntry>(),
  editedLines = ref<Line[]>([]);
const visibleEntries = computed(() =>
  archive.value.filter(
    (e) =>
      !!e.archived === archived.value &&
      (!onlyStars.value || e.favorite) &&
      e.title.toLowerCase().includes(find.value.toLowerCase().trim()),
  ),
);
async function toggle(entry: PracticeEntry, flag: "archived" | "favorite") {
  try {
    await togglePractice(db, props.scope, entry.eventId, flag);
    await reloadArchive();
  } catch {
    notice.value = "未能更新记录，请刷新";
  }
}
function revise(entry: PracticeEntry) {
  editing.value = entry;
  editedLines.value = JSON.parse(entry.content).lines;
}
async function saveRevision() {
  const prior = editing.value;
  if (!prior || saving.value) return;
  if (editedLines.value.some((l) => !l.word.trim())) {
    notice.value = "请补充日语原文";
    return;
  }
  saving.value = true;
  try {
    const original = JSON.parse(prior.content);
    const version = (prior.version ?? 1) + 1;
    await storePractice(db, props.scope, {
      kind: "scene",
      parent: prior.eventId,
      version,
      eventId: crypto.randomUUID(),
      title: prior.title,
      at: new Date().toISOString(),
      content: JSON.stringify({ ...original, lines: editedLines.value }),
    });
    editing.value = undefined;
    notice.value = "新版本已保存，原记录保留";
    await reloadArchive();
  } catch {
    notice.value = "版本保存失败，修改已保留";
  } finally {
    saving.value = false;
  }
}
watch([topic, answer], () => {
  consent.value = false;
});
async function reloadArchive() {
  try {
    archive.value = await savedPractice(db, props.scope);
  } catch {
    notice.value = "无法读取本机记录";
  }
}
onMounted(reloadArchive);
/** 手工复盘和模型反馈均需主动保存，归档不改变 FSRS。 */
async function keep(manual: boolean) {
  if (saving.value) return;
  saving.value = true;
  try {
    const title = manual ? scene.value.trim() : topic.value;
    const content = manual
      ? JSON.stringify({
          prompt: prompt.value.trim(),
          original: original.value.trim(),
          opposite: opposite.value.trim(),
          uncertain: uncertain.value || !opposite.value.trim(),
          correction: correction.value.trim(),
          reading: reading.value.trim(),
          note: note.value.trim(),
        })
      : JSON.stringify(history.value);
    if (
      manual &&
      (!title || !prompt.value.trim() || !correction.value.trim())
    ) {
      notice.value = "请补充场景、中文提示和日语表达";
      return;
    }
    if (archive.value.some((r) => r.title === title && r.content === content)) {
      notice.value = "该记录已保存";
      return;
    }
    await storePractice(db, props.scope, {
      kind: manual ? "manual" : "ai",
      title,
      content,
      eventId: crypto.randomUUID(),
      at: new Date().toISOString(),
    });
    notice.value = "已保存个人复盘";
    await reloadArchive();
  } catch {
    notice.value = "本机保存失败，输入已保留";
  } finally {
    saving.value = false;
  }
}
async function discard(entry: PracticeEntry) {
  if (!confirm("删除这份本机复盘？已加入词书的内容不受影响。")) return;
  try {
    await removePractice(db, props.scope, entry.eventId);
    await reloadArchive();
    notice.value = "已删除本机复盘";
  } catch {
    notice.value = "删除失败";
  }
}
function practice(entry: PracticeEntry) {
  const r = JSON.parse(entry.content);
  emit("practice", "个人复盘", [
    { prompt: r.prompt, answer: r.correction, reading: r.reading, example: "" },
  ]);
}
function describe(entry: PracticeEntry) {
  const r = JSON.parse(entry.content);
  if (entry.kind === "scene")
    return [
      r.topic,
      ...r.turns,
      ...(r.assessment??[]),
      ...r.lines.map((line: Record<string, string>) =>
        [line.word, line.reading, line.meaning, line.notes, line.segmentation]
          .filter(Boolean)
          .join(" · "),
      ),
    ].join("\n");
  return entry.kind === "manual"
    ? [
        r.uncertain ? "对方原话不确定" : "",
        r.opposite && "对方：" + r.opposite,
        r.prompt,
        r.original && "实际回答：" + r.original,
        "目标表达：" + r.correction,
        r.reading,
        r.note,
      ]
        .filter(Boolean)
        .join("\n")
    : r
        .map((e: { topic: string; answer: string; result: Result }) =>
          [
            e.topic,
            e.answer,
            e.result.content.questions?.join("\n"),
            e.result.content.natural,
            e.result.content.explanation,
          ]
            .filter(Boolean)
            .join("\n"),
        )
        .join("\n\n");
}
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
});
async function refresh() {
  try {
    info.value = await getJson<Info>(path);
  } catch {
    message.value = "无法读取服务状态，请联网重试";
  }
}
onMounted(refresh);
function clear() {
  questions.value = [];
  index.value = 0;
  feedback.value = undefined;
  answer.value = "";
  consent.value = false;
}
async function send(grade: boolean) {
  if (!navigator.onLine) {
    message.value = "已离线，未发送";
    return;
  }
  if (!info.value?.enabled || busy.value || !consent.value) return;
  const data = {
    id: crypto.randomUUID(),
    topic: grade ? questions.value[index.value]! : topic.value.trim(),
    answer: grade ? answer.value.trim() : "",
    confirmed: true,
  };
  busy.value = true;
  consent.value = false;
  message.value = "";
  try {
    const result = await postJson<Result>(path, data);
    if (disposed) return;
    if (grade) feedback.value = result.content;
    else {
      clear();
      questions.value = result.content.questions!;
    }
    history.value.push({
      ...data,
      result,
      model: info.value.model,
      at: new Date().toISOString(),
    });
    message.value =
      "本次估算 $" +
      result.usd +
      " · 输入 " +
      result.input +
      " / 输出 " +
      result.output +
      " tokens";
  } catch (e) {
    message.value =
      e instanceof ApiError && e.status === 429
        ? "预算或次数不足，未继续调用"
        : e instanceof ApiError && e.status === 409
          ? "已有请求或已提交，请勿重复操作"
          : "未取得有效结果，输入已保留。可能已计费，请先核对用量。";
  } finally {
    if (!disposed) await refresh();
    busy.value = false;
  }
}
</script>
<template>
  <div class="course">
    <section>
      <h2>个人场景复盘</h2>
      <small
        >无需 AI。只保存在本机当前账号，确认加入词书后才会同步练习内容。</small
      >
      <details>
        <summary>记录一次对话</summary>
        <label>场景名称<input maxlength="100" v-model="scene" /></label>
        <label
          >对方原话（可选）<textarea maxlength="1000" v-model="opposite" />
        </label>
        <label><input type="checkbox" v-model="uncertain" />原话不确定</label>
        <label>中文提示<textarea maxlength="1000" v-model="prompt" /></label>
        <label
          >当时的回答（可选）<textarea maxlength="1000" v-model="original" />
        </label>
        <label
          >想练习的日语表达<textarea maxlength="1000" v-model="correction" />
        </label>
        <label>读音（可选）<input maxlength="1000" v-model="reading" /></label>
        <label
          >个人备注（可选）<textarea maxlength="1000" v-model="note" />
        </label>
        <button :disabled="saving" @click="keep(true)">保存个人复盘</button>
      </details>
      <small role="status">{{ notice }}</small>
      <div v-if="archive.length">
        <input v-model="find" placeholder="搜索场景或主题" />
        <button :aria-pressed="onlyStars" @click="onlyStars = !onlyStars">
          {{ onlyStars ? "显示全部" : "只看收藏" }}
        </button>
        <button @click="archived = !archived">
          {{ archived ? "返回记录" : "查看归档" }}
        </button>
        <small v-if="!visibleEntries.length">没有匹配的记录</small>
      </div>
      <details v-for="entry in visibleEntries" :key="entry.eventId">
        <summary>
          {{ entry.title }} · {{ new Date(entry.at).toLocaleDateString() }}
          {{ entry.version ? "v" + entry.version : "" }}
          {{ entry.favorite ? "★" : "" }}
        </summary>
        <p style="white-space: pre-wrap">{{ describe(entry) }}</p>
        <button @click="toggle(entry, 'favorite')">
          {{ entry.favorite ? "取消收藏" : "收藏记录" }}
        </button>
        <button @click="toggle(entry, 'archived')">
          {{ entry.archived ? "恢复记录" : "归档记录" }}
        </button>
        <template v-if="entry.kind === 'scene'">
          <button @click="revise(entry)">编辑为新版本</button>
          <template v-if="editing?.eventId === entry.eventId">
            <div v-for="(line, n) in editedLines" :key="n">
              <label
                >日语表达<textarea
                  maxlength="500"
                  v-model="line.word"
                  :readonly="!!line.segmentation"
                />
              </label>
              <label
                >假名读音<textarea maxlength="500" v-model="line.reading" />
              </label>
              <label
                >译文<textarea maxlength="500" v-model="line.meaning" />
              </label>
              <label
                >用法说明<textarea maxlength="500" v-model="line.notes" />
              </label>
            </div>
            <button :disabled="saving" @click="saveRevision">另存新版本</button>
            <button @click="editing = undefined">放弃修改</button>
          </template>
        </template>
        <button v-if="entry.kind === 'manual'" @click="practice(entry)">
          确认加入词书并练习表达
        </button>
        <button
          v-if="entry.kind === 'scene'"
          @click="emit('review', JSON.parse(entry.content).lines)"
        >
          从场景预览加入句库
        </button>
        <button
          @click="
            emit(
              'download',
              {
                kind: entry.kind,
                title: entry.title,
                at: entry.at,
                content: JSON.parse(entry.content),
              },
              'practice-record',
            )
          "
        >
          导出个人复盘（含原文）
        </button>
        <button @click="discard(entry)">删除本机复盘</button>
      </details>
    </section>
    <section>
      <h2>AI 文字练习</h2>
      <small v-if="!info?.enabled">{{
        info ? "当前未开启或未授权，普通学习可照常使用" : "检查授权中…"
      }}</small>
      <template v-else
        ><b>{{ info.model }}</b
        ><small
          >今日 {{ info.today.calls }} 次 · 估算含预留 ${{ info.today.usd }} /
          ${{ info.daily }}<br />本月 {{ info.month.calls }} 次 · ${{
            info.month.usd
          }}
          / ${{ info.monthly }}</small
        ></template
      >
      <button :disabled="busy" @click="emit('local')">使用本地专项练习</button>
    </section>
    <template v-if="info?.enabled">
      <ScenePractice
        :scope="scope"
        :reserve="info.reserve"
        :model="info.model"
        :disabled="busy"
        @saved="reloadArchive"
        @refresh="refresh"
        @review="emit('review', $event)"
      />
      <section v-if="!questions.length">
        <button
          v-if="weak"
          :disabled="busy"
          @click="
            topic = weak;
            consent = false;
          "
        >
          用最近错题填写主题
        </button>
        <small v-if="weak"
          >最多选取五项。请先检查主题中的词句，确认调用才会发送。</small
        >
        <label
          >练习主题<textarea v-model="topic" :disabled="busy" maxlength="500" />
        </label>
      </section>
      <section v-else>
        <small>第 {{ index + 1 }} / {{ questions.length }} 题</small>
        <h2>{{ questions[index] }}</h2>
        <textarea
          v-model="answer"
          :disabled="busy || !!feedback"
          maxlength="800"
          placeholder="独立输入日语答案"
        />
        <template v-if="feedback">
          <b>{{ feedback.verdict }} · {{ feedback.errorType }}</b>
          <p>{{ feedback.corrected }}</p>
          <p>{{ feedback.natural }}</p>
          <small>{{ feedback.kana }}</small>
          <p>{{ feedback.translation }}</p>
          <p>{{ feedback.grammar }}</p>
          <p>{{ feedback.explanation }}</p>
          <button
            @click="
              emit('practice', 'AI 修订', [
                {
                  prompt: feedback.translation,
                  answer: feedback.natural,
                  reading: feedback.kana,
                  example: feedback.explanation,
                },
              ])
            "
          >
            确认加入私人词书并独立复习
          </button>
          <button
            @click="
              questions.splice(index, 1, feedback.retest);
              feedback = undefined;
              answer = '';
            "
          >
            独立复测
          </button>
          <button
            @click="
              feedback = undefined;
              answer = '';
            "
          >
            重新作答
          </button>
          <button
            v-if="index + 1 < questions.length"
            @click="
              index++;
              answer = '';
              feedback = undefined;
            "
          >
            下一题
          </button>
        </template>
        <button :disabled="busy" @click="clear">结束本组</button>
      </section>
      <template v-if="!feedback"
        ><small
          >仅发送题目或主题及本次作答给
          OpenAI。请勿输入身份信息、凭证或公司资料。每次单独确认。</small
        >
        <label class="consent"
          ><input
            type="checkbox"
            v-model="consent"
            :disabled="busy"
          />同意本次调用 · 预留 ${{ info.reserve }}</label
        >
        <button
          class="primary"
          :disabled="
            busy || !consent || !(questions.length ? answer : topic).trim()
          "
          @click="send(!!questions.length)"
        >
          {{ busy ? "等待结果…" : questions.length ? "提交批改" : "生成 5 题" }}
        </button></template
      >
    </template>
    <p role="status">{{ message }}</p>
    <template v-if="history.length"
      ><button :disabled="saving || busy" @click="keep(false)">
        保存本次 AI 练习到本机
      </button>
      <small>未保存的记录仅在此页保留，导出含原始答案和反馈。</small
      ><button
        @click="
          emit(
            'download',
            { schemaVersion: 'ai-text-1', history },
            'ai-practice',
          )
        "
      >
        导出本次练习</button
      ><button
        :disabled="busy"
        @click="
          clear();
          history = [];
          topic = '';
        "
      >
        清除本次内容
      </button></template
    >
  </div>
</template>
<style scoped>
.consent {
  display: flex;
  align-items: center;
}
.consent input {
  width: 22px;
  min-height: 24px;
}
</style>
