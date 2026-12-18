<script setup lang="ts">
import { exampleCredit, sample } from "./commonSentences";
import { computed } from "vue";
import { examples, preferredExample, type ExamplePreferences } from "./clips";
import type { Item } from "./study";
const props = defineProps<{
  item: Item;
  compact?: boolean;
  preferences?: ExamplePreferences;
  ready: boolean;
  audioLabel: string;
}>();
const emit = defineEmits<{ choose: [text: string]; play: [text: string] }>();
const rows = computed(() => examples(props.item));
const selected = computed(() =>
  preferredExample(props.item, props.preferences),
);
</script>
<template>
  <template v-if="selected">
    <p v-if="sample(item)" lang="ja">
      {{ selected }}
      <small class="example-kana" v-if="sample(item)?.kana">{{
        sample(item)?.kana
      }}</small>
    </p>
    <p v-if="sample(item)">{{ sample(item)?.zh }}</p>
    <label v-if="rows.length > 1"
      >常用例句
      <select
        :value="selected"
        @change="emit('choose', ($event.target as HTMLSelectElement).value)"
      >
        <option v-for="(text, n) in rows" :key="n" :value="text">
          {{ n + 1 }} · {{ text }}
        </option>
      </select>
    </label>
    <button :disabled="!ready" @click="emit('play', selected)">
      朗读例句 {{ rows.indexOf(selected) + 1 }}
    </button>
    <small v-if="ready && !compact"
      >{{ audioLabel }} · 可在设置中更换例句音源</small
    >
    <details v-if="exampleCredit(item)">
      <summary>例句来源</summary>
      <small style="overflow-wrap: anywhere">{{ exampleCredit(item) }}</small>
    </details>
  </template>
</template>
<style scoped>
.example-kana {
  display: block;
  margin-top: 4px;
  line-height: 1.5;
  color: var(--muted);
}
</style>
