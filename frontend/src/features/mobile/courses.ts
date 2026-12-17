import { item, type Study } from "./study";
export type Exercise = {
  notes?: string;
  sentence?: boolean;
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
/** 补充例句均为本站练习素材，不覆盖个人导入的语法。 */
for (const [prompt, answer, rule, example, translation, kana] of [
  [
    "刚刚做完（时间点紧接完成）",
    "たところ",
    "动词た形＋ところ。强调刚结束，对比「たばかり」的主观感受。",
    "今、駅に着いたところです。",
    "我刚到车站。",
    "いま、えきについたところです。",
  ],
  [
    "为之后做准备",
    "ておく",
    "动词て形＋おく。与「てみる」的尝试不同。",
    "先に席を取っておきます。",
    "我先占好座位。",
    "さきにせきをとっておきます。",
  ],
  [
    "某个动作正在进行",
    "ている",
    "动词て形＋いる。这里表示正在做。",
    "今、本を読んでいます。",
    "我正在读书。",
    "いま、ほんをよんでいます。",
  ],
  [
    "曾经做过",
    "たことがある",
    "动词た形＋ことがある。强调过去的经历。",
    "京都に行ったことがあります。",
    "我去过京都。",
    "きょうとにいったことがあります。",
  ],
  [
    "自己决定做",
    "ことにする",
    "动词辞书形＋ことにする。与外部决定的「ことになる」对比。",
    "毎日走ることにしました。",
    "我决定每天跑步。",
    "まいにちはしることにしました。",
  ],
  [
    "按安排决定做",
    "ことになる",
    "动词辞书形＋ことになる。强调安排或结果。",
    "来週、出張することになりました。",
    "安排我下周出差。",
    "らいしゅう、しゅっちょうすることになりました。",
  ],
  [
    "允许做某事",
    "てもいい",
    "动词て形＋もいい。疑问句可用于请求许可。",
    "ここに座ってもいいですか。",
    "我可以坐这里吗？",
    "ここにすわってもいいですか。",
  ],
] as const)
  grammar.push({
    prompt,
    answer,
    reading: answer,
    example: rule + "\n" + example + " · " + translation + "\n" + kana,
  });
/** 保留原文、读音和译文，接续提示不能作为日语例句被朗读。 */
export function grammarExercise(
  row: Exercise,
  task: "rule" | "write" | "gap" | "sentence" | "base",
): Exercise {
  const [rule, line, kana] = row.example!.split("\n");
  const [ja, zh] = line!.split(" · ");
  const index = grammar.indexOf(row);
  if (index < 0) throw Error("语法条目不存在");
  const fragment = [
    "ながら",
    "てみます",
    "たばかり",
    "たところ",
    "ておきます",
    "でいます",
    "たことがあります",
    "ことにしました",
    "ことになりました",
    "てもいい",
  ][index]!;
  const notes = rule + "\n" + kana;
  if (task === "base") return { ...row, example: line, notes };
  if (task === "gap")
    return {
      prompt: ja!.replace(fragment, "＿＿") + " · " + zh,
      answer: fragment,
      reading: fragment,
      example: line,
      notes,
    };
  if (task === "rule")
    return {
      prompt: "回忆接续 · " + row.answer,
      answer: row.answer,
      reading: row.reading,
      example: line,
      notes,
    };
  return {
    sentence: true,
    answer: ja!,
    reading: kana!,
    prompt:
      task === "write" ? "用「" + row.answer + "」造句 · " + row.prompt : zh!,
    notes:
      task === "write"
        ? "示例仅供参考，请按自己的表达自评。\n" + zh + "\n" + rule
        : rule,
  };
}
export const forms = [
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
  [
    "書く · 五段",
    "書きます 書かない 書かなかった 書いて 書いた 書ける 書こう 書かれる 書かせる 書かせられる 書けば 書いたら 書け 書くな",
  ],
  [
    "帰る · 五段",
    "帰ります 帰らない 帰らなかった 帰って 帰った 帰れる 帰ろう 帰られる 帰らせる 帰らせられる 帰れば 帰ったら 帰れ 帰るな",
  ],
] as const;
/** 每条范例只替换目标动词，不从单词结尾猜测分类。 */
const verbContexts = [
  ["学校に", "友達に先に", "子どもを学校に", "学校に", "去学校"],
  ["パンを", "弟にパンを", "子どもにパンを", "パンを", "吃面包"],
  ["勉強を", "急に質問を", "子どもに勉強を", "勉強を", "学习"],
  ["ここに", "急に家に", "友達を家に", "ここに", "来这里"],
  ["名前を", "勝手に名前を", "子どもに名前を", "名前を", "写名字"],
  ["家に", "友達に先に", "子どもを家に", "家に", "回家"],
] as const;
function verbHint(n: number, i: number, answer: string) {
  const context = verbContexts[n]!;
  const prefix =
    i === 7
      ? context[1]
      : i === 8
        ? context[2]
        : i === 9
          ? context[3]
          : i === 5
            ? context[0].replace(/を$/, "が")
            : context[0];
  const tail =
    i === 3
      ? "ください。"
      : i === 7
        ? "と困る。"
        : i === 10 || i === 11
          ? [
              "、先生に会えます。",
              "、お腹がいっぱいになります。",
              "、上達します。",
              "、分かります。",
              "、登録できます。",
              "、休めます。",
            ][n]
          : "。";
  const rules = [
    "礼貌体",
    "否定",
    "过去否定",
    "て形",
    "过去",
    "可能",
    "意向",
    "被动",
    "使役",
    "使役被动",
    "条件ば",
    "条件たら",
    "命令",
    "禁止",
  ];
  const note =
    n === 0
      ? "行く 是五段く结尾的特例，て形和た形使用促音。"
      : n === 1
        ? "一段动词去掉る后接相应词尾。"
        : n === 2 || n === 3
          ? "不规则动词，注意词干和读音变化。"
          : n === 4
            ? "五段く结尾，て形和た形发生イ音变。"
            : "五段る结尾，て形和た形发生促音变化。";
  const base = context[4];
  const conditional = [
    "就能见到老师",
    "就会吃饱",
    "就会进步",
    "就明白了",
    "就能登记",
    "就可以休息",
  ][n];
  const translation = [
    base,
    "不" + base,
    "没" + base,
    "请" + base,
    base + "了",
    "能" + base,
    "一起" + base + "吧",
    [
      "朋友先走的话我会为难",
      "面包被弟弟吃掉的话我会为难",
      "突然被提问的话我会为难",
      "突然有人来家里的话我会为难",
      "名字被人擅自写上去的话我会为难",
      "朋友先回家的话我会为难",
    ][n],
    n === 3 ? "让朋友来家里" : "让孩子" + base,
    "被迫" + base,
    "如果" + base + "，" + conditional,
    "如果" + base + "，" + conditional,
    base + "！",
    "别" + base + "！",
  ][i];
  return {
    example: prefix + answer + tail + " · " + translation,
    notes: rules[i] + " · " + base + "\n" + note,
  };
}
export const verbs: Exercise[] = examples.flatMap(([verb, answers], n) =>
  answers.split(" ").map((answer, i) => ({
    ...verbHint(n, i, answer),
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
        : answer
            .replace("行", "い")
            .replace("食", "た")
            .replace("書", "か")
            .replace("帰", "かえ"),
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
const dayNames =
  "ついたち ふつか みっか よっか いつか むいか なのか ようか ここのか とおか じゅういちにち じゅうににち じゅうさんにち じゅうよっか じゅうごにち じゅうろくにち じゅうしちにち じゅうはちにち じゅうくにち はつか にじゅういちにち にじゅうににち にじゅうさんにち にじゅうよっか にじゅうごにち にじゅうろくにち にじゅうしちにち にじゅうはちにち にじゅうくにち さんじゅうにち さんじゅういちにち".split(
    " ",
  );
/** 日期按月内日期读，不混入持续天数。只在有效范围生成题目。 */
export function numbers(n: number): Exercise[] {
  const reading = numberReading(n);
  const rows: Exercise[] = [];
  function add(unit: string, value: string, example = "") {
    rows.push({
      prompt: n + unit + " 的读音",
      answer: value,
      reading: value,
      example,
    });
  }
  add("", reading);
  add("円", reading + "えん");
  if (n >= 1 && n <= 31) add("日", dayNames[n - 1]!, "月内日期");
  if (n >= 1 && n <= 9)
    add(
      "つ",
      [
        "ひとつ",
        "ふたつ",
        "みっつ",
        "よっつ",
        "いつつ",
        "むっつ",
        "ななつ",
        "やっつ",
        "ここのつ",
      ][n - 1]!,
    );
  if (n >= 1 && n <= 12)
    add("月", ({ 4: "し", 7: "しち", 9: "く" }[n] ?? reading) + "がつ");
  if (n <= 23)
    add(
      "時",
      ({
        4: "よ",
        7: "しち",
        9: "く",
        14: "じゅうよ",
        17: "じゅうしち",
        19: "じゅうく",
      }[n] ?? reading) + "じ",
    );
  if (n <= 99) {
    const last = n % 10;
    const before = n < 10 ? "" : numberReading(n - last);
    add(
      "人",
      n === 1
        ? "ひとり"
        : n === 2
          ? "ふたり"
          : (last === 4 ? before + "よ" : reading) + "にん",
      last === 7 ? "也可读作 " + before + "しちにん" : "",
    );
    const stem =
      n > 0 && last === 0
        ? reading.replace(/じゅう$/, "じゅっ")
        : reading
            .replace(/いち$/, "いっ")
            .replace(/ろく$/, "ろっ")
            .replace(/はち$/, "はっ");
    add(
      "本",
      stem +
        (n > 0 && [0, 1, 6, 8].includes(last)
          ? "ぽん"
          : last === 3
            ? "ぼん"
            : "ほん"),
    );
    if (n < 60)
      add(
        "分",
        stem + (n > 0 && [0, 1, 3, 4, 6, 8].includes(last) ? "ぷん" : "ふん"),
        last === 8 ? "也可读作 " + reading + "ふん" : "",
      );
  }
  return rows;
}
/** 练习开始才加入私人词书；同一题沿用原 ID。不提前制造评分。 */
export function exerciseItems(
  s: Study,
  course: string,
  rows: Exercise[],
  mode:
    | "recall"
    | "listening"
    | "meaning"
    | "shadow"
    | "puzzle"
    | "compose" = "recall",
) {
  const deck = "专项 · " + course;
  if (!s.decks.includes(deck)) s.decks.push(deck);
  return rows.map((row) => {
    const old = s.items.find(
      (i) =>
        i.meaning === row.prompt &&
        i.word === row.answer &&
        i.kind === (row.sentence ? "sentence" : "word"),
    );
    if (old) {
      if (old.archived) throw Error("请先恢复词条");
      if (old.disabledModes?.includes(mode)) {
        if (old.source !== "内置专项练习")
          throw Error("请先在词条详情启用所选模式");
        old.disabledModes = old.disabledModes.filter((m) => m !== mode);
      }
      if (old.deck !== deck && !old.also?.includes(deck))
        old.also = [...(old.also ?? []), deck];
      return old;
    }
    const v = item.parse({
      id: crypto.randomUUID(),
      deck,
      kind: row.sentence ? "sentence" : "word",
      word: row.answer,
      reading: row.reading,
      meaning: row.prompt,
      example: course === "数字" ? "" : (row.example ?? ""),
      tags: course,
      notes: row.notes ?? (course === "数字" ? row.example : "") ?? "",
      source:
        course === "AI 修订"
          ? "AI 建议 · 用户确认"
          : course === "个人复盘"
            ? "个人录入"
            : "内置专项练习",
      sourceId: "",
      level: "",
      archived: false,
      disabledModes: (row.sentence
        ? ["audio", "translate", "compose", "shadow", "puzzle", "cloze"]
        : ["reading", "listening", "meaning", "recall", "kana"]
      ).filter((m) => m !== mode),
    });
    s.items.push(v);
    return v;
  });
}
