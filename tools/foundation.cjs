// 从仓库快照生成可审计的参考词单。只读原辞书，不连接个人数据库。
const fs = require("node:fs"),
  crypto = require("node:crypto"),
  Papa = require("../frontend/node_modules/papaparse");
const root = "data/foundation/",
  read = (f) => fs.readFileSync(root + f, "utf8").trim();
const unzip = (f) =>
  require("node:zlib")
    .gunzipSync(fs.readFileSync("data/" + f + ".gz"))
    .toString();
function uuid(key) {
  const b = crypto
    .createHash("sha1")
    .update(Buffer.from("0e5021e88a5247d896c10f23c7f38490", "hex"))
    .update(key)
    .digest()
    .subarray(0, 16);
  b[6] = (b[6] & 15) | 80;
  b[8] = (b[8] & 63) | 128;
  return b
    .toString("hex")
    .replace(/(.{8})(.{4})(.{4})(.{4})(.*)/, "$1-$2-$3-$4-$5");
}
const { matches, sense, spelling, translations, exclude } = JSON.parse(
  read("rules.json"),
);
const focus = new Set(read("n3-focus.txt").split(/\s+/));
const terms = new Map(),
  topics = read("topics.txt")
    .split(/\r?\n/)
    .flatMap((line) => {
      const [topic, ...words] = line.split(/\s+/);
      return words.map((raw) => {
        const [word, kana] = raw.split("=");
        terms.set(word, []);
        return { topic, word, kana };
      });
    });
for (const w of process.argv.slice(2)) terms.set(w, []);
const source = [5, 4, 3].flatMap((n) =>
  Papa.parse(read("source/n" + n + ".csv"), {
    header: true,
    skipEmptyLines: true,
  }).data.map((r) => ({ ...r, n: "N" + n })),
);
const ids = new Set([
    ...source.map((r) => r.jmdict_seq),
    ...Object.values(matches).map(String),
  ]),
  entries = new Map(),
  wanted = new Map();
const values = (s, k) =>
  [...s.matchAll(new RegExp("<" + k + ">(.*?)</" + k + ">", "gs"))].map(
    (m) => m[1],
  );
for (const e of unzip("jmdict/source/JMdict_b").split("<entry>").slice(1)) {
  const seq = values(e, "ent_seq")[0],
    kanji = values(e, "keb"),
    kana = values(e, "reb");
  const query = new Set([...kanji, ...kana].filter((w) => terms.has(w)));
  if (!ids.has(seq) && !query.size) continue;
  const id = uuid("entry:" + seq + ":0:"),
    row = { id, seq, e, kanji, kana };
  entries.set(seq, row);
  wanted.set(id, row);
  for (const w of query) terms.get(w).push(row);
}
for (const line of unzip("jmdict/generated/jmdict-initial.sql").split("\n")) {
  const a = wanted.get(line.slice(0, 36));
  if (a) a.primary = Papa.parse(line, { delimiter: "," }).data[0][1];
  const b = wanted.get(line.slice(37, 73));
  if (b && line[74] === '"')
    b.c = JSON.parse(Papa.parse(line, { delimiter: "," }).data[0][2]);
}
for (const line of unzip("tomoshi/generated/tomoshi-translations.sql").split(
  "\n",
)) {
  const a = wanted.get(line.slice(0, 36));
  if (a) a.zh = JSON.parse(Papa.parse(line, { delimiter: "," }).data[0][3]);
}
if (process.argv.length > 2) {
  for (const w of process.argv.slice(2))
    console.log(
      w,
      terms
        .get(w)
        .filter((x) => x.c)
        .map(
          (x) =>
            x.seq +
            x.primary +
            " " +
            x.kana[0] +
            " " +
            x.c.senses.map((s) => s.gloss.split(";")[0].slice(0, 13)).join("/"),
        )
        .join("|"),
    );
  process.exit();
}
const missing = [],
  skipped = [],
  pool = new Map();
