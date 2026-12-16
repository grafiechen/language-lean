<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ApiError, postJson } from "../../shared/api";
import { learningDatabase as db } from "../../platform/web/reviewSync";
import type { AccountScope } from "../../core/reviews";
import type { AiSplit } from "./study";
import { storePractice } from "./practiceArchive";
export type Line = {
  aiSplit?: AiSplit;
  word: string;
  meaning: string;
  reading: string;
  notes: string;
  segmentation?: string;
};
const props = defineProps<{
  scope: AccountScope;
  reserve: number;
  model: string;
  disabled: boolean;
}>();
const emit = defineEmits<{ saved: []; refresh: []; review: [rows: Line[]] }>();
const action = ref<"scene" | "dialogue" | "split">("scene"),
  topic = ref(""),
  reply = ref(""),
  consent = ref(false),
  busy = ref(false),
  message = ref(""),
  lines = ref<Line[]>([]);
const turns = ref<string[]>([]);
const reviewing = ref(false);
const assessment = ref<string[]>([]);
const conversation = computed(() => [
  ...turns.value,
  ...(reply.value.trim() ? ["我：" + reply.value.trim()] : []),
]);
const transcript = computed(() => conversation.value.join("\n"));
const preview = computed(() =>
  reviewing.value
    ? topic.value.trim() + "\n" + transcript.value
    : action.value === "dialogue"
      ? [topic.value.trim(), ...turns.value.slice(-2), reply.value.trim()]
          .filter(Boolean)
          .join("\n")
      : topic.value.trim(),
);
watch([preview, action, reviewing], () => {
  consent.value = false;
});
function clear() {
  reviewing.value = false;
  assessment.value = [];
  lines.value = [];
  turns.value = [];
  reply.value = "";
  message.value = "";
  consent.value = false;
}
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
});
/** 每轮独立授权；只发送预览文本，不读取用户原始复盘或录音。 */
async function request() {
  const text = preview.value;
  if (
    !consent.value ||
    busy.value ||
    props.disabled ||
    !topic.value.trim() ||
    (reviewing.value
      ? transcript.value.length > 1600 ||
        !conversation.value.some((t) => t.startsWith("我："))
      : text.length > 500)
  )
    return;
  if (!navigator.onLine) {
    message.value = "离线未发送";
    return;
  }
  busy.value = true;
  consent.value = false;
  try {
    const { content, usd } = await postJson<{
      content: { lines?: Line[] } & Partial<AiSplit> & Record<string, unknown>;
      usd: number;
    }>("/api/v1/practice", {
      id: crypto.randomUUID(),
      topic: reviewing.value ? topic.value.trim() : text,
      action: reviewing.value ? "dialogueReview" : action.value,
      answer: reviewing.value ? transcript.value : "",
      confirmed: true,
    });
    if (disposed) return;
    if (reviewing.value) {
      const keys = [
        "verdict",
        "explanation",
        "errorType",
        "grammar",
        "corrected",
        "natural",
        "kana",
        "translation",
        "retest",
      ];
      if (
        keys.some(
          (k) => typeof content[k] !== "string" || !String(content[k]).trim(),
        )
      )
        throw Error();
      const labels = [
        "整体评价",
        "逐轮反馈",
        "错误类型",
        "语法",
        "修正",
        "自然表达",
        "假名",
        "译文",
        "独立复测",
      ];
      assessment.value = keys.map((k, n) => labels[n] + " · " + content[k]);
      turns.value = conversation.value;
      reply.value = "";
      reviewing.value = false;
      lines.value.push({
        word: String(content.natural),
        meaning: String(content.translation),
        reading: String(content.kana),
        notes: String(content.explanation),
      });
      message.value = "本次总评估算 $" + usd + "，可编辑自然表达后预览入库。";
      return;
    } else if (action.value === "split") {
      if (
        !content.parts ||
        !content.model ||
        !content.promptVersion ||
        content.parts.map((p) => p.text).join("") !== text ||
        content.parts.some((p) => text.slice(p.start, p.end) !== p.text)
      )
        throw Error();
      lines.value = [
        {
          word: text,
          meaning: "",
          reading: "",
          notes: "AI 拆分",
          aiSplit: {
            model: content.model,
            promptVersion: content.promptVersion,
            parts: content.parts,
          },
          segmentation: content.parts.map((p) => p.text).join("｜"),
        },
      ];
    } else {
      if (!content.lines?.length) throw Error();
      if (action.value === "dialogue") {
        if (reply.value.trim()) turns.value.push("我：" + reply.value.trim());
        turns.value.push("对方：" + content.lines[0]!.word);
        reply.value = "";
      }
      lines.value.push(...content.lines);
    }
    message.value = "估算 $" + usd + "，请核对日文和译文后再保存。";
  } catch (e) {
    message.value =
      e instanceof ApiError && e.status === 429
        ? "预算或次数不足"
        : "没有取得可用结果，请核对用量后重试。输入已保留。";
  } finally {
    busy.value = false;
    if (!disposed) emit("refresh");
  }
}
async function save() {
  busy.value = true;
  try {
    await storePractice(db, props.scope, {
      eventId: crypto.randomUUID(),
      at: new Date().toISOString(),
      kind: "scene",
      title: topic.value.trim().slice(0, 80),
      content: JSON.stringify({
        model: props.model,
        action: action.value,
        topic: topic.value,
        turns: turns.value,
        assessment: assessment.value,
        lines: lines.value,
      }),
    });
    emit("saved");
    message.value = "已保存在本机，可从复盘重新打开。";
  } catch {
    message.value = "保存失败，请检查本机空间";
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <details>
    <summary>场景表达、对话与句子拆分</summary>
    <label
      >任务类型<select v-model="action" :disabled="busy || !!lines.length">
        <option value="scene">场景表达 · 三句</option>
        <option value="dialogue">多轮对话与总评</option>
        <option value="split">原句拆分</option>
      </select></label
    >
    <label
      >{{ action === "split" ? "日语原句" : "场景、角色、目标和语体"
      }}<textarea
        v-model="topic"
        maxlength="500"
        :disabled="busy || !!lines.length"
      />
    </label>
    <p v-for="(t, i) in turns" :key="i">{{ t }}</p>
    <section v-if="assessment.length">
      <h2>对话总评</h2>
      <p v-for="row in assessment" :key="row">{{ row }}</p>
    </section>
    <template v-else-if="!lines.length || action === 'dialogue'">
      <label v-if="action === 'dialogue'"
        >我的回答<textarea v-model="reply" maxlength="300" :disabled="busy" />
      </label>
      <small
        >发送预览 ·
        {{
          reviewing
            ? "对话 " + transcript.length + " / 1600"
            : preview.length + " / 500"
        }}
        字。请删除身份、客户资料和凭据。</small
      >
      <p style="white-space: pre-wrap">{{ preview }}</p>
      <button
        v-if="action === 'dialogue' && turns.length"
        :disabled="busy"
        @click="reviewing = !reviewing"
      >
        {{ reviewing ? "继续对话" : "结束并预览总评" }}
      </button>
      <small v-if="reviewing"
        >发送全部对话。至少需要一次自己的回答，超长时请先保存场景。总评不会改变复习进度。</small
      >
      <label
        ><input
          type="checkbox"
          v-model="consent"
          :disabled="busy"
        />同意发送本轮文本 · 预留 ${{ reserve }}</label
      >
      <button
        :disabled="
          disabled ||
          busy ||
          !topic.trim() ||
          !consent ||
          (reviewing
            ? transcript.length > 1600 ||
              !conversation.some((t) => t.startsWith('我：'))
            : preview.length > 500 || (!!turns.length && !reply.trim()))
        "
        @click="request"
      >
        {{ reviewing ? "提交对话总评" : "发送本轮" }}
      </button>
    </template>
    <p role="status">{{ message }}</p>
    <section v-for="(line, i) in lines" :key="i">
      <small>AI 建议 {{ i + 1 }}</small>
      <template v-if="line.aiSplit">
        <small
          >{{ line.aiSplit.model }} · {{ line.aiSplit.promptVersion }}</small
        >
        <small v-for="part in line.aiSplit.parts" :key="part.start"
          >{{ part.text }} · {{ part.role }} · {{ part.difficulty }} [{{
            part.start
          }}, {{ part.end }})</small
        >
      </template>
      <label
        >表达<textarea
          v-model="line.word"
          :readonly="!!line.segmentation"
          maxlength="500"
        />
      </label>
      <label>完整假名<textarea v-model="line.reading" maxlength="500" /></label>
      <label>中文译文<textarea v-model="line.meaning" maxlength="500" /></label>
      <label>用法<textarea v-model="line.notes" maxlength="500" /></label>
      <label v-if="line.segmentation"
        >词块<textarea v-model="line.segmentation" maxlength="1000" />
      </label>
      <button :disabled="busy" @click="lines.splice(i, 1)">移除此句</button>
    </section>
    <template v-if="lines.length">
      <button :disabled="busy" @click="save">保存场景到本机</button>
      <button :disabled="busy" @click="emit('review', lines)">
        预览加入私人句库
      </button>
    </template>
    <button :disabled="busy" @click="clear">清空本轮建议</button>
  </details>
</template>
