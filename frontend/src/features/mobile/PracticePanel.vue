<script setup lang="ts">
import { onMounted, ref, onBeforeUnmount } from "vue";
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
      <section v-if="!questions.length">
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
      ><small>记录仅在此页保留，导出含原始答案和反馈。</small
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
