/** 形态表按词典类别生成，不能通过「る」反推类别。 */
export const kinds = {
  g: "五段动词",
  v: "一段动词",
  s: "サ变动词",
  k: "カ变动词",
  i: "い形容词",
  na: "な形容词",
  n: "名词",
};
export type Kind = keyof typeof kinds;
export type Base = { word: string; reading: string; kind: Kind };
// 只转换显示名称。原始 title 同时用于题目 ID、训练筛选和历史记录。
const registers = new Map<string, { label: string; style: string; other: string }>();
function pair(plain: string, polite: string, plainLabel = plain, politeLabel = plainLabel) {
  registers.set(plain, { label: plainLabel + " · 简体（普通体）", style: "简体", other: polite });
  registers.set(polite, { label: politeLabel + " · 礼貌体", style: "礼貌体", other: plain });
}
for (const tense of ["肯定", "否定", "过去", "过去否定"]) {
  const label = tense === "过去" ? "过去肯定" : tense;
  pair(tense, "礼貌" + tense, label);
  for (const form of ["可能形", "被动形", "使役形", "使役被动形"]) {
    const suffix = tense === "肯定" ? "" : tense;
    pair(form + suffix, form + "礼貌" + suffix, form + " · " + label);
  }
}
pair("辞书形", "ます形", "辞书形", "ます形");
pair("ない形", "ません形", "ない形", "ません形");
pair("た形", "ました形", "た形", "ました形");
pair("なかった形", "ませんでした形", "なかった形", "ませんでした形");

export function formLabel(title: string) {
  return registers.get(title)?.label ?? title;
}

export function registerFeedback(q: Base & { title: string; user_answer: string; result: string }) {
  const target = registers.get(q.title);
  if (!target || q.result !== "错误") return "";
  const other = table(q).find((f) => f.title === target.other);
  const alternatives = target.other === "辞书形" ? [q.word, q.reading]
    : other ? [...other.answers, ...other.short] : [];
  const input = normalize(q.user_answer);
  if (!alternatives.some((a) => normalize(a) === input)) return "";
  return `你写的是${registers.get(target.other)!.style}，本题要求${target.style}。`;
}
const tails: Record<string, string[]> = {
  う: ["わ", "い", "え", "お", "って"],
  つ: ["た", "ち", "て", "と", "って"],
  る: ["ら", "り", "れ", "ろ", "って"],
  む: ["ま", "み", "め", "も", "んで"],
  ぶ: ["ば", "び", "べ", "ぼ", "んで"],
  ぬ: ["な", "に", "ね", "の", "んで"],
  く: ["か", "き", "け", "こ", "いて"],
  ぐ: ["が", "ぎ", "げ", "ご", "いで"],
  す: ["さ", "し", "せ", "そ", "して"],
};
// 兼有名词义的词只在已核对的搭配下自动接する；其他保留名词训练。
const suru = new Set(
  "仕事 連絡 確認 相談 報告 依頼 変更 修正 調査 対応 担当 提出 完了 実装 開発 作業 検証 テスト レビュー 実行 あいさつ うがい 会議 怪我 休憩 交換 更新 残業 試着 修理 出勤 出張 出発 心配 整理 洗濯 掃除 注文 通勤 電話 到着 配達 返品 面接 約束 予約 買い物 乗り換え 引っ越し 自己紹介 退勤 勉強 運転 練習 料理 質問 旅行 結婚 説明 運動 散歩 食事 授業 合格 失敗 成功 準備 利用 予定 経験 参加 経営 選択 掃除 復習 予習".split(
    " ",
  ),
);
const naWords = new Set(
  "大丈夫 きれい 嫌い 元気 好き 安全 意外 異常 一生懸命 穏やか 可能 快適 簡単 危険 器用 貴重 急 急激 苦手 健康 残念 自由 十分 上手 新た 親切 正確 正式 正常 清潔 盛ん 静か 積極的 大好き 大事 大切 大変 丁寧 適切 得意 特別 賑やか 熱心 微妙 必要 不安 不便 不満 複雑 変 便利 有名 暇 真面目 丈夫 豊か 幸せ 真剣 確か 楽 まじめ 簡潔 素敵 新鮮 すてき 透明 下手 不思議".split(
    " ",
  ),
);
export function classify(pos: string[], word: string): Kind | undefined {
  if (pos.includes("vk")) return "k";
  if (pos.includes("vs-i") || (pos.includes("vs") && suru.has(word)))
    return "s";
  if (pos.includes("v1") || pos.includes("v1-s")) return "v";
  if (pos.some((p) => /^v5([utsrkmgbn]|k-s|r-i|aru)$/.test(p))) return "g";
  if (pos.some((p) => p === "adj-i" || p === "adj-ix") && word.endsWith("い"))
    return "i";
  if (pos.includes("adj-na") && naWords.has(word)) return "na";
  if (pos.includes("n")) return "n";
}
export const isVerb = (k: Kind) => ["g", "v", "s", "k"].includes(k);
const honor = /^(いらっしゃる|なさる|くださる|おっしゃる)$/;
const good =
  /(^|かっこ|格好|気持ち|気分|仲|都合|頭|ちょうど|具合|運|調子|居心地)いい$/;