const onlyKana = (w) => /^[ぁ-ゖァ-ヺー]+$/u.test(w);
const parse = (r, word, reading, n = "", topic = "", def = "") => {
  if (!r?.c) return "无对应基准词条";
  const { c, primary, e, id, seq } = r;
  if (!c.readings.some((x) => x.reading === reading)) return "基准词条无此读音";
  if (![...r.kana, ...r.kanji].includes(word)) return "表记未核实";
  const senseBlocks = values(e, "sense");
  const senses = c.senses
    .map((s) => ({
      ...s,
      xml: senseBlocks.find(
        (v, i) => uuid("sense:" + seq + ":" + i + ":") === s.id,
      ),
    }))
    .filter(
      (s) =>
        s.xml &&
        (!values(s.xml, "stagr").length ||
          values(s.xml, "stagr").includes(reading)) &&
        (!values(s.xml, "stagk").length ||
          values(s.xml, "stagk").includes(onlyKana(word) ? primary : word)),
    );
  if (!senses.length) return "义项限制";
  const token = (t) =>
    t
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(
        (w) =>
          w &&
          ![
            "the",
            "and",
            "to",
            "of",
            "a",
            "an",
            "in",
            "for",
            "be",
            "as",
            "with",
            "or",
            "is",
            "used",
          ].includes(w),
      );
  const score = (s) =>
    token(def).filter((w) => token(s.gloss).includes(w)).length;
  const s =
    sense[seq] !== undefined
      ? senses.find((x) => x.id === c.senses[sense[seq]]?.id)
      : senses.sort((a, b) => score(b) - score(a))[0];
  if (!senses.some((opt) => opt.id === s?.id)) return "义项待核对";
  const re = values(e, "r_ele").find((b) => values(b, "reb")[0] === reading);
  const ke = values(e, "k_ele").find((b) => values(b, "keb")[0] === word);
  const pri = [
    ...new Set([...values(re, "re_pri"), ...values(ke || "", "ke_pri")]),
  ];
  const strong = pri.some((p) => /^(ichi1|news1|spec1|gai1)$/.test(p));
  const key = id + "/" + s.id,
    zh = r.zh?.[s.id]?.["zh-Hans"]?.text;
  const surface = spelling[word];
  const display =
    seq === "1546640"
      ? "要る"
      : surface && [...r.kanji, ...r.kana].includes(surface)
        ? surface
        : s.xml.includes("&uk;") && onlyKana(reading)
          ? reading
          : word;
  const edited =
    seq === "1538900" && s.gloss.startsWith("free")
      ? "免费；不要钱"
      : seq === "2225040"
        ? "每月一号；月初第一天"
        : translations[display];
  const previous = [...pool.values()].find(
    (t) => t.seq === seq && t.reading === reading,
  );
  if (topic && previous) {
    previous.topics.add(topic);
    return;
  }
  const t = {
    seq,
    key,
    word: display,
    reading,
    zh: edited || zh || s.gloss,
    edited: !!edited,
    en: s.gloss,
    def,
    lang: edited || zh ? "zh" : "en",
    pri,
    score: score(s),
    strong,
    n,
    topics: new Set(topic ? [topic] : []),
    adv: s.partOfSpeech.includes("adverb"),
    kana: onlyKana(display),
    primary,
  };
  if (pool.has(key)) {
    const old = pool.get(key);
    if (
      old.reading !== reading &&
      ["よん", "なな", "まいつき", "まいとし"].includes(reading)
    ) {
      old.alt ??= [];
      old.alt.push(old.reading);
      old.reading = reading;
      old.word = word;
    }
    if (old.reading !== reading) {
      old.alt ??= [];
      old.alt.push(reading);
    }
    if (topic) old.topics.add(topic);
    if (old.reading !== reading)
      skipped.push([
        n || topic,
        word,
        reading,
        seq,
        "同义项另一读法 " + old.reading,
      ]);
  } else pool.set(key, t);
};
for (const r of source) {
  const { jmdict_seq: seq, kana, kanji, n, waller_definition: def } = r;
  const w = kanji || kana;
  const fix = matches[w] && w !== "そば" ? String(matches[w]) : seq;
  const reason = parse(entries.get(fix), w, kana, n, "", def);
  if (reason) missing.push([n, kanji || kana, kana, seq, reason]);
}
for (const { topic, word, kana } of topics) {
  const options = terms
    .get(word)
    .filter(
      (a) => a.c && (!kana || a.c.readings.some((x) => x.reading === kana)),
    );
  const first = options.filter((a) => a.primary === word);
  const r = matches[word]
    ? options.find((x) => x.seq === String(matches[word]))
    : first.length === 1
      ? first[0]
      : options.length === 1
        ? options[0]
        : null;
  const reason = r
    ? parse(
        r,
        word,
        kana || (r.kana.includes(word) ? word : r.c.readings[0].reading),
        "",
        topic,
      )
    : options.length
      ? "多义待核对"
      : "无对应基准词条或读音";
  if (reason)
    missing.push([
      topic,
      word,
      kana || (onlyKana(word) ? word : ""),
      r?.seq || "",
      reason,
    ]);
}
const save = (file, data) =>
  fs.writeFileSync(file, JSON.stringify(data) + "\n");
const rows = [...pool.values()].map((r) => ({ ...r, topics: [...r.topics] }));

console.log({
  source: source.length,
  words: rows.length,
  missing: missing.length,
  skipped: skipped.length,
});

// 分级表只作候选。N3 限制在人工选中的生活/交流词和场景词；罕见表记与待核实义项不上架。
const books = [
  "N5 常用词",
  "N4 常用词",
  "N3 常用词",
  "日常生活",
  "高频纯假名",
  "副词与拟声拟态",
  "日本 IT 工作",
];
const first = read("first.txt").split(/\s+/);
const special = ["副词", "拟态", "IT"];
const selected = [],
  omitted = [];
