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
const values = (s, k) =>
  [...s.matchAll(new RegExp("<" + k + ">(.*?)</" + k + ">", "gs"))].map(
    (m) => m[1],
  );
// JMdict_b 有省略重复词性的义项，沿用上一条明确标注的词性。
const catalog = Map.groupBy(
  Papa.parse(read("catalog.csv")).data.slice(1),
  (r) => r[6],
);
const result = {};
// 同形的「いる」与「はいる」在原始 JMdict 中分条，后者未进入 SQL 快照。
// 保留 XML 原义项标识，仅供训练，不冒用数据库外键。
const extra = [];
for (const e of unzip("jmdict/source/JMdict_b").split("<entry>").slice(1)) {
  const seq = values(e, "ent_seq")[0],
    row = catalog.get(seq);
  if (
    seq === "1465590" &&
    values(e, "reb").includes("はいる") &&
    values(e, "keb").includes("入る")
  ) {
    const sourceId = "JMdict:1465590:0";
    const tags = values(values(e, "sense")[0], "pos").map((x) =>
      x.replace(/[&;]/g, ""),
    );
    if (!tags.includes("v5r")) throw Error("入る 义项变化");
    result[sourceId] = tags;
    extra.push({
      id: uuid("foundation:" + sourceId),
      sourceId,
      word: "入る",
      reading: "はいる",
      meaning: "进入",
      level: "",
      groups: [],
    });
  }
  if (!row) continue;
  let pos = [];
  values(e, "sense").forEach((sense, i) => {
    const current = values(sense, "pos").map((x) => x.replace(/[&;]/g, ""));
    if (current.length) pos = current;
    for (const row of catalog.get(seq))
      if (uuid("sense:" + seq + ":" + i + ":") === row[8])
        result[row[7] + "/" + row[8]] = pos;
  });
}
const rows = require("../frontend/src/features/mobile/foundation.json");
if (rows.some((x) => !result[x.sourceId])) throw Error("缺失义项");
fs.writeFileSync(
  "frontend/src/features/mobile/conjugation-pos.json",
  JSON.stringify(result),
);
if (extra.length !== 1) throw Error("未匹配补充例词");
fs.writeFileSync(
  "frontend/src/features/mobile/conjugation-extra.json",
  JSON.stringify(extra),
);
console.log(rows.length, extra.length);