const nominal = new Set(
  "高い 低い 大きい 小さい 長い 短い 厚い 薄い 広い 狭い 深い 重い 軽い 速い 早い 強い 弱い 暑い 寒い 冷たい 暖かい 難しい 美しい 優しい 楽しい 嬉しい 悲しい おいしい 美味しい 甘い 辛い 明るい 暗い 新しい 良い よい いい 忙しい 面白い".split(
    " ",
  ),
);
// 能力、意志、受身等受语义限制，采用正表，避免把状态动词机械派生。
const agency = new Set(
  "書く 聞く 話す 読む 飲む 買う 使う 待つ 立つ 遊ぶ 泳ぐ 帰る 入る 走る 切る 着る 見る 食べる 行く 来る する 勉強する 起きる 寝る 教える 覚える 開ける 閉める 作る 持つ 歌う 働く 休む 洗う 運ぶ 選ぶ 呼ぶ 貸す 返す 会う 歩く 乗る 降りる 取る 売る 打つ 書き直す 試す 消す 押す 送る 練習する 運転する 料理する 旅行する 電話する 掃除する 洗濯する 質問する".split(
    " ",
  ),
);
export function exception(b: Base) {
  return (
    b.kind === "s" ||
    b.kind === "k" ||
    honor.test(b.reading) ||
    ["行く", "ある", "有る", "いい", "良い", "よい", "くれる"].includes(
      b.word,
    ) ||
    good.test(b.word) ||
    (b.kind === "g" && b.word.endsWith("る"))
  );
}
export type Form = {
  title: string;
  rule: string;
  answers: string[];
  short: string[];
  note: string;
  category: string;
};
function forms(b: Base, w: string, lookup: boolean) {
  const { kind: k, word, reading } = b,
    out = new Map<string, Form>();
  const stem = w.slice(0, -1),
    tail = reading.slice(-1);
  let group: string = k,
    note = kinds[k] as string,
    category = "词形活用";
  function add(title: string, a: string | string[], short: string[] = []) {
    out.set(title, {
      title,
      answers: typeof a === "string" ? [a] : a,
      short,
      note,
      category,
      rule: group + "." + title,
    });
  }
  function basic(
    p: string,
    n: string,
    past: string,
    np: string,
    polite: string,
    neg: string[],
    pp: string,
    pnp: string[],
  ) {
    add("肯定", p);
    add("否定", n);
    add("过去", past);
    add("过去否定", np);
    category = "礼貌接续";
    add("礼貌肯定", polite);
    add("礼貌否定", neg);
    add("礼貌过去", pp);
    add("礼貌过去否定", pnp);
  }
  if (k === "i") {
    if (!w.endsWith("い")) return out;
    const special = good.test(word) || word === "良い" || word === "よい";
    const root = special && w.endsWith("いい") ? w.slice(0, -2) + "よ" : stem;
    if (special) group = "i.yoi";
    note = special
      ? "いい 的变化用 よ，良い 保留汉字。"
      : "去掉末尾い，再接く、かった或ければ。";
    basic(
      w,
      root + "くない",
      root + "かった",
      root + "くなかった",
      w + "です",
      [root + "くないです", root + "くありません"],
      root + "かったです",
      [root + "くなかったです", root + "くありませんでした"],
    );
    category = "词形活用";
    add("连接", root + "くて");
    add("副词", root + "く");
    add("条件", root + "ければ");
    if (nominal.has(word)) {
      category = "派生";
      add("名词化（さ）", root + "さ");
    }
    return out;
  }
  if (k === "n" || k === "na") {
    note = "词干后接判断表达。では 的口语形式为 じゃ。";
    category = "判断接续";
    basic(
      w + "だ",
      w + "ではない",
      w + "だった",
      w + "ではなかった",
      w + "です",
      [w + "ではありません", w + "ではないです"],
      w + "でした",
      [w + "ではありませんでした", w + "ではなかったです"],
    );
    for (const f of out.values())
      f.short = f.answers
        .filter((x) => x.includes("では"))
        .map((x) => x.replace(/では(?=ない|なかった|ありません)/, "じゃ"));
    category = "语法接续";
    add("连接", w + "で");
    add("条件", [w + "なら", w + "ならば", w + "であれば"]);
    if (k === "na") {
      if (
        ![
          "好き",
          "嫌い",
          "大好き",
          "大丈夫",
          "必要",
          "可能",
          "下手",
          "得意",
          "苦手",
        ].includes(word)
      )
        add("副词", w + "に");
      add("名词修饰", w + "な");
    }
    return out;
  }
  let masu = "",
    neg = "",
    te = "",
    eba = "",
    vol = "",
    imp = "",
    pot = "",
    pass = "",
    cause = "",
    cp = "",
    short = "";
  const aru = ["ある", "有る", "在る"].includes(word) && reading === "ある";
  if (k === "g") {
    const row = tails[tail];
    if (!row || !w.endsWith(tail)) return out;
    const [a, i, e, o, t] = row as [string, string, string, string, string];
    const iku = word === "行く" || word === "いく" || word === "ゆく";
    const h = honor.test(reading);
    group = "g." + tail;
    note =
      "五段 " +
      tail +
      " → " +
      [a, i, e, o].join(" / ") +
      "；て形 " +
      (iku ? "行って" : t);
    if (h) note += "。敬语动词接ます时用い。";
    if (aru) note += "。ある 的否定用ない。";
    masu = stem + (h ? "い" : i);
    neg = aru ? "ない" : stem + a + "ない";
    te = stem + (iku ? "って" : t);
    eba = stem + e + "ば";
    vol = stem + o + "う";
    imp = stem + e;
    pot = stem + e + "る";
    pass = stem + a + "れる";
    cause = stem + a + "せる";
    cp = stem + a + "せられる";
    if (tail !== "す") short = stem + a + "される";
  } else if (k === "v") {
    if (!w.endsWith("る")) return out;
    note = "一段去る，接ます、ない、て、られる或させる。";
    masu = stem;
    neg = stem + "ない";
    te = stem + "て";
    eba = stem + "れば";
    vol = stem + "よう";
    imp = word === "くれる" ? "くれ" : stem + "ろ";
    pot = pass = stem + "られる";
    cause = stem + "させる";
    cp = stem + "させられる";
  } else if (k === "s") {
    if (!w.endsWith("する")) return out;
    const r = w.slice(0, -2);
    note = "する → し、すれ、しよう、しろ。可能用できる。";
    masu = r + "し";
    neg = r + "しない";
    te = r + "して";
    eba = r + "すれば";
    vol = r + "しよう";
    imp = r + "しろ";
    pot = r + "できる";
    pass = r + "される";
    cause = r + "させる";
    cp = r + "させられる";
  } else {
    if (!["来る", "くる"].includes(w)) return out;
    note = "来る → きます、こない、くれば、こい。";
    const root = (v: string) => (w === "来る" ? "来" : v);
    masu = root("き");
    neg = root("こ") + "ない";
    te = masu + "て";
    eba = root("く") + "れば";
    vol = root("こ") + "よう";
    imp = root("こ") + "い";
    pot = pass = root("こ") + "られる";
    cause = root("こ") + "させる";
    cp = root("こ") + "させられる";
  }
  add(
    "动词分类",
    k === "g"
      ? ["五段", "五段动词"]
      : k === "v"
        ? ["一段", "一段动词"]
        : [kinds[k], kinds[k].replace("动词", "")],
  );
  if (aru || honor.test(reading)) group += "." + reading;
  category = "助动词接续";
  for (const suffix of ["ます", "ません", "ました", "ませんでした"])
    add(suffix + "形", masu + suffix);
  add("ない形", neg);
  add("なかった形", neg.slice(0, -1) + "かった");
  if (word === "行く" || word === "いく" || word === "ゆく") group = "g.iku";
  add("て形", te);
  const past = te.slice(0, -1) + (te.endsWith("で") ? "だ" : "た");
  add("た形", past);
  category = "语法接续";
  add("たら形", past + "ら");
  add("ば形", eba);
  if (
    agency.has(word) ||
    word === "くれる" ||
    (lookup && !aru && !honor.test(reading))
  ) {
    category = "词形活用";
    add(
      "命令形",
      k === "s"
        ? [imp, imp.slice(0, -2) + "せよ"]
        : k === "v" && word !== "くれる"
          ? [imp, stem + "よ"]
          : imp,
    );
    if (word === "くれる") return out;
    add("意向形", vol);
    category = "语法接续";
    add("禁止形", w + "な");
    category = "派生与助动词";
    for (const [title, base] of Object.entries({
      可能形: pot,
      被动形: pass,
      使役形: cause,
      使役被动形: cp,
    })) {
      for (const [suffix, end] of Object.entries({
        "": "る",
        否定: "ない",
        过去: "た",
        过去否定: "なかった",
        礼貌: "ます",
        礼貌否定: "ません",
        礼貌过去: "ました",
        礼貌过去否定: "ませんでした",
      })) {
        const convert = (v: string) => v.slice(0, -1) + end;
        add(
          title + suffix,
          convert(base),
          base === cp && short ? [convert(short)] : [],
        );
      }
    }
  }
  return out;
}
/** 检索时可匹配更多语法候选，训练仍按语义白名单出题。 */
export function table(b: Base, lookup = false) {
  const first = forms(b, b.word, lookup),
    kana = forms(b, b.reading, lookup);
  for (const [title, f] of first) {
    const other = kana.get(title);
    if (!other) {
      first.delete(title);
      continue;
    }
    f.answers = [...new Set([...f.answers, ...other.answers])];
    if (b.kind === "s" && title.startsWith("可能形"))
      f.answers.push(
        ...f.answers.map((a) => a.replace(/でき(?=る|な|た|ま)/, "出来")),
      );
    if (b.word === "いい" || b.word === "よい" || b.word === "良い") {
      const set = new Set(f.answers);
      for (const x of set)
        if (/^(いい|よい|良い)/.test(x))
          for (const y of ["いい", "よい", "良い"]) set.add(y + x.slice(2));
        else if (/^[よ良]/.test(x))
          for (const y of ["良", "よ"]) set.add(y + x.slice(1));
      f.answers = [...set];
    }
    f.short = [...new Set([...f.short, ...other.short])];
  }
  return [...first.values()];
}
export const normalize = (s: string) =>
  s
    .normalize("NFKC")
    .trim()
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
