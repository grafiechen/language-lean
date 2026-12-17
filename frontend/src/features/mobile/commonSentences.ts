import raw from "./foundation-examples.json?raw";
import type { Item } from "./study";

type Example = {
  ja: string;
  zh: string;
  kana?: string;
  by?: {
    sourceName: string;
    sourceUrl: string;
    author?: string;
    license: string;
  };
};
const data: {
  examples: Record<string, Example>;
  sentences: Pick<Item, "id" | "word" | "reading" | "meaning">[];
} = JSON.parse(raw);
export const sentenceBook = "基础常用句";
export const commonSentences: Item[] = data.sentences.map((row) => ({
  ...row,
  kind: "sentence",
  sourceId: "basic-sentence/" + row.id,
  level: "",
  source: "Language Learn · 自编生活与工作用句",
  deck: sentenceBook,
  tags: "日语基础 常用句",
  example: "",
  notes: "",
  archived: false,
}));

/** 只为缺例句的辞书卡补充展示内容，绝不回写个人快照。 */
export function sample(i: Item) {
  const key = i.sourceId;
  if (
    i.kind !== "word" ||
    i.example.trim() ||
    !Object.hasOwn(data.examples, key)
  )
    return;
  return data.examples[key];
}
export function exampleText(i: Item) {
  const row = sample(i);
  return row ? row.ja + " · " + row.zh : i.example;
}
export function exampleCredit(i: Item) {
  const row = sample(i);
  if (!row) return "";
  const a = row.by;
  return a
    ? [
        a.sourceName,
        a.author,
        a.license,
        a.sourceUrl,
        "中文：greyindex / Jitendex 中文版（机器翻译）· Stephen Kraus · CC BY-SA 4.0",
      ]
        .filter(Boolean)
        .join(" · ")
    : "Language Learn · 自编";
}