const allocated = new Set();
for (const r of rows) {
  const { word, reading, seq, topics, n, zh } = r;
  const priority = first.indexOf(word);
  const life = topics.some((t) => !special.includes(t));
  const grade = n && (n !== "N3" || focus.has(word) || topics.length);
  const levels = grade ? [5 - Number(n[1])] : [];
  if (life) levels.push(3);
  if (
    topics.some((t) => t === "副词" || t === "拟态") ||
    (grade &&
      r.adv &&
      r.strong &&
      r.kana &&
      ![
        "いくら",
        "いくつ",
        "あさって",
        "ため",
        "みんな",
        "ほど",
        "どう",
        "どこか",
        "どんなに",
        "まあ",
        "つまり",
        "どうして",
        "なんで",
        "なぜ",
        "このあいだ",
        "このごろ",
        "なるほど",
      ].includes(word))
  )
    levels.push(5);
  if (topics.includes("IT")) levels.push(6);
  if (
    exclude.includes(word) ||
    !levels.length ||
    r.lang !== "zh" ||
    (seq === "1538900" && !r.edited)
  ) {
    omitted.push([n, word, reading, seq, "本期未选"]);
    continue;
  }
  if (
    r.kana &&
    (grade || life || levels.includes(5)) &&
    (r.strong || life || topics.length || priority >= 0)
  )
    levels.push(4);
  if (!zh || !reading || !word || allocated.has(r.key))
    throw Error("数据不完整或重复 " + word);
  allocated.add(r.key);
  const rank =
    priority >= 0
      ? priority
      : (life ? 200 : 300) + (r.strong ? 0 : 30) + (r.kana ? 0 : 10);
  selected.push({ ...r, levels: levels.sort(), rank });
}
selected.sort(
  (x, y) =>
    x.rank - y.rank || Number(y.strong) - Number(x.strong) || x.seq - y.seq,
);
const pack = selected.map((r) => ({
  id: uuid("foundation:" + r.key),
  sourceId: r.key,
  word: r.word,
  reading: r.reading,
  meaning: r.zh,
  level: r.n,
  groups: r.levels,
  topics: r.topics,
  alt: [...new Set(r.alt || [])],
  edited: r.edited,
}));
save("frontend/src/features/mobile/foundation.json", pack);
function csv(name, headers, records) {
  fs.writeFileSync(
    root + name + ".csv",
    "\ufeff" +
      Papa.unparse([headers, ...records], {
        newline: "\n",
        escapeFormulae: true,
      }) +
      "\n",
  );
}
const unresolved = new Map();
for (const [group, word, kana, seq, reason] of missing) {
  const k = word + "/" + kana;
  if (!unresolved.has(k)) unresolved.set(k, [group, word, kana, seq, reason]);
  else unresolved.get(k)[0] += " / " + group;
}
csv(
  "unmatched",
  ["来源", "候选词", "目标读音", "原参考编号", "原因"],
  [...unresolved.values()],
);
csv(
  "deferred",
  ["来源", "候选词", "目标读音", "编号", "说明"],
  [...skipped, ...omitted],
);
csv(
  "catalog",
  [
    "参考级别",
    "日文",
    "读音",
    "中文",
    "所属词单",
    "场景",
    "JMdict",
    "辞典ID",
    "义项ID",
    "优先标记",
    "表记",
    "读音补充",
    "释义来源",
  ],
  selected.map((r) => [
    r.n,
    r.word,
    r.reading,
    r.zh,
    r.levels.map((i) => books[i]).join(" / "),
    r.topics.join(" "),
    r.seq,
    ...r.key.split("/"),
    r.pri.join(" "),
    r.primary,
    r.alt?.join(" "),
    r.edited ? "学习用编校" : "Tomoshi",
  ]),
);
const sizes = books.map(
  (_, i) => selected.filter((r) => r.levels.includes(i)).length,
);
const matrix = books.map((_, i) =>
  books.map(
    (__, j) =>
      selected.filter((r) => r.levels.includes(i) && r.levels.includes(j))
        .length,
  ),
);
const stats = {
  books,
  sizes,
  matrix,
  total: selected.length,
  entries: new Set(selected.map((r) => r.seq)).size,
  unmatched: missing.length,
  missingWords: new Set(missing.map((r) => r[1] + "/" + r[2])).size,
  topics: Object.fromEntries(
    [...new Set(topics.map((t) => t.topic))].map((k) => [
      k,
      selected.filter((r) => r.topics.includes(k)).length,
    ]),
  ),
};
console.log(stats);
fs.writeFileSync(root + "stats.json", JSON.stringify(stats, null, 2) + "\n");
