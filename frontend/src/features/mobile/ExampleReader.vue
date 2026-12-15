<script setup lang="ts">
import { computed } from "vue";
import { examples, preferredExample, type ExamplePreferences } from "./clips";
import type { Item } from "./study";
const props = defineProps<{
  item: Item;
  preferences?: ExamplePreferences;
  ready: boolean;
  imported: boolean;
}>();
const emit = defineEmits<{ choose: [text: string]; play: [text: string] }>();
const rows = computed(() => examples(props.item));
const selected = computed(() =>
  preferredExample(props.item, props.preferences),
);
</script>
<template>
  <template v-if="selected">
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
    <small v-if="ready"
      >{{ imported ? "导入音频" : "系统日语朗读" }} ·
      可在设置中更换例句音源</small
    >
  </template>
</template>
