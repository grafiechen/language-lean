<script setup lang="ts">
import { ref, computed } from "vue";

const scenes = [
  ["打招呼、自我介绍与家人", "1-8", "1-5", "S1 S2 A1 B1 C1"],
  ["饮食与外出吃饭", "9-15", "27-32", "S3 A6 B2"],
  ["家庭与住处", "16-22", "", "S4"],
  ["日常作息与近况", "23-27", "", "S5 B5"],
  ["休息日、外出与旅行", "28-32 44-50", "15-19", "S6 S9 A4 B4 C2"],
  ["城市、问路与交通", "33-38", "10-14", "S7 A3 C8"],
  ["购物与挑选用品", "39-43", "", "S8 B8 C6"],
  ["季节与天气", "", "6-9", "A2"],
  ["外国文化、庆祝与节庆", "", "20-26 47-53", "A5 A9 B9 C9"],
  ["出差与接待", "", "33-40", "A7"],
  ["健康", "", "41-46", "A8 C3"],
  ["兴趣与娱乐", "", "", "B3 B6 B7 C4 C7"],
  ["身边的新闻", "", "", "C5"],
];
const books: Record<string,string[]> = {
  S:["入门","starter_a"], A:["初级1","elementary1_a"],
  B:["中级1","intermediate1"], C:["中级2","intermediate2"]
};
const selected = ref(0);
const tasks = computed(() => ["A1","A2-1"].flatMap((level,i) =>
  scenes[selected.value][i+1].split(" ").filter(Boolean).flatMap(range => {
    const [start,end] = range.split("-").map(Number);
    return Array.from({length:end-start+1},(_,j)=>({level,n:start+j}));
  })
));
</script>
<template>
<details>
  <summary>场景听力 · まるごと</summary>
  <label>选择场景<select v-model="selected">
    <option v-for="([name],i) in scenes" :value="i" :key="name">{{ name }}</option>
  </select></label>
  <p v-if="tasks.length">YATTETTE · 打开任务页后点小喇叭，部分任务没有录音。</p>
  <a v-for="{level,n} in tasks" :key="level+n" target="_blank" rel="noopener noreferrer"
    :href="'https://words.marugotoweb.jp/cando_example.php?cd='+n+'&lang=zh&lv='+level">{{level}} 任务 {{n}}</a>
  <p>教材配套 · 在官网按主题编号找「再生」或「ダウンロード」。</p>
  <a v-for="code in scenes[selected][3].split(' ')" :key="code" target="_blank" rel="noopener noreferrer"
    :href="'https://www.marugoto.jpf.go.jp/download/'+books[code[0]][1]+'/'">{{books[code[0]][0]}} T{{code.slice(1)}}</a>
</details>
</template>
<style scoped>
a { display:inline-block; padding: .7rem .6rem; }
</style>
