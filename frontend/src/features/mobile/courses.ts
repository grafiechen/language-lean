import { item, type Study } from "./study";
export type Exercise = {
  prompt: string;
  answer: string;
  reading: string;
  example?: string;
};
export const grammar: Exercise[] = [
  {
    prompt: "一边……一边……（同时做两件事）",
    answer: "ながら",
    reading: "ながら",
    example:
      "动词ます形去ます＋ながら\n音楽を聞きながら歩きます。 · 一边听音乐一边走。\nおんがくをききながらあるきます。",
  },
  {
    prompt: "尝试做……",
    answer: "てみる",
    reading: "てみる",
    example:
      "动词て形＋みる\nこの靴を履いてみます。 · 我试穿一下这双鞋。\nこのくつをはいてみます。",
  },
  {
    prompt: "刚做完……（说话人觉得时间不久）",
    answer: "たばかり",
    reading: "たばかり",
    example:
      "动词た形＋ばかり\n今、着いたばかりです。 · 我刚到。\nいま、ついたばかりです。",
  },
];
const forms = [
  "ます",
  "ない",
  "なかった",
  "て",
  "た",
  "可能",
  "意向",
  "被动",
  "使役",
  "使役被动",
  "ば",
  "たら",
  "命令",
  "禁止",
];
/** 只使用已列出的范例，避免从「る」盲猜动词类别。 */
const examples = [
  [
    "行く · 五段特例",
    "行きます 行かない 行かなかった 行って 行った 行ける 行こう 行かれる 行かせる 行かせられる 行けば 行ったら 行け 行くな",
  ],
  [
    "食べる · 一段",
    "食べます 食べない 食べなかった 食べて 食べた 食べられる 食べよう 食べられる 食べさせる 食べさせられる 食べれば 食べたら 食べろ 食べるな",
  ],
  [
    "する · 不规则",
    "します しない しなかった して した できる しよう される させる させられる すれば したら しろ するな",
  ],
  [
    "来る · 不规则",
    "来ます 来ない 来なかった 来て 来た 来られる 来よう 来られる 来させる 来させられる 来れば 来たら 来い 来るな",
  ],
] as const;
export const verbs: Exercise[] = examples.flatMap(([verb, answers], n) =>
  answers.split(" ").map((answer, i) => ({
    prompt: verb + " → " + forms[i],
    answer,
    reading:
      n === 3
        ? [
            "きます",
            "こない",
            "こなかった",
            "きて",
            "きた",
            "こられる",
            "こよう",
            "こられる",
            "こさせる",
            "こさせられる",
            "くれば",
            "きたら",
            "こい",
            "くるな",
          ][i]!
        : answer.replace("行", "い").replace("食", "た"),
  })),
);
const digits = "れい いち に さん よん ご ろく なな はち きゅう".split(" ");
export function numberReading(n: number): string {
  if (!Number.isInteger(n) || n < 0 || n > 9999) throw Error("范围为 0–9999");
  if (n < 10) return digits[n]!;
  const base = n >= 1000 ? 1000 : n >= 100 ? 100 : 10,
    k = Math.floor(n / base);
  const irregular: Record<number, string> = {
    300: "さんびゃく",
    600: "ろっぴゃく",
    800: "はっぴゃく",
    3000: "さんぜん",
    8000: "はっせん",
  };
  return (
    (irregular[k * base] ??
      (k === 1 ? "" : digits[k]) +
        (base === 1000 ? "せん" : base === 100 ? "ひゃく" : "じゅう")) +
    (n % base ? numberReading(n % base) : "")
  );
}
export function numbers(n: number): Exercise[] {
  return [
    [String(n), numberReading(n)],
    [n + "円", numberReading(n) + "えん"],
    ["1人", "ひとり"],
    ["2人", "ふたり"],
    ["4時", "よじ"],
    ["9時", "くじ"],
    ["20日", "はつか"],
    ["1本", "いっぽん"],
    ["3本", "さんぼん"],
  ].map(([label, v]) => ({
    prompt: label + " 的读音",
    answer: v!,
    reading: v!,
  }));
}
/** 练习开始才加入私人词书；同一题沿用原 ID。不提前制造评分。 */
export function exerciseItems(s: Study, course: string, rows: Exercise[]) {
  const deck = "专项 · " + course;
  if (!s.decks.includes(deck)) s.decks.push(deck);
  return rows.map((row) => {
    const old = s.items.find(
      (i) =>
        i.meaning === row.prompt && i.word === row.answer && i.kind === "word",
    );
    if (old) {
      if (old.archived || old.disabledModes?.includes("recall"))
        throw Error("请先恢复词条或启用主动表达");
      if (old.deck !== deck && !old.also?.includes(deck))
        old.also = [...(old.also ?? []), deck];
      return old;
    }
    const v = item.parse({
      id: crypto.randomUUID(),
      deck,
      kind: "word",
      word: row.answer,
      reading: row.reading,
      meaning: row.prompt,
      example: row.example ?? "",
      tags: course,
      notes: "",
      source:
        course === "AI 修订"
          ? "AI 建议 · 用户确认"
          : course === "个人复盘"
            ? "个人录入"
            : "内置专项练习",
      sourceId: "",
      level: "",
      archived: false,
      disabledModes: ["reading", "listening", "meaning"],
    });
    s.items.push(v);
    return v;
  });
}
